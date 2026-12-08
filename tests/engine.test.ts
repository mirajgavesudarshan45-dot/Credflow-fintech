import { describe, expect, it } from 'vitest';
import {
  analyzeApplicableLaws,
  analyzePortfolio,
  buildNoticeReference,
  calculateAgeing,
  calculateBusinessHealth,
  calculateBuyerRisk,
  calculateCashFlowForecast,
  calculateDueDate,
  calculateForecastScenarios,
  calculateInterest,
  calculateTax43bh,
  deleteInvoiceByNo,
  evaluateEligibility,
  evaluateEscalationLadder,
  evaluateLegalNoticeEligibility,
  generateLegalNoticeText,
  getNextMarch31,
  predictPaymentDelay,
  recordInvoicePayment,
  runWhatIfSimulation,
  upsertInvoice,
  type Invoice,
} from '@/lib/engine';
import { buildSampleInvoices, SAMPLE_SETTINGS } from '@/lib/sampleData';

const TODAY = '2026-12-07';

function makeInvoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    invoiceNo: 'INV-1',
    buyerName: 'Acme Pvt Ltd',
    invoiceDate: '2026-10-01',
    acceptanceDate: null,
    amount: 5_00_000,
    amountPaid: 0,
    agreedCreditDays: 30,
    hasWrittenAgreement: true,
    disputed: false,
    paidDate: null,
    ...overrides,
  };
}

describe('dueDate module', () => {
  it('defaults to 15 days when no written agreement exists', () => {
    const inv = makeInvoice({
      invoiceDate: '2026-11-01',
      hasWrittenAgreement: false,
      agreedCreditDays: 45,
    });
    const res = calculateDueDate(inv, '2026-11-20');
    expect(res.effectiveCreditDays).toBe(15);
    expect(res.dueDate).toBe('2026-11-16');
    expect(res.cappedByLaw).toBe(false);
    expect(res.daysLate).toBe(4);
  });

  it('caps written credit period at 45 days and sets cappedByLaw = true', () => {
    const inv = makeInvoice({
      invoiceDate: '2026-10-01',
      acceptanceDate: '2026-10-05',
      hasWrittenAgreement: true,
      agreedCreditDays: 60,
    });
    const res = calculateDueDate(inv, '2026-11-29');
    expect(res.effectiveCreditDays).toBe(45);
    expect(res.cappedByLaw).toBe(true);
    expect(res.dueDate).toBe('2026-11-19');
    expect(res.daysLate).toBe(10);
  });

  it('handles leap year dates accurately', () => {
    const inv = makeInvoice({
      invoiceDate: '2024-02-15',
      hasWrittenAgreement: false,
      agreedCreditDays: null,
    });
    const res = calculateDueDate(inv, '2024-03-01');
    expect(res.dueDate).toBe('2024-03-01');
    expect(res.daysLate).toBe(0);
    expect(res.isOverdue).toBe(false);
  });

  it('never marks a fully paid invoice as overdue', () => {
    const inv = makeInvoice({
      invoiceDate: '2026-01-01',
      amount: 1_00_000,
      amountPaid: 1_00_000,
      paidDate: '2026-03-15',
    });
    const res = calculateDueDate(inv, TODAY);
    expect(res.isPaid).toBe(true);
    expect(res.isOverdue).toBe(false);
    expect(res.daysLate).toBe(0);
    expect(res.outstanding).toBe(0);
  });
});

describe('interest module (MSMED Act Section 16)', () => {
  it('matches specified compound monthly interest values for ₹5,00,000 at 6.25%', () => {
    expect(calculateInterest(5_00_000, 0, 6.25, true).interest).toBe(0);
    expect(Math.round(calculateInterest(5_00_000, 30, 6.25, true).interest)).toBe(7705);
    expect(Math.round(calculateInterest(5_00_000, 60, 6.25, true).interest)).toBe(15528);
    expect(Math.round(calculateInterest(5_00_000, 90, 6.25, true).interest)).toBe(23472);
    expect(Math.round(calculateInterest(5_00_000, 120, 6.25, true).interest)).toBe(31538);
  });

  it('returns 0 claimable interest when ineligible while retaining raw formulaEstimate', () => {
    const res = calculateInterest(5_00_000, 60, 6.25, false);
    expect(res.interest).toBe(0);
    expect(Math.round(res.formulaEstimate)).toBe(15528);
  });
});

describe('eligibility module', () => {
  it('denies both when not Udyam registered', () => {
    const r = evaluateEligibility({
      udyamRegistered: false,
      enterpriseType: 'micro',
      businessActivity: 'manufacturing',
    });
    expect(r.interestRight).toBe(false);
    expect(r.taxLever).toBe(false);
  });

  it('denies both for trading enterprises', () => {
    const r = evaluateEligibility({
      udyamRegistered: true,
      enterpriseType: 'small',
      businessActivity: 'trading',
    });
    expect(r.interestRight).toBe(false);
    expect(r.taxLever).toBe(false);
  });

  it('grants interestRight only for medium enterprise', () => {
    const r = evaluateEligibility({
      udyamRegistered: true,
      enterpriseType: 'medium',
      businessActivity: 'services',
    });
    expect(r.interestRight).toBe(true);
    expect(r.taxLever).toBe(false);
  });

  it('grants both for micro/small manufacturing and services', () => {
    const r = evaluateEligibility({
      udyamRegistered: true,
      enterpriseType: 'small',
      businessActivity: 'manufacturing',
    });
    expect(r.interestRight).toBe(true);
    expect(r.taxLever).toBe(true);
  });
});

describe('tax43bh module', () => {
  it('computes days remaining until next 31 March', () => {
    expect(getNextMarch31('2026-03-01')).toEqual({ date: '2026-03-31', daysRemaining: 30 });
    expect(getNextMarch31('2026-03-31')).toEqual({ date: '2026-03-31', daysRemaining: 0 });
    expect(getNextMarch31('2026-04-01')).toEqual({ date: '2027-03-31', daysRemaining: 364 });
  });

  it('calculates buyer tax deduction at risk only when taxLever is true', () => {
    const eligible = calculateTax43bh(4_00_000, 25.168, true, '2026-02-20');
    expect(eligible.taxAtRisk).toBe(1_00_672);
    expect(eligible.daysUntilMarch31).toBe(39);

    const ineligible = calculateTax43bh(4_00_000, 25.168, false, '2026-02-20');
    expect(ineligible.taxAtRisk).toBe(0);
  });
});

describe('predict module (EWMA alpha = 0.5)', () => {
  it('handles zero payment history gracefully', () => {
    const p = predictPaymentDelay([makeInvoice()]);
    expect(p.predictedDaysLate).toBe(0);
    expect(p.confidence).toBe('low');
    expect(p.paidInvoiceCount).toBe(0);
  });

  it('assigns confidence bands low (<3), medium (3-5), high (>=6) and clamps negative predictions to 0', () => {
    const makePaid = (idx: number, delay: number): Invoice => ({
      invoiceNo: `P-${idx}`,
      buyerName: 'Buyer A',
      invoiceDate: `2026-0${idx}-01`,
      acceptanceDate: `2026-0${idx}-01`,
      amount: 1_00_000,
      amountPaid: 1_00_000,
      agreedCreditDays: 10,
      hasWrittenAgreement: true,
      disputed: false,
      paidDate: `2026-0${idx}-${String(11 + delay).padStart(2, '0')}`,
    });

    const low = predictPaymentDelay([makePaid(1, 5), makePaid(2, 10)]);
    expect(low.confidence).toBe('low');

    const medImproving = predictPaymentDelay([
      makePaid(1, 12),
      makePaid(2, 6),
      makePaid(3, 0),
    ]);
    expect(medImproving.confidence).toBe('medium');
    expect(medImproving.predictedDaysLate).toBeGreaterThanOrEqual(0);

    const highSlowing = predictPaymentDelay([
      makePaid(1, 2),
      makePaid(2, 4),
      makePaid(3, 6),
      makePaid(4, 8),
      makePaid(5, 10),
      makePaid(6, 12),
    ]);
    expect(highSlowing.confidence).toBe('high');
    expect(highSlowing.trendSlope).toBe(2);
    expect(highSlowing.predictedDaysLate).toBeGreaterThan(highSlowing.ewmaDaysLate);
  });
});

describe('risk module', () => {
  it('scores reliable vs high-risk buyers cleanly and handles zero history', () => {
    const noHist = calculateBuyerRisk(
      [makeInvoice({ invoiceDate: '2026-12-01', amount: 1_00_000 })],
      10_00_000,
      TODAY,
    );
    expect(noHist.band).toBe('Reliable');
    expect(noHist.hasHistory).toBe(false);

    const highRisk = calculateBuyerRisk(
      [
        makeInvoice({
          invoiceNo: 'H-1',
          invoiceDate: '2026-06-01',
          amount: 8_00_000,
          amountPaid: 1_00_000,
          disputed: true,
        }),
      ],
      8_00_000,
      TODAY,
    );
    expect(highRisk.score).toBeGreaterThan(65);
    expect(highRisk.band).toBe('High risk');
  });
});

describe('ladder module & relationship guard', () => {
  it('caps Stage 4 to Stage 3 when buyer exposure > 30% and adds guard suggestions', () => {
    const res = evaluateEscalationLadder({
      daysLate: 75,
      daysUntilDue: -75,
      riskBand: 'High risk',
      exposureShare: 0.38,
      daysUntilMarch31: 120,
      eligibility: { interestRight: true, taxLever: true },
    });
    expect(res.rawStage).toBe(4);
    expect(res.stage).toBe(3);
    expect(res.cappedByRelationshipGuard).toBe(true);
    expect(res.guardSuggestions).toContain('Call personally.');
    expect(res.guardSuggestions).toContain('Consider TReDS invoice discounting.');
  });

  it('triggers Stage 3 within 45 days of 31 March when taxLever applies', () => {
    const res = evaluateEscalationLadder({
      daysLate: 5,
      daysUntilDue: -5,
      riskBand: 'Reliable',
      exposureShare: 0.1,
      daysUntilMarch31: 30,
      eligibility: { interestRight: true, taxLever: true },
    });
    expect(res.stage).toBe(3);
  });

  it('disables interest mention when interestRight is false', () => {
    const res = evaluateEscalationLadder({
      daysLate: 20,
      daysUntilDue: -20,
      riskBand: 'Watch',
      exposureShare: 0.1,
      daysUntilMarch31: 120,
      eligibility: { interestRight: false, taxLever: false },
    });
    expect(res.stage).toBe(2);
    expect(res.canMentionInterest).toBe(false);
    expect(res.canMentionTax43bh).toBe(false);
  });
});

describe('ageing, forecast, queue, whatif, and full portfolio analysis', () => {
  it('runs deterministic full analysis on sample dataset with shortfall and what-if relief', () => {
    const sample = buildSampleInvoices(TODAY);
    const analysis = analyzePortfolio(sample, SAMPLE_SETTINGS, TODAY);

    expect(analysis.buyers.length).toBe(9);
    expect(analysis.queue.length).toBe(5);
    expect(analysis.totals.totalPending).toBeGreaterThan(30_00_000);
    expect(analysis.forecast.days.length).toBe(90);
    expect(analysis.forecast.excludedDisputedAmount).toBe(1_65_000);
    expect(analysis.dailySummary.length).toBeGreaterThan(30);

    // Ageing buckets sum to totalPending
    const ageing = calculateAgeing(sample, TODAY);
    const bucketSum = ageing.buckets.reduce((s, b) => s + b.amount, 0);
    expect(Math.round(bucketSum)).toBe(Math.round(analysis.totals.totalPending));
    expect(ageing.averageDaysToReceivePayment).not.toBeNull();

    // What-if collecting largest overdue invoice improves cash before shortfall
    const predMap = Object.fromEntries(
      analysis.buyers.map((b) => [b.buyerName, b.prediction]),
    );
    const sim = runWhatIfSimulation(
      analysis.enrichedInvoices,
      predMap,
      SAMPLE_SETTINGS,
      analysis.forecast,
      TODAY,
      {
        collectInvoiceThisWeek: { invoiceNo: 'CF-2026-205', daysFromToday: 0 },
      },
      true,
    );
    expect(sim.simulatedLowestBalance).toBeGreaterThanOrEqual(sim.baselineLowestBalance);

    // Forecast never double-counts duplicate invoice numbers
    const dupForecast = calculateCashFlowForecast(
      [analysis.enrichedInvoices[0], ...analysis.enrichedInvoices],
      predMap,
      SAMPLE_SETTINGS.openingCash,
      SAMPLE_SETTINGS.fixedPayments,
      TODAY,
    );
    expect(dupForecast.totalExpectedCollections).toBe(
      analysis.forecast.totalExpectedCollections,
    );
  });
});

describe('business health indicator module', () => {
  it('handles empty and fully-paid ledgers cleanly', () => {
    const emptyAnalysis = analyzePortfolio([], SAMPLE_SETTINGS, TODAY);
    const emptyHealth = calculateBusinessHealth(emptyAnalysis);
    expect(emptyHealth.score).toBe(0);
    expect(emptyHealth.suggestions.length).toBe(3);

    const paidOnly = analyzePortfolio(
      [makeInvoice({ amountPaid: 5_00_000, paidDate: '2026-10-20' })],
      SAMPLE_SETTINGS,
      TODAY,
    );
    const paidHealth = calculateBusinessHealth(paidOnly);
    expect(paidHealth.score).toBeGreaterThanOrEqual(90);
    expect(paidHealth.category).toBe('Healthy');
  });

  it('produces a deterministic 0–100 score with 3 suggestions on sample dataset', () => {
    const sample = buildSampleInvoices(TODAY);
    const analysis = analyzePortfolio(sample, SAMPLE_SETTINGS, TODAY);
    const health = calculateBusinessHealth(analysis);
    expect(health.score).toBeGreaterThanOrEqual(5);
    expect(health.score).toBeLessThanOrEqual(100);
    expect(health.suggestions.length).toBe(3);
    expect(health.disclaimer.toLowerCase()).toContain('not an official credit rating');
  });
});

describe('legalNotice module (>30d trigger, law analysis, multilingual drafting)', () => {
  it('enforces >30 days delay threshold and detects >=7 day non-response after reminder', () => {
    // 20 days late: not eligible
    const earlyPortfolio = analyzePortfolio(
      [
        makeInvoice({
          invoiceNo: 'LN-EARLY',
          buyerName: 'Early Buyer',
          invoiceDate: '2026-10-18',
          agreedCreditDays: 30, // due 2026-11-17 -> 20 days late on 2026-12-07
        }),
      ],
      SAMPLE_SETTINGS,
      TODAY,
    );
    const earlyRes = evaluateLegalNoticeEligibility(earlyPortfolio.buyers[0], TODAY, ['2026-11-25']);
    expect(earlyRes.eligibleByDelay).toBe(false);
    expect(earlyRes.readinessLevel).toBe('not_yet_due');
    expect(earlyRes.noResponseTriggered).toBe(false);

    // Exactly 30 days late: still not >30
    const exact30Portfolio = analyzePortfolio(
      [
        makeInvoice({
          invoiceNo: 'LN-30',
          buyerName: 'Exact30 Buyer',
          invoiceDate: '2026-10-08',
          agreedCreditDays: 30, // due 2026-11-07 -> 30 days late on 2026-12-07
        }),
      ],
      SAMPLE_SETTINGS,
      TODAY,
    );
    const exact30Res = evaluateLegalNoticeEligibility(exact30Portfolio.buyers[0], TODAY);
    expect(exact30Res.daysLate).toBe(30);
    expect(exact30Res.eligibleByDelay).toBe(false);

    // 45 days late: eligible
    const latePortfolio = analyzePortfolio(
      [
        makeInvoice({
          invoiceNo: 'LN-LATE',
          buyerName: 'Late Buyer Pvt Ltd',
          invoiceDate: '2026-09-23',
          agreedCreditDays: 30, // due 2026-10-23 -> 45 days late on 2026-12-07
        }),
      ],
      SAMPLE_SETTINGS,
      TODAY,
    );
    const lateBuyer = latePortfolio.buyers[0];

    const noReminder = evaluateLegalNoticeEligibility(lateBuyer, TODAY, []);
    expect(noReminder.eligibleByDelay).toBe(true);
    expect(noReminder.noResponseTriggered).toBe(false);
    expect(noReminder.readinessLevel).toBe('eligible_send_reminder_first');

    const staleReminder = evaluateLegalNoticeEligibility(lateBuyer, TODAY, ['2026-11-27']); // 10d ago
    expect(staleReminder.noResponseTriggered).toBe(true);
    expect(staleReminder.daysSinceLastReminder).toBe(10);
    expect(staleReminder.readinessLevel).toBe('ready');

    const responded = evaluateLegalNoticeEligibility(lateBuyer, TODAY, ['2026-11-27'], true);
    expect(responded.noResponseTriggered).toBe(false);
    expect(responded.readinessLevel).toBe('eligible_send_reminder_first');
  });

  it('gates constitutional, MSMED, tax 43B(h), and civil laws accurately by eligibility', () => {
    const full = analyzeApplicableLaws({ interestRight: true, taxLever: true });
    expect(full.filter((l) => l.category === 'constitutional').every((l) => l.applicable)).toBe(true);
    expect(full.filter((l) => l.category === 'msmed').every((l) => l.applicable)).toBe(true);
    expect(full.filter((l) => l.category === 'tax').every((l) => l.applicable)).toBe(true);
    expect(full.filter((l) => l.category === 'civil').every((l) => l.applicable)).toBe(true);

    const trading = analyzeApplicableLaws({ interestRight: false, taxLever: false });
    expect(trading.filter((l) => l.category === 'constitutional').every((l) => l.applicable)).toBe(true);
    expect(trading.filter((l) => l.category === 'msmed').every((l) => !l.applicable)).toBe(true);
    expect(trading.filter((l) => l.category === 'tax').every((l) => !l.applicable)).toBe(true);
    expect(trading.filter((l) => l.category === 'civil').every((l) => l.applicable)).toBe(true);

    const medium = analyzeApplicableLaws({ interestRight: true, taxLever: false });
    expect(medium.filter((l) => l.category === 'msmed').every((l) => l.applicable)).toBe(true);
    expect(medium.filter((l) => l.category === 'tax').every((l) => !l.applicable)).toBe(true);
  });

  it('generates en/hi/mr legal notice drafts and omits MSMED/43B(h) when ineligible', () => {
    const portfolio = analyzePortfolio(
      [
        makeInvoice({
          invoiceNo: 'INV-901',
          buyerName: 'Apex Auto Components',
          invoiceDate: '2026-09-10',
          agreedCreditDays: 30,
          amount: 4_00_000,
        }),
      ],
      SAMPLE_SETTINGS,
      TODAY,
    );
    const buyer = portfolio.buyers[0];

    expect(buildNoticeReference(buyer.buyerName, TODAY)).toBe('CF-LN-20261207-APEX');

    for (const lang of ['en', 'hi', 'mr'] as const) {
      const draft = generateLegalNoticeText(
        buyer,
        { interestRight: true, taxLever: true },
        SAMPLE_SETTINGS.bankRate,
        {
          today: TODAY,
          supplierName: SAMPLE_SETTINGS.businessName,
          cureDays: 15,
          language: lang,
          priorReminderDates: ['2026-11-20'],
          includeConstitutionalBasis: true,
        },
      );
      expect(draft.responseDeadlineDate).toBe('2026-12-22');
      expect(draft.body).toContain('Apex Auto Components');
      expect(draft.body).toContain('INV-901');
      expect(draft.body).toContain('19(1)(g)');
      expect(draft.body).toContain('43B(h)');
    }

    // Ineligible supplier (trading / unregistered) must never claim MSMED or 43B(h)
    const tradingDraft = generateLegalNoticeText(
      buyer,
      { interestRight: false, taxLever: false },
      SAMPLE_SETTINGS.bankRate,
      {
        today: TODAY,
        supplierName: 'Demo Traders',
        cureDays: 7,
        language: 'en',
        priorReminderDates: [],
        includeConstitutionalBasis: false,
      },
    );
    expect(tradingDraft.responseDeadlineDate).toBe('2026-12-14');
    expect(tradingDraft.body).not.toContain('MSMED');
    expect(tradingDraft.body).not.toContain('43B(h)');
    expect(tradingDraft.body).not.toContain('19(1)(g)');
  });
});

describe('invoiceActions module (CRUD, duplicates, partial & full payments)', () => {
  it('creates, edits, deletes invoices and rejects duplicate invoice numbers or invalid amounts', () => {
    const inv1 = makeInvoice({ invoiceNo: 'CF-NEW-1', amount: 2_00_000 });
    const created = upsertInvoice([], inv1);
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.invoices.length).toBe(1);

    // Reject case-insensitive duplicate
    const dup = upsertInvoice(created.invoices, makeInvoice({ invoiceNo: 'cf-new-1' }));
    expect(dup.ok).toBe(false);

    // Reject non-positive amount
    const badAmt = upsertInvoice(created.invoices, makeInvoice({ invoiceNo: 'CF-BAD', amount: -500 }));
    expect(badAmt.ok).toBe(false);

    // Reject amountPaid > amount
    const overPaid = upsertInvoice(
      created.invoices,
      makeInvoice({ invoiceNo: 'CF-OVER', amount: 10_000, amountPaid: 12_000 }),
    );
    expect(overPaid.ok).toBe(false);

    // Edit existing invoice cleanly
    const edited = upsertInvoice(
      created.invoices,
      { ...inv1, amount: 2_50_000 },
      'CF-NEW-1',
    );
    expect(edited.ok).toBe(true);
    if (!edited.ok) return;
    expect(edited.invoices[0].amount).toBe(2_50_000);

    // Delete invoice
    const afterDel = deleteInvoiceByNo(edited.invoices, 'cf-new-1');
    expect(afterDel.length).toBe(0);
  });

  it('records partial and full payments with history and blocks overpayment', () => {
    const base = [makeInvoice({ invoiceNo: 'PAY-1', invoiceDate: '2026-10-01', amount: 1_00_000 })];

    const partial = recordInvoicePayment(base, {
      invoiceNo: 'PAY-1',
      amount: 40_000,
      date: '2026-11-01',
      mode: 'NEFT',
      note: 'UTR-111',
      recordId: 'p1',
    });
    expect(partial.ok).toBe(true);
    if (!partial.ok) return;
    expect(partial.updated.amountPaid).toBe(40_000);
    expect(partial.updated.paidDate).toBeNull();
    expect(partial.updated.paymentHistory?.length).toBe(1);

    // Overpayment rejected
    const tooMuch = recordInvoicePayment(partial.invoices, {
      invoiceNo: 'PAY-1',
      amount: 70_000,
      date: '2026-11-15',
      recordId: 'p2',
    });
    expect(tooMuch.ok).toBe(false);

    // Full balance clears invoice and sets paidDate
    const full = recordInvoicePayment(partial.invoices, {
      invoiceNo: 'PAY-1',
      amount: 60_000,
      date: '2026-11-20',
      mode: 'RTGS',
      recordId: 'p3',
    });
    expect(full.ok).toBe(true);
    if (!full.ok) return;
    expect(full.updated.amountPaid).toBe(1_00_000);
    expect(full.updated.paidDate).toBe('2026-11-20');
    expect(full.updated.paymentHistory?.length).toBe(2);
  });
});

describe('cash-flow forecast scenarios (best, baseline, worst) & portfolio totals', () => {
  it('computes consistent best >= baseline >= worst lowest balance ordering and accurate totals', () => {
    const sample = buildSampleInvoices(TODAY);
    const analysis = analyzePortfolio(sample, SAMPLE_SETTINGS, TODAY);

    // totalInvoiced = totalPaid + totalPending
    expect(Math.round(analysis.totals.totalInvoiced)).toBe(
      Math.round(analysis.totals.totalPaid + analysis.totals.totalPending),
    );
    for (const b of analysis.buyers) {
      expect(Math.round(b.totalInvoiced)).toBe(Math.round(b.totalPaid + b.totalPending));
    }

    const predMap = Object.fromEntries(
      analysis.buyers.map((b) => [b.buyerName, b.prediction]),
    );
    const scenarios = calculateForecastScenarios(
      analysis.enrichedInvoices,
      predMap,
      SAMPLE_SETTINGS.openingCash,
      SAMPLE_SETTINGS.fixedPayments,
      TODAY,
    );
    expect(scenarios.bestCase.lowestBalance).toBeGreaterThanOrEqual(
      scenarios.baseline.lowestBalance,
    );
    expect(scenarios.baseline.lowestBalance).toBeGreaterThanOrEqual(
      scenarios.worstCase.lowestBalance,
    );
  });
});


