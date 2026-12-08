import { createHash } from 'node:crypto';
import { callGeminiNativeFetch } from './draftService.ts';
import { formatCompactINR, formatHumanDate, formatINR } from './engine/dateUtils.ts';
import {
  explainRequestSchema,
  sanitizeBuyerName,
  type ValidatedExplainRequest,
} from './validation.ts';

const MAX_EXPLAIN_CACHE = 150;
const EXPLAIN_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const BUYER_PLACEHOLDER = 'TARGET_BUYER';
const UNSAFE_HTML_OR_URL_RE = /(<script|<\/?[a-z][^>]*>|https?:\/\/|www\.|javascript:)/i;
const STATUTORY_LEGAL_RE = /\b(msmed|section\s*16|samadhaan|statutory\s*interest|compound\s*interest)\b/i;
const SECTION_43BH_RE = /\b43\s*b\s*\(?h\)?/i;

export interface ExplainResponsePayload {
  summary: string;
  recommendedAction: string;
  followUpInterval: string;
  source: 'ai' | 'deterministic';
  caveat: string;
}

const explainCache = new Map<string, { value: ExplainResponsePayload; expiresAt: number }>();

export function clearExplainCache(): void {
  explainCache.clear();
}

function getBuyerFollowUpInterval(req: Extract<ValidatedExplainRequest, { mode: 'buyer' }>): string {
  if (req.totalPending <= 0) return 'No follow-up needed — balance cleared.';
  if (req.maxDaysLate > 30) return 'Every 3–4 days until payment date is confirmed (consider formal notice after 7 days of no response).';
  if (req.maxDaysLate > 14) return 'Every 5 days via email + WhatsApp confirmation.';
  if (req.maxDaysLate > 0) return 'Every 7 days with a polite reminder.';
  return 'Send a gentle heads-up 3 days before the due date.';
}

/**
 * Deterministic, transparent fallback explanation grounded strictly in engine outputs.
 * Never fabricates accuracy percentages or unsupported creditworthiness ratings.
 */
export function buildDeterministicExplanation(
  req: ValidatedExplainRequest,
): ExplainResponsePayload {
  if (req.mode === 'buyer') {
    const cleanBuyer = sanitizeBuyerName(req.buyerName) || 'this buyer';
    const historyNote =
      req.paidInvoiceCount === 0
        ? 'No past paid invoices exist yet, so this payment delay estimate is preliminary (low confidence).'
        : req.paidInvoiceCount < 3
          ? `Based on only ${req.paidInvoiceCount} past paid invoice${req.paidInvoiceCount === 1 ? '' : 's'} (low confidence), EWMA predicts ~${req.predictedDaysLate} days past due.`
          : `Based on ${req.paidInvoiceCount} historical paid invoices (${req.confidence} confidence), EWMA predicts ~${req.predictedDaysLate} days past due${
              Math.abs(req.trendSlope) >= 1
                ? req.trendSlope > 0
                  ? `, with delays lengthening by ~${Math.round(req.trendSlope)}d per invoice`
                  : `, improving by ~${Math.abs(Math.round(req.trendSlope))}d per invoice`
                : ''
            }.`;

    const summaryParts = [
      `${cleanBuyer} carries a ${req.riskBand.toLowerCase()} operational score (${Math.round(req.riskScore)}/100) with ${formatINR(req.totalPending)} pending (${formatINR(req.totalOverdue)} overdue across ${req.overdueInvoiceCount} invoice${req.overdueInvoiceCount === 1 ? '' : 's'}).`,
      historyNote,
    ];

    if (req.exposurePct > 30) {
      summaryParts.push(
        `Because ${cleanBuyer} represents ${Math.round(req.exposurePct)}% of your total pending receivables, relationship protection applies.`,
      );
    }

    let recommendedAction: string;
    if (req.totalPending <= 0) {
      recommendedAction = 'No action required. All invoices for this buyer are settled.';
    } else if (req.exposurePct > 30 && req.maxDaysLate > 15) {
      recommendedAction =
        'Call the buyer personally to confirm a payment schedule before sending formal notices, or explore TReDS invoice discounting to reduce concentration risk.';
    } else if (req.maxDaysLate > 30) {
      recommendedAction = req.interestRight
        ? `Send a calm formal reminder noting the ${req.maxDaysLate}-day delay${req.estimatedInterest > 0 ? ` and estimated statutory interest (${formatINR(req.estimatedInterest)})` : ''}. If unanswered for 7 days, review a formal Legal Demand Notice.`
        : `Send a firm formal reminder requesting a confirmed UTR/payment date for the ${req.maxDaysLate}-day delay. If unanswered for 7 days, review a formal Legal Demand Notice.`;
    } else if (req.maxDaysLate > 0) {
      recommendedAction =
        'Send a polite, specific follow-up asking for a confirmed remittance date and log the response date to track silence.';
    } else {
      recommendedAction =
        'Share a courteous pre-due reminder with invoice copies 3 days prior to keep payment on schedule.';
    }

    return {
      summary: summaryParts.join(' '),
      recommendedAction,
      followUpInterval: getBuyerFollowUpInterval(req),
      source: 'deterministic',
      caveat:
        'Numbers come directly from deterministic ledger calculations (not a formal credit rating or guaranteed probability).',
    };
  }

  // Portfolio mode
  const summaryParts = [
    `Your ledger shows ${formatCompactINR(req.totalPending)} pending (${formatCompactINR(req.totalOverdue)} overdue across ${req.overdueBuyerCount} buyer${req.overdueBuyerCount === 1 ? '' : 's'}) and ${formatCompactINR(req.totalPaid)} already collected.`,
    `Over the next 90 days, starting from ${formatCompactINR(req.openingCash)}, estimated inflows of ${formatCompactINR(req.expectedInflows90d)} against ${formatCompactINR(req.fixedOutflows90d)} in scheduled fixed outflows produce a projected lowest balance of ${formatINR(req.lowestBalance90d)}.`,
  ];

  if (req.avgCollectionDays !== null) {
    summaryParts.push(
      `Historical paid invoices took an average of ${Math.round(req.avgCollectionDays)} days to settle.`,
    );
  } else {
    summaryParts.push(
      'No paid invoices are recorded yet, so collection timing estimates are preliminary.',
    );
  }

  const recommendedAction = req.hasShortfall && req.shortfallDate
    ? `Prioritize collecting at least ${formatCompactINR(req.shortfallAmount)} before ${formatHumanDate(req.shortfallDate)}${req.topBuyerName ? `, starting with ${sanitizeBuyerName(req.topBuyerName)}` : ''}, to prevent a temporary cash shortfall.`
    : req.totalOverdue > 0 && req.topBuyerName
      ? `No shortfall is projected, but clearing overdue invoices starting with ${sanitizeBuyerName(req.topBuyerName)} will strengthen your working-capital buffer.`
      : 'Cash position looks stable for the next 90 days. Continue sending pre-due heads-ups 3 days before each invoice matures.';

  return {
    summary: summaryParts.join(' '),
    recommendedAction,
    followUpInterval: req.hasShortfall
      ? 'Review priority collection queue daily until the shortfall gap is closed.'
      : 'Review receivables and record incoming payments twice a week.',
    source: 'deterministic',
    caveat:
      'Actual ledger figures (pending, paid, opening cash) are separated from estimated 90-day collection dates derived from EWMA history.',
  };
}

function buildExplainPrompt(req: ValidatedExplainRequest): string {
  if (req.mode === 'buyer') {
    const legalRule = !req.interestRight
      ? 'Do NOT mention MSMED Act or statutory interest.'
      : !req.taxLever
        ? 'You may reference estimated MSMED interest neutrally; do NOT mention Section 43B(h).'
        : 'Keep any mention of statutory interest neutral and non-threatening.';

    return [
      'You are an Indian MSME finance analyst explaining deterministic receivables analytics in clear, plain English.',
      `STRICT RULES: Do NOT invent any new numbers, percentages, or accuracy claims. Do NOT make unsupported creditworthiness statements. Refer to the buyer strictly as "${BUYER_PLACEHOLDER}". No HTML, URLs, or markdown bullet symbols. Respond ONLY as valid JSON with exact keys: "summary" (2-3 sentences, max 65 words) and "recommendedAction" (1-2 sentences, max 40 words).`,
      legalRule,
      `Buyer token: ${BUYER_PLACEHOLDER}`,
      `Pending: ${formatINR(req.totalPending)}, Overdue: ${formatINR(req.totalOverdue)} (${req.overdueInvoiceCount} overdue invoices), Max days late: ${req.maxDaysLate}`,
      `Paid invoice history count: ${req.paidInvoiceCount}, EWMA predicted delay: ${req.predictedDaysLate} days, Confidence: ${req.confidence}, Trend slope: ${req.trendSlope} days/invoice`,
      `Operational risk score: ${Math.round(req.riskScore)}/100 (${req.riskBand}), Portfolio exposure: ${Math.round(req.exposurePct)}%`,
      req.interestRight && req.estimatedInterest > 0
        ? `Estimated statutory interest: ${formatINR(req.estimatedInterest)}`
        : 'Statutory interest: not applicable',
    ].join('\n');
  }

  return [
    'You are an Indian MSME finance analyst summarizing a deterministic 90-day cash-flow forecast in clear, plain English.',
    `STRICT RULES: Do NOT invent any new numbers, transactions, or accuracy claims. Clearly distinguish actual balances from estimated 90-day projections. If referencing the top priority buyer, use the exact token "${BUYER_PLACEHOLDER}". No HTML, URLs, or markdown. Respond ONLY as valid JSON with exact keys: "summary" (2-3 sentences, max 65 words) and "recommendedAction" (1-2 sentences, max 40 words).`,
    `Actuals — Pending: ${formatCompactINR(req.totalPending)}, Overdue: ${formatCompactINR(req.totalOverdue)} (${req.overdueBuyerCount} buyers), Collected/Paid: ${formatCompactINR(req.totalPaid)}, Opening cash: ${formatCompactINR(req.openingCash)}`,
    `Estimates (90d) — Expected inflows: ${formatCompactINR(req.expectedInflows90d)}, Scheduled fixed outflows: ${formatCompactINR(req.fixedOutflows90d)}, Projected lowest balance: ${formatINR(req.lowestBalance90d)}`,
    req.hasShortfall && req.shortfallDate
      ? `Projected shortfall: ${formatCompactINR(req.shortfallAmount)} on ${req.shortfallDate}`
      : 'Projected shortfall: None',
    `Top priority buyer token: ${req.topBuyerName ? BUYER_PLACEHOLDER : 'None'}`,
    `Average collection period: ${req.avgCollectionDays !== null ? `${Math.round(req.avgCollectionDays)} days` : 'Insufficient paid history'}`,
    `Internal health indicator: ${Math.round(req.healthScore)}/100`,
  ].join('\n');
}

function parseAiExplainJson(raw: string): { summary: string; recommendedAction: string } | null {
  const cleaned = raw
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    const parsed: unknown = JSON.parse(cleaned);
    if (!parsed || typeof parsed !== 'object') return null;
    const obj = parsed as Record<string, unknown>;
    if (typeof obj.summary !== 'string' || typeof obj.recommendedAction !== 'string') {
      return null;
    }
    const summary = obj.summary.trim();
    const recommendedAction = obj.recommendedAction.trim();
    if (!summary || !recommendedAction) return null;
    if (summary.length > 600 || recommendedAction.length > 400) return null;
    if (UNSAFE_HTML_OR_URL_RE.test(summary) || UNSAFE_HTML_OR_URL_RE.test(recommendedAction)) {
      return null;
    }
    return { summary, recommendedAction };
  } catch {
    return null;
  }
}

export async function processExplainRequest(
  rawBody: unknown,
  options: { apiKey?: string; skipCache?: boolean; clientScope?: string } = {},
): Promise<
  | { ok: true; status: 200; payload: ExplainResponsePayload }
  | { ok: false; status: 400; error: string }
> {
  const parsed = explainRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return {
      ok: false,
      status: 400,
      error: firstIssue
        ? `Invalid request (${firstIssue.path.join('.') || 'body'}): ${firstIssue.message}`
        : 'Invalid explain request payload.',
    };
  }

  const req = parsed.data;
  const nowMs = Date.now();
  const cacheKey = createHash('sha256')
    .update(`${options.clientScope ?? 'local'}::${JSON.stringify(req)}`)
    .digest('hex');

  if (!options.skipCache) {
    const cached = explainCache.get(cacheKey);
    if (cached && cached.expiresAt > nowMs) {
      return { ok: true, status: 200, payload: cached.value };
    }
    if (cached) explainCache.delete(cacheKey);
  }

  const fallback = buildDeterministicExplanation(req);
  const apiKey = (options.apiKey ?? '').trim();

  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return { ok: true, status: 200, payload: fallback };
  }

  const prompt = buildExplainPrompt(req);
  const aiText = await callGeminiNativeFetch(prompt, apiKey);
  if (aiText) {
    const json = parseAiExplainJson(aiText);
    if (json) {
      // Enforce statutory eligibility gating on buyer explanations
      const combined = `${json.summary} ${json.recommendedAction}`;
      const violatesInterest =
        req.mode === 'buyer' && !req.interestRight && STATUTORY_LEGAL_RE.test(combined);
      const violatesTax =
        req.mode === 'buyer' && !req.taxLever && SECTION_43BH_RE.test(combined);

      if (!violatesInterest && !violatesTax) {
        const realBuyer =
          req.mode === 'buyer'
            ? sanitizeBuyerName(req.buyerName) || 'this buyer'
            : req.topBuyerName
              ? sanitizeBuyerName(req.topBuyerName) || 'your top buyer'
              : 'your top buyer';

        const payload: ExplainResponsePayload = {
          ...fallback,
          summary: json.summary.split(BUYER_PLACEHOLDER).join(realBuyer),
          recommendedAction: json.recommendedAction.split(BUYER_PLACEHOLDER).join(realBuyer),
          source: 'ai',
        };
        if (explainCache.size >= MAX_EXPLAIN_CACHE) {
          const oldest = explainCache.keys().next().value;
          if (oldest !== undefined) explainCache.delete(oldest);
        }
        explainCache.set(cacheKey, { value: payload, expiresAt: nowMs + EXPLAIN_CACHE_TTL_MS });
        return { ok: true, status: 200, payload };
      }
    }
  }

  return { ok: true, status: 200, payload: fallback };
}
