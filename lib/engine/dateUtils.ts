/**
 * Pure UTC date utilities for deterministic YYYY-MM-DD calculations.
 * Never calls Date.now() or new Date() without explicit arguments.
 */

const MS_PER_DAY = 86_400_000;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const sign = value < 0 ? -1 : 1;
  const rounded = (sign * Math.round((Math.abs(value) + Number.EPSILON) * 100)) / 100;
  return rounded === 0 ? 0 : rounded;
}

/** Converts INR rupees to integer minor units (paise) for exact addition/subtraction. */
export function toPaise(rupees: number): number {
  if (!Number.isFinite(rupees)) return 0;
  const sign = rupees < 0 ? -1 : 1;
  const p = sign * Math.round((Math.abs(rupees) + Number.EPSILON) * 100);
  return p === 0 ? 0 : p;
}

/** Converts integer minor units (paise) back to INR rupees (2 decimal places). */
export function fromPaise(paise: number): number {
  if (!Number.isFinite(paise)) return 0;
  const val = Math.round(paise) / 100;
  return val === 0 ? 0 : val;
}

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function norm(value: number, min: number, max: number): number {
  if (max <= min) return 0;
  return clamp((value - min) / (max - min), 0, 1);
}

export function isValidIsoDate(dateStr: string): boolean {
  if (!ISO_DATE_RE.test(dateStr)) return false;
  const [yStr, mStr, dStr] = dateStr.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

export function parseIsoDateToUtcMs(dateStr: string): number {
  if (!isValidIsoDate(dateStr)) {
    throw new Error(`Invalid ISO date string: "${dateStr}"`);
  }
  const [yStr, mStr, dStr] = dateStr.split('-');
  return Date.UTC(Number(yStr), Number(mStr) - 1, Number(dStr));
}

export function formatUtcMsToIso(ms: number): string {
  const dt = new Date(ms);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(dateStr: string, days: number): string {
  const wholeDays = Math.round(days);
  const ms = parseIsoDateToUtcMs(dateStr) + wholeDays * MS_PER_DAY;
  return formatUtcMsToIso(ms);
}

/**
 * Returns (toDate - fromDate) in whole UTC days.
 * Positive when toDate is after fromDate.
 */
export function diffDays(fromDate: string, toDate: string): number {
  const fromMs = parseIsoDateToUtcMs(fromDate);
  const toMs = parseIsoDateToUtcMs(toDate);
  return Math.round((toMs - fromMs) / MS_PER_DAY);
}

export function daysInMonth(year: number, month1Based: number): number {
  return new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
}

export function getDateParts(dateStr: string): { year: number; month: number; day: number } {
  if (!isValidIsoDate(dateStr)) {
    throw new Error(`Invalid ISO date string: "${dateStr}"`);
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  return { year: y, month: m, day: d };
}

export function maxIsoDate(a: string, b: string): string {
  return diffDays(a, b) >= 0 ? b : a;
}

export function minIsoDate(a: string, b: string): string {
  return diffDays(a, b) <= 0 ? b : a;
}

const SHORT_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
] as const;

const LONG_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const;

export function formatHumanDate(dateStr: string, longMonth = false): string {
  if (!isValidIsoDate(dateStr)) return dateStr;
  const { year, month, day } = getDateParts(dateStr);
  const label = longMonth ? LONG_MONTHS[month - 1] : SHORT_MONTHS[month - 1];
  return `${day} ${label} ${year}`;
}

export function formatShortDate(dateStr: string): string {
  if (!isValidIsoDate(dateStr)) return dateStr;
  const { month, day } = getDateParts(dateStr);
  return `${day} ${SHORT_MONTHS[month - 1]}`;
}

/**
 * Formats INR values using Indian numbering system (Lakhs / Crores or exact ₹).
 */
export function formatINR(amount: number, decimals = 0): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const negative = safe < 0;
  const abs = Math.abs(safe);
  const fixed = abs.toFixed(decimals);
  const [intPart, decPart] = fixed.split('.');

  let formattedInt: string;
  if (intPart.length <= 3) {
    formattedInt = intPart;
  } else {
    const last3 = intPart.slice(-3);
    const rest = intPart.slice(0, -3);
    const groupedRest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    formattedInt = `${groupedRest},${last3}`;
  }

  const sign = negative ? '-' : '';
  return decPart !== undefined ? `${sign}₹${formattedInt}.${decPart}` : `${sign}₹${formattedInt}`;
}

export function formatCompactINR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  if (abs >= 1_00_00_000) {
    return `${sign}₹${(abs / 1_00_00_000).toFixed(2).replace(/\.00$/, '')} crore`;
  }
  if (abs >= 1_00_000) {
    return `${sign}₹${(abs / 1_00_000).toFixed(2).replace(/\.?0+$/, '')} lakh`;
  }
  return formatINR(safe, 0);
}
