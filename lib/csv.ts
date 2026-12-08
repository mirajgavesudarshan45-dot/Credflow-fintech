import Papa from 'papaparse';
import { diffDays, isValidIsoDate, round2 } from './engine/dateUtils';
import type { Invoice } from './engine/types';
import { CSV_HEADERS } from './sampleData';
import { sanitizeBuyerName, sanitizeInvoiceNo } from './validation';

export const MAX_CSV_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_CSV_ROWS = 5_000;
export const MAX_CSV_COLUMNS = 30;
const UNSAFE_FILENAME_RE = /(?:[/\\]|\.\.|\u0000)/;
const LEADING_FORMULA_RE = /^[=+\-@\t\r]+/;

export interface CsvRowError {
  rowNumber: number; // 1-based including header (first data row is row 2)
  invoiceNo?: string;
  field: string;
  message: string;
  fixHint: string;
}

export interface CsvImportResult {
  validInvoices: Invoice[];
  errors: CsvRowError[];
  totalRows: number;
  fatalError: string | null;
}

function parseBooleanCell(raw: string): boolean | null {
  const val = raw.trim().toLowerCase();
  if (val === '' || val === 'false' || val === 'no' || val === '0' || val === 'n') {
    return false;
  }
  if (val === 'true' || val === 'yes' || val === '1' || val === 'y') {
    return true;
  }
  return null;
}

function parseNumberCell(raw: string): number | null {
  const cleaned = raw.trim().replace(/[₹,\s]/g, '');
  if (cleaned === '') return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

/**
 * Validates file metadata before reading contents (CSV extension/type and <= 2 MB).
 */
export function validateCsvFileMeta(file: { name: string; size: number; type?: string }): string | null {
  const trimmedName = file.name.trim();
  if (!trimmedName || trimmedName.length > 180 || UNSAFE_FILENAME_RE.test(trimmedName)) {
    return 'Invalid filename. Rename the file without slashes or ".." path sequences and try again.';
  }
  const lower = trimmedName.toLowerCase();
  const allowedType =
    !file.type ||
    file.type === 'text/csv' ||
    file.type === 'application/vnd.ms-excel' ||
    file.type === 'text/plain';

  if (!lower.endsWith('.csv') || !allowedType) {
    return 'Please upload a valid .csv file only. Export your ledger from Tally or Excel as CSV (UTF-8).';
  }
  if (file.size === 0) {
    return 'The uploaded CSV file is empty.';
  }
  if (file.size > MAX_CSV_BYTES) {
    return 'File exceeds the 2 MB limit. Split older paid invoices into a separate file and try again.';
  }
  return null;
}

/**
 * Pure CSV parser and row-by-row validator.
 * Imports valid rows even when other rows contain validation errors.
 */
export function parseAndValidateCsv(
  csvText: string,
  today: string,
  existingInvoiceNos: Set<string> = new Set(),
): CsvImportResult {
  if (csvText.includes('\u0000')) {
    return {
      validInvoices: [],
      errors: [],
      totalRows: 0,
      fatalError: 'The uploaded file appears to contain binary data. Export a plain UTF-8 CSV file.',
    };
  }

  const trimmed = csvText.replace(/^\uFEFF/, '').trim();
  if (!trimmed) {
    return {
      validInvoices: [],
      errors: [],
      totalRows: 0,
      fatalError: 'The CSV file is empty. Add invoice rows or download the sample CSV template.',
    };
  }

  const parsed = Papa.parse<Record<string, string>>(trimmed, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.trim().toLowerCase(),
  });

  const headers = parsed.meta.fields ?? [];
  if (headers.length > MAX_CSV_COLUMNS) {
    return {
      validInvoices: [],
      errors: [],
      totalRows: 0,
      fatalError: `CSV has ${headers.length} columns, which exceeds the ${MAX_CSV_COLUMNS}-column limit.`,
    };
  }

  const requiredHeaders: readonly string[] = ['invoice_no', 'buyer_name', 'invoice_date', 'amount'];
  const missingRequired = requiredHeaders.filter((h) => !headers.includes(h));

  if (missingRequired.length > 0) {
    return {
      validInvoices: [],
      errors: [],
      totalRows: 0,
      fatalError: `Missing required column(s): ${missingRequired.join(', ')}. Expected headers: ${CSV_HEADERS.join(', ')}.`,
    };
  }

  const rows = parsed.data;
  if (rows.length === 0) {
    return {
      validInvoices: [],
      errors: [],
      totalRows: 0,
      fatalError: 'The CSV contains headers only and no invoice rows. Add at least one invoice row and re-upload.',
    };
  }

  if (rows.length > MAX_CSV_ROWS) {
    return {
      validInvoices: [],
      errors: [],
      totalRows: rows.length,
      fatalError: `CSV has ${rows.length.toLocaleString()} rows, which exceeds the 5,000-row limit.`,
    };
  }

  const validInvoices: Invoice[] = [];
  const errors: CsvRowError[] = [];
  const seenInFile = new Set<string>();

  rows.forEach((row, index) => {
    const rowNumber = index + 2; // Header is row 1
    const rowErrors: CsvRowError[] = [];

    const rawInvNo = String(row.invoice_no ?? '').trim().replace(LEADING_FORMULA_RE, '');
    const invoiceNo = sanitizeInvoiceNo(rawInvNo);
    const rawBuyer = String(row.buyer_name ?? '').trim().replace(LEADING_FORMULA_RE, '');
    const buyerName = sanitizeBuyerName(rawBuyer);
    const invoiceDate = String(row.invoice_date ?? '').trim();
    const acceptanceRaw = String(row.acceptance_date ?? '').trim();
    const amountRaw = String(row.amount ?? '').trim();
    const amountPaidRaw = String(row.amount_paid ?? '').trim();
    const creditDaysRaw = String(row.agreed_credit_days ?? '').trim();
    const writtenRaw = String(row.has_written_agreement ?? '').trim();
    const disputedRaw = String(row.disputed ?? '').trim();
    const paidDateRaw = String(row.paid_date ?? '').trim();

    if (!invoiceNo) {
      rowErrors.push({
        rowNumber,
        field: 'invoice_no',
        message: 'Invoice number is required.',
        fixHint: 'Provide a unique invoice number such as INV-2026-001.',
      });
    } else {
      const normalizedKey = invoiceNo.toLowerCase();
      if (seenInFile.has(normalizedKey)) {
        rowErrors.push({
          rowNumber,
          invoiceNo,
          field: 'invoice_no',
          message: `Duplicate invoice number "${invoiceNo}" inside this CSV.`,
          fixHint: 'Remove the duplicate row or assign a distinct invoice number.',
        });
      } else if (existingInvoiceNos.has(normalizedKey)) {
        rowErrors.push({
          rowNumber,
          invoiceNo,
          field: 'invoice_no',
          message: `Invoice "${invoiceNo}" already exists in your ledger.`,
          fixHint: 'Remove already-imported invoices or clear existing data first.',
        });
      }
    }

    if (!buyerName) {
      rowErrors.push({
        rowNumber,
        invoiceNo: invoiceNo || undefined,
        field: 'buyer_name',
        message: 'Buyer name is required.',
        fixHint: 'Enter the buyer company name (up to 60 characters).',
      });
    }

    if (!invoiceDate || !isValidIsoDate(invoiceDate)) {
      rowErrors.push({
        rowNumber,
        invoiceNo: invoiceNo || undefined,
        field: 'invoice_date',
        message: `Invalid invoice date "${invoiceDate || '(blank)'}".`,
        fixHint: 'Use YYYY-MM-DD format (for example, 2026-10-15).',
      });
    } else if (diffDays(today, invoiceDate) > 0) {
      rowErrors.push({
        rowNumber,
        invoiceNo: invoiceNo || undefined,
        field: 'invoice_date',
        message: `Invoice date ${invoiceDate} is in the future (after ${today}).`,
        fixHint: 'Correct the invoice date so it is on or before today.',
      });
    }

    let acceptanceDate: string | null = null;
    if (acceptanceRaw !== '') {
      if (!isValidIsoDate(acceptanceRaw)) {
        rowErrors.push({
          rowNumber,
          invoiceNo: invoiceNo || undefined,
          field: 'acceptance_date',
          message: `Invalid acceptance date "${acceptanceRaw}".`,
          fixHint: 'Use YYYY-MM-DD format or leave blank to use invoice_date.',
        });
      } else {
        acceptanceDate = acceptanceRaw;
        if (isValidIsoDate(invoiceDate) && diffDays(invoiceDate, acceptanceDate) < 0) {
          rowErrors.push({
            rowNumber,
            invoiceNo: invoiceNo || undefined,
            field: 'acceptance_date',
            message: `Acceptance date (${acceptanceDate}) cannot precede invoice date (${invoiceDate}).`,
            fixHint: 'Set acceptance_date on or after invoice_date, or leave it blank.',
          });
        }
      }
    }

    const amount = parseNumberCell(amountRaw);
    if (amount === null || amount <= 0) {
      rowErrors.push({
        rowNumber,
        invoiceNo: invoiceNo || undefined,
        field: 'amount',
        message: `Amount "${amountRaw || '(blank)'}" must be greater than zero.`,
        fixHint: 'Enter a positive numeric amount in INR (e.g. 250000).',
      });
    }

    let amountPaid = 0;
    if (amountPaidRaw !== '') {
      const parsedPaid = parseNumberCell(amountPaidRaw);
      if (parsedPaid === null || parsedPaid < 0) {
        rowErrors.push({
          rowNumber,
          invoiceNo: invoiceNo || undefined,
          field: 'amount_paid',
          message: `Invalid amount paid "${amountPaidRaw}".`,
          fixHint: 'Enter 0 or a positive number.',
        });
      } else {
        amountPaid = round2(parsedPaid);
        if (amount !== null && amountPaid > round2(amount)) {
          rowErrors.push({
            rowNumber,
            invoiceNo: invoiceNo || undefined,
            field: 'amount_paid',
            message: `Amount paid (${amountPaid}) cannot exceed invoice amount (${round2(amount)}).`,
            fixHint: 'Check for extra zeros or split advance payments separately.',
          });
        }
      }
    }

    let agreedCreditDays: number | null = null;
    if (creditDaysRaw !== '') {
      const parsedDays = parseNumberCell(creditDaysRaw);
      if (parsedDays === null || !Number.isInteger(parsedDays) || parsedDays <= 0 || parsedDays > 365) {
        rowErrors.push({
          rowNumber,
          invoiceNo: invoiceNo || undefined,
          field: 'agreed_credit_days',
          message: `Invalid credit days "${creditDaysRaw}".`,
          fixHint: 'Enter a whole number between 1 and 365, or leave blank.',
        });
      } else {
        agreedCreditDays = parsedDays;
      }
    }

    const hasWrittenAgreement = parseBooleanCell(writtenRaw);
    if (hasWrittenAgreement === null) {
      rowErrors.push({
        rowNumber,
        invoiceNo: invoiceNo || undefined,
        field: 'has_written_agreement',
        message: `Unrecognized value "${writtenRaw}" for has_written_agreement.`,
        fixHint: 'Use true/false or yes/no.',
      });
    }

    const disputed = parseBooleanCell(disputedRaw);
    if (disputed === null) {
      rowErrors.push({
        rowNumber,
        invoiceNo: invoiceNo || undefined,
        field: 'disputed',
        message: `Unrecognized value "${disputedRaw}" for disputed.`,
        fixHint: 'Use true/false or yes/no.',
      });
    }

    let paidDate: string | null = null;
    if (paidDateRaw !== '') {
      if (!isValidIsoDate(paidDateRaw)) {
        rowErrors.push({
          rowNumber,
          invoiceNo: invoiceNo || undefined,
          field: 'paid_date',
          message: `Invalid paid date "${paidDateRaw}".`,
          fixHint: 'Use YYYY-MM-DD format or leave blank for unpaid invoices.',
        });
      } else {
        paidDate = paidDateRaw;
        if (isValidIsoDate(invoiceDate) && diffDays(invoiceDate, paidDate) < 0) {
          rowErrors.push({
            rowNumber,
            invoiceNo: invoiceNo || undefined,
            field: 'paid_date',
            message: `Paid date (${paidDate}) cannot precede invoice date (${invoiceDate}).`,
            fixHint: 'Ensure paid_date is on or after invoice_date.',
          });
        }
      }
    }

    if (rowErrors.length > 0) {
      errors.push(...rowErrors);
      return;
    }

    seenInFile.add(invoiceNo.toLowerCase());
    validInvoices.push({
      invoiceNo,
      buyerName,
      invoiceDate,
      acceptanceDate,
      amount: round2(amount as number),
      amountPaid,
      agreedCreditDays,
      hasWrittenAgreement: hasWrittenAgreement as boolean,
      disputed: disputed as boolean,
      paidDate,
    });
  });

  return {
    validInvoices,
    errors,
    totalRows: rows.length,
    fatalError: null,
  };
}
