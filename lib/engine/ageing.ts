import { diffDays, fromPaise, round2, toPaise } from './dateUtils';
import { calculateDueDate } from './dueDate';
import type { AgeingBucket, AgeingResult, Invoice } from './types';

/**
 * Computes receivable ageing buckets for unpaid invoices (based on days late past due date,
 * with not-yet-due invoices grouped into 0–15 days current bucket) and average days to receive
 * payment across paid invoices with a recorded paidDate.
 * Uses integer paise accumulation to eliminate cumulative floating-point rounding drift.
 */
export function calculateAgeing(invoices: Invoice[], today: string): AgeingResult {
  const buckets: AgeingBucket[] = [
    { key: '0-15', label: '0–15 days', count: 0, amount: 0, share: 0 },
    { key: '16-45', label: '16–45 days', count: 0, amount: 0, share: 0 },
    { key: '46-90', label: '46–90 days', count: 0, amount: 0, share: 0 },
    { key: '90+', label: 'More than 90 days', count: 0, amount: 0, share: 0 },
  ];
  const bucketPaise = [0, 0, 0, 0];

  let totalUnpaidPaise = 0;
  let paidDaysSum = 0;
  let paidSampleCount = 0;

  for (const inv of invoices) {
    const due = calculateDueDate(inv, today);
    if (due.isPaid) {
      if (inv.paidDate) {
        const dtp = Math.max(0, diffDays(inv.invoiceDate, inv.paidDate));
        paidDaysSum += dtp;
        paidSampleCount += 1;
      }
      continue;
    }

    const outPaise = toPaise(due.outstanding);
    totalUnpaidPaise += outPaise;
    const bucketIdx =
      due.daysLate <= 15 ? 0 : due.daysLate <= 45 ? 1 : due.daysLate <= 90 ? 2 : 3;
    buckets[bucketIdx].count += 1;
    bucketPaise[bucketIdx] += outPaise;
  }

  const totalUnpaid = fromPaise(totalUnpaidPaise);
  for (let i = 0; i < buckets.length; i += 1) {
    buckets[i].amount = fromPaise(bucketPaise[i]);
    buckets[i].share = totalUnpaidPaise > 0 ? round2(bucketPaise[i] / totalUnpaidPaise) : 0;
  }

  const averageDaysToReceivePayment =
    paidSampleCount > 0 ? round2(paidDaysSum / paidSampleCount) : null;

  return {
    buckets,
    totalUnpaid,
    averageDaysToReceivePayment,
    paidSampleCount,
  };
}
