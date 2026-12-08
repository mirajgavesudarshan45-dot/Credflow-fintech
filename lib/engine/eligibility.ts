import type { BusinessSettings, EligibilityResult } from './types';

/**
 * Determines estimated eligibility for:
 * 1. MSMED Act Section 16 statutory interest (`interestRight`)
 * 2. Income Tax Act Section 43B(h) buyer tax-deduction lever (`taxLever`)
 *
 * Rules:
 * - Not Udyam registered -> both false.
 * - Trading activity -> both false (wholesale/retail traders have Udyam for priority sector lending only).
 * - Medium enterprise (manufacturing/services) -> interestRight true, taxLever false.
 * - Micro or Small enterprise (manufacturing/services) -> both true.
 *
 * Disclaimer: Informational estimate based on user-supplied profile. Verify current law and actual Udyam status.
 */
export function evaluateEligibility(
  settings: Pick<BusinessSettings, 'udyamRegistered' | 'enterpriseType' | 'businessActivity'>,
): EligibilityResult {
  if (!settings.udyamRegistered) {
    return {
      interestRight: false,
      taxLever: false,
      message:
        'Without an active Udyam registration, statutory MSMED interest and Section 43B(h) buyer tax provisions generally do not apply.',
      reasons: [
        'Udyam registration is marked as not active.',
        'Statutory interest claims and legal wording are automatically withheld from reminders.',
        'Registering on the official Udyam portal (for eligible manufacturing or service units) may enable protections for future invoices.',
      ],
    };
  }

  if (settings.businessActivity === 'trading') {
    return {
      interestRight: false,
      taxLever: false,
      message:
        'Wholesale and retail trading enterprises are generally excluded from delayed-payment protections under the MSMED Act and Section 43B(h).',
      reasons: [
        'Business activity is set to Trading.',
        'Reminder messages will focus on relationship-friendly follow-up without referencing statutory interest or Section 43B(h).',
        'Verify your NIC code on your Udyam certificate if you also perform manufacturing or services.',
      ],
    };
  }

  if (settings.enterpriseType === 'medium') {
    return {
      interestRight: true,
      taxLever: false,
      message:
        'As a Udyam-registered Medium enterprise, Section 43B(h) does not apply (it covers Micro and Small suppliers only). Verify applicable delayed-payment interest rights with your advisor.',
      reasons: [
        'Udyam registered in ' + settings.businessActivity + '.',
        'Estimated statutory interest tracking is enabled (verify invoice-level applicability).',
        'Section 43B(h) buyer tax deduction notes are disabled because enterprise type is Medium.',
      ],
    };
  }

  const sizeLabel = settings.enterpriseType === 'micro' ? 'Micro' : 'Small';
  return {
    interestRight: true,
    taxLever: true,
    message: `As a Udyam-registered ${sizeLabel} ${settings.businessActivity} enterprise, your eligible unpaid invoices may qualify for MSMED statutory payment timelines, compound interest estimates, and Section 43B(h) reminders.`,
    reasons: [
      `Udyam registered as a ${sizeLabel} enterprise (${settings.businessActivity}).`,
      'Statutory payment deadline: 15 days (no written agreement) or up to 45 days (written agreement).',
      'Section 43B(h) applies to buyers claiming income-tax deductions for overdue payments crossing the financial year-end (31 March).',
    ],
  };
}
