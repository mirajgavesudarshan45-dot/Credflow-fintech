import { diffDays, getDateParts, round2 } from './dateUtils';
import type { Tax43bhResult } from './types';

/**
 * Returns the next upcoming 31 March date (inclusive of today if today is 31 March)
 * and the number of days remaining until that date.
 */
export function getNextMarch31(today: string): { date: string; daysRemaining: number } {
  const { year, month, day } = getDateParts(today);
  const targetYear = month < 3 || (month === 3 && day <= 31) ? year : year + 1;
  const march31 = `${targetYear}-03-31`;
  return {
    date: march31,
    daysRemaining: Math.max(0, diffDays(today, march31)),
  };
}

/**
 * Calculates estimated buyer income-tax deduction impact under Section 43B(h).
 *
 * Formula:
 *   taxAtRisk = overdueEligibleUnpaid × (buyerTaxRate / 100)
 *
 * IMPORTANT: This is a potential tax deduction deferral/consequence for the BUYER,
 * NOT money automatically owed to the supplier, and NOT a guaranteed tax loss.
 */
export function calculateTax43bh(
  overdueEligibleUnpaid: number,
  buyerTaxRate: number,
  taxLever: boolean,
  today: string,
): Tax43bhResult {
  const safeAmount = Number.isFinite(overdueEligibleUnpaid)
    ? round2(Math.max(0, overdueEligibleUnpaid))
    : 0;
  const safeRate = Number.isFinite(buyerTaxRate) ? Math.max(0, buyerTaxRate) : 0;
  const { date: nextMarch31Date, daysRemaining: daysUntilMarch31 } = getNextMarch31(today);

  const taxAtRisk = taxLever && safeAmount > 0 ? round2((safeAmount * safeRate) / 100) : 0;

  return {
    taxAtRisk,
    overdueEligibleAmount: taxLever ? safeAmount : 0,
    buyerTaxRate: safeRate,
    daysUntilMarch31,
    nextMarch31Date,
    applicable: taxLever,
    disclaimer:
      'Estimate of potential buyer tax deduction timing impact under Section 43B(h) if overdue beyond 31 March. This is not money owed to you and not a guaranteed tax loss.',
  };
}
