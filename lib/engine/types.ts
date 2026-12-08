/**
 * Pure domain types for CredFlow's financial engine.
 * No React, browser APIs, or side-effect dependencies allowed.
 */

export type EnterpriseType = 'micro' | 'small' | 'medium';
export type BusinessActivity = 'manufacturing' | 'services' | 'trading';
export type ReminderStage = 0 | 1 | 2 | 3 | 4;
export type RiskBand = 'Reliable' | 'Watch' | 'High risk';
export type ConfidenceLevel = 'low' | 'medium' | 'high';
export type DraftLanguage = 'en' | 'hi' | 'mr';
export type DraftChannel = 'email' | 'whatsapp';

export interface PaymentRecord {
  id: string;
  date: string; // YYYY-MM-DD
  amount: number;
  mode?: 'NEFT' | 'RTGS' | 'UPI' | 'Cheque' | 'Cash' | 'Other';
  note?: string;
}

export interface Invoice {
  invoiceNo: string;
  buyerName: string;
  invoiceDate: string; // YYYY-MM-DD
  acceptanceDate: string | null; // YYYY-MM-DD | null
  amount: number;
  amountPaid: number;
  agreedCreditDays: number | null;
  hasWrittenAgreement: boolean;
  disputed: boolean;
  paidDate: string | null; // YYYY-MM-DD | null
  paymentHistory?: PaymentRecord[];
}

export interface FixedPayment {
  id: string;
  label: string;
  amount: number;
  dayOfMonth: number; // 1–28 recommended, 1–31 clamped to month end
}

export interface BusinessSettings {
  businessName: string;
  udyamRegistered: boolean;
  enterpriseType: EnterpriseType;
  businessActivity: BusinessActivity;
  bankRate: number; // RBI Bank Rate % p.a., default 6.25
  buyerTaxRate: number; // Corporate tax rate %, default 25.168
  openingCash: number; // INR
  fixedPayments: FixedPayment[];
}

export interface EligibilityResult {
  interestRight: boolean;
  taxLever: boolean;
  message: string;
  reasons: string[];
}

export interface DueDateResult {
  effectiveAcceptanceDate: string;
  dueDate: string;
  effectiveCreditDays: number;
  cappedByLaw: boolean;
  outstanding: number;
  isPaid: boolean;
  isOverdue: boolean;
  daysLate: number;
  daysUntilDue: number;
}

export interface InterestResult {
  monthlyRate: number; // decimal, e.g. 0.015625
  annualEffectiveRate: number; // 3 * bankRate %
  interest: number; // INR rounded to 2 decimals (0 if not eligible or not late)
  formulaEstimate: number; // Raw formula output regardless of eligibility
  daysLate: number;
  outstanding: number;
  eligible: boolean;
  explanation: string;
}

export interface Tax43bhResult {
  taxAtRisk: number;
  overdueEligibleAmount: number;
  buyerTaxRate: number;
  daysUntilMarch31: number;
  nextMarch31Date: string;
  applicable: boolean;
  disclaimer: string;
}

export interface PredictionResult {
  predictedDaysLate: number;
  confidence: ConfidenceLevel;
  basis: string;
  paidInvoiceCount: number;
  ewmaDaysLate: number;
  trendSlope: number; // additional days late per consecutive invoice
}

export interface RiskFactorBreakdown {
  key: 'avgDelay' | 'trend' | 'partial' | 'dispute' | 'exposure';
  label: string;
  weight: number;
  points: number;
  rawSummary: string;
}

export interface RiskResult {
  score: number; // 0 to 100 (rule-based indicator, NOT a calibrated default probability)
  band: RiskBand;
  avgDaysLate: number;
  lateTrend: number;
  partialRatio: number;
  disputeRatio: number;
  exposureShare: number; // 0 to 1
  lateFrequencyRatio: number; // 0 to 1 share of evaluated invoices delayed > 0d
  insufficientData: boolean; // true when < 2 paid invoices and no active overdue
  recommendedAction: string;
  factors: RiskFactorBreakdown[];
  reasons: string[];
  hasHistory: boolean;
}

export interface LadderResult {
  stage: ReminderStage;
  rawStage: ReminderStage;
  label: string;
  tone: string;
  cappedByRelationshipGuard: boolean;
  guardSuggestions: string[];
  canMentionInterest: boolean;
  canMentionTax43bh: boolean;
  reason: string;
}

export interface EnrichedInvoice extends Invoice {
  dueInfo: DueDateResult;
  interestInfo: InterestResult;
  taxAtRisk: number;
  status: 'paid' | 'disputed' | 'overdue' | 'due_soon' | 'upcoming' | 'partial_overdue' | 'partial_upcoming';
  statusLabel: string;
}

export interface BuyerSummary {
  buyerName: string;
  invoiceCount: number;
  unpaidInvoiceCount: number;
  overdueInvoiceCount: number;
  paidInvoiceCount: number;
  disputedCount: number;
  totalInvoiced: number;
  totalPaid: number;
  totalPending: number;
  totalOverdue: number;
  disputedPending: number;
  maxDaysLate: number;
  nearestDueDate: string | null;
  totalInterest: number;
  taxAtRisk: number;
  exposureShare: number; // 0 to 1
  concentrationWarning: boolean;
  prediction: PredictionResult;
  predictedPaymentDate: string | null;
  risk: RiskResult;
  ladder: LadderResult;
  unpaidInvoices: EnrichedInvoice[];
  allInvoices: EnrichedInvoice[];
}

export interface AgeingBucket {
  key: '0-15' | '16-45' | '46-90' | '90+';
  label: string;
  count: number;
  amount: number;
  share: number; // 0 to 1
}

export interface AgeingResult {
  buckets: AgeingBucket[];
  totalUnpaid: number;
  averageDaysToReceivePayment: number | null;
  paidSampleCount: number;
}

export interface ExpectedCollection {
  invoiceNo: string;
  buyerName: string;
  amount: number;
  dueDate: string;
  expectedDate: string;
  predictedDaysLate: number;
  confidence: ConfidenceLevel;
  excludedReason?: string;
}

export interface ScheduledFixedPayment {
  id: string;
  label: string;
  amount: number;
  date: string;
  daysFromToday: number;
}

export interface ForecastDay {
  date: string;
  dayIndex: number;
  openingBalance: number;
  collections: number;
  fixedPayments: number;
  closingBalance: number;
  collectionDetails: ExpectedCollection[];
  paymentDetails: ScheduledFixedPayment[];
}

export interface ForecastResult {
  horizonDays: number;
  startDate: string;
  endDate: string;
  openingCash: number;
  totalExpectedCollections: number;
  totalFixedPayments: number;
  endingCash: number;
  lowestBalance: number;
  lowestBalanceDate: string;
  hasShortfall: boolean;
  shortfallDate: string | null;
  shortfallAmount: number; // positive amount needed to reach >= 0
  shortfallCause: string | null;
  recoveryInvoices: EnrichedInvoice[];
  days: ForecastDay[];
  expectedCollections: ExpectedCollection[];
  upcomingFixedPayments: ScheduledFixedPayment[];
  excludedDisputedAmount: number;
}

export interface ForecastScenarios {
  bestCase: ForecastResult;
  baseline: ForecastResult;
  worstCase: ForecastResult;
  bestCaseAssumption: string;
  worstCaseAssumption: string;
}

export interface QueueAction {
  rank: number;
  buyerName: string;
  outstanding: number;
  overdueAmount: number;
  daysLate: number;
  nearestDueDate: string;
  statusLabel: string;
  riskScore: number;
  riskBand: RiskBand;
  pPayHeuristic: number;
  urgencyFactor: number;
  priorityScore: number;
  interest: number;
  taxAtRisk: number;
  expectedPaymentDate: string | null;
  predictionConfidence: ConfidenceLevel;
  predictionBasis: string;
  ladder: LadderResult;
  primaryReason: string;
  factors: string[];
  invoiceNos: string[];
  exposureShare: number;
}

export interface WhatIfInput {
  buyerShift?: {
    buyerName: string;
    daysEarlier: number;
  } | null;
  collectInvoiceThisWeek?: {
    invoiceNo: string;
    daysFromToday?: number; // default 3
  } | null;
}

export interface WhatIfResult {
  baselineShortfall: number;
  simulatedShortfall: number;
  shortfallDelta: number;
  shortfallRemoved: boolean;
  baselineLowestBalance: number;
  simulatedLowestBalance: number;
  baselineEndingCash: number;
  simulatedEndingCash: number;
  estimatedInterestSaved: number;
  nextSalaryLabel: string | null;
  nextSalaryDate: string | null;
  nextSalaryAmount: number;
  cashBeforeSalaryBaseline: number;
  cashBeforeSalarySimulated: number;
  salaryCoveredAfterSim: boolean;
  collectionDateChanges: Array<{
    invoiceNo: string;
    buyerName: string;
    amount: number;
    oldDate: string;
    newDate: string;
    daysSaved: number;
  }>;
  simulatedForecast: ForecastResult;
}

export interface DashboardAnalysis {
  today: string;
  eligibility: EligibilityResult;
  enrichedInvoices: EnrichedInvoice[];
  buyers: BuyerSummary[];
  ageing: AgeingResult;
  forecast: ForecastResult;
  queue: QueueAction[];
  totals: {
    totalInvoiced: number;
    totalPaid: number;
    totalPending: number;
    totalOverdue: number;
    totalDisputed: number;
    totalClaimableInterest: number;
    totalFormulaInterest: number;
    totalTaxAtRisk: number;
    overdueBuyerCount: number;
    unpaidInvoiceCount: number;
    overdueInvoiceCount: number;
    daysUntilMarch31: number;
    nextMarch31Date: string;
  };
  dailySummary: string;
}
