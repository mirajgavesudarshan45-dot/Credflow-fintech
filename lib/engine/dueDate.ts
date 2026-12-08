import { addDays, diffDays, fromPaise, toPaise } from './dateUtils';
import type { DueDateResult, Invoice } from './types';

/**
 * Calculates the statutory payment due date under MSMED Act Section 15.
 *
 * Rules:
 * - Effective acceptance date = acceptanceDate ?? invoiceDate.
 * - If written agreement exists with agreedCreditDays > 0:
 *   dueDate = acceptanceDate + min(agreedCreditDays, 45).
 *   If agreedCreditDays > 45, cappedByLaw = true.
 * - Otherwise (no written agreement or no agreed credit period):
 *   dueDate = acceptanceDate + 15 days (appointed day rule).
 * - A fully paid invoice is never treated as overdue (daysLate = 0).
 */
export function calculateDueDate(invoice: Invoice, today: string): DueDateResult {
  const effectiveAcceptanceDate = invoice.acceptanceDate ?? invoice.invoiceDate;

  let effectiveCreditDays = 15;
  let cappedByLaw = false;

  if (
    invoice.hasWrittenAgreement &&
    invoice.agreedCreditDays !== null &&
    Number.isFinite(invoice.agreedCreditDays) &&
    invoice.agreedCreditDays > 0
  ) {
    const wholeAgreed = Math.floor(invoice.agreedCreditDays);
    if (wholeAgreed > 45) {
      effectiveCreditDays = 45;
      cappedByLaw = true;
    } else {
      effectiveCreditDays = wholeAgreed;
    }
  }

  const dueDate = addDays(effectiveAcceptanceDate, effectiveCreditDays);
  const amountPaise = Math.max(0, toPaise(invoice.amount));
  const paidPaise = Math.max(0, toPaise(invoice.amountPaid));
  const outstanding = fromPaise(Math.max(0, amountPaise - paidPaise));
  const isPaid = outstanding <= 0;

  if (isPaid) {
    return {
      effectiveAcceptanceDate,
      dueDate,
      effectiveCreditDays,
      cappedByLaw,
      outstanding: 0,
      isPaid: true,
      isOverdue: false,
      daysLate: 0,
      daysUntilDue: 0,
    };
  }

  const rawDiffFromDue = diffDays(dueDate, today);
  const daysLate = Math.max(0, rawDiffFromDue);
  const daysUntilDue = diffDays(today, dueDate);

  return {
    effectiveAcceptanceDate,
    dueDate,
    effectiveCreditDays,
    cappedByLaw,
    outstanding,
    isPaid: false,
    isOverdue: daysLate > 0,
    daysLate,
    daysUntilDue,
  };
}

/**
 * Calculates historical payment delay (in days after statutory due date)
 * for a paid invoice that records a paidDate. Returns null if not paid or missing paidDate.
 */
export function calculatePaidDelayDays(invoice: Invoice): number | null {
  const amountPaise = Math.max(0, toPaise(invoice.amount));
  const paidPaise = Math.max(0, toPaise(invoice.amountPaid));
  const outstanding = fromPaise(Math.max(0, amountPaise - paidPaise));
  if (outstanding > 0 || !invoice.paidDate) {
    return null;
  }
  const effectiveAcceptanceDate = invoice.acceptanceDate ?? invoice.invoiceDate;
  const effectiveCreditDays =
    invoice.hasWrittenAgreement &&
    invoice.agreedCreditDays !== null &&
    invoice.agreedCreditDays > 0
      ? Math.min(Math.floor(invoice.agreedCreditDays), 45)
      : 15;

  const dueDate = addDays(effectiveAcceptanceDate, effectiveCreditDays);
  return Math.max(0, diffDays(dueDate, invoice.paidDate));
}
