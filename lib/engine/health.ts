import { clamp, formatCompactINR, round2 } from './dateUtils';
import type { DashboardAnalysis } from './types';

export type HealthCategory = 'Healthy' | 'Needs attention' | 'At risk';

export interface BusinessHealthResult {
  score: number; // 0 to 100
  category: HealthCategory;
  explanation: string;
  suggestions: string[];
  disclaimer: string;
  factors: {
    overdueSharePct: number;
    highRiskBuyerCount: number;
    maxBuyerSharePct: number;
    hasShortfall: boolean;
  };
}

/**
 * Computes a deterministic 0–100 estimated business cash-flow health indicator
 * strictly from real engine outputs (DashboardAnalysis).
 *
 * Penalty weights (subtracted from 100):
 * - Overdue share of pending receivables: up to 35 points
 * - Upcoming 90-day cash shortfall severity: up to 25 points
 * - High-risk buyer count share: up to 20 points
 * - Single-buyer concentration above 30%: up to 12 points
 * - Disputed share of pending receivables: up to 8 points
 *
 * NOTE: Clearly labeled as an estimated operational indicator, NOT an official credit rating.
 */
export function calculateBusinessHealth(
  analysis: Pick<DashboardAnalysis, 'totals' | 'buyers' | 'forecast' | 'enrichedInvoices'>,
): BusinessHealthResult {
  const { totals, buyers, forecast, enrichedInvoices } = analysis;

  if (enrichedInvoices.length === 0) {
    return {
      score: 0,
      category: 'Needs attention',
      explanation: 'Upload invoices or load sample data to calculate your estimated cash-flow health indicator.',
      suggestions: [
        'Import your open receivables ledger from Tally or Excel.',
        'Verify your Udyam registration and enterprise type in Settings.',
        'Add monthly salaries and GST dates for accurate 90-day forecasting.',
      ],
      disclaimer: 'Estimated business health indicator based on your ledger — not an official credit rating.',
      factors: {
        overdueSharePct: 0,
        highRiskBuyerCount: 0,
        maxBuyerSharePct: 0,
        hasShortfall: false,
      },
    };
  }

  if (totals.totalPending <= 0) {
    if (forecast.hasShortfall && forecast.shortfallAmount > 0) {
      return {
        score: 90,
        category: 'Healthy',
        explanation: `All recorded invoices are settled (zero overdue receivables), but upcoming fixed payments create a projected ${formatCompactINR(forecast.shortfallAmount)} cash shortfall against your opening cash.`,
        suggestions: [
          'Review upcoming salary, rent, and GST dates against current bank balance.',
          'Record any newly raised open invoices so expected inflows enter the forecast.',
          'Keep an emergency working-capital buffer before scheduled monthly outflows.',
        ],
        disclaimer: 'Estimated business health indicator based on your ledger — not an official credit rating.',
        factors: {
          overdueSharePct: 0,
          highRiskBuyerCount: 0,
          maxBuyerSharePct: 0,
          hasShortfall: true,
        },
      };
    }

    return {
      score: 98,
      category: 'Healthy',
      explanation: 'All recorded invoices are paid in full with zero overdue receivables.',
      suggestions: [
        'Keep recording new invoices promptly to monitor upcoming due dates.',
        'Maintain written credit agreements (up to 45 days) with buyers.',
        'Review opening cash balance before monthly salary and GST dates.',
      ],
      disclaimer: 'Estimated business health indicator based on your ledger — not an official credit rating.',
      factors: {
        overdueSharePct: 0,
        highRiskBuyerCount: 0,
        maxBuyerSharePct: 0,
        hasShortfall: false,
      },
    };
  }

  const overdueShare = clamp(totals.totalOverdue / totals.totalPending, 0, 1);
  const disputedShare = clamp(totals.totalDisputed / totals.totalPending, 0, 1);
  const highRiskBuyers = buyers.filter((b) => b.risk.band === 'High risk');
  const activeBuyers = buyers.filter((b) => b.totalPending > 0);
  const highRiskShare =
    activeBuyers.length > 0 ? clamp(highRiskBuyers.length / activeBuyers.length, 0, 1) : 0;

  const maxExposureShare = buyers.reduce((m, b) => Math.max(m, b.exposureShare), 0);
  const excessConcentration = clamp((maxExposureShare - 0.3) / 0.5, 0, 1);

  let shortfallPenalty = 0;
  if (forecast.hasShortfall && forecast.shortfallAmount > 0) {
    const monthlyOutflowBaseline = Math.max(1_00_000, forecast.totalFixedPayments / 3);
    const ratio = clamp(forecast.shortfallAmount / monthlyOutflowBaseline, 0.25, 1);
    shortfallPenalty = 25 * ratio;
  }

  const rawScore =
    100 -
    35 * overdueShare -
    shortfallPenalty -
    20 * highRiskShare -
    12 * excessConcentration -
    8 * disputedShare;

  const score = Math.round(clamp(rawScore, 5, 100));

  let category: HealthCategory;
  if (score >= 70) {
    category = 'Healthy';
  } else if (score >= 45) {
    category = 'Needs attention';
  } else {
    category = 'At risk';
  }

  const overdueSharePct = Math.round(round2(overdueShare * 100));
  const maxBuyerSharePct = Math.round(round2(maxExposureShare * 100));

  const suggestions: string[] = [];

  if (forecast.hasShortfall && forecast.shortfallAmount > 0) {
    const topRecovery = forecast.recoveryInvoices[0];
    suggestions.push(
      topRecovery
        ? `Collect ${topRecovery.buyerName} (${topRecovery.invoiceNo}, ${formatCompactINR(topRecovery.dueInfo.outstanding)}) first to reduce your projected ${formatCompactINR(forecast.shortfallAmount)} shortfall.`
        : `Accelerate overdue collections to close the projected ${formatCompactINR(forecast.shortfallAmount)} cash shortfall.`,
    );
  } else {
    suggestions.push('Keep monitoring upcoming fixed payments against expected buyer inflows.');
  }

  if (highRiskBuyers.length > 0) {
    suggestions.push(
      `Follow up weekly with ${highRiskBuyers.length} high-risk ${highRiskBuyers.length === 1 ? 'buyer' : 'buyers'} (starting with ${highRiskBuyers[0].buyerName}) before balances age further.`,
    );
  } else if (totals.totalOverdue > 0) {
    suggestions.push(
      `Clear ${formatCompactINR(totals.totalOverdue)} in overdue invoices (${overdueSharePct}% of pending money) using polite stage-appropriate reminders.`,
    );
  } else {
    suggestions.push('Send proactive Stage 0 friendly reminders 2–3 days ahead of due dates.');
  }

  const concentratedBuyer = buyers.find((b) => b.concentrationWarning);
  if (concentratedBuyer) {
    suggestions.push(
      `Reduce single-buyer risk: ${concentratedBuyer.buyerName} holds ${maxBuyerSharePct}% of pending money — call personally or explore TReDS invoice discounting.`,
    );
  } else if (totals.totalDisputed > 0) {
    suggestions.push(
      `Resolve ${formatCompactINR(totals.totalDisputed)} in disputed invoices so they can re-enter your cash forecast.`,
    );
  } else {
    suggestions.push('Keep written agreements (≤45 days credit) on file for all active buyers.');
  }

  const explanation = `Scored from ${overdueSharePct}% overdue share, ${highRiskBuyers.length} high-risk ${highRiskBuyers.length === 1 ? 'buyer' : 'buyers'}, ${maxBuyerSharePct}% top-buyer concentration, and ${forecast.hasShortfall ? 'an upcoming cash shortfall' : 'no projected cash shortfall'}.`;

  return {
    score,
    category,
    explanation,
    suggestions: suggestions.slice(0, 3),
    disclaimer: 'Estimated business health indicator based on your ledger — not an official credit rating.',
    factors: {
      overdueSharePct,
      highRiskBuyerCount: highRiskBuyers.length,
      maxBuyerSharePct,
      hasShortfall: forecast.hasShortfall,
    },
  };
}
