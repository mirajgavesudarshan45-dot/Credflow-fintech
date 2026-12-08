import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildCsvString, escapeCsvCell } from '../lib/csvExport';
import { calculateBusinessHealth } from '../lib/engine/health';
import { analyzePortfolio } from '../lib/engine/index';
import type { BusinessSettings, Invoice } from '../lib/engine/types';
import { DEFAULT_SETTINGS } from '../lib/sampleData';
import {
  clearAllPersistedData,
  DEFAULT_PREFERENCES,
  type EvidenceDocumentEntry,
  type FollowUpEntry,
  getTodayIso,
  type LegalNoticeLogEntry,
  loadPersistedState,
  type ReminderLogEntry,
  saveEvidence,
  saveFollowUps,
  saveInvoices,
  saveLegalNotices,
  saveOnboarded,
  savePreferences,
  saveReminders,
  saveSettings,
} from '../lib/storage';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? (store.get(key) ?? null) : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe('lib/storage localStorage persistence & recovery', () => {
  const originalWindow = globalThis.window;

  beforeEach(() => {
    const localStorage = createMemoryStorage();
    Object.defineProperty(globalThis, 'window', {
      value: { localStorage },
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    if (originalWindow === undefined) {
      Reflect.deleteProperty(globalThis, 'window');
    } else {
      Object.defineProperty(globalThis, 'window', {
        value: originalWindow,
        configurable: true,
        writable: true,
      });
    }
  });

  it('returns safe defaults when window is undefined (SSR/Node environment)', () => {
    Reflect.deleteProperty(globalThis, 'window');
    const loaded = loadPersistedState();
    expect(loaded.invoices).toEqual([]);
    expect(loaded.settings).toEqual(DEFAULT_SETTINGS);
    expect(loaded.onboarded).toBe(false);
    expect(loaded.reminders).toEqual([]);
    expect(loaded.legalNotices).toEqual([]);
    expect(loaded.followUps).toEqual([]);
    expect(loaded.evidence).toEqual([]);
    expect(loaded.preferences).toEqual(DEFAULT_PREFERENCES);
    expect(loaded.recoveryNotice).toBeNull();
    expect(saveInvoices([])).toBe(false);
    expect(saveSettings(DEFAULT_SETTINGS)).toBe(false);
    expect(saveReminders([])).toBe(false);
    expect(saveLegalNotices([])).toBe(false);
    expect(saveFollowUps([])).toBe(false);
    expect(saveEvidence([])).toBe(false);
    expect(savePreferences(DEFAULT_PREFERENCES)).toBe(false);
  });

  it('formats getTodayIso as YYYY-MM-DD', () => {
    expect(getTodayIso()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('round-trips all persisted workspace entities including followUps and evidence', () => {
    const invoice: Invoice = {
      invoiceNo: 'INV-101',
      buyerName: 'Apex Components',
      invoiceDate: '2026-10-15',
      acceptanceDate: null,
      amount: 45_000.5,
      amountPaid: 10_000,
      agreedCreditDays: 30,
      hasWrittenAgreement: true,
      disputed: false,
      paidDate: null,
    };
    const reminder: ReminderLogEntry = {
      id: 'rem-1',
      buyerName: 'Apex Components',
      invoiceNos: ['INV-101'],
      stage: 1,
      language: 'en',
      channel: 'email',
      source: 'template',
      action: 'copied',
      createdAt: '2026-12-01T10:00:00.000Z',
      preview: 'Polite reminder for INV-101',
    };
    const notice: LegalNoticeLogEntry = {
      id: 'ln-1',
      noticeRef: 'CF-2026-001',
      buyerName: 'Apex Components',
      invoiceNos: ['INV-101'],
      principal: 35_000.5,
      interest: 420.15,
      daysLate: 17,
      cureDays: 15,
      language: 'en',
      deliveryChannel: 'email',
      recipientContact: 'accounts@apex.example',
      status: 'drafted',
      createdAt: '2026-12-01T11:00:00.000Z',
      responseDeadlineDate: '2026-12-16',
    };
    const followUp: FollowUpEntry = {
      id: 'fu-1',
      buyerName: 'Apex Components',
      invoiceNos: ['INV-101'],
      recommendedAction: 'Call accounts team',
      actionTaken: 'Called CFO office',
      status: 'scheduled',
      nextFollowUpDate: '2026-12-05',
      buyerResponded: 'yes',
      paymentReceived: false,
      promisedDate: '2026-12-08',
      notes: 'Promised NEFT after GST filing',
      createdAt: '2026-12-01T12:00:00.000Z',
      completedAt: null,
    };
    const ev: EvidenceDocumentEntry = {
      id: 'ev-1',
      buyerName: 'Apex Components',
      invoiceNo: 'INV-101',
      category: 'delivery_challan',
      title: 'Signed Delivery Challan #44',
      referenceNo: 'DC-044',
      documentDate: '2026-10-16',
      notes: 'Stamped by warehouse security',
      createdAt: '2026-12-01T12:30:00.000Z',
    };
    const customSettings: BusinessSettings = {
      ...DEFAULT_SETTINGS,
      businessName: 'Shree Precision Works',
      openingCash: 250_000,
    };

    expect(saveInvoices([invoice])).toBe(true);
    expect(saveSettings(customSettings)).toBe(true);
    expect(saveReminders([reminder])).toBe(true);
    expect(saveLegalNotices([notice])).toBe(true);
    expect(saveFollowUps([followUp])).toBe(true);
    expect(saveEvidence([ev])).toBe(true);
    expect(savePreferences({ language: 'hi', density: 'compact', localOnlyMode: true })).toBe(true);
    saveOnboarded(true);

    const loaded = loadPersistedState();
    expect(loaded.invoices).toEqual([invoice]);
    expect(loaded.settings).toEqual(customSettings);
    expect(loaded.reminders).toEqual([reminder]);
    expect(loaded.legalNotices).toEqual([notice]);
    expect(loaded.followUps).toEqual([followUp]);
    expect(loaded.evidence).toEqual([ev]);
    expect(loaded.preferences).toEqual({ language: 'hi', density: 'compact', localOnlyMode: true });
    expect(loaded.onboarded).toBe(true);
    expect(loaded.recoveryNotice).toBeNull();

    clearAllPersistedData();
    const afterClear = loadPersistedState();
    expect(afterClear.invoices).toEqual([]);
    expect(afterClear.followUps).toEqual([]);
    expect(afterClear.evidence).toEqual([]);
    expect(afterClear.onboarded).toBe(false);
  });

  it('safely resets corrupted JSON and schema-invalid keys with friendly recovery notices', () => {
    window.localStorage.setItem('credflow_invoices_v1', '{not-valid-json');
    window.localStorage.setItem('credflow_settings_v1', JSON.stringify({ bankRate: -999 }));
    window.localStorage.setItem('credflow_follow_ups_v1', JSON.stringify([{ bad: true }]));
    window.localStorage.setItem('credflow_evidence_v1', '[]invalid');

    const loaded = loadPersistedState();
    expect(loaded.invoices).toEqual([]);
    expect(loaded.settings).toEqual(DEFAULT_SETTINGS);
    expect(loaded.followUps).toEqual([]);
    expect(loaded.evidence).toEqual([]);
    expect(loaded.recoveryNotice).toContain('invoice data');
    expect(loaded.recoveryNotice).toContain('business settings');
    expect(window.localStorage.getItem('credflow_invoices_v1')).toBeNull();
    expect(window.localStorage.getItem('credflow_settings_v1')).toBeNull();
    expect(window.localStorage.getItem('credflow_follow_ups_v1')).toBeNull();
    expect(window.localStorage.getItem('credflow_evidence_v1')).toBeNull();
  });

  it('rejects schema-invalid writes without overwriting existing valid data', () => {
    const invalidPref = { language: 'fr', density: 'compact' } as unknown as typeof DEFAULT_PREFERENCES;
    expect(savePreferences(invalidPref)).toBe(false);
    expect(window.localStorage.getItem('credflow_prefs_v1')).toBeNull();

    const invalidFollowUp = [{ id: '' }] as unknown as FollowUpEntry[];
    expect(saveFollowUps(invalidFollowUp)).toBe(false);
  });

  it('caps saved log arrays at 200 entries automatically', () => {
    const many: FollowUpEntry[] = Array.from({ length: 215 }, (_, idx) => ({
      id: `fu-${idx}`,
      buyerName: 'Buyer A',
      invoiceNos: ['INV-1'],
      recommendedAction: 'Remind',
      actionTaken: 'Sent email',
      status: 'completed',
      nextFollowUpDate: null,
      buyerResponded: 'pending',
      paymentReceived: false,
      promisedDate: null,
      notes: '',
      createdAt: '2026-12-01T00:00:00.000Z',
      completedAt: '2026-12-01T01:00:00.000Z',
    }));
    expect(saveFollowUps(many)).toBe(true);
    expect(loadPersistedState().followUps).toHaveLength(200);
  });
});

describe('lib/engine/health edge states & suggestion branches', () => {
  const baseSettings: BusinessSettings = {
    ...DEFAULT_SETTINGS,
    openingCash: 500_000,
    fixedPayments: [],
  };

  it('returns Needs attention (score 0) for empty ledger', () => {
    const empty = analyzePortfolio([], baseSettings, '2026-12-01');
    const result = calculateBusinessHealth(empty);
    expect(result.score).toBe(0);
    expect(result.category).toBe('Needs attention');
    expect(result.suggestions).toHaveLength(3);
  });

  it('returns Healthy score with proactive Stage 0 suggestion when pending invoices are not yet overdue', () => {
    const invoices: Invoice[] = [
      {
        invoiceNo: 'INV-1',
        buyerName: 'Buyer One',
        invoiceDate: '2026-11-20',
        acceptanceDate: null,
        amount: 50_000,
        amountPaid: 0,
        agreedCreditDays: 30,
        hasWrittenAgreement: true,
        disputed: false,
        paidDate: null,
      },
      {
        invoiceNo: 'INV-2',
        buyerName: 'Buyer Two',
        invoiceDate: '2026-11-22',
        acceptanceDate: null,
        amount: 50_000,
        amountPaid: 0,
        agreedCreditDays: 30,
        hasWrittenAgreement: true,
        disputed: false,
        paidDate: null,
      },
      {
        invoiceNo: 'INV-3',
        buyerName: 'Buyer Three',
        invoiceDate: '2026-11-24',
        acceptanceDate: null,
        amount: 50_000,
        amountPaid: 0,
        agreedCreditDays: 30,
        hasWrittenAgreement: true,
        disputed: false,
        paidDate: null,
      },
      {
        invoiceNo: 'INV-4',
        buyerName: 'Buyer Four',
        invoiceDate: '2026-11-25',
        acceptanceDate: null,
        amount: 50_000,
        amountPaid: 0,
        agreedCreditDays: 30,
        hasWrittenAgreement: true,
        disputed: false,
        paidDate: null,
      },
    ];
    const analysis = analyzePortfolio(invoices, baseSettings, '2026-12-01');
    const result = calculateBusinessHealth(analysis);
    expect(result.category).toBe('Healthy');
    expect(result.score).toBeGreaterThanOrEqual(90);
    expect(result.suggestions.some((s) => s.includes('Stage 0'))).toBe(true);
    expect(result.suggestions.some((s) => s.includes('written agreements'))).toBe(true);
  });

  it('surfaces disputed-invoice suggestion when concentration is below warning threshold', () => {
    const invoices: Invoice[] = [
      {
        invoiceNo: 'INV-A',
        buyerName: 'Buyer A',
        invoiceDate: '2026-11-20',
        acceptanceDate: null,
        amount: 25_000,
        amountPaid: 0,
        agreedCreditDays: 30,
        hasWrittenAgreement: true,
        disputed: true,
        paidDate: null,
      },
      {
        invoiceNo: 'INV-B',
        buyerName: 'Buyer B',
        invoiceDate: '2026-11-20',
        acceptanceDate: null,
        amount: 25_000,
        amountPaid: 0,
        agreedCreditDays: 30,
        hasWrittenAgreement: true,
        disputed: false,
        paidDate: null,
      },
      {
        invoiceNo: 'INV-C',
        buyerName: 'Buyer C',
        invoiceDate: '2026-11-20',
        acceptanceDate: null,
        amount: 25_000,
        amountPaid: 0,
        agreedCreditDays: 30,
        hasWrittenAgreement: true,
        disputed: false,
        paidDate: null,
      },
      {
        invoiceNo: 'INV-D',
        buyerName: 'Buyer D',
        invoiceDate: '2026-11-20',
        acceptanceDate: null,
        amount: 25_000,
        amountPaid: 0,
        agreedCreditDays: 30,
        hasWrittenAgreement: true,
        disputed: false,
        paidDate: null,
      },
    ];
    const analysis = analyzePortfolio(invoices, baseSettings, '2026-12-01');
    const result = calculateBusinessHealth(analysis);
    expect(result.suggestions.some((s) => s.toLowerCase().includes('disputed'))).toBe(true);
  });
});

describe('lib/csvExport formula injection defense', () => {
  it('escapes RFC 4180 quotes and neutralizes leading formula prefixes', () => {
    expect(escapeCsvCell('=CMD()')).toBe('"\'=CMD()"');
    expect(escapeCsvCell('+1+2')).toBe('"\'+1+2"');
    expect(escapeCsvCell('-100')).toBe('"\'-100"');
    expect(escapeCsvCell('@SUM(A1)')).toBe('"\'@SUM(A1)"');
    expect(escapeCsvCell('Acme "West"')).toBe('"Acme ""West"""');
    expect(escapeCsvCell(null)).toBe('""');

    const csv = buildCsvString(['Name', 'Note'], [['=Evil', 'OK']]);
    expect(csv).toBe('"Name","Note"\n"\'=Evil","OK"');
  });
});
