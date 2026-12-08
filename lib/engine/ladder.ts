import type { EligibilityResult, LadderResult, ReminderStage, RiskBand } from './types';

export const STAGE_METADATA: Record<ReminderStage, { label: string; tone: string }> = {
  0: { label: 'Stage 0: Friendly reminder', tone: 'Warm, proactive heads-up before due date' },
  1: { label: 'Stage 1: Polite reminder', tone: 'Courteous check-in for slight delay' },
  2: { label: 'Stage 2: Firm reminder', tone: 'Clear, structured follow-up with timeline' },
  3: { label: 'Stage 3: Tax reminder', tone: 'Respectful note on year-end compliance & closure' },
  4: { label: 'Stage 4: Legal step', tone: 'Formal notice & MSEFC Samadhaan preparation' },
};

export interface LadderInput {
  daysLate: number;
  daysUntilDue: number; // positive when upcoming
  riskBand: RiskBand;
  exposureShare: number; // 0 to 1
  daysUntilMarch31: number;
  eligibility: Pick<EligibilityResult, 'interestRight' | 'taxLever'>;
}

/**
 * Determines the recommended reminder escalation stage (0–4) with Relationship Guard
 * and statutory eligibility gating.
 *
 * Stage thresholds:
 * - Stage 4 (Legal step): > 60 days late OR (High risk AND > 45 days late)
 * - Stage 3 (Tax reminder): > 30 days late OR (taxLever AND daysUntilMarch31 <= 45 AND daysLate > 0)
 * - Stage 2 (Firm reminder): 8–30 days late
 * - Stage 1 (Polite reminder): 1–7 days late
 * - Stage 0 (Friendly reminder): due within 3 days (or upcoming baseline)
 *
 * Relationship guard:
 * - If buyer exposureShare > 0.30 (30%): cap at Stage 3 and suggest calling personally
 *   and considering TReDS invoice discounting.
 *
 * Eligibility guard:
 * - If interestRight is false: canMentionInterest = false (never claim statutory interest).
 * - If taxLever is false: canMentionTax43bh = false (never claim Section 43B(h)).
 */
export function evaluateEscalationLadder(input: LadderInput): LadderResult {
  const { daysLate, daysUntilDue, riskBand, exposureShare, daysUntilMarch31, eligibility } = input;

  let rawStage: ReminderStage = 0;
  let reason = '';

  if (daysLate > 60 || (riskBand === 'High risk' && daysLate > 45)) {
    rawStage = 4;
    reason =
      daysLate > 60
        ? `Overdue by ${daysLate} days (more than 60 days past due date).`
        : `High risk buyer overdue by ${daysLate} days (over 45 days).`;
  } else if (
    daysLate > 30 ||
    (eligibility.taxLever && daysUntilMarch31 <= 45 && daysLate > 0)
  ) {
    rawStage = 3;
    reason =
      eligibility.taxLever && daysUntilMarch31 <= 45 && daysLate <= 30
        ? `Overdue with ${daysUntilMarch31} days left before 31 March (Section 43B(h) window).`
        : `Overdue by ${daysLate} days (more than 30 days late).`;
  } else if (daysLate >= 8) {
    rawStage = 2;
    reason = `Overdue by ${daysLate} days (8–30 days late).`;
  } else if (daysLate >= 1) {
    rawStage = 1;
    reason = `Overdue by ${daysLate} ${daysLate === 1 ? 'day' : 'days'} (1–7 days late).`;
  } else {
    rawStage = 0;
    reason =
      daysUntilDue <= 3 && daysUntilDue >= 0
        ? `Due in ${daysUntilDue} ${daysUntilDue === 1 ? 'day' : 'days'} (within 3-day friendly window).`
        : `Upcoming invoice due in ${Math.max(0, daysUntilDue)} days.`;
  }

  let stage: ReminderStage = rawStage;
  let cappedByRelationshipGuard = false;
  const guardSuggestions: string[] = [];

  if (exposureShare > 0.3) {
    if (stage > 3) {
      stage = 3;
      cappedByRelationshipGuard = true;
    }
    guardSuggestions.push('Call personally.');
    guardSuggestions.push('Consider TReDS invoice discounting.');
  }

  const meta = STAGE_METADATA[stage];
  const label =
    stage === 3 && !eligibility.taxLever
      ? 'Stage 3: Senior escalation'
      : meta.label;

  return {
    stage,
    rawStage,
    label,
    tone: meta.tone,
    cappedByRelationshipGuard,
    guardSuggestions,
    canMentionInterest: eligibility.interestRight && stage >= 2 && daysLate > 0,
    canMentionTax43bh: eligibility.taxLever && stage >= 3 && daysLate > 0,
    reason: cappedByRelationshipGuard
      ? `${reason} Capped at Stage 3 by relationship guard (${Math.round(exposureShare * 100)}% of pending receivables).`
      : reason,
  };
}
