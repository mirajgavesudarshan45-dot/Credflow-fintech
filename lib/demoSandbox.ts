import type { BusinessSettings, Invoice } from './engine/types';
import { buildSampleInvoices, SAMPLE_SETTINGS } from './sampleData';
import type {
  EvidenceDocumentEntry,
  FollowUpEntry,
  LegalNoticeLogEntry,
  ReminderLogEntry,
} from './storage';

/**
 * Ephemeral, strictly in-memory Demo Mode state.
 * Never persisted to Firestore or localStorage and never overwrites a user's real ledger.
 */
export interface DemoSandboxState {
  invoices: Invoice[];
  settings: BusinessSettings;
  reminders: ReminderLogEntry[];
  legalNotices: LegalNoticeLogEntry[];
  followUps: FollowUpEntry[];
  evidence: EvidenceDocumentEntry[];
}

export function buildInitialDemoSandbox(today: string): DemoSandboxState {
  const sampleInvoices = buildSampleInvoices(today);
  const topBuyer = sampleInvoices[0]?.buyerName ?? 'Apex Auto Components';
  const createdAt = new Date().toISOString();

  const sampleEvidence: EvidenceDocumentEntry[] = [
    {
      id: 'demo-ev-1',
      buyerName: 'Apex Auto Components',
      invoiceNo: 'CF-2026-201',
      category: 'purchase_order',
      title: 'Signed Annual Rate Contract & PO',
      referenceNo: 'PO/APEX/2026/114',
      documentDate: today,
      notes: 'Fictional demo evidence item — 45-day written credit clause verified.',
      createdAt,
    },
    {
      id: 'demo-ev-2',
      buyerName: 'Apex Auto Components',
      invoiceNo: 'CF-2026-201',
      category: 'delivery_challan',
      title: 'Stamped Gate Delivery Challan & GRN',
      referenceNo: 'DC-8842 / GRN-319',
      documentDate: today,
      notes: 'Fictional demo evidence item — accepted without written objection.',
      createdAt,
    },
  ];

  const sampleFollowUps: FollowUpEntry[] = [
    {
      id: 'demo-fu-1',
      buyerName: topBuyer,
      invoiceNos: sampleInvoices
        .filter((i) => i.buyerName === topBuyer && i.amountPaid < i.amount)
        .slice(0, 2)
        .map((i) => i.invoiceNo),
      recommendedAction: 'Overdue balance — confirm settlement date with accounts payable.',
      actionTaken: 'Sent Stage 1 polite reminder & placed follow-up call (demo)',
      status: 'scheduled',
      nextFollowUpDate: today,
      buyerResponded: 'pending',
      paymentReceived: false,
      promisedDate: null,
      notes: 'Fictional demo follow-up record.',
      createdAt,
      completedAt: null,
    },
  ];

  return {
    invoices: sampleInvoices,
    settings: SAMPLE_SETTINGS,
    reminders: [],
    legalNotices: [],
    followUps: sampleFollowUps,
    evidence: sampleEvidence,
  };
}
