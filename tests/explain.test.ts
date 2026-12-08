import { describe, expect, it } from 'vitest';
import { clearExplainCache, processExplainRequest } from '@/lib/explainService';

describe('/api/explain service (validation & deterministic fallback)', () => {
  it('rejects malformed payloads and unknown extra fields', async () => {
    const res = await processExplainRequest({
      mode: 'buyer',
      buyerName: 'Test Buyer',
      extraField: 'should-fail',
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe(400);
    }
  });

  it('returns preliminary low-confidence explanation when buyer has zero paid history', async () => {
    clearExplainCache();
    const res = await processExplainRequest(
      {
        mode: 'buyer',
        buyerName: 'New Customer Pvt Ltd',
        totalPending: 1_50_000,
        totalOverdue: 0,
        maxDaysLate: 0,
        paidInvoiceCount: 0,
        overdueInvoiceCount: 0,
        predictedDaysLate: 0,
        confidence: 'low',
        trendSlope: 0,
        riskScore: 15,
        riskBand: 'Reliable',
        exposurePct: 12,
        estimatedInterest: 0,
        interestRight: true,
        taxLever: true,
      },
      { apiKey: '' },
    );

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.payload.source).toBe('deterministic');
    expect(res.payload.summary.toLowerCase()).toContain('no past paid invoices');
    expect(res.payload.summary.toLowerCase()).toContain('preliminary');
  });

  it('returns deterministic portfolio cash-flow explanation highlighting shortfall without API key', async () => {
    clearExplainCache();
    const res = await processExplainRequest(
      {
        mode: 'portfolio',
        totalPending: 34_00_000,
        totalOverdue: 21_00_000,
        totalPaid: 18_00_000,
        overdueBuyerCount: 5,
        unpaidInvoiceCount: 11,
        openingCash: 4_20_000,
        expectedInflows90d: 32_00_000,
        fixedOutflows90d: 26_00_000,
        lowestBalance90d: -1_85_000,
        hasShortfall: true,
        shortfallAmount: 1_85_000,
        shortfallDate: '2026-12-20',
        topBuyerName: 'Apex Auto Components',
        avgCollectionDays: 52,
        healthScore: 61,
      },
      { apiKey: 'MY_GEMINI_API_KEY' },
    );

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.payload.source).toBe('deterministic');
    expect(res.payload.recommendedAction).toContain('Apex Auto Components');
    expect(res.payload.caveat.toLowerCase()).toContain('actual ledger figures');
  });

  it('omits statutory interest recommendation when buyer supplier is ineligible', async () => {
    clearExplainCache();
    const res = await processExplainRequest(
      {
        mode: 'buyer',
        buyerName: 'Slow Trader Ltd',
        totalPending: 5_00_000,
        totalOverdue: 5_00_000,
        maxDaysLate: 48,
        paidInvoiceCount: 4,
        overdueInvoiceCount: 2,
        predictedDaysLate: 35,
        confidence: 'medium',
        trendSlope: 3,
        riskScore: 78,
        riskBand: 'High risk',
        exposurePct: 20,
        estimatedInterest: 0,
        interestRight: false,
        taxLever: false,
      },
      { apiKey: '' },
    );

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.payload.recommendedAction.toLowerCase()).not.toContain('statutory interest');
    expect(res.payload.recommendedAction).toContain('48-day delay');
  });
});
