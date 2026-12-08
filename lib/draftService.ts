import { createHash } from 'node:crypto';
import { formatHumanDate, formatINR } from './engine/dateUtils.ts';
import type { DraftChannel, DraftLanguage, ReminderStage } from './engine/types.ts';
import { renderLocalTemplate, type DraftFacts } from './templates.ts';
import {
  draftRequestSchema,
  sanitizeBuyerName,
  sanitizeInvoiceNo,
  validateAiDraftOutput,
} from './validation.ts';

const GEMINI_MODEL = 'gemini-4-hydrogen';
const GEMINI_TIMEOUT_MS = 10_000;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 10;
const MAX_CACHE_ENTRIES = 250;
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const BUYER_PLACEHOLDER = 'VALUED_BUYER';

export interface DraftResponsePayload {
  message: string;
  source: 'ai' | 'template';
}

/**
 * In-memory fixed-window IP rate limiter.
 *
 * LIMITATION: This in-memory store protects a single Node.js server process.
 * In multi-instance or serverless deployments (where requests hit separate containers
 * or cold-start frequently), this does NOT provide globally consistent rate limiting.
 * For multi-instance production scale, back this with a shared store such as Redis.
 */
export class InMemoryRateLimiter {
  private readonly buckets = new Map<string, number[]>();
  private readonly maxRequests: number;
  private readonly windowMs: number;

  constructor(
    maxRequests = RATE_LIMIT_MAX_REQUESTS,
    windowMs = RATE_LIMIT_WINDOW_MS,
  ) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
  }

  check(ipKey: string, nowMs = Date.now()): { allowed: boolean; retryAfterSec: number } {
    const key = ipKey || 'unknown';
    const cutoff = nowMs - this.windowMs;
    const timestamps = (this.buckets.get(key) ?? []).filter((t) => t > cutoff);

    if (timestamps.length >= this.maxRequests) {
      const oldest = timestamps[0];
      const retryAfterSec = Math.max(1, Math.ceil((oldest + this.windowMs - nowMs) / 1000));
      this.buckets.set(key, timestamps);
      return { allowed: false, retryAfterSec };
    }

    timestamps.push(nowMs);
    this.buckets.set(key, timestamps);

    // Opportunistic pruning to prevent unbounded growth
    if (this.buckets.size > 1000) {
      for (const [k, list] of this.buckets.entries()) {
        if (list.every((t) => t <= cutoff)) {
          this.buckets.delete(k);
        }
      }
    }

    return { allowed: true, retryAfterSec: 0 };
  }

  reset(): void {
    this.buckets.clear();
  }
}

/**
 * Bounded, short-lived (5 min TTL) in-memory draft cache keyed by a one-way SHA-256 hash
 * of client scope + request facts so entries are never shared across clients and no raw
 * buyer/invoice strings are stored in cache keys. Never persisted to disk.
 */
export class DraftCache {
  private readonly store = new Map<string, { value: DraftResponsePayload; expiresAt: number }>();

  makeKey(
    invoiceNos: string[],
    stage: ReminderStage,
    language: DraftLanguage,
    channel: DraftChannel,
    facts: DraftFacts,
    clientScope = 'local',
  ): string {
    const sortedInvs = [...invoiceNos].sort().join('|');
    const raw = `${clientScope}::${facts.buyerName}::${sortedInvs}::s${stage}::${language}::${channel}::${facts.outstanding}::${facts.daysLate}::${facts.interestRight ? 1 : 0}::${facts.taxLever ? 1 : 0}`;
    return createHash('sha256').update(raw).digest('hex');
  }

  get(key: string, nowMs = Date.now()): DraftResponsePayload | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= nowMs) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value;
  }

  set(key: string, value: DraftResponsePayload, nowMs = Date.now()): void {
    if (this.store.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, { value, expiresAt: nowMs + CACHE_TTL_MS });
  }

  clear(): void {
    this.store.clear();
  }
}

const LANGUAGE_LABELS: Record<DraftLanguage, string> = {
  en: 'English',
  hi: 'Hindi (Devanagari script)',
  mr: 'Marathi (Devanagari script)',
};

const STAGE_TONE_GUIDE: Record<ReminderStage, string> = {
  0: 'Stage 0: Friendly, warm heads-up before the due date.',
  1: 'Stage 1: Polite, courteous follow-up for a slight delay.',
  2: 'Stage 2: Firm, respectful reminder asking for a confirmed payment date.',
  3: 'Stage 3: Urgent yet relationship-preserving reminder focused on timely closure.',
  4: 'Stage 4: Formal, calm pre-escalation final reminder requesting resolution within 7 days.',
};

function buildGeminiPrompt(
  stage: ReminderStage,
  language: DraftLanguage,
  channel: DraftChannel,
  facts: DraftFacts,
): string {
  // Redact real customer name before sending to external AI (restored locally below)
  const allowedLines = [
    `Buyer token (keep exact token "${BUYER_PLACEHOLDER}" in greeting): ${BUYER_PLACEHOLDER}`,
    `Invoices: ${facts.invoiceNos.join(', ')}`,
    `Outstanding: ${formatINR(facts.outstanding, facts.outstanding % 1 === 0 ? 0 : 2)}`,
    `Due date: ${formatHumanDate(facts.dueDate)} (${facts.dueDate})`,
    `Days late: ${facts.daysLate}`,
  ];

  if (facts.interestRight && stage >= 2 && facts.interest > 0) {
    allowedLines.push(
      `Estimated MSMED interest: ${formatINR(facts.interest, facts.interest % 1 === 0 ? 0 : 2)}`,
    );
  }
  if (facts.taxLever && stage >= 3 && facts.taxAtRisk > 0) {
    allowedLines.push(
      `Estimated Section 43B(h) buyer tax deduction impact before 31 March: ${formatINR(facts.taxAtRisk, facts.taxAtRisk % 1 === 0 ? 0 : 2)}`,
    );
  }

  const legalRule = !facts.interestRight
    ? 'Do NOT mention MSMED Act, statutory interest, or legal rights.'
    : !facts.taxLever
      ? 'You may mention estimated MSMED interest gently; do NOT mention Section 43B(h).'
      : 'Frame statutory interest and Section 43B(h) strictly as polite estimates, never threats.';

  return [
    `Draft a respectful Indian B2B payment reminder for ${channel === 'whatsapp' ? 'WhatsApp' : 'Email (include short Subject line)'} in ${LANGUAGE_LABELS[language]}.`,
    `Tone: ${STAGE_TONE_GUIDE[stage]}`,
    'Rules: Under 110 words. Use ONLY the supplied numbers below. Do not invent dates, amounts, phone numbers, or URLs. Do not include HTML or markdown formatting. Sign off as "Accounts Team" (no personal name).',
    legalRule,
    'Facts:',
    ...allowedLines,
  ].join('\n');
}

interface GeminiRestResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
      }>;
    };
  }>;
}

/**
 * Calls Gemini REST API via native `fetch` only (no AI SDK), with a 10-second timeout.
 * Returns null on missing key, network failure, non-OK HTTP status, or timeout.
 */
export async function callGeminiNativeFetch(
  prompt: string,
  apiKey: string,
): Promise<string | null> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
  const maxAttempts = 2;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
          'User-Agent': 'aistudio-build',
        },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [{ text: prompt }],
            },
          ],
          generationConfig: {
            maxOutputTokens: 320,
            temperature: 0.4,
          },
        }),
        signal: controller.signal,
      });

      if (response.ok) {
        const data = (await response.json()) as GeminiRestResponse;
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
        return typeof text === 'string' ? text.trim() : null;
      }

      const isTransient = response.status >= 500 && response.status < 600;
      if (!isTransient || attempt === maxAttempts) {
        return null;
      }
    } catch {
      if (attempt === maxAttempts) {
        return null;
      }
    } finally {
      clearTimeout(timeout);
    }

    await new Promise((resolve) => setTimeout(resolve, 400));
  }

  return null;
}

export const defaultRateLimiter = new InMemoryRateLimiter();
export const defaultDraftCache = new DraftCache();

export async function processDraftRequest(
  rawBody: unknown,
  options: {
    apiKey?: string;
    cache?: DraftCache;
    skipCache?: boolean;
    clientScope?: string;
  } = {},
): Promise<
  | { ok: true; status: 200; payload: DraftResponsePayload }
  | { ok: false; status: 400; error: string }
> {
  const parsed = draftRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return {
      ok: false,
      status: 400,
      error: firstIssue
        ? `Invalid request (${firstIssue.path.join('.') || 'body'}): ${firstIssue.message}`
        : 'Invalid request payload.',
    };
  }

  const { stage, language, channel, facts: rawFacts } = parsed.data;

  const cleanBuyer = sanitizeBuyerName(rawFacts.buyerName);
  const cleanInvoices = rawFacts.invoiceNos.map(sanitizeInvoiceNo).filter(Boolean);

  if (!cleanBuyer || cleanInvoices.length === 0) {
    return {
      ok: false,
      status: 400,
      error: 'Buyer name and at least one valid invoice number are required after sanitization.',
    };
  }

  // Strictly gate financial facts by eligibility flags
  const sanitizedFacts: DraftFacts = {
    buyerName: cleanBuyer,
    invoiceNos: cleanInvoices,
    outstanding: rawFacts.outstanding,
    daysLate: rawFacts.daysLate,
    dueDate: rawFacts.dueDate,
    interest: rawFacts.interestRight ? rawFacts.interest : 0,
    taxAtRisk: rawFacts.taxLever ? rawFacts.taxAtRisk : 0,
    interestRight: rawFacts.interestRight,
    taxLever: rawFacts.taxLever,
  };

  const cache = options.cache ?? defaultDraftCache;
  const cacheKey = cache.makeKey(
    cleanInvoices,
    stage,
    language,
    channel,
    sanitizedFacts,
    options.clientScope ?? 'local',
  );

  if (!options.skipCache) {
    const cached = cache.get(cacheKey);
    if (cached) {
      return { ok: true, status: 200, payload: cached };
    }
  }

  const fallbackMessage = renderLocalTemplate(stage, language, channel, sanitizedFacts);
  const apiKey = (options.apiKey ?? '').trim();

  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    const result: DraftResponsePayload = { message: fallbackMessage, source: 'template' };
    cache.set(cacheKey, result);
    return { ok: true, status: 200, payload: result };
  }

  const prompt = buildGeminiPrompt(stage, language, channel, sanitizedFacts);
  const aiTextRaw = await callGeminiNativeFetch(prompt, apiKey);

  if (aiTextRaw) {
    // Restore the sanitized real buyer name locally (never sent to external AI)
    const aiText = aiTextRaw.split(BUYER_PLACEHOLDER).join(sanitizedFacts.buyerName);
    const validation = validateAiDraftOutput(aiText, sanitizedFacts);
    if (validation.valid) {
      const result: DraftResponsePayload = { message: aiText, source: 'ai' };
      cache.set(cacheKey, result);
      return { ok: true, status: 200, payload: result };
    }
  }

  const fallbackResult: DraftResponsePayload = { message: fallbackMessage, source: 'template' };
  cache.set(cacheKey, fallbackResult);
  return { ok: true, status: 200, payload: fallbackResult };
}
