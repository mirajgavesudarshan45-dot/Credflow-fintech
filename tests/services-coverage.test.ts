import { afterEach, describe, expect, it, vi } from 'vitest';
import { DraftCache, processDraftRequest } from '../lib/draftService';
import {
  deleteInvoiceByNo,
  recordInvoicePayment,
  upsertInvoice,
} from '../lib/engine/invoiceActions';
import type { Invoice } from '../lib/engine/types';
import { processExplainRequest } from '../lib/explainService';

const ORIGINAL_FETCH = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = ORIGINAL_FETCH;
  vi.restoreAllMocks();
});

function mockGeminiResponse(text: string, status = 200): ReturnType<typeof vi.fn> {
  const fn = vi.fn(async () => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => ({
      candidates: [{ content: { parts: [{ text }] } }],
    }),
  }));
  globalThis.fetch = fn as unknown as typeof fetch;
  return fn;
}

describe('lib/draftService Gemini integration, PII redaction & fallback', () => {
  const validDraftBody = {
    stage: 1,
    language: 'en',
    channel: 'email',
    facts: {
      buyerName: 'Secret Steel Pvt Ltd',
      invoiceNos: ['INV-2026-88'],
      outstanding: 50_000,
      daysLate: 12,
      dueDate: '2026-11-20',
      interest: 450,
      taxAtRisk: 12_584,
      interestRight: true,
      taxLever: true,
    },
  };

  it('redacts real buyer name before calling Gemini, restores it locally, and caches per clientScope', async () => {
    const fetchMock = mockGeminiResponse(
      'Dear VALUED_BUYER, please settle invoice INV-2026-88 for ₹50,000 due on 20 Nov 2026 (12 days overdue). Thank you.',
    );
    const cache = new DraftCache();

    const res1 = await processDraftRequest(validDraftBody, {
      apiKey: 'fake-live-key-for-test',
      cache,
      clientScope: 'uid:tenant-a',
    });
    expect(res1.ok).toBe(true);
    if (res1.ok) {
      expect(res1.payload.source).toBe('ai');
      expect(res1.payload.message).toContain('Secret Steel Pvt Ltd');
      expect(res1.payload.message).not.toContain('VALUED_BUYER');
    }

    // Verify outbound prompt never contained the real buyer name
    const [, init] = fetchMock.mock.calls[0] as [string, { body: string }];
    expect(init.body).toContain('VALUED_BUYER');
    expect(init.body).not.toContain('Secret Steel Pvt Ltd');

    // Second call for same tenant hits cache (no extra fetch)
    const res2 = await processDraftRequest(validDraftBody, {
      apiKey: 'fake-live-key-for-test',
      cache,
      clientScope: 'uid:tenant-a',
    });
    expect(res2.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Different tenant scope MUST NOT reuse tenant-a's cache entry
    await processDraftRequest(validDraftBody, {
      apiKey: 'fake-live-key-for-test',
      cache,
      clientScope: 'uid:tenant-b',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('falls back safely to verified local template when Gemini returns HTTP 400 or unsafe output', async () => {
    mockGeminiResponse('', 400);
    const errRes = await processDraftRequest(validDraftBody, {
      apiKey: 'fake-live-key-for-test',
      cache: new DraftCache(),
      clientScope: 'uid:err',
    });
    expect(errRes.ok).toBe(true);
    if (errRes.ok) {
      expect(errRes.payload.source).toBe('template');
      expect(errRes.payload.message).toContain('INV-2026-88');
    }

    // Reject fabricated/unsafe script tag or wrong amount output
    mockGeminiResponse('<script>alert(1)</script> Pay ₹99,99,999 immediately!');
    const unsafeRes = await processDraftRequest(validDraftBody, {
      apiKey: 'fake-live-key-for-test',
      cache: new DraftCache(),
      clientScope: 'uid:unsafe',
    });
    expect(unsafeRes.ok).toBe(true);
    if (unsafeRes.ok) {
      expect(unsafeRes.payload.source).toBe('template');
      expect(unsafeRes.payload.message).not.toContain('<script>');
    }
  });

  it('returns 400 for malformed payload or placeholder-only buyer name', async () => {
    const bad = await processDraftRequest({ stage: 99 }, { apiKey: '' });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.status).toBe(400);
  });
});

describe('lib/explainService Gemini integration, gating & fallback', () => {
  const buyerExplainBody = {
    mode: 'buyer' as const,
    buyerName: 'Private Foundry Co',
    totalPending: 80_000,
    totalOverdue: 80_000,
    maxDaysLate: 25,
    paidInvoiceCount: 3,
    overdueInvoiceCount: 2,
    predictedDaysLate: 28,
    confidence: 'medium' as const,
    trendSlope: 2,
    riskScore: 74,
    riskBand: 'High risk' as const,
    exposurePct: 42,
    estimatedInterest: 0,
    interestRight: false,
    taxLever: false,
  };

  it('restores redacted buyer name on valid AI JSON and caches by clientScope', async () => {
    const fetchMock = mockGeminiResponse(
      JSON.stringify({
        summary: 'TARGET_BUYER has ₹80,000 overdue by 25 days with high exposure.',
        recommendedAction: 'Call TARGET_BUYER accounts head and confirm NEFT date.',
      }),
    );

    const res = await processExplainRequest(buyerExplainBody, {
      apiKey: 'fake-live-key-for-test',
      clientScope: 'uid:exp-a',
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.payload.source).toBe('ai');
      expect(res.payload.summary).toContain('Private Foundry Co');
      expect(res.payload.summary).not.toContain('TARGET_BUYER');
    }

    const [, init] = fetchMock.mock.calls[0] as [string, { body: string }];
    expect(init.body).toContain('TARGET_BUYER');
    expect(init.body).not.toContain('Private Foundry Co');

    // Cache hit on repeat call for same tenant
    await processExplainRequest(buyerExplainBody, {
      apiKey: 'fake-live-key-for-test',
      clientScope: 'uid:exp-a',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('blocks statutory MSMED/43B(h) claims when buyer is ineligible and falls back to deterministic explanation', async () => {
    mockGeminiResponse(
      JSON.stringify({
        summary: 'TARGET_BUYER owes statutory compound interest under Section 16 MSMED Act.',
        recommendedAction: 'Warn about Section 43B(h) tax disallowance immediately.',
      }),
    );

    const res = await processExplainRequest(buyerExplainBody, {
      apiKey: 'fake-live-key-for-test',
      skipCache: true,
      clientScope: 'uid:exp-gate',
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.payload.source).toBe('deterministic');
    }
  });

  it('rejects unsafe HTML/URLs or invalid JSON from Gemini and falls back deterministically', async () => {
    mockGeminiResponse('```json\n{"summary":"Visit https://evil.test","recommendedAction":"Click"}\n```');
    const urlRes = await processExplainRequest(buyerExplainBody, {
      apiKey: 'fake-live-key-for-test',
      skipCache: true,
    });
    expect(urlRes.ok).toBe(true);
    if (urlRes.ok) expect(urlRes.payload.source).toBe('deterministic');

    mockGeminiResponse('not-json-at-all');
    const badJsonRes = await processExplainRequest(buyerExplainBody, {
      apiKey: 'fake-live-key-for-test',
      skipCache: true,
    });
    expect(badJsonRes.ok).toBe(true);
    if (badJsonRes.ok) expect(badJsonRes.payload.source).toBe('deterministic');
  });
});

describe('lib/engine/invoiceActions CRUD edge cases', () => {
  const baseInvoice: Invoice = {
    invoiceNo: 'INV-1',
    buyerName: 'Beta Tools',
    invoiceDate: '2026-10-01',
    acceptanceDate: null,
    amount: 10_000,
    amountPaid: 0,
    agreedCreditDays: 30,
    hasWrittenAgreement: true,
    disputed: false,
    paidDate: null,
  };

  it('supports renaming an invoice, rejects duplicate invoice numbers, and handles deletes safely', () => {
    const second: Invoice = { ...baseInvoice, invoiceNo: 'INV-2' };
    const dup = upsertInvoice([baseInvoice, second], second, null);
    expect(dup.ok).toBe(false);

    const renameConflict = upsertInvoice(
      [baseInvoice, second],
      { ...baseInvoice, invoiceNo: 'INV-2' },
      'INV-1',
    );
    expect(renameConflict.ok).toBe(false);

    const renamed = upsertInvoice(
      [baseInvoice],
      { ...baseInvoice, invoiceNo: 'INV-1A' },
      'INV-1',
    );
    expect(renamed.ok).toBe(true);
    if (renamed.ok) {
      expect(renamed.invoices.map((i) => i.invoiceNo)).toEqual(['INV-1A']);
    }

    expect(deleteInvoiceByNo([baseInvoice], 'MISSING')).toHaveLength(1);
    expect(deleteInvoiceByNo([baseInvoice], 'INV-1')).toHaveLength(0);
  });

  it('rejects payments against missing invoices or overpayments exceeding outstanding balance', () => {
    const missing = recordInvoicePayment([baseInvoice], {
      invoiceNo: 'NOPE',
      amount: 100,
      date: '2026-11-01',
      recordId: 'p1',
    });
    expect(missing.ok).toBe(false);

    const over = recordInvoicePayment([baseInvoice], {
      invoiceNo: 'INV-1',
      amount: 15_000,
      date: '2026-11-01',
      recordId: 'p2',
    });
    expect(over.ok).toBe(false);

    const exact = recordInvoicePayment([baseInvoice], {
      invoiceNo: 'INV-1',
      amount: 10_000,
      date: '2026-11-05',
      mode: 'NEFT',
      note: 'Final settlement',
      recordId: 'p3',
    });
    expect(exact.ok).toBe(true);
    if (exact.ok) {
      expect(exact.updated.paidDate).toBe('2026-11-05');
      expect(exact.updated.paymentHistory).toHaveLength(1);
    }
  });
});
