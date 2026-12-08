import { z } from 'zod';
import { diffDays, isValidIsoDate } from './engine/dateUtils.ts';
import type { DraftFacts } from './templates.ts';

// -----------------------------------------------------------------------------
// String Sanitization (used on server & client before AI drafting / storage)
// -----------------------------------------------------------------------------

const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F-\u009F]/g;
const URL_RE = /\b(?:https?:\/\/|www\.|[a-z0-9-]+\.(?:com|in|org|net|io|co|gov)\b[^\s]*)/gi;
const INJECTION_PHRASES_RE =
  /\b(ignore\s+(all\s+)?(previous|prior|above)\s+instructions?|system\s+prompt|disregard\s+rules|you\s+are\s+now|act\s+as|override\s+instructions?|jailbreak|developer\s+mode)\b/gi;

export function sanitizePlainText(input: string, maxLength = 120): string {
  return input
    .replace(CONTROL_CHARS_RE, ' ')
    .replace(URL_RE, '')
    .replace(INJECTION_PHRASES_RE, '')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

export function sanitizeBuyerName(name: string): string {
  return sanitizePlainText(name, 60);
}

export function sanitizeInvoiceNo(invNo: string): string {
  return invNo
    .replace(CONTROL_CHARS_RE, '')
    .replace(/[^A-Za-z0-9\-_/. ]/g, '')
    .trim()
    .slice(0, 40);
}

// -----------------------------------------------------------------------------
// Domain Zod Schemas
// -----------------------------------------------------------------------------

const isoDateSchema = z
  .string()
  .trim()
  .refine((val) => isValidIsoDate(val), { message: 'Must be a valid YYYY-MM-DD date' });

export const fixedPaymentSchema = z
  .object({
    id: z.string().min(1).max(60),
    label: z.string().trim().min(1, 'Label is required').max(60, 'Max 60 characters'),
    amount: z.number().finite().positive('Amount must be greater than 0').max(1_00_00_00_000),
    dayOfMonth: z.number().int().min(1, 'Day must be 1–31').max(31, 'Day must be 1–31'),
  })
  .strict();

export const businessSettingsSchema = z
  .object({
    businessName: z.string().trim().max(100, 'Max 100 characters'),
    udyamRegistered: z.boolean(),
    enterpriseType: z.enum(['micro', 'small', 'medium']),
    businessActivity: z.enum(['manufacturing', 'services', 'trading']),
    bankRate: z
      .number()
      .finite()
      .min(0.1, 'Bank rate must be positive')
      .max(30, 'Bank rate seems too high'),
    buyerTaxRate: z
      .number()
      .finite()
      .min(0, 'Tax rate cannot be negative')
      .max(60, 'Tax rate cannot exceed 60%'),
    openingCash: z
      .number()
      .finite()
      .min(-1_00_00_00_000)
      .max(10_00_00_00_000),
    fixedPayments: z.array(fixedPaymentSchema).max(25),
  })
  .strict();

export const paymentRecordSchema = z
  .object({
    id: z.string().trim().min(1).max(80),
    date: isoDateSchema,
    amount: z.number().finite().positive().max(10_00_00_00_000),
    mode: z.enum(['NEFT', 'RTGS', 'UPI', 'Cheque', 'Cash', 'Other']).optional(),
    note: z.string().trim().max(120).optional(),
  })
  .strict();

export const invoiceSchema = z
  .object({
    invoiceNo: z.string().trim().min(1).max(40),
    buyerName: z.string().trim().min(1).max(60),
    invoiceDate: isoDateSchema,
    acceptanceDate: isoDateSchema.nullable(),
    amount: z.number().finite().positive().max(10_00_00_00_000),
    amountPaid: z.number().finite().min(0).max(10_00_00_00_000),
    agreedCreditDays: z.number().int().min(1).max(365).nullable(),
    hasWrittenAgreement: z.boolean(),
    disputed: z.boolean(),
    paidDate: isoDateSchema.nullable(),
    paymentHistory: z.array(paymentRecordSchema).max(200).optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.amountPaid > val.amount) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['amountPaid'],
        message: 'Amount paid cannot exceed invoice amount',
      });
    }
    if (val.acceptanceDate && diffDays(val.invoiceDate, val.acceptanceDate) < 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['acceptanceDate'],
        message: 'Acceptance date cannot precede invoice date',
      });
    }
    if (val.paidDate && diffDays(val.invoiceDate, val.paidDate) < 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['paidDate'],
        message: 'Paid date cannot precede invoice date',
      });
    }
  });

export const invoiceArraySchema = z.array(invoiceSchema).max(5000);

// -----------------------------------------------------------------------------
// /api/draft Strict Request Schema (rejects unknown fields)
// -----------------------------------------------------------------------------

export const draftRequestSchema = z
  .object({
    stage: z.union([
      z.literal(0),
      z.literal(1),
      z.literal(2),
      z.literal(3),
      z.literal(4),
    ]),
    language: z.enum(['en', 'hi', 'mr']),
    channel: z.enum(['email', 'whatsapp']),
    facts: z
      .object({
        buyerName: z.string().trim().min(1).max(120),
        invoiceNos: z.array(z.string().trim().min(1).max(40)).min(1).max(20),
        outstanding: z.number().finite().min(0).max(10_00_00_00_000),
        daysLate: z.number().int().min(0).max(3650),
        dueDate: isoDateSchema,
        interest: z.number().finite().min(0).max(10_00_00_00_000),
        taxAtRisk: z.number().finite().min(0).max(10_00_00_00_000),
        interestRight: z.boolean(),
        taxLever: z.boolean(),
      })
      .strict(),
  })
  .strict();

export type ValidatedDraftRequest = z.infer<typeof draftRequestSchema>;

// -----------------------------------------------------------------------------
// /api/explain Strict Request Schema (buyer risk & portfolio cash-flow insights)
// -----------------------------------------------------------------------------

export const explainRequestSchema = z.discriminatedUnion('mode', [
  z
    .object({
      mode: z.literal('buyer'),
      buyerName: z.string().trim().min(1).max(120),
      totalPending: z.number().finite().min(0).max(10_00_00_00_000),
      totalOverdue: z.number().finite().min(0).max(10_00_00_00_000),
      maxDaysLate: z.number().int().min(0).max(3650),
      paidInvoiceCount: z.number().int().min(0).max(5000),
      overdueInvoiceCount: z.number().int().min(0).max(5000),
      predictedDaysLate: z.number().int().min(0).max(3650),
      confidence: z.enum(['low', 'medium', 'high']),
      trendSlope: z.number().finite().min(-365).max(365),
      riskScore: z.number().finite().min(0).max(100),
      riskBand: z.enum(['Reliable', 'Watch', 'High risk']),
      exposurePct: z.number().finite().min(0).max(100),
      estimatedInterest: z.number().finite().min(0).max(10_00_00_00_000),
      interestRight: z.boolean(),
      taxLever: z.boolean(),
    })
    .strict(),
  z
    .object({
      mode: z.literal('portfolio'),
      totalPending: z.number().finite().min(0).max(10_00_00_00_000),
      totalOverdue: z.number().finite().min(0).max(10_00_00_00_000),
      totalPaid: z.number().finite().min(0).max(10_00_00_00_000),
      overdueBuyerCount: z.number().int().min(0).max(5000),
      unpaidInvoiceCount: z.number().int().min(0).max(5000),
      openingCash: z.number().finite().min(-1_00_00_00_000).max(10_00_00_00_000),
      expectedInflows90d: z.number().finite().min(0).max(10_00_00_00_000),
      fixedOutflows90d: z.number().finite().min(0).max(10_00_00_00_000),
      lowestBalance90d: z.number().finite().min(-10_00_00_00_000).max(10_00_00_00_000),
      hasShortfall: z.boolean(),
      shortfallAmount: z.number().finite().min(0).max(10_00_00_00_000),
      shortfallDate: isoDateSchema.nullable(),
      topBuyerName: z.string().trim().max(120).nullable(),
      avgCollectionDays: z.number().finite().min(0).max(3650).nullable(),
      healthScore: z.number().finite().min(0).max(100),
    })
    .strict(),
]);

export type ValidatedExplainRequest = z.infer<typeof explainRequestSchema>;

// -----------------------------------------------------------------------------
// AI Output Validation (reject hallucinated numbers, unsafe content, >150 words)
// -----------------------------------------------------------------------------

const UNSAFE_OUTPUT_RE = /(<script|<\/?[a-z][^>]*>|https?:\/\/|www\.|javascript:)/i;
const STATUTORY_LEGAL_RE = /\b(msmed|section\s*16|samadhaan|facilitation\s*council|statutory\s*interest|compound\s*interest)\b/i;
const SECTION_43BH_RE = /\b43\s*b\s*\(?h\)?/i;

function extractAllowedNumbers(facts: DraftFacts): Set<string> {
  const allowed = new Set<string>();

  const addNum = (n: number) => {
    const abs = Math.abs(n);
    allowed.add(String(Math.round(abs)));
    allowed.add(String(Math.floor(abs)));
    allowed.add(String(Math.ceil(abs)));
    allowed.add(abs.toFixed(2));
    allowed.add(abs.toFixed(1));
    allowed.add(String(Number(abs.toFixed(2))));
    // Also allow Lakh representation if >= 1,00,000
    if (abs >= 1_00_000) {
      const lakh = abs / 1_00_000;
      allowed.add(lakh.toFixed(2));
      allowed.add(lakh.toFixed(1));
      allowed.add(String(Number(lakh.toFixed(2))));
    }
  };

  addNum(facts.outstanding);
  addNum(facts.daysLate);
  if (facts.interestRight) addNum(facts.interest);
  if (facts.taxLever) addNum(facts.taxAtRisk);

  // Date components from dueDate (YYYY-MM-DD)
  const [y, m, d] = facts.dueDate.split('-');
  allowed.add(y);
  allowed.add(String(Number(y)));
  allowed.add(m);
  allowed.add(String(Number(m)));
  allowed.add(d);
  allowed.add(String(Number(d)));

  // Numbers appearing inside invoice numbers (e.g. CF-2026-201 -> 2026, 201)
  for (const inv of facts.invoiceNos) {
    const matches = inv.match(/\d+/g);
    if (matches) {
      for (const tok of matches) {
        allowed.add(tok);
        allowed.add(String(Number(tok)));
      }
    }
  }

  // Harmless statutory/calendar reference numbers when contextually permitted
  if (facts.taxLever) {
    allowed.add('31'); // 31 March
    allowed.add('43'); // Section 43B(h)
  }
  if (facts.interestRight) {
    allowed.add('15');
    allowed.add('16');
    allowed.add('45');
  }
  // Standard polite response window numbers (e.g. "2 working days", "7 days")
  allowed.add('2');
  allowed.add('3');
  allowed.add('7');

  return allowed;
}

export interface AiValidationResult {
  valid: boolean;
  reason?: string;
}

export function validateAiDraftOutput(
  text: string,
  facts: DraftFacts,
): AiValidationResult {
  const trimmed = text.trim();
  if (!trimmed) {
    return { valid: false, reason: 'Empty output' };
  }

  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length > 150) {
    return { valid: false, reason: `Too long (${words.length} words > 150)` };
  }

  if (UNSAFE_OUTPUT_RE.test(trimmed)) {
    return { valid: false, reason: 'Contains disallowed HTML or URL' };
  }

  if (!facts.interestRight && STATUTORY_LEGAL_RE.test(trimmed)) {
    return { valid: false, reason: 'Mentions statutory interest when ineligible' };
  }

  if (!facts.taxLever && SECTION_43BH_RE.test(trimmed)) {
    return { valid: false, reason: 'Mentions Section 43B(h) when ineligible' };
  }

  const allowed = extractAllowedNumbers(facts);

  // Match numbers with optional Indian/Western comma grouping and decimal part
  const numericMatches = trimmed.match(/\d[\d,]*(?:\.\d+)?/g) ?? [];
  for (const rawToken of numericMatches) {
    const normalized = rawToken.replace(/,/g, '');
    const numericVal = Number(normalized);
    if (!Number.isFinite(numericVal)) continue;

    const candidates = [
      normalized,
      String(numericVal),
      numericVal.toFixed(2),
      numericVal.toFixed(1),
    ];

    const isAllowed = candidates.some((c) => allowed.has(c));
    if (!isAllowed) {
      return { valid: false, reason: `Unverified number "${rawToken}" in output` };
    }
  }

  return { valid: true };
}
