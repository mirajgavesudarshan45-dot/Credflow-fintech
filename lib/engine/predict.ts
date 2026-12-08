import { round2 } from './dateUtils';
import { calculatePaidDelayDays } from './dueDate';
import type { ConfidenceLevel, Invoice, PredictionResult } from './types';

export const EWMA_ALPHA = 0.5;

/**
 * Computes ordinary least-squares linear trend slope (days per consecutive invoice)
 * over a chronologically ordered sequence of payment delays.
 */
export function computeDelayTrendSlope(delays: number[]): number {
  const n = delays.length;
  if (n < 2) return 0;

  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumX2 = 0;

  for (let i = 0; i < n; i++) {
    sumX += i;
    sumY += delays[i];
    sumXY += i * delays[i];
    sumX2 += i * i;
  }

  const denominator = n * sumX2 - sumX * sumX;
  if (denominator === 0) return 0;

  return round2((n * sumXY - sumX * sumY) / denominator);
}

/**
 * Predicts expected payment delay (in days past statutory due date) for a buyer
 * using exponentially weighted moving average (EWMA, alpha = 0.5) of historical
 * paid invoices, adjusted with a single damped trend step.
 *
 * Avoiding double-counting the trend:
 * EWMA with alpha = 0.5 already lags a linear trend of slope `b` by `(1 - alpha)/alpha * b = 1.0 * b`
 * on the current observation, so rather than adding a full multi-step slope on top of raw recency,
 * we compute the OLS slope and apply a damped 0.5 * slope 1-step projection only when >= 3 paid
 * invoices exist. With 1–2 paid invoices, we rely solely on the EWMA to avoid noisy extrapolation.
 * Negative predictions are clamped to 0.
 */
export function predictPaymentDelay(buyerInvoices: Invoice[]): PredictionResult {
  const paidEntries: Array<{ paidDate: string; invoiceNo: string; delay: number }> = [];

  for (const inv of buyerInvoices) {
    const delay = calculatePaidDelayDays(inv);
    if (delay !== null && inv.paidDate) {
      paidEntries.push({
        paidDate: inv.paidDate,
        invoiceNo: inv.invoiceNo,
        delay,
      });
    }
  }

  // Deterministic chronological ordering: paidDate ascending, tie-break by invoiceNo
  paidEntries.sort((a, b) => {
    if (a.paidDate !== b.paidDate) return a.paidDate < b.paidDate ? -1 : 1;
    return a.invoiceNo < b.invoiceNo ? -1 : a.invoiceNo > b.invoiceNo ? 1 : 0;
  });

  const count = paidEntries.length;

  if (count === 0) {
    return {
      predictedDaysLate: 0,
      confidence: 'low',
      basis: 'No past paid invoices recorded yet; assuming on-time payment as baseline.',
      paidInvoiceCount: 0,
      ewmaDaysLate: 0,
      trendSlope: 0,
    };
  }

  const delays = paidEntries.map((e) => e.delay);

  // Exponentially weighted moving average (alpha = 0.5)
  let ewma = delays[0];
  for (let i = 1; i < delays.length; i++) {
    ewma = EWMA_ALPHA * delays[i] + (1 - EWMA_ALPHA) * ewma;
  }
  const roundedEwma = round2(ewma);
  const trendSlope = computeDelayTrendSlope(delays);

  // Damped 1-step trend adjustment only when at least 3 paid invoices establish a pattern
  const rawNext = count >= 3 ? ewma + 0.5 * trendSlope : ewma;
  const predictedDaysLate = Math.max(0, Math.round(rawNext));

  let confidence: ConfidenceLevel;
  if (count < 3) {
    confidence = 'low';
  } else if (count <= 5) {
    confidence = 'medium';
  } else {
    confidence = 'high';
  }

  const paymentWord = count === 1 ? 'past payment' : 'past payments';
  const trendNote =
    count >= 3 && Math.abs(trendSlope) >= 1
      ? trendSlope > 0
        ? `, slowing by ~${Math.round(trendSlope)}d/invoice`
        : `, improving by ~${Math.abs(Math.round(trendSlope))}d/invoice`
      : '';

  return {
    predictedDaysLate,
    confidence,
    basis: `based on ${count} ${paymentWord}${trendNote}`,
    paidInvoiceCount: count,
    ewmaDaysLate: roundedEwma,
    trendSlope,
  };
}
