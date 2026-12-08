import { norm, round2 } from './dateUtils';
import { calculateDueDate, calculatePaidDelayDays } from './dueDate';
import { computeDelayTrendSlope } from './predict';
import type { Invoice, RiskBand, RiskResult } from './types';

/**
 * Calculates a 0–100 buyer payment risk score using 5 normalized factors:
 *
 *   score = 35 × norm(avgDaysLate, 0, 60)
 *         + 20 × norm(lateTrend, 0, 10)
 *         + 15 × partialRatio
 *         + 15 × disputeRatio
 *         + 15 × exposureShare
 *
 * Bands:
 *   - Below 35: Reliable
 *   - 35–65: Watch
 *   - Above 65: High risk
 *
 * Handles buyers with zero payment history gracefully without generating misleading statements.
 */
export function calculateBuyerRisk(
  buyerInvoices: Invoice[],
  totalPortfolioPending: number,
  today: string,
): RiskResult {
  if (buyerInvoices.length === 0) {
    return {
      score: 0,
      band: 'Reliable',
      avgDaysLate: 0,
      lateTrend: 0,
      partialRatio: 0,
      disputeRatio: 0,
      exposureShare: 0,
      lateFrequencyRatio: 0,
      insufficientData: true,
      recommendedAction: 'Record invoices and completed payments to build a risk indicator.',
      factors: [],
      reasons: ['No invoice history available yet.'],
      hasHistory: false,
    };
  }

  const paidEntries: Array<{ paidDate: string; invoiceNo: string; delay: number }> = [];
  const activeOverdueDelays: number[] = [];
  let buyerPending = 0;
  let partialCount = 0;
  let disputedCount = 0;

  for (const inv of buyerInvoices) {
    const due = calculateDueDate(inv, today);
    if (inv.disputed) {
      disputedCount += 1;
    }
    if (!due.isPaid) {
      buyerPending += due.outstanding;
      if (inv.amountPaid > 0 && inv.amountPaid < inv.amount) {
        partialCount += 1;
      }
      if (due.daysLate > 0) {
        activeOverdueDelays.push(due.daysLate);
      }
    } else {
      const delay = calculatePaidDelayDays(inv);
      if (delay !== null && inv.paidDate) {
        paidEntries.push({
          paidDate: inv.paidDate,
          invoiceNo: inv.invoiceNo,
          delay,
        });
      }
    }
  }

  paidEntries.sort((a, b) => {
    if (a.paidDate !== b.paidDate) return a.paidDate < b.paidDate ? -1 : 1;
    return a.invoiceNo < b.invoiceNo ? -1 : a.invoiceNo > b.invoiceNo ? 1 : 0;
  });

  const paidDelays = paidEntries.map((e) => e.delay);
  const hasPaidHistory = paidDelays.length > 0;
  const hasHistory = hasPaidHistory || activeOverdueDelays.length > 0;
  const insufficientData = paidDelays.length < 2 && activeOverdueDelays.length === 0;

  // Combine historical paid delays with active overdue delays when no paid history exists;
  // when paid history exists, include active delays that are already late so severely stalled buyers register accurately.
  const delaySamples = [...paidDelays, ...activeOverdueDelays];
  const avgDaysLate =
    delaySamples.length > 0
      ? round2(delaySamples.reduce((acc, v) => acc + v, 0) / delaySamples.length)
      : 0;
  const lateSampleCount = delaySamples.filter((d) => d > 0).length;
  const lateFrequencyRatio =
    delaySamples.length > 0 ? round2(lateSampleCount / delaySamples.length) : 0;

  const lateTrend = paidDelays.length >= 2 ? computeDelayTrendSlope(paidDelays) : 0;
  const totalCount = buyerInvoices.length;
  const partialRatio = round2(partialCount / totalCount);
  const disputeRatio = round2(disputedCount / totalCount);
  const exposureShare =
    totalPortfolioPending > 0
      ? round2(Math.min(1, Math.max(0, buyerPending / totalPortfolioPending)))
      : 0;

  const delayPoints = round2(35 * norm(avgDaysLate, 0, 60));
  const trendPoints = round2(20 * norm(lateTrend, 0, 10));
  const partialPoints = round2(15 * norm(partialRatio, 0, 1));
  const disputePoints = round2(15 * norm(disputeRatio, 0, 1));
  const exposurePoints = round2(15 * norm(exposureShare, 0, 1));

  const rawScore =
    delayPoints + trendPoints + partialPoints + disputePoints + exposurePoints;

  const score = Math.round(rawScore);

  let band: RiskBand;
  if (score < 35) {
    band = 'Reliable';
  } else if (score <= 65) {
    band = 'Watch';
  } else {
    band = 'High risk';
  }

  const reasons: string[] = [];

  if (!hasPaidHistory && activeOverdueDelays.length === 0) {
    reasons.push('No past payment delays recorded yet (limited history).');
  } else if (avgDaysLate >= 1) {
    reasons.push(`Pays ${Math.round(avgDaysLate)} days late on average.`);
  } else {
    reasons.push('Consistent on-time payment track record.');
  }

  if (paidDelays.length >= 2 && lateTrend >= 1) {
    const roundedTrend = Math.round(lateTrend);
    reasons.push(
      `Getting slower: ${roundedTrend} additional ${roundedTrend === 1 ? 'day' : 'days'} each invoice.`,
    );
  } else if (paidDelays.length >= 2 && lateTrend <= -1) {
    reasons.push(
      `Improving: paying ${Math.abs(Math.round(lateTrend))} days faster per invoice.`,
    );
  }

  if (partialCount > 0) {
    reasons.push(
      `${partialCount} unpaid ${partialCount === 1 ? 'invoice has' : 'invoices have'} partial payments pending.`,
    );
  }

  if (disputedCount > 0) {
    reasons.push(
      `${disputedCount} ${disputedCount === 1 ? 'invoice is' : 'invoices are'} marked disputed.`,
    );
  }

  const sharePct = Math.round(exposureShare * 100);
  if (sharePct >= 15) {
    reasons.push(`${sharePct}% of your pending money.`);
  }

  let recommendedAction: string;
  if (insufficientData) {
    recommendedAction =
      'New buyer with limited history — send a polite pre-due heads-up and monitor first settlement.';
  } else if (disputedCount > 0 && buyerPending > 0) {
    recommendedAction =
      'Resolve documented dispute first and preserve delivery/acceptance evidence before escalating.';
  } else if (band === 'High risk') {
    recommendedAction =
      sharePct > 30
        ? 'High concentration + high delay risk: call decision-maker personally, request part-payment, and organize evidence pack.'
        : 'Escalate follow-up immediately, request a confirmed payment date, and prepare MSME case pack if >30 days late.';
  } else if (band === 'Watch') {
    recommendedAction =
      'Follow up proactively with a professional reminder and schedule a check-in within 3–5 business days.';
  } else {
    recommendedAction =
      buyerPending > 0
        ? 'Maintain goodwill with a friendly reminder 2–3 days before the statutory due date.'
        : 'No open balance. Continue standard credit terms.';
  }

  const factors: RiskResult['factors'] = [
    {
      key: 'avgDelay',
      label: 'Average payment delay',
      weight: 35,
      points: delayPoints,
      rawSummary:
        delaySamples.length > 0
          ? `${avgDaysLate}d avg (${lateSampleCount}/${delaySamples.length} late)`
          : 'No delay history yet',
    },
    {
      key: 'trend',
      label: 'Recent delay trend',
      weight: 20,
      points: trendPoints,
      rawSummary:
        paidDelays.length >= 2
          ? `${lateTrend >= 0 ? '+' : ''}${lateTrend}d/invoice slope`
          : 'Needs >= 2 paid invoices',
    },
    {
      key: 'partial',
      label: 'Partial-payment ratio',
      weight: 15,
      points: partialPoints,
      rawSummary: `${partialCount} of ${totalCount} invoices partial`,
    },
    {
      key: 'dispute',
      label: 'Dispute ratio',
      weight: 15,
      points: disputePoints,
      rawSummary: `${disputedCount} of ${totalCount} invoices disputed`,
    },
    {
      key: 'exposure',
      label: 'Portfolio exposure share',
      weight: 15,
      points: exposurePoints,
      rawSummary: `${sharePct}% of total pending`,
    },
  ];

  return {
    score,
    band,
    avgDaysLate,
    lateTrend,
    partialRatio,
    disputeRatio,
    exposureShare,
    lateFrequencyRatio,
    insufficientData,
    recommendedAction,
    factors,
    reasons,
    hasHistory,
  };
}
