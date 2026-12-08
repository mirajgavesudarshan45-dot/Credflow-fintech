import { describe, expect, it } from 'vitest';
import {
  analyzePortfolio,
  calculateBusinessHealth,
  calculateCashFlowForecast,
  calculateDueDate,
  calculateInterest,
  calculateTax43bh,
  DAYS_PER_MONTH,
  recordInvoicePayment,
  round2,
  upsertInvoice,
} from '@/lib/engine';
import { fromPaise, toPaise } from '@/lib/engine/dateUtils';
import type { BusinessSettings, EnrichedInvoice, Invoice } from '@/lib/engine/types';

const TODAY = '2026-12-07';

const BASE_SETTINGS: BusinessSettings = {
  businessName: 'Precision Works Pvt Ltd',
  udyamRegistered: true,
  enterpriseType: 'micro',
  businessActivity: 'manufacturing',
  bankRate: 6.25,
  buyerTaxRate: 25,
  openingCash: 25_000,
  fixedPayments: [
    { id: 'sal', label: 'Staff Salaries', amount: 1_50_000, dayOfMonth: 15 },
  ],
};

describe('Integer-Paise & Rounding Precision (lib/engine/dateUtils.ts)', () => {
  it('rounds negative half-way amounts symmetrically and eliminates -0', () => {
    expect(round2(1.005)).toBe(1.01);
    expect(round2(-1.005)).toBe(-1.01);
    expect(Object.is(round2(-0.001), -0)).toBe(false);
    expect(round2(-0.001)).toBe(0);
    expect(round2(Number.NaN)).toBe(0);
    expect(round2(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('converts between rupees and integer paise without binary float drift', () => {
    expect(toPaise(100.1) - toPaise(100.09)).toBe(1);
    expect(fromPaise(toPaise(0.1) + toPaise(0.2))).toBe(0.3);
    expect(Object.is(toPaise(-0.0001), -0)).toBe(false);
    expect(Object.is(fromPaise(-0), -0)).toBe(false);
  });

  it('computes exact remaining balance on fractional rupee invoices (100.10 - 100.09 = 0.01)', () => {
    const inv: Invoice = {
      invoiceNo: 'P-1',
      buyerName: 'Paise Buyer',
      invoiceDate: '2026-11-01',
      acceptanceDate: null,
      amount: 100.1,
      amountPaid: 100.09,
      agreedCreditDays: 15,
      hasWrittenAgreement: true,
      disputed: false,
      paidDate: null,
    };
    const due = calculateDueDate(inv, TODAY);
    expect(due.outstanding).toBe(0.01);
    expect(due.isPaid).toBe(false);
  });
});

describe('Sub-Paise Guard in Invoice & Payment Mutations (lib/engine/invoiceActions.ts)', () => {
  it('rejects sub-paise invoice amounts that would round to ₹0', () => {
    const res = upsertInvoice([], {
      invoiceNo: 'ZERO-1',
      buyerName: 'Test Buyer',
      invoiceDate: '2026-12-01',
      acceptanceDate: null,
      amount: 0.001,
      amountPaid: 0,
      agreedCreditDays: 30,
      hasWrittenAgreement: true,
      disputed: false,
      paidDate: null,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toContain('0.01');
  });

  it('rejects sub-paise payment amounts that would log fake ₹0 payment records', () => {
    const inv: Invoice = {
      invoiceNo: 'INV-100',
      buyerName: 'Test Buyer',
      invoiceDate: '2026-12-01',
      acceptanceDate: null,
      amount: 1000.1,
      amountPaid: 0,
      agreedCreditDays: 30,
      hasWrittenAgreement: true,
      disputed: false,
      paidDate: null,
    };
    const bad = recordInvoicePayment([inv], {
      invoiceNo: 'INV-100',
      amount: 0.004,
      date: '2026-12-05',
      recordId: 'pay-bad',
    });
    expect(bad.ok).toBe(false);

    // Exact multi-step paise settlement (333.37 + 333.37 + 333.36 = 1000.10)
    const p1 = recordInvoicePayment([inv], {
      invoiceNo: 'INV-100',
      amount: 333.37,
      date: '2026-12-05',
      recordId: 'pay-1',
    });
    expect(p1.ok).toBe(true);
    if (!p1.ok) return;
    const p2 = recordInvoicePayment(p1.invoices, {
      invoiceNo: 'INV-100',
      amount: 333.37,
      date: '2026-12-06',
      recordId: 'pay-2',
    });
    expect(p2.ok).toBe(true);
    if (!p2.ok) return;
    const p3 = recordInvoicePayment(p2.invoices, {
      invoiceNo: 'INV-100',
      amount: 333.36,
      date: '2026-12-07',
      recordId: 'pay-3',
    });
    expect(p3.ok).toBe(true);
    if (p3.ok) {
      expect(p3.updated.amountPaid).toBe(1000.1);
      expect(p3.updated.paidDate).toBe('2026-12-07');
      expect(p3.updated.paymentHistory).toHaveLength(3);
    }
  });
});

describe('Statutory Interest & Tax 43B(h) Edge Cases & Independent Verification', () => {
  it('matches independently calculated compound monthly MSMED Section 16 formula at 6.25% RBI rate', () => {
    // Principal = ₹2,00,000, Bank Rate = 6.25% -> 3x = 18.75% p.a. -> monthly = 0.015625
    // Days late = 60 -> months = 60 / 30.4167 = 1.972600577972...
    const principal = 2_00_000;
    const days = 60;
    const rate = 6.25;
    const expectedMonthly = (3 * rate) / 100 / 12;
    const expected = Math.round(principal * (Math.pow(1 + expectedMonthly, days / DAYS_PER_MONTH) - 1) * 100) / 100;

    const result = calculateInterest(principal, days, rate, true);
    expect(result.annualEffectiveRate).toBe(18.75);
    expect(result.interest).toBe(expected);
  });

  it('safely handles NaN/Infinity inputs and reports distinct 0% bank-rate explanation', () => {
    const nanInt = calculateInterest(Number.NaN, Number.POSITIVE_INFINITY, Number.NaN, true);
    expect(nanInt.interest).toBe(0);
    expect(Number.isFinite(nanInt.annualEffectiveRate)).toBe(true);

    const zeroRate = calculateInterest(1_00_000, 30, 0, true);
    expect(zeroRate.interest).toBe(0);
    expect(zeroRate.explanation).toContain('Bank rate is 0%');

    const nanTax = calculateTax43bh(Number.NaN, Number.POSITIVE_INFINITY, true, TODAY);
    expect(nanTax.taxAtRisk).toBe(0);
  });
});

describe('Forecast Deduplication, Horizon Bounds & Health Shortfall Penalty', () => {
  it('clamps non-positive horizonDays, deduplicates recoveryInvoices, and avoids cumulative paise drift', () => {
    const baseInv: Invoice = {
      invoiceNo: 'DUP-1',
      buyerName: 'Late Co',
      invoiceDate: '2026-12-01',
      acceptanceDate: null,
      amount: 1_00_000.1,
      amountPaid: 0,
      agreedCreditDays: 30,
      hasWrittenAgreement: true,
      disputed: false,
      paidDate: null,
    };
    const dueInfo = calculateDueDate(baseInv, TODAY);
    const enriched: EnrichedInvoice = {
      ...baseInv,
      dueInfo,
      interestInfo: calculateInterest(dueInfo.outstanding, dueInfo.daysLate, 6.25, true),
      taxAtRisk: 0,
      status: 'upcoming',
      statusLabel: 'Upcoming',
    };

    // Pass duplicate DUP-1 twice to verify recoveryInvoices deduplication
    const fc = calculateCashFlowForecast(
      [enriched, { ...enriched }],
      {},
      10_000.2,
      [
        { id: 'sal', label: 'Salaries', amount: 1_50_000.05, dayOfMonth: 10 },
        { id: 'bad', label: 'Corrupt', amount: Number.NaN, dayOfMonth: 12 },
      ],
      TODAY,
      45,
    );
    expect(fc.hasShortfall).toBe(true);
    expect(fc.recoveryInvoices.map((i) => i.invoiceNo)).toEqual(['DUP-1']);
    expect(fc.days[0].openingBalance).toBe(10_000.2);

    const clamped = calculateCashFlowForecast([], {}, 1000, [], TODAY, 0);
    expect(clamped.horizonDays).toBe(1);
    expect(clamped.days).toHaveLength(1);
  });

  it('penalizes business health score when all invoices are paid but a fixed-expense cash shortfall looms', () => {
    const paidInv: Invoice = {
      invoiceNo: 'PAID-1',
      buyerName: 'Good Buyer',
      invoiceDate: '2026-10-01',
      acceptanceDate: null,
      amount: 50_000,
      amountPaid: 50_000,
      agreedCreditDays: 15,
      hasWrittenAgreement: true,
      disputed: false,
      paidDate: '2026-10-12',
    };
    // Opening cash ₹25,000 vs ₹1,50,000 salaries on day 15 -> projected shortfall advisory
    const analysis = analyzePortfolio([paidInv], BASE_SETTINGS, TODAY);
    const health = calculateBusinessHealth(analysis);
    expect(analysis.forecast.hasShortfall).toBe(true);
    expect(health.score).toBe(90);
    expect(health.score).toBeLessThan(98);
    expect(health.factors.hasShortfall).toBe(true);
    expect(health.explanation).toContain('cash shortfall');
  });
});
