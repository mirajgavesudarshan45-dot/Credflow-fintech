import { clamp, formatHumanDate, round2 } from './dateUtils';
import type {
  BuyerSummary,
  EligibilityResult,
  QueueAction,
  ScheduledFixedPayment,
} from './types';

/**
 * Builds the top-5 prioritized collection action queue.
 *
 * Heuristic priority formula (NOT a calibrated statistical probability of payment):
 *   pPay = clamp(0.9 - (risk / 100) × 0.6, 0.2, 0.9)
 *   urgency = 1
 *           + daysLate / 30
 *           + (next fixed payment within 7 days ? 0.5 : 0)
 *           + (taxLever AND daysUntilMarch31 <= 45 ? 0.5 : 0)
 *   priority = outstanding × pPay × urgency
 */
export function buildCollectionQueue(
  buyers: BuyerSummary[],
  upcomingFixedPayments: ScheduledFixedPayment[],
  eligibility: EligibilityResult,
  daysUntilMarch31: number,
  limit = 5,
): QueueAction[] {
  const nextFixedPayment = upcomingFixedPayments[0] ?? null;
  const fixedPaymentWithin7Days =
    nextFixedPayment !== null && nextFixedPayment.daysFromToday <= 7;
  const yearEndTaxWindow = eligibility.taxLever && daysUntilMarch31 <= 45;

  const actions: Array<Omit<QueueAction, 'rank'>> = [];

  for (const buyer of buyers) {
    // Only consider buyers with non-disputed unpaid balance (or any pending balance if all disputed)
    const activeUnpaid = buyer.unpaidInvoices.filter((inv) => !inv.disputed);
    const activeOutstanding = round2(
      activeUnpaid.reduce((sum, inv) => sum + inv.dueInfo.outstanding, 0),
    );
    if (activeOutstanding <= 0) continue;

    const maxDaysLate = Math.max(0, ...activeUnpaid.map((inv) => inv.dueInfo.daysLate));
    const nearestDueDate =
      activeUnpaid
        .map((inv) => inv.dueInfo.dueDate)
        .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))[0] ?? buyer.nearestDueDate ?? '';

    const pPayHeuristic = round2(clamp(0.9 - (buyer.risk.score / 100) * 0.6, 0.2, 0.9));
    const urgencyFactor = round2(
      1 +
        maxDaysLate / 30 +
        (fixedPaymentWithin7Days ? 0.5 : 0) +
        (yearEndTaxWindow ? 0.5 : 0),
    );
    const priorityScore = round2(activeOutstanding * pPayHeuristic * urgencyFactor);

    const factors: string[] = [];

    if (maxDaysLate > 0) {
      factors.push(
        `Oldest active invoice is ${maxDaysLate} ${maxDaysLate === 1 ? 'day' : 'days'} past statutory due date.`,
      );
    } else {
      factors.push(`Upcoming due date on ${formatHumanDate(nearestDueDate)}.`);
    }

    if (eligibility.interestRight && buyer.totalInterest > 0) {
      factors.push(
        'Legal eligibility: Udyam status enables MSMED Section 16 interest tracking on overdue balances.',
      );
    } else if (!eligibility.interestRight) {
      factors.push(
        'Legal eligibility: Statutory interest wording is withheld based on current business settings.',
      );
    }

    if (fixedPaymentWithin7Days && nextFixedPayment) {
      factors.push(
        `Upcoming fixed payment: ${nextFixedPayment.label} is due in ${nextFixedPayment.daysFromToday} ${nextFixedPayment.daysFromToday === 1 ? 'day' : 'days'} (+0.5 urgency).`,
      );
    } else if (nextFixedPayment) {
      factors.push(
        `Next fixed payment (${nextFixedPayment.label}) is ${nextFixedPayment.daysFromToday} days away.`,
      );
    }

    if (yearEndTaxWindow) {
      factors.push(
        `Financial year-end: ${daysUntilMarch31} days left until 31 March — Section 43B(h) window active (+0.5 urgency).`,
      );
    } else if (eligibility.taxLever) {
      factors.push(`Financial year-end: ${daysUntilMarch31} days remaining until 31 March.`);
    }

    const sharePct = Math.round(buyer.exposureShare * 100);
    if (buyer.concentrationWarning) {
      factors.push(
        `Buyer concentration: Represents ${sharePct}% of pending receivables — relationship guard active (call personally / consider TReDS).`,
      );
    } else {
      factors.push(`Buyer concentration: ${sharePct}% of total pending receivables.`);
    }

    if (buyer.prediction.paidInvoiceCount >= 2 && buyer.prediction.trendSlope >= 1) {
      factors.push(
        `Payment trend: Slowing by ~${Math.round(buyer.prediction.trendSlope)} extra days per invoice.`,
      );
    } else if (buyer.prediction.paidInvoiceCount >= 2 && buyer.prediction.trendSlope <= -1) {
      factors.push(
        `Payment trend: Improving by ~${Math.abs(Math.round(buyer.prediction.trendSlope))} days per invoice.`,
      );
    } else {
      factors.push('Payment trend: Stable or insufficient history for trend slope.');
    }

    if (buyer.predictedPaymentDate) {
      factors.push(
        `Predicted behaviour: Expected around ${formatHumanDate(buyer.predictedPaymentDate)} (${buyer.prediction.confidence} confidence, ${buyer.prediction.basis}).`,
      );
    }

    // Concise primary reason shown directly on the card
    let primaryReason: string;
    if (buyer.prediction.trendSlope >= 2 && maxDaysLate > 0) {
      primaryReason = `Overdue ${maxDaysLate}d and payment delays are increasing (+${Math.round(buyer.prediction.trendSlope)}d/invoice).`;
    } else if (buyer.concentrationWarning && maxDaysLate > 0) {
      primaryReason = `High exposure (${sharePct}% of receivables) and ${maxDaysLate}d late — follow up carefully.`;
    } else if (yearEndTaxWindow && maxDaysLate > 0) {
      primaryReason = `Overdue ${maxDaysLate}d with ${daysUntilMarch31}d until 31 March Section 43B(h) deadline.`;
    } else if (fixedPaymentWithin7Days && nextFixedPayment && maxDaysLate > 0) {
      primaryReason = `Overdue ${maxDaysLate}d — collecting helps cover ${nextFixedPayment.label} in ${nextFixedPayment.daysFromToday}d.`;
    } else if (maxDaysLate > 0) {
      primaryReason = `${maxDaysLate} days overdue with ${buyer.risk.band.toLowerCase()} payment history.`;
    } else {
      primaryReason = `Due on ${formatHumanDate(nearestDueDate)} — send a proactive reminder.`;
    }

    const statusLabel =
      maxDaysLate > 30
        ? 'Severely overdue'
        : maxDaysLate > 0
          ? 'Overdue'
          : 'Due soon';

    actions.push({
      buyerName: buyer.buyerName,
      outstanding: activeOutstanding,
      overdueAmount: buyer.totalOverdue,
      daysLate: maxDaysLate,
      nearestDueDate,
      statusLabel,
      riskScore: buyer.risk.score,
      riskBand: buyer.risk.band,
      pPayHeuristic,
      urgencyFactor,
      priorityScore,
      interest: buyer.totalInterest,
      taxAtRisk: buyer.taxAtRisk,
      expectedPaymentDate: buyer.predictedPaymentDate,
      predictionConfidence: buyer.prediction.confidence,
      predictionBasis: buyer.prediction.basis,
      ladder: buyer.ladder,
      primaryReason,
      factors,
      invoiceNos: activeUnpaid.map((i) => i.invoiceNo),
      exposureShare: buyer.exposureShare,
    });
  }

  actions.sort((a, b) => {
    if (b.priorityScore !== a.priorityScore) return b.priorityScore - a.priorityScore;
    if (b.daysLate !== a.daysLate) return b.daysLate - a.daysLate;
    return a.buyerName < b.buyerName ? -1 : 1;
  });

  return actions.slice(0, limit).map((item, idx) => ({
    ...item,
    rank: idx + 1,
  }));
}
