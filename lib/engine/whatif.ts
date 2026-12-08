import { addDays, diffDays, round2 } from './dateUtils';
import { calculateCashFlowForecast, type ForecastOverrides } from './forecast';
import { calculateInterest } from './interest';
import type {
  BusinessSettings,
  EnrichedInvoice,
  ForecastResult,
  PredictionResult,
  WhatIfInput,
  WhatIfResult,
} from './types';

/**
 * Pure What-If cash-flow simulator supporting:
 *   A. "If this buyer pays X days earlier"
 *   B. "If I collect invoice Y this week"
 *
 * Uses only actual portfolio invoice data and recalculates the 90-day forecast deterministically.
 */
export function runWhatIfSimulation(
  enrichedInvoices: EnrichedInvoice[],
  predictionsByBuyer: Record<string, PredictionResult>,
  settings: BusinessSettings,
  baselineForecast: ForecastResult,
  today: string,
  input: WhatIfInput,
  eligibleForInterest = true,
): WhatIfResult {
  const overrides: ForecastOverrides = {};

  if (input.buyerShift && input.buyerShift.daysEarlier > 0) {
    overrides.buyerDaysEarlier = {
      [input.buyerShift.buyerName]: Math.round(input.buyerShift.daysEarlier),
    };
  }

  if (input.collectInvoiceThisWeek && input.collectInvoiceThisWeek.invoiceNo) {
    const daysFromToday = Math.max(0, Math.min(7, Math.round(input.collectInvoiceThisWeek.daysFromToday ?? 3)));
    overrides.invoiceDateOverrides = {
      [input.collectInvoiceThisWeek.invoiceNo]: addDays(today, daysFromToday),
    };
  }

  const simulatedForecast = calculateCashFlowForecast(
    enrichedInvoices,
    predictionsByBuyer,
    settings.openingCash,
    settings.fixedPayments,
    today,
    baselineForecast.horizonDays,
    overrides,
  );

  const baselineMap = new Map<string, string>();
  for (const c of baselineForecast.expectedCollections) {
    baselineMap.set(c.invoiceNo, c.expectedDate);
  }

  const invMap = new Map<string, EnrichedInvoice>();
  for (const inv of enrichedInvoices) {
    invMap.set(inv.invoiceNo, inv);
  }

  const collectionDateChanges: WhatIfResult['collectionDateChanges'] = [];
  let estimatedInterestSaved = 0;

  for (const simCol of simulatedForecast.expectedCollections) {
    const oldDate = baselineMap.get(simCol.invoiceNo);
    if (!oldDate || oldDate === simCol.expectedDate) continue;

    const daysSaved = diffDays(simCol.expectedDate, oldDate);
    if (daysSaved <= 0) continue;

    collectionDateChanges.push({
      invoiceNo: simCol.invoiceNo,
      buyerName: simCol.buyerName,
      amount: simCol.amount,
      oldDate,
      newDate: simCol.expectedDate,
      daysSaved,
    });

    const inv = invMap.get(simCol.invoiceNo);
    if (inv) {
      const oldLateDays = Math.max(0, diffDays(inv.dueInfo.dueDate, oldDate));
      const newLateDays = Math.max(0, diffDays(inv.dueInfo.dueDate, simCol.expectedDate));
      const oldInt = calculateInterest(
        inv.dueInfo.outstanding,
        oldLateDays,
        settings.bankRate,
        eligibleForInterest,
      ).formulaEstimate;
      const newInt = calculateInterest(
        inv.dueInfo.outstanding,
        newLateDays,
        settings.bankRate,
        eligibleForInterest,
      ).formulaEstimate;
      estimatedInterestSaved = round2(estimatedInterestSaved + Math.max(0, oldInt - newInt));
    }
  }

  // Locate the next salary payment (or first upcoming fixed payment if none named "salary")
  const nextSalary =
    baselineForecast.upcomingFixedPayments.find((p) =>
      p.label.toLowerCase().includes('salar'),
    ) ??
    baselineForecast.upcomingFixedPayments[0] ??
    null;

  let cashBeforeSalaryBaseline = baselineForecast.openingCash;
  let cashBeforeSalarySimulated = simulatedForecast.openingCash;

  if (nextSalary) {
    const baseDay = baselineForecast.days.find((d) => d.date === nextSalary.date);
    const simDay = simulatedForecast.days.find((d) => d.date === nextSalary.date);
    if (baseDay) {
      cashBeforeSalaryBaseline = round2(baseDay.openingBalance + baseDay.collections);
    }
    if (simDay) {
      cashBeforeSalarySimulated = round2(simDay.openingBalance + simDay.collections);
    }
  }

  const baselineShortfall = baselineForecast.shortfallAmount;
  const simulatedShortfall = simulatedForecast.shortfallAmount;
  const shortfallDelta = round2(baselineShortfall - simulatedShortfall);
  const shortfallRemoved = baselineForecast.hasShortfall && !simulatedForecast.hasShortfall;

  return {
    baselineShortfall,
    simulatedShortfall,
    shortfallDelta,
    shortfallRemoved,
    baselineLowestBalance: baselineForecast.lowestBalance,
    simulatedLowestBalance: simulatedForecast.lowestBalance,
    baselineEndingCash: baselineForecast.endingCash,
    simulatedEndingCash: simulatedForecast.endingCash,
    estimatedInterestSaved,
    nextSalaryLabel: nextSalary?.label ?? null,
    nextSalaryDate: nextSalary?.date ?? null,
    nextSalaryAmount: nextSalary?.amount ?? 0,
    cashBeforeSalaryBaseline,
    cashBeforeSalarySimulated,
    salaryCoveredAfterSim: nextSalary
      ? cashBeforeSalarySimulated >= nextSalary.amount
      : true,
    collectionDateChanges,
    simulatedForecast,
  };
}
