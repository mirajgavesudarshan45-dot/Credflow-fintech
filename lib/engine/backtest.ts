import { round2 } from './dateUtils';
import { calculatePaidDelayDays } from './dueDate';
import { predictPaymentDelay } from './predict';
import type { Invoice } from './types';

export interface BacktestSample {
  buyerName: string;
  invoiceNo: string;
  paidDate: string;
  actualDaysLate: number;
  ewmaPredictedDaysLate: number;
  baselinePredictedDaysLate: number;
  ewmaAbsError: number;
  baselineAbsError: number;
}

export interface PredictionBacktestResult {
  evaluatedCount: number;
  buyersEvaluated: number;
  hasSufficientData: boolean;
  ewmaMae: number | null;
  baselineMae: number | null;
  ewmaRmse: number | null;
  baselineRmse: number | null;
  within5DaysPct: number | null;
  baselineWithin5DaysPct: number | null;
  maeImprovementDays: number | null;
  summary: string;
  limitationNote: string;
  samples: BacktestSample[];
}

/**
 * Performs strictly causal walk-forward backtesting on historical paid invoices.
 *
 * For each buyer with >= 2 paid invoices ordered chronologically:
 *   At step i (i >= 1), uses ONLY paid invoices [0..i-1] to forecast invoice i:
 *   - Model: CredFlow EWMA (alpha = 0.5) + damped OLS trend slope (for >= 3 prior invoices).
 *   - Baseline: Simple arithmetic mean of prior paid delays for that buyer.
 *
 * Zero future leakage. Deterministic and pure.
 */
export function runPredictionBacktest(invoices: Invoice[]): PredictionBacktestResult {
  const byBuyer = new Map<string, Array<{ inv: Invoice; paidDate: string; delay: number }>>();

  for (const inv of invoices) {
    const delay = calculatePaidDelayDays(inv);
    if (delay !== null && inv.paidDate) {
      const list = byBuyer.get(inv.buyerName) ?? [];
      list.push({ inv, paidDate: inv.paidDate, delay });
      byBuyer.set(inv.buyerName, list);
    }
  }

  const samples: BacktestSample[] = [];
  let buyersEvaluated = 0;

  for (const [buyerName, entries] of byBuyer.entries()) {
    entries.sort((a, b) => {
      if (a.paidDate !== b.paidDate) return a.paidDate < b.paidDate ? -1 : 1;
      return a.inv.invoiceNo < b.inv.invoiceNo ? -1 : 1;
    });

    if (entries.length < 2) continue;
    buyersEvaluated += 1;

    for (let i = 1; i < entries.length; i += 1) {
      const historyInvoices = entries.slice(0, i).map((e) => e.inv);
      const historyDelays = entries.slice(0, i).map((e) => e.delay);
      const current = entries[i];

      const ewmaPred = predictPaymentDelay(historyInvoices).predictedDaysLate;
      const baselineMean = Math.max(
        0,
        Math.round(historyDelays.reduce((sum, d) => sum + d, 0) / historyDelays.length),
      );

      samples.push({
        buyerName,
        invoiceNo: current.inv.invoiceNo,
        paidDate: current.paidDate,
        actualDaysLate: current.delay,
        ewmaPredictedDaysLate: ewmaPred,
        baselinePredictedDaysLate: baselineMean,
        ewmaAbsError: Math.abs(current.delay - ewmaPred),
        baselineAbsError: Math.abs(current.delay - baselineMean),
      });
    }
  }

  const limitationNote =
    'Walk-forward evaluation uses deterministic rules (EWMA + damped trend) compared against a simple buyer mean. It is not a trained machine-learning model, and small sample sizes can shift error metrics substantially.';

  if (samples.length === 0) {
    return {
      evaluatedCount: 0,
      buyersEvaluated: 0,
      hasSufficientData: false,
      ewmaMae: null,
      baselineMae: null,
      ewmaRmse: null,
      baselineRmse: null,
      within5DaysPct: null,
      baselineWithin5DaysPct: null,
      maeImprovementDays: null,
      summary:
        'Insufficient historical paid invoices to evaluate prediction error. Record at least 2 paid invoices for any buyer to enable walk-forward backtesting.',
      limitationNote,
      samples: [],
    };
  }

  const n = samples.length;
  const ewmaMae = round2(samples.reduce((s, x) => s + x.ewmaAbsError, 0) / n);
  const baselineMae = round2(samples.reduce((s, x) => s + x.baselineAbsError, 0) / n);
  const ewmaRmse = round2(
    Math.sqrt(samples.reduce((s, x) => s + x.ewmaAbsError * x.ewmaAbsError, 0) / n),
  );
  const baselineRmse = round2(
    Math.sqrt(samples.reduce((s, x) => s + x.baselineAbsError * x.baselineAbsError, 0) / n),
  );
  const within5DaysPct = Math.round(
    (samples.filter((x) => x.ewmaAbsError <= 5).length / n) * 100,
  );
  const baselineWithin5DaysPct = Math.round(
    (samples.filter((x) => x.baselineAbsError <= 5).length / n) * 100,
  );
  const maeImprovementDays = round2(baselineMae - ewmaMae);
  const hasSufficientData = n >= 5;

  const comparison =
    maeImprovementDays > 0.2
      ? `${maeImprovementDays} days lower MAE than simple historical average (${baselineMae}d).`
      : maeImprovementDays < -0.2
        ? `${Math.abs(maeImprovementDays)} days higher MAE than simple historical average (${baselineMae}d) — watch for volatile buyers.`
        : `within ±0.2 days of the simple historical average (${baselineMae}d).`;

  const summary = `Across ${n} walk-forward paid invoice${n === 1 ? '' : 's'} (${buyersEvaluated} buyer${buyersEvaluated === 1 ? '' : 's'}), CredFlow's EWMA forecast achieved ${ewmaMae}d mean absolute error (${within5DaysPct}% within ±5 days) — ${comparison}`;

  return {
    evaluatedCount: n,
    buyersEvaluated,
    hasSufficientData,
    ewmaMae,
    baselineMae,
    ewmaRmse,
    baselineRmse,
    within5DaysPct,
    baselineWithin5DaysPct,
    maeImprovementDays,
    summary,
    limitationNote,
    samples: samples.sort((a, b) => (a.paidDate > b.paidDate ? -1 : 1)),
  };
}
