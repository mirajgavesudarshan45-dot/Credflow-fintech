import { addDays } from './engine/dateUtils';
import type { BusinessSettings, Invoice } from './engine/types';

export const DEFAULT_SETTINGS: BusinessSettings = {
  businessName: '',
  udyamRegistered: true,
  enterpriseType: 'small',
  businessActivity: 'manufacturing',
  bankRate: 6.25,
  buyerTaxRate: 25.168,
  openingCash: 1_85_000,
  fixedPayments: [
    { id: 'fp-salary', label: 'Salaries', amount: 4_50_000, dayOfMonth: 7 },
    { id: 'fp-gst', label: 'GST', amount: 80_000, dayOfMonth: 20 },
  ],
};

/**
 * Sample settings modeled on target persona Rahul Patil:
 * CNC machining unit in Talegaon MIDC, Pune, Maharashtra (28 employees).
 * Opening cash is calibrated so upcoming fixed obligations show a realistic
 * shortfall that users can resolve via the What-If simulator.
 */
export const SAMPLE_SETTINGS: BusinessSettings = {
  businessName: 'Patil Precision CNC Works',
  udyamRegistered: true,
  enterpriseType: 'small',
  businessActivity: 'manufacturing',
  bankRate: 6.25,
  buyerTaxRate: 25.168,
  openingCash: 2_10_000,
  fixedPayments: [
    { id: 'fp-salary', label: 'Salaries (28 staff)', amount: 4_50_000, dayOfMonth: 7 },
    { id: 'fp-gst', label: 'GST Payment', amount: 80_000, dayOfMonth: 20 },
    { id: 'fp-power', label: 'MIDC Power & Rent', amount: 65_000, dayOfMonth: 25 },
  ],
};

/**
 * Generates a realistic dataset of 9 buyers (~₹38 lakh unpaid outstanding across
 * overdue, partially paid, disputed, due-soon, and upcoming invoices) plus
 * rich paid history so EWMA payment predictions & trends demonstrate low, medium,
 * and high confidence bands.
 *
 * All dates are anchored relative to the supplied `today` (YYYY-MM-DD).
 */
export function buildSampleInvoices(today: string): Invoice[] {
  const d = (offset: number) => addDays(today, offset);

  return [
    // 1. Shree Auto Components — Slowing trend, 6 paid invoices (high confidence), High risk, Stage 4 eligible
    {
      invoiceNo: 'CF-2025-101',
      buyerName: 'Shree Auto Components',
      invoiceDate: d(-260),
      acceptanceDate: d(-258),
      amount: 2_10_000,
      amountPaid: 2_10_000,
      agreedCreditDays: 30,
      hasWrittenAgreement: true,
      disputed: false,
      paidDate: d(-220), // +8d late
    },
    {
      invoiceNo: 'CF-2025-114',
      buyerName: 'Shree Auto Components',
      invoiceDate: d(-230),
      acceptanceDate: d(-228),
      amount: 2_45_000,
      amountPaid: 2_45_000,
      agreedCreditDays: 30,
      hasWrittenAgreement: true,
      disputed: false,
      paidDate: d(-184), // +14d late
    },
    {
      invoiceNo: 'CF-2025-129',
      buyerName: 'Shree Auto Components',
      invoiceDate: d(-200),
      acceptanceDate: d(-198),
      amount: 1_95_000,
      amountPaid: 1_95_000,
      agreedCreditDays: 30,
      hasWrittenAgreement: true,
      disputed: false,
      paidDate: d(-148), // +20d late
    },
    {
      invoiceNo: 'CF-2025-146',
      buyerName: 'Shree Auto Components',
      invoiceDate: d(-170),
      acceptanceDate: d(-168),
      amount: 2_80_000,
      amountPaid: 2_80_000,
      agreedCreditDays: 30,
      hasWrittenAgreement: true,
      disputed: false,
      paidDate: d(-110), // +28d late
    },
    {
      invoiceNo: 'CF-2025-162',
      buyerName: 'Shree Auto Components',
      invoiceDate: d(-140),
      acceptanceDate: d(-138),
      amount: 3_10_000,
      amountPaid: 3_10_000,
      agreedCreditDays: 30,
      hasWrittenAgreement: true,
      disputed: false,
      paidDate: d(-74), // +34d late
    },
    {
      invoiceNo: 'CF-2025-178',
      buyerName: 'Shree Auto Components',
      invoiceDate: d(-115),
      acceptanceDate: d(-113),
      amount: 2_60_000,
      amountPaid: 2_60_000,
      agreedCreditDays: 30,
      hasWrittenAgreement: true,
      disputed: false,
      paidDate: d(-41), // +42d late
    },
    {
      invoiceNo: 'CF-2026-201',
      buyerName: 'Shree Auto Components',
      invoiceDate: d(-100),
      acceptanceDate: d(-98),
      amount: 4_80_000,
      amountPaid: 1_20_000, // Partial: ₹3.6L left, 68d late!
      agreedCreditDays: 30,
      hasWrittenAgreement: true,
      disputed: false,
      paidDate: null,
    },
    {
      invoiceNo: 'CF-2026-219',
      buyerName: 'Shree Auto Components',
      invoiceDate: d(-68),
      acceptanceDate: d(-66),
      amount: 3_90_000,
      amountPaid: 0, // 36d late
      agreedCreditDays: 30,
      hasWrittenAgreement: true,
      disputed: false,
      paidDate: null,
    },

    // 2. Deccan Gears & Forgings — Large anchor buyer (>30% exposure -> triggers Relationship Guard!)
    {
      invoiceNo: 'CF-2025-108',
      buyerName: 'Deccan Gears & Forgings',
      invoiceDate: d(-210),
      acceptanceDate: d(-209),
      amount: 4_20_000,
      amountPaid: 4_20_000,
      agreedCreditDays: 60, // Capped by law to 45!
      hasWrittenAgreement: true,
      disputed: false,
      paidDate: d(-152), // 12d late after 45d cap
    },
    {
      invoiceNo: 'CF-2025-137',
      buyerName: 'Deccan Gears & Forgings',
      invoiceDate: d(-175),
      acceptanceDate: d(-174),
      amount: 5_10_000,
      amountPaid: 5_10_000,
      agreedCreditDays: 60,
      hasWrittenAgreement: true,
      disputed: false,
      paidDate: d(-114), // 15d late
    },
    {
      invoiceNo: 'CF-2025-169',
      buyerName: 'Deccan Gears & Forgings',
      invoiceDate: d(-135),
      acceptanceDate: d(-134),
      amount: 4_65_000,
      amountPaid: 4_65_000,
      agreedCreditDays: 60,
      hasWrittenAgreement: true,
      disputed: false,
      paidDate: d(-71), // 18d late
    },
    {
      invoiceNo: 'CF-2025-188',
      buyerName: 'Deccan Gears & Forgings',
      invoiceDate: d(-95),
      acceptanceDate: d(-94),
      amount: 5_40_000,
      amountPaid: 5_40_000,
      agreedCreditDays: 60,
      hasWrittenAgreement: true,
      disputed: false,
      paidDate: d(-29), // 20d late
    },
    {
      invoiceNo: 'CF-2026-205',
      buyerName: 'Deccan Gears & Forgings',
      invoiceDate: d(-112),
      acceptanceDate: d(-110),
      amount: 6_80_000,
      amountPaid: 0, // 65d late (would be Stage 4, capped to Stage 3 by relationship guard!)
      agreedCreditDays: 60, // Capped to 45
      hasWrittenAgreement: true,
      disputed: false,
      paidDate: null,
    },
    {
      invoiceNo: 'CF-2026-226',
      buyerName: 'Deccan Gears & Forgings',
      invoiceDate: d(-62),
      acceptanceDate: d(-60),
      amount: 5_90_000,
      amountPaid: 0, // 15d late
      agreedCreditDays: 60,
      hasWrittenAgreement: true,
      disputed: false,
      paidDate: null,
    },

    // 3. Kalyani Hydraulics Pvt Ltd — No written agreement (15-day statutory deadline), medium confidence
    {
      invoiceNo: 'CF-2025-120',
      buyerName: 'Kalyani Hydraulics Pvt Ltd',
      invoiceDate: d(-180),
      acceptanceDate: null,
      amount: 1_85_000,
      amountPaid: 1_85_000,
      agreedCreditDays: null,
      hasWrittenAgreement: false,
      disputed: false,
      paidDate: d(-155), // 10d late
    },
    {
      invoiceNo: 'CF-2025-151',
      buyerName: 'Kalyani Hydraulics Pvt Ltd',
      invoiceDate: d(-145),
      acceptanceDate: null,
      amount: 2_15_000,
      amountPaid: 2_15_000,
      agreedCreditDays: null,
      hasWrittenAgreement: false,
      disputed: false,
      paidDate: d(-118), // 12d late
    },
    {
      invoiceNo: 'CF-2025-182',
      buyerName: 'Kalyani Hydraulics Pvt Ltd',
      invoiceDate: d(-95),
      acceptanceDate: null,
      amount: 1_90_000,
      amountPaid: 1_90_000,
      agreedCreditDays: null,
      hasWrittenAgreement: false,
      disputed: false,
      paidDate: d(-63), // 17d late
    },
    {
      invoiceNo: 'CF-2026-214',
      buyerName: 'Kalyani Hydraulics Pvt Ltd',
      invoiceDate: d(-52),
      acceptanceDate: d(-51),
      amount: 3_40_000,
      amountPaid: 0, // 36d late (15d rule)
      agreedCreditDays: null,
      hasWrittenAgreement: false,
      disputed: false,
      paidDate: null,
    },

    // 4. Bharat Precision Valves — Moderate delay, 1 disputed invoice excluded from forecast
    {
      invoiceNo: 'CF-2025-140',
      buyerName: 'Bharat Precision Valves',
      invoiceDate: d(-160),
      acceptanceDate: d(-159),
      amount: 2_25_000,
      amountPaid: 2_25_000,
      agreedCreditDays: 30,
      hasWrittenAgreement: true,
      disputed: false,
      paidDate: d(-118), // 11d late
    },
    {
      invoiceNo: 'CF-2025-172',
      buyerName: 'Bharat Precision Valves',
      invoiceDate: d(-120),
      acceptanceDate: d(-119),
      amount: 2_40_000,
      amountPaid: 2_40_000,
      agreedCreditDays: 30,
      hasWrittenAgreement: true,
      disputed: false,
      paidDate: d(-79), // 10d late
    },
    {
      invoiceNo: 'CF-2026-217',
      buyerName: 'Bharat Precision Valves',
      invoiceDate: d(-56),
      acceptanceDate: d(-55),
      amount: 2_60_000,
      amountPaid: 0, // 25d late
      agreedCreditDays: 30,
      hasWrittenAgreement: true,
      disputed: false,
      paidDate: null,
    },
    {
      invoiceNo: 'CF-2026-222',
      buyerName: 'Bharat Precision Valves',
      invoiceDate: d(-48),
      acceptanceDate: d(-47),
      amount: 1_65_000,
      amountPaid: 0, // Disputed (tolerance check)
      agreedCreditDays: 30,
      hasWrittenAgreement: true,
      disputed: true,
      paidDate: null,
    },

    // 5. Sahyadri Heavy Engg — Improving trend, slightly overdue (Stage 1)
    {
      invoiceNo: 'CF-2025-115',
      buyerName: 'Sahyadri Heavy Engg',
      invoiceDate: d(-190),
      acceptanceDate: d(-189),
      amount: 1_90_000,
      amountPaid: 1_90_000,
      agreedCreditDays: 30,
      hasWrittenAgreement: true,
      disputed: false,
      paidDate: d(-145), // 14d late
    },
    {
      invoiceNo: 'CF-2025-155',
      buyerName: 'Sahyadri Heavy Engg',
      invoiceDate: d(-140),
      acceptanceDate: d(-139),
      amount: 2_10_000,
      amountPaid: 2_10_000,
      agreedCreditDays: 30,
      hasWrittenAgreement: true,
      disputed: false,
      paidDate: d(-101), // 8d late
    },
    {
      invoiceNo: 'CF-2025-190',
      buyerName: 'Sahyadri Heavy Engg',
      invoiceDate: d(-90),
      acceptanceDate: d(-89),
      amount: 2_30_000,
      amountPaid: 2_30_000,
      agreedCreditDays: 30,
      hasWrittenAgreement: true,
      disputed: false,
      paidDate: d(-55), // 4d late
    },
    {
      invoiceNo: 'CF-2026-231',
      buyerName: 'Sahyadri Heavy Engg',
      invoiceDate: d(-36),
      acceptanceDate: d(-35),
      amount: 2_45_000,
      amountPaid: 0, // 5d late
      agreedCreditDays: 30,
      hasWrittenAgreement: true,
      disputed: false,
      paidDate: null,
    },

    // 6. Chakan EV Systems — New buyer with zero payment history (low confidence)
    {
      invoiceNo: 'CF-2026-234',
      buyerName: 'Chakan EV Systems',
      invoiceDate: d(-30),
      acceptanceDate: d(-29),
      amount: 2_20_000,
      amountPaid: 0, // 14d late (no written agreement -> 15d)
      agreedCreditDays: null,
      hasWrittenAgreement: false,
      disputed: false,
      paidDate: null,
    },

    // 7. Pune Tooling Corp — Reliable payer, due in 2 days (Stage 0)
    {
      invoiceNo: 'CF-2025-130',
      buyerName: 'Pune Tooling Corp',
      invoiceDate: d(-170),
      acceptanceDate: d(-170),
      amount: 1_55_000,
      amountPaid: 1_55_000,
      agreedCreditDays: 30,
      hasWrittenAgreement: true,
      disputed: false,
      paidDate: d(-142), // On time
    },
    {
      invoiceNo: 'CF-2025-165',
      buyerName: 'Pune Tooling Corp',
      invoiceDate: d(-125),
      acceptanceDate: d(-125),
      amount: 1_75_000,
      amountPaid: 1_75_000,
      agreedCreditDays: 30,
      hasWrittenAgreement: true,
      disputed: false,
      paidDate: d(-95), // On time
    },
    {
      invoiceNo: 'CF-2025-195',
      buyerName: 'Pune Tooling Corp',
      invoiceDate: d(-80),
      acceptanceDate: d(-80),
      amount: 1_60_000,
      amountPaid: 1_60_000,
      agreedCreditDays: 30,
      hasWrittenAgreement: true,
      disputed: false,
      paidDate: d(-49), // 1d late
    },
    {
      invoiceNo: 'CF-2026-238',
      buyerName: 'Pune Tooling Corp',
      invoiceDate: d(-28),
      acceptanceDate: d(-28),
      amount: 1_95_000,
      amountPaid: 0, // Due in 2 days
      agreedCreditDays: 30,
      hasWrittenAgreement: true,
      disputed: false,
      paidDate: null,
    },

    // 8. Western Motion Drives — Severely overdue (>90d ageing bucket), Stage 4 eligible
    {
      invoiceNo: 'CF-2025-149',
      buyerName: 'Western Motion Drives',
      invoiceDate: d(-195),
      acceptanceDate: d(-194),
      amount: 1_40_000,
      amountPaid: 1_40_000,
      agreedCreditDays: 30,
      hasWrittenAgreement: true,
      disputed: false,
      paidDate: d(-122), // 42d late
    },
    {
      invoiceNo: 'CF-2026-198',
      buyerName: 'Western Motion Drives',
      invoiceDate: d(-128),
      acceptanceDate: d(-126),
      amount: 2_35_000,
      amountPaid: 50_000, // Partial: ₹1.85L left, 96d late!
      agreedCreditDays: 30,
      hasWrittenAgreement: true,
      disputed: false,
      paidDate: null,
    },

    // 9. Pimpri Agro Pumps — Upcoming invoice (due in 18 days), Reliable
    {
      invoiceNo: 'CF-2025-175',
      buyerName: 'Pimpri Agro Pumps',
      invoiceDate: d(-110),
      acceptanceDate: d(-110),
      amount: 1_25_000,
      amountPaid: 1_25_000,
      agreedCreditDays: 30,
      hasWrittenAgreement: true,
      disputed: false,
      paidDate: d(-81), // On time
    },
    {
      invoiceNo: 'CF-2026-241',
      buyerName: 'Pimpri Agro Pumps',
      invoiceDate: d(-12),
      acceptanceDate: d(-12),
      amount: 1_75_000,
      amountPaid: 0, // Due in 18 days
      agreedCreditDays: 30,
      hasWrittenAgreement: true,
      disputed: false,
      paidDate: null,
    },
  ];
}

export const CSV_HEADERS = [
  'invoice_no',
  'buyer_name',
  'invoice_date',
  'acceptance_date',
  'amount',
  'amount_paid',
  'agreed_credit_days',
  'has_written_agreement',
  'disputed',
  'paid_date',
] as const;

function escapeCsvCell(value: string): string {
  // Guard against CSV formula injection on export too
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (safe.includes(',') || safe.includes('"') || safe.includes('\n')) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function generateSampleCsv(today: string): string {
  const invoices = buildSampleInvoices(today);
  const lines = [CSV_HEADERS.join(',')];
  for (const inv of invoices) {
    const row = [
      inv.invoiceNo,
      inv.buyerName,
      inv.invoiceDate,
      inv.acceptanceDate ?? '',
      String(inv.amount),
      String(inv.amountPaid),
      inv.agreedCreditDays !== null ? String(inv.agreedCreditDays) : '',
      inv.hasWrittenAgreement ? 'true' : 'false',
      inv.disputed ? 'true' : 'false',
      inv.paidDate ?? '',
    ].map(escapeCsvCell);
    lines.push(row.join(','));
  }
  return lines.join('\n');
}
