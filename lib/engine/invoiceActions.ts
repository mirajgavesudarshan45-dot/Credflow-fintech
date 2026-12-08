import { diffDays, fromPaise, isValidIsoDate, round2, toPaise } from './dateUtils';
import type { Invoice, PaymentRecord } from './types';

export interface InvoiceMutationResult {
  ok: true;
  invoices: Invoice[];
  updated: Invoice;
}

export interface InvoiceMutationError {
  ok: false;
  error: string;
}

export type InvoiceMutationOutcome = InvoiceMutationResult | InvoiceMutationError;

export interface RecordPaymentInput {
  invoiceNo: string;
  amount: number;
  date: string; // YYYY-MM-DD
  mode?: PaymentRecord['mode'];
  note?: string;
  recordId: string;
}

/**
 * Validates and creates or updates an invoice in a pure, deterministic manner.
 * Prevents duplicate invoice numbers (case-insensitive) when creating or renaming.
 */
export function upsertInvoice(
  existing: Invoice[],
  candidate: Invoice,
  editingOriginalNo?: string | null,
): InvoiceMutationOutcome {
  const cleanNo = candidate.invoiceNo.trim();
  const cleanBuyer = candidate.buyerName.trim();

  if (!cleanNo) return { ok: false, error: 'Invoice number is required.' };
  if (cleanNo.length > 40) return { ok: false, error: 'Invoice number cannot exceed 40 characters.' };
  if (!cleanBuyer) return { ok: false, error: 'Buyer name is required.' };
  if (cleanBuyer.length > 60) return { ok: false, error: 'Buyer name cannot exceed 60 characters.' };

  if (!isValidIsoDate(candidate.invoiceDate)) {
    return { ok: false, error: 'Invoice date must be a valid YYYY-MM-DD date.' };
  }
  if (candidate.acceptanceDate && !isValidIsoDate(candidate.acceptanceDate)) {
    return { ok: false, error: 'Acceptance date must be a valid YYYY-MM-DD date.' };
  }
  if (
    candidate.acceptanceDate &&
    diffDays(candidate.invoiceDate, candidate.acceptanceDate) < 0
  ) {
    return { ok: false, error: 'Acceptance date cannot be earlier than invoice date.' };
  }
  if (!Number.isFinite(candidate.amount) || candidate.amount <= 0) {
    return { ok: false, error: 'Invoice amount must be greater than ₹0.' };
  }
  if (!Number.isFinite(candidate.amountPaid) || candidate.amountPaid < 0) {
    return { ok: false, error: 'Amount paid cannot be negative.' };
  }
  const roundedAmount = round2(candidate.amount);
  const roundedPaid = round2(candidate.amountPaid);

  if (roundedAmount <= 0) {
    return { ok: false, error: 'Invoice amount must be at least ₹0.01.' };
  }
  if (roundedPaid > roundedAmount) {
    return { ok: false, error: 'Amount paid cannot exceed the invoice amount.' };
  }
  if (
    candidate.agreedCreditDays !== null &&
    (!Number.isInteger(candidate.agreedCreditDays) ||
      candidate.agreedCreditDays < 1 ||
      candidate.agreedCreditDays > 365)
  ) {
    return { ok: false, error: 'Agreed credit days must be a whole number between 1 and 365.' };
  }
  if (candidate.paidDate && !isValidIsoDate(candidate.paidDate)) {
    return { ok: false, error: 'Paid date must be a valid YYYY-MM-DD date.' };
  }
  if (candidate.paidDate && diffDays(candidate.invoiceDate, candidate.paidDate) < 0) {
    return { ok: false, error: 'Paid date cannot be earlier than invoice date.' };
  }

  const normalizedNew = cleanNo.toLowerCase();
  const normalizedOrig = editingOriginalNo ? editingOriginalNo.trim().toLowerCase() : null;

  const hasDuplicate = existing.some((inv) => {
    const invKey = inv.invoiceNo.trim().toLowerCase();
    if (normalizedOrig && invKey === normalizedOrig) return false;
    return invKey === normalizedNew;
  });

  if (hasDuplicate) {
    return {
      ok: false,
      error: `Duplicate invoice number "${cleanNo}". Each invoice must have a unique number.`,
    };
  }

  const sanitized: Invoice = {
    invoiceNo: cleanNo,
    buyerName: cleanBuyer,
    invoiceDate: candidate.invoiceDate,
    acceptanceDate: candidate.acceptanceDate || null,
    amount: roundedAmount,
    amountPaid: roundedPaid,
    agreedCreditDays: candidate.hasWrittenAgreement ? candidate.agreedCreditDays : null,
    hasWrittenAgreement: candidate.hasWrittenAgreement,
    disputed: candidate.disputed,
    paidDate: roundedPaid >= roundedAmount ? candidate.paidDate : null,
    ...(candidate.paymentHistory && candidate.paymentHistory.length > 0
      ? { paymentHistory: candidate.paymentHistory }
      : {}),
  };

  if (normalizedOrig) {
    const idx = existing.findIndex((i) => i.invoiceNo.trim().toLowerCase() === normalizedOrig);
    if (idx === -1) {
      return { ok: false, error: `Invoice "${editingOriginalNo}" was not found.` };
    }
    const next = [...existing];
    next[idx] = sanitized;
    return { ok: true, invoices: next, updated: sanitized };
  }

  return { ok: true, invoices: [sanitized, ...existing], updated: sanitized };
}

/**
 * Records a partial or full payment against an existing invoice and appends a PaymentRecord.
 * Automatically sets `paidDate` once cumulative `amountPaid` covers `amount`.
 */
export function recordInvoicePayment(
  existing: Invoice[],
  input: RecordPaymentInput,
): InvoiceMutationOutcome {
  const idx = existing.findIndex(
    (i) => i.invoiceNo.trim().toLowerCase() === input.invoiceNo.trim().toLowerCase(),
  );
  if (idx === -1) {
    return { ok: false, error: `Invoice "${input.invoiceNo}" was not found.` };
  }

  const target = existing[idx];
  const amountPaise = toPaise(target.amount);
  const paidPaise = toPaise(target.amountPaid);
  const remainingPaise = Math.max(0, amountPaise - paidPaise);
  const remaining = fromPaise(remainingPaise);

  if (remainingPaise <= 0) {
    return { ok: false, error: `Invoice "${target.invoiceNo}" is already fully paid.` };
  }
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    return { ok: false, error: 'Payment amount must be greater than ₹0.' };
  }
  const paymentPaise = toPaise(input.amount);
  const paymentAmount = fromPaise(paymentPaise);
  if (paymentPaise <= 0) {
    return { ok: false, error: 'Payment amount must be at least ₹0.01.' };
  }
  if (paymentPaise > remainingPaise) {
    return {
      ok: false,
      error: `Payment exceeds remaining balance (₹${remaining.toLocaleString('en-IN')}).`,
    };
  }
  if (!isValidIsoDate(input.date)) {
    return { ok: false, error: 'Payment date must be a valid YYYY-MM-DD date.' };
  }
  if (diffDays(target.invoiceDate, input.date) < 0) {
    return { ok: false, error: 'Payment date cannot be earlier than the invoice date.' };
  }

  const nextPaidPaise = Math.min(amountPaise, paidPaise + paymentPaise);
  const nextPaid = fromPaise(nextPaidPaise);
  const isNowFull = nextPaidPaise >= amountPaise;
  const cleanNote = input.note?.trim().slice(0, 120);

  const entry: PaymentRecord = {
    id: input.recordId,
    date: input.date,
    amount: paymentAmount,
    mode: input.mode ?? 'NEFT',
    ...(cleanNote ? { note: cleanNote } : {}),
  };

  const updated: Invoice = {
    ...target,
    amountPaid: nextPaid,
    paidDate: isNowFull ? input.date : target.paidDate,
    paymentHistory: [...(target.paymentHistory ?? []), entry],
  };

  const next = [...existing];
  next[idx] = updated;
  return { ok: true, invoices: next, updated };
}

/**
 * Deletes an invoice by invoice number (case-insensitive).
 */
export function deleteInvoiceByNo(existing: Invoice[], invoiceNo: string): Invoice[] {
  const key = invoiceNo.trim().toLowerCase();
  return existing.filter((inv) => inv.invoiceNo.trim().toLowerCase() !== key);
}
