import {
  addDays,
  daysInMonth,
  diffDays,
  fromPaise,
  getDateParts,
  maxIsoDate,
  round2,
  toPaise,
} from './dateUtils';
import type {
  EnrichedInvoice,
  ExpectedCollection,
  FixedPayment,
  ForecastDay,
  ForecastResult,
  PredictionResult,
  ScheduledFixedPayment,
} from './types';

export const FORECAST_HORIZON_DAYS = 90;

export interface ForecastOverrides {
  /** Override expected collection date for specific invoice numbers (used by What-If simulator). */
  invoiceDateOverrides?: Record<string, string>;
  /** Shift a buyer's predicted payment delay earlier by N days. */
  buyerDaysEarlier?: Record<string, number>;
}

/**
 * Generates deterministic scheduled occurrences of monthly fixed payments within [startDate, endDate].
 * Clamps dayOfMonth to the actual number of days in shorter months (e.g., Feb 28/29).
 */
export function expandFixedPayments(
  fixedPayments: FixedPayment[],
  startDate: string,
  horizonDays: number,
): ScheduledFixedPayment[] {
  const endDate = addDays(startDate, horizonDays - 1);
  const startParts = getDateParts(startDate);
  const endParts = getDateParts(endDate);

  const scheduled: ScheduledFixedPayment[] = [];

  let year = startParts.year;
  let month = startParts.month;

  while (year < endParts.year || (year === endParts.year && month <= endParts.month)) {
    const dim = daysInMonth(year, month);
    for (const fp of fixedPayments) {
      if (!Number.isFinite(fp.amount) || fp.amount <= 0) continue;
      if (!Number.isFinite(fp.dayOfMonth)) continue;
      const clampedDay = Math.min(Math.max(1, Math.floor(fp.dayOfMonth)), dim);
      const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
      const offset = diffDays(startDate, dateStr);
      if (offset >= 0 && offset < horizonDays) {
        scheduled.push({
          id: `${fp.id}-${dateStr}`,
          label: fp.label,
          amount: round2(fp.amount),
          date: dateStr,
          daysFromToday: offset,
        });
      }
    }

    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }

  scheduled.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    return b.amount - a.amount;
  });

  return scheduled;
}

/**
 * Estimates the expected collection date for a single unpaid, non-disputed invoice.
 * If dueDate + predictedDaysLate is already in the past relative to today, schedules it
 * cautiously forward: today + max(5, min(21, round(max(daysLate, adjustedDelay) * 0.35))) days,
 * reflecting that an already-overdue invoice has not arrived on past predicted dates.
 */
export function estimateInvoiceCollectionDate(
  inv: EnrichedInvoice,
  prediction: PredictionResult,
  today: string,
  daysEarlier = 0,
): string {
  const adjustedDelay = Math.max(0, prediction.predictedDaysLate - Math.max(0, Math.round(daysEarlier)));
  const projectedFromDue = addDays(inv.dueInfo.dueDate, adjustedDelay);

  if (diffDays(today, projectedFromDue) >= 0) {
    return projectedFromDue;
  }

  // Already past due + typical delay: shift conservatively ahead of today
  const baseCatchup = Math.max(5, Math.min(21, Math.round(Math.max(inv.dueInfo.daysLate, adjustedDelay) * 0.35)));
  const shiftedCatchup = Math.max(1, baseCatchup - Math.max(0, Math.round(daysEarlier)));
  return addDays(today, shiftedCatchup);
}

/**
 * Computes a 90-day daily cash-flow forecast from opening cash, fixed payments,
 * and predicted invoice collections.
 *
 * Rules:
 * - Partially paid invoices contribute ONLY their remaining unpaid balance (`dueInfo.outstanding`).
 * - Disputed invoices are excluded from guaranteed collections and tracked separately.
 * - Each invoice is counted at most once (deduplicated by invoiceNo).
 * - Uses buyer payment-delay predictor (`EWMA + damped trend`), not naive averages.
 */
export function calculateCashFlowForecast(
  enrichedInvoices: EnrichedInvoice[],
  predictionsByBuyer: Record<string, PredictionResult>,
  openingCash: number,
  fixedPayments: FixedPayment[],
  today: string,
  horizonDays = FORECAST_HORIZON_DAYS,
  overrides?: ForecastOverrides,
): ForecastResult {
  const safeHorizon = Math.max(
    1,
    Math.min(365, Math.floor(Number.isFinite(horizonDays) ? horizonDays : FORECAST_HORIZON_DAYS)),
  );
  const startDate = today;
  const endDate = addDays(startDate, safeHorizon - 1);

  const seenInvoices = new Set<string>();
  const expectedCollections: ExpectedCollection[] = [];
  const collectionsByDate = new Map<string, ExpectedCollection[]>();
  let excludedDisputedAmount = 0;

  for (const inv of enrichedInvoices) {
    if (seenInvoices.has(inv.invoiceNo)) continue;
    seenInvoices.add(inv.invoiceNo);

    if (inv.dueInfo.isPaid || inv.dueInfo.outstanding <= 0) continue;

    if (inv.disputed) {
      excludedDisputedAmount = round2(excludedDisputedAmount + inv.dueInfo.outstanding);
      continue;
    }

    const prediction = predictionsByBuyer[inv.buyerName] ?? {
      predictedDaysLate: 0,
      confidence: 'low' as const,
      basis: 'No past payment history',
      paidInvoiceCount: 0,
      ewmaDaysLate: 0,
      trendSlope: 0,
    };

    const buyerShift = overrides?.buyerDaysEarlier?.[inv.buyerName] ?? 0;
    const explicitDate = overrides?.invoiceDateOverrides?.[inv.invoiceNo];
    const expectedDate = explicitDate
      ? maxIsoDate(today, explicitDate)
      : estimateInvoiceCollectionDate(inv, prediction, today, buyerShift);

    const item: ExpectedCollection = {
      invoiceNo: inv.invoiceNo,
      buyerName: inv.buyerName,
      amount: inv.dueInfo.outstanding,
      dueDate: inv.dueInfo.dueDate,
      expectedDate,
      predictedDaysLate: Math.max(0, prediction.predictedDaysLate - buyerShift),
      confidence: prediction.confidence,
    };

    expectedCollections.push(item);

    const dayOffset = diffDays(startDate, expectedDate);
    if (dayOffset >= 0 && dayOffset < safeHorizon) {
      const list = collectionsByDate.get(expectedDate) ?? [];
      list.push(item);
      collectionsByDate.set(expectedDate, list);
    }
  }

  expectedCollections.sort((a, b) =>
    a.expectedDate !== b.expectedDate
      ? a.expectedDate < b.expectedDate
        ? -1
        : 1
      : b.amount - a.amount,
  );

  const upcomingFixedPayments = expandFixedPayments(fixedPayments, startDate, safeHorizon);
  const paymentsByDate = new Map<string, ScheduledFixedPayment[]>();
  for (const fp of upcomingFixedPayments) {
    const list = paymentsByDate.get(fp.date) ?? [];
    list.push(fp);
    paymentsByDate.set(fp.date, list);
  }

  const days: ForecastDay[] = [];
  let runningPaise = toPaise(openingCash);
  let totalCollectionsPaise = 0;
  let totalFixedPaise = 0;
  let lowestPaise = runningPaise;
  let lowestBalanceDate = startDate;
  let firstShortfallDate: string | null = null;
  let firstShortfallAmount = 0;
  let shortfallCause: string | null = null;

  for (let i = 0; i < safeHorizon; i++) {
    const date = addDays(startDate, i);
    const dayOpenPaise = runningPaise;
    const dayCollections = collectionsByDate.get(date) ?? [];
    const dayPayments = paymentsByDate.get(date) ?? [];

    const colPaise = dayCollections.reduce((s, c) => s + toPaise(c.amount), 0);
    const payPaise = dayPayments.reduce((s, p) => s + toPaise(p.amount), 0);

    runningPaise = dayOpenPaise + colPaise - payPaise;
    totalCollectionsPaise += colPaise;
    totalFixedPaise += payPaise;

    if (runningPaise < lowestPaise) {
      lowestPaise = runningPaise;
      lowestBalanceDate = date;
    }

    if (firstShortfallDate === null && runningPaise < 0) {
      firstShortfallDate = date;
      firstShortfallAmount = fromPaise(Math.abs(runningPaise));
      shortfallCause =
        dayPayments.length > 0
          ? dayPayments.map((p) => p.label).join(' & ')
          : 'Negative opening cash balance';
    }

    days.push({
      date,
      dayIndex: i,
      openingBalance: fromPaise(dayOpenPaise),
      collections: fromPaise(colPaise),
      fixedPayments: fromPaise(payPaise),
      closingBalance: fromPaise(runningPaise),
      collectionDetails: dayCollections,
      paymentDetails: dayPayments,
    });
  }

  // Pick the fewest unique non-disputed unpaid invoices not already expected on/before
  // firstShortfallDate whose combined unpaid amount covers the shortfall.
  const recoveryInvoices: EnrichedInvoice[] = [];
  if (firstShortfallDate !== null && firstShortfallAmount > 0) {
    const expectedDateMap = new Map<string, string>();
    for (const c of expectedCollections) {
      expectedDateMap.set(c.invoiceNo, c.expectedDate);
    }

    const seenRecovery = new Set<string>();
    const candidates = enrichedInvoices
      .filter((inv) => {
        if (seenRecovery.has(inv.invoiceNo)) return false;
        seenRecovery.add(inv.invoiceNo);
        if (inv.dueInfo.isPaid || inv.disputed || inv.dueInfo.outstanding <= 0) return false;
        const exp = expectedDateMap.get(inv.invoiceNo);
        return !exp || diffDays(firstShortfallDate, exp) > 0;
      })
      .sort((a, b) => b.dueInfo.outstanding - a.dueInfo.outstanding);

    let coveredPaise = 0;
    const targetPaise = toPaise(firstShortfallAmount);
    for (const cand of candidates) {
      if (coveredPaise >= targetPaise) break;
      recoveryInvoices.push(cand);
      coveredPaise += toPaise(cand.dueInfo.outstanding);
    }
  }

  return {
    horizonDays: safeHorizon,
    startDate,
    endDate,
    openingCash: fromPaise(toPaise(openingCash)),
    totalExpectedCollections: fromPaise(totalCollectionsPaise),
    totalFixedPayments: fromPaise(totalFixedPaise),
    endingCash: fromPaise(runningPaise),
    lowestBalance: fromPaise(lowestPaise),
    lowestBalanceDate,
    hasShortfall: firstShortfallDate !== null,
    shortfallDate: firstShortfallDate,
    shortfallAmount: firstShortfallAmount,
    shortfallCause,
    recoveryInvoices,
    days,
    expectedCollections,
    upcomingFixedPayments,
    excludedDisputedAmount,
  };
}

/**
 * Computes deterministic Best-Case, Baseline (EWMA predicted), and Worst-Case
 * 90-day cash-flow scenarios from actual unpaid invoices and scheduled outflows.
 *
 * - Best-case: Buyers pay on their statutory due date (or within 2 days if already overdue).
 * - Baseline: EWMA (α = 0.5) + damped trend buyer delay prediction.
 * - Worst-case: Additional conservative slip of max(10 days, +50% of predicted delay).
 */
export function calculateForecastScenarios(
  enrichedInvoices: EnrichedInvoice[],
  predictionsByBuyer: Record<string, PredictionResult>,
  openingCash: number,
  fixedPayments: FixedPayment[],
  today: string,
  horizonDays = FORECAST_HORIZON_DAYS,
): {
  bestCase: ForecastResult;
  baseline: ForecastResult;
  worstCase: ForecastResult;
  bestCaseAssumption: string;
  worstCaseAssumption: string;
} {
  const baseline = calculateCashFlowForecast(
    enrichedInvoices,
    predictionsByBuyer,
    openingCash,
    fixedPayments,
    today,
    horizonDays,
  );

  const baselineDateByInv = new Map<string, string>();
  for (const col of baseline.expectedCollections) {
    baselineDateByInv.set(col.invoiceNo, col.expectedDate);
  }

  const bestOverrides: Record<string, string> = {};
  const worstOverrides: Record<string, string> = {};

  for (const inv of enrichedInvoices) {
    if (inv.dueInfo.isPaid || inv.disputed || inv.dueInfo.outstanding <= 0) continue;
    const baseDate = baselineDateByInv.get(inv.invoiceNo) ?? today;

    // Best case: on statutory due date if upcoming, or 2 days from today if already overdue,
    // never scheduled LATER than the baseline expected collection date.
    const isPast = diffDays(today, inv.dueInfo.dueDate) < 0;
    const idealDate = isPast ? addDays(today, 2) : inv.dueInfo.dueDate;
    bestOverrides[inv.invoiceNo] =
      diffDays(idealDate, baseDate) >= 0 ? idealDate : baseDate;

    // Worst case: slip baseline collection date forward by max(10 days, +50% of predicted delay).
    const pred = predictionsByBuyer[inv.buyerName];
    const extraSlip = Math.max(10, Math.round((pred?.predictedDaysLate ?? 0) * 0.5));
    worstOverrides[inv.invoiceNo] = addDays(baseDate, extraSlip);
  }

  const bestCase = calculateCashFlowForecast(
    enrichedInvoices,
    predictionsByBuyer,
    openingCash,
    fixedPayments,
    today,
    horizonDays,
    { invoiceDateOverrides: bestOverrides },
  );

  const worstCase = calculateCashFlowForecast(
    enrichedInvoices,
    predictionsByBuyer,
    openingCash,
    fixedPayments,
    today,
    horizonDays,
    { invoiceDateOverrides: worstOverrides },
  );

  return {
    bestCase,
    baseline,
    worstCase,
    bestCaseAssumption: 'Upcoming invoices paid on statutory due date; overdue cleared in up to 2 days.',
    worstCaseAssumption: 'Each buyer slips an extra 10 days or +50% beyond historical EWMA timing.',
  };
}

