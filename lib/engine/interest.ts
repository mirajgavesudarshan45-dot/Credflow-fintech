import { formatINR, round2 } from './dateUtils';
import type { InterestResult } from './types';

/** Average days per month used in compound monthly interest estimation (365 / 12 = 30.4167). */
export const DAYS_PER_MONTH = 30.4167;

/**
 * Verified Reserve Bank of India Bank Rate reference for MSMED Act Section 16 calculations.
 * Users can override `settings.bankRate` at any time if RBI announces a subsequent change.
 */
export const RBI_BANK_RATE_REFERENCE = {
  ratePercent: 6.25,
  repoRatePercent: 6.0,
  effectiveDate: '2026-12-04',
  sourceLabel: 'Reserve Bank of India (MPC Dec 2–4, 2026)',
  sourceUrl: 'https://www.rbi.org.in',
} as const;

/**
 * Calculates estimated compound monthly interest under MSMED Act Section 16.
 *
 * Formula:
 *   monthly = (3 × bankRate / 100) / 12
 *   interest = outstanding × ((1 + monthly)^(daysLate / 30.4167) - 1)
 *
 * Notes & Assumptions:
 * - Always calculated on the unpaid outstanding balance, never the original invoice amount.
 * - Rounded to 2 decimal places using half-up epsilon rounding.
 * - Marked as an estimate; verify current RBI bank rate and actual statutory applicability.
 * - If eligible is false (e.g., unregistered or trading enterprise), claimable `interest` is 0
 *   while `formulaEstimate` retains the raw mathematical figure for transparency.
 */
export function calculateInterest(
  outstanding: number,
  daysLate: number,
  bankRate: number,
  eligible = true,
): InterestResult {
  const safeOutstanding = Number.isFinite(outstanding) ? round2(Math.max(0, outstanding)) : 0;
  const safeDays = Number.isFinite(daysLate) ? Math.max(0, Math.floor(daysLate)) : 0;
  const safeBankRate = Number.isFinite(bankRate) ? Math.max(0, bankRate) : 0;

  const annualEffectiveRate = round2(3 * safeBankRate);
  const monthlyRate = (3 * safeBankRate / 100) / 12;

  if (safeOutstanding <= 0 || safeDays <= 0 || monthlyRate <= 0) {
    const explanation =
      safeOutstanding <= 0
        ? 'No unpaid balance remaining.'
        : safeDays <= 0
          ? 'Not overdue yet, so estimated statutory interest is ₹0.'
          : 'Bank rate is 0%, so estimated statutory interest is ₹0.';
    return {
      monthlyRate,
      annualEffectiveRate,
      interest: 0,
      formulaEstimate: 0,
      daysLate: safeDays,
      outstanding: safeOutstanding,
      eligible,
      explanation,
    };
  }

  const months = safeDays / DAYS_PER_MONTH;
  const rawInterest = safeOutstanding * (Math.pow(1 + monthlyRate, months) - 1);
  const formulaEstimate = round2(rawInterest);
  const claimableInterest = eligible ? formulaEstimate : 0;

  const explanation = eligible
    ? `Estimated at 3 × ${safeBankRate}% (${annualEffectiveRate}% p.a., compounded monthly) on ${formatINR(safeOutstanding)} for ${safeDays} days late: ${formatINR(formulaEstimate, 2)}.`
    : `Your business settings indicate MSMED Section 16 interest may not apply. Claimable interest is set to ₹0 (informational formula figure would be ${formatINR(formulaEstimate, 2)}).`;

  return {
    monthlyRate,
    annualEffectiveRate,
    interest: claimableInterest,
    formulaEstimate,
    daysLate: safeDays,
    outstanding: safeOutstanding,
    eligible,
    explanation,
  };
}
