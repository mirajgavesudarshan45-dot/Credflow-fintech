import { calculateAgeing } from './ageing';
import { formatCompactINR, fromPaise, toPaise } from './dateUtils';
import { calculateDueDate } from './dueDate';
import { evaluateEligibility } from './eligibility';
import {
  calculateCashFlowForecast,
  estimateInvoiceCollectionDate,
} from './forecast';
import { calculateInterest } from './interest';
import { evaluateEscalationLadder } from './ladder';
import { predictPaymentDelay } from './predict';
import { buildCollectionQueue } from './queue';
import { calculateBuyerRisk } from './risk';
import { calculateTax43bh, getNextMarch31 } from './tax43bh';
import type {
  BusinessSettings,
  BuyerSummary,
  DashboardAnalysis,
  EnrichedInvoice,
  Invoice,
  PredictionResult,
} from './types';

/**
 * Generates a deterministic 2–3 sentence daily summary strictly from calculated engine results.
 */
export function buildSmartDailySummary(
  analysis: Omit<DashboardAnalysis, 'dailySummary'>,
): string {
  const { totals, queue, forecast } = analysis;

  if (analysis.enrichedInvoices.length === 0) {
    return 'No invoices loaded yet. Upload your Tally or Excel CSV or load sample data to see who to chase today.';
  }

  if (totals.totalPending <= 0) {
    return 'All recorded invoices are fully paid. Your receivables ledger is clear and no collection follow-ups are needed today.';
  }

  const parts: string[] = [];

  if (totals.overdueBuyerCount > 0 && totals.totalOverdue > 0) {
    const buyerWord = totals.overdueBuyerCount === 1 ? 'buyer owes' : 'buyers owe';
    parts.push(
      `${totals.overdueBuyerCount} ${buyerWord} you ${formatCompactINR(totals.totalOverdue)} in overdue payments.`,
    );
  } else {
    parts.push(
      `You have ${formatCompactINR(totals.totalPending)} pending across ${totals.unpaidInvoiceCount} active ${totals.unpaidInvoiceCount === 1 ? 'invoice' : 'invoices'}, with no overdue balances today.`,
    );
  }

  const topAction = queue[0];
  if (topAction) {
    const buyerObj = analysis.buyers.find((b) => b.buyerName === topAction.buyerName);
    if (buyerObj && buyerObj.prediction.trendSlope >= 2 && topAction.daysLate > 0) {
      parts.push(
        `Chase ${topAction.buyerName} first because its payment delays are increasing (${topAction.daysLate} days late).`,
      );
    } else if (topAction.daysLate > 0) {
      parts.push(
        `Follow up with ${topAction.buyerName} first (${formatCompactINR(topAction.outstanding)}, ${topAction.daysLate} days late).`,
      );
    } else {
      parts.push(
        `Send a friendly reminder to ${topAction.buyerName} first ahead of its upcoming due date.`,
      );
    }
  }

  const nextPayment = forecast.upcomingFixedPayments[0];
  if (nextPayment) {
    const whenText =
      nextPayment.daysFromToday === 0
        ? 'today'
        : nextPayment.daysFromToday === 1
          ? 'tomorrow'
          : `in ${nextPayment.daysFromToday} days`;
    parts.push(
      `Your ${nextPayment.label.toLowerCase()} payment of ${formatCompactINR(nextPayment.amount)} is due ${whenText}.`,
    );
  }

  return parts.join(' ');
}

/**
 * Runs the entire CredFlow financial engine deterministically for a given `today` (YYYY-MM-DD).
 */
export function analyzePortfolio(
  invoices: Invoice[],
  settings: BusinessSettings,
  today: string,
): DashboardAnalysis {
  const eligibility = evaluateEligibility(settings);
  const { date: nextMarch31Date, daysRemaining: daysUntilMarch31 } = getNextMarch31(today);

  const enrichedInvoices: EnrichedInvoice[] = invoices.map((inv) => {
    const dueInfo = calculateDueDate(inv, today);
    const interestInfo = calculateInterest(
      dueInfo.outstanding,
      dueInfo.daysLate,
      settings.bankRate,
      eligibility.interestRight,
    );
    const taxResult = calculateTax43bh(
      dueInfo.isOverdue && !inv.disputed ? dueInfo.outstanding : 0,
      settings.buyerTaxRate,
      eligibility.taxLever,
      today,
    );

    let status: EnrichedInvoice['status'];
    let statusLabel: string;

    if (dueInfo.isPaid) {
      status = 'paid';
      statusLabel = 'Paid';
    } else if (inv.disputed) {
      status = 'disputed';
      statusLabel = 'Disputed';
    } else if (dueInfo.isOverdue) {
      if (inv.amountPaid > 0) {
        status = 'partial_overdue';
        statusLabel = `Partial · ${dueInfo.daysLate}d late`;
      } else {
        status = 'overdue';
        statusLabel = `${dueInfo.daysLate}d overdue`;
      }
    } else if (dueInfo.daysUntilDue <= 3) {
      status = 'due_soon';
      statusLabel =
        dueInfo.daysUntilDue === 0
          ? 'Due today'
          : `Due in ${dueInfo.daysUntilDue}d`;
    } else if (inv.amountPaid > 0) {
      status = 'partial_upcoming';
      statusLabel = 'Partial · Upcoming';
    } else {
      status = 'upcoming';
      statusLabel = 'Upcoming';
    }

    return {
      ...inv,
      dueInfo,
      interestInfo,
      taxAtRisk: taxResult.taxAtRisk,
      status,
      statusLabel,
    };
  });

  const sumINR = (values: number[]): number =>
    fromPaise(values.reduce((acc, v) => acc + toPaise(v), 0));

  const totalInvoiced = sumINR(enrichedInvoices.map((i) => i.amount));
  const totalPaid = sumINR(enrichedInvoices.map((i) => i.amountPaid));
  const totalPending = sumINR(enrichedInvoices.map((i) => i.dueInfo.outstanding));
  const totalOverdue = sumINR(
    enrichedInvoices.map((i) => (i.dueInfo.isOverdue && !i.disputed ? i.dueInfo.outstanding : 0)),
  );
  const totalDisputed = sumINR(
    enrichedInvoices.map((i) => (!i.dueInfo.isPaid && i.disputed ? i.dueInfo.outstanding : 0)),
  );
  const totalClaimableInterest = sumINR(
    enrichedInvoices.map((i) => (!i.disputed ? i.interestInfo.interest : 0)),
  );
  const totalFormulaInterest = sumINR(
    enrichedInvoices.map((i) => (!i.disputed ? i.interestInfo.formulaEstimate : 0)),
  );
  const totalTaxAtRisk = sumINR(enrichedInvoices.map((i) => i.taxAtRisk));

  // Group invoices by buyer
  const grouped = new Map<string, EnrichedInvoice[]>();
  for (const inv of enrichedInvoices) {
    const list = grouped.get(inv.buyerName) ?? [];
    list.push(inv);
    grouped.set(inv.buyerName, list);
  }

  const predictionsByBuyer: Record<string, PredictionResult> = {};
  const buyers: BuyerSummary[] = [];

  for (const [buyerName, buyerInvs] of grouped.entries()) {
    const prediction = predictPaymentDelay(buyerInvs);
    predictionsByBuyer[buyerName] = prediction;

    const risk = calculateBuyerRisk(buyerInvs, totalPending, today);
    const unpaidInvoices = buyerInvs.filter((i) => !i.dueInfo.isPaid);
    const activeUnpaid = unpaidInvoices.filter((i) => !i.disputed);
    const paidInvoiceCount = buyerInvs.length - unpaidInvoices.length;
    const buyerOverdueCount = activeUnpaid.filter((i) => i.dueInfo.isOverdue).length;
    const disputedCount = buyerInvs.filter((i) => i.disputed && !i.dueInfo.isPaid).length;

    const buyerInvoiced = sumINR(buyerInvs.map((i) => i.amount));
    const buyerPaid = sumINR(buyerInvs.map((i) => i.amountPaid));
    const buyerPending = sumINR(unpaidInvoices.map((i) => i.dueInfo.outstanding));
    const buyerOverdue = sumINR(
      activeUnpaid.map((i) => (i.dueInfo.isOverdue ? i.dueInfo.outstanding : 0)),
    );
    const disputedPending = sumINR(
      unpaidInvoices.map((i) => (i.disputed ? i.dueInfo.outstanding : 0)),
    );
    const buyerInterest = sumINR(activeUnpaid.map((i) => i.interestInfo.interest));
    const buyerTaxAtRisk = sumINR(activeUnpaid.map((i) => i.taxAtRisk));

    const maxDaysLate =
      activeUnpaid.length > 0
        ? Math.max(...activeUnpaid.map((i) => i.dueInfo.daysLate))
        : 0;

    const sortedActiveByDue = [...activeUnpaid].sort((a, b) =>
      a.dueInfo.dueDate < b.dueInfo.dueDate ? -1 : 1,
    );
    const nearestInv = sortedActiveByDue[0] ?? null;
    const nearestDueDate = nearestInv ? nearestInv.dueInfo.dueDate : null;
    const minDaysUntilDue = nearestInv ? nearestInv.dueInfo.daysUntilDue : 0;

    const predictedPaymentDate = nearestInv
      ? estimateInvoiceCollectionDate(nearestInv, prediction, today)
      : null;

    const ladder = evaluateEscalationLadder({
      daysLate: maxDaysLate,
      daysUntilDue: minDaysUntilDue,
      riskBand: risk.band,
      exposureShare: risk.exposureShare,
      daysUntilMarch31,
      eligibility,
    });

    buyers.push({
      buyerName,
      invoiceCount: buyerInvs.length,
      unpaidInvoiceCount: unpaidInvoices.length,
      overdueInvoiceCount: buyerOverdueCount,
      paidInvoiceCount,
      disputedCount,
      totalInvoiced: buyerInvoiced,
      totalPaid: buyerPaid,
      totalPending: buyerPending,
      totalOverdue: buyerOverdue,
      disputedPending,
      maxDaysLate,
      nearestDueDate,
      totalInterest: buyerInterest,
      taxAtRisk: buyerTaxAtRisk,
      exposureShare: risk.exposureShare,
      concentrationWarning: risk.exposureShare > 0.3,
      prediction,
      predictedPaymentDate,
      risk,
      ladder,
      unpaidInvoices,
      allInvoices: buyerInvs,
    });
  }

  buyers.sort((a, b) => {
    if (b.totalOverdue !== a.totalOverdue) return b.totalOverdue - a.totalOverdue;
    if (b.totalPending !== a.totalPending) return b.totalPending - a.totalPending;
    return a.buyerName < b.buyerName ? -1 : 1;
  });

  const ageing = calculateAgeing(invoices, today);
  const forecast = calculateCashFlowForecast(
    enrichedInvoices,
    predictionsByBuyer,
    settings.openingCash,
    settings.fixedPayments,
    today,
  );
  const queue = buildCollectionQueue(
    buyers,
    forecast.upcomingFixedPayments,
    eligibility,
    daysUntilMarch31,
    5,
  );

  const overdueBuyerCount = buyers.filter((b) => b.totalOverdue > 0).length;
  const unpaidInvoiceCount = enrichedInvoices.filter((i) => !i.dueInfo.isPaid).length;
  const overdueInvoiceCount = enrichedInvoices.filter(
    (i) => i.dueInfo.isOverdue && !i.disputed,
  ).length;

  const partial = {
    today,
    eligibility,
    enrichedInvoices,
    buyers,
    ageing,
    forecast,
    queue,
    totals: {
      totalInvoiced,
      totalPaid,
      totalPending,
      totalOverdue,
      totalDisputed,
      totalClaimableInterest,
      totalFormulaInterest,
      totalTaxAtRisk,
      overdueBuyerCount,
      unpaidInvoiceCount,
      overdueInvoiceCount,
      daysUntilMarch31,
      nextMarch31Date,
    },
  };

  return {
    ...partial,
    dailySummary: buildSmartDailySummary(partial),
  };
}

export * from './types';
export * from './dateUtils';
export * from './dueDate';
export * from './interest';
export * from './tax43bh';
export * from './eligibility';
export * from './predict';
export * from './risk';
export * from './ladder';
export * from './ageing';
export * from './forecast';
export * from './queue';
export * from './whatif';
export * from './health';
export * from './legalNotice';
export * from './invoiceActions';
export * from './backtest';


