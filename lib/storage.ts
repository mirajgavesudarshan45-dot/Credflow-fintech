import { z } from 'zod';
import type {
  BusinessSettings,
  DraftChannel,
  DraftLanguage,
  Invoice,
  ReminderStage,
} from './engine/types';
import { DEFAULT_SETTINGS } from './sampleData';
import { businessSettingsSchema, invoiceArraySchema } from './validation';

const KEYS = {
  invoices: 'credflow_invoices_v1',
  settings: 'credflow_settings_v1',
  onboarded: 'credflow_onboarded_v1',
  reminders: 'credflow_reminders_v1',
  preferences: 'credflow_prefs_v1',
  legalNotices: 'credflow_legal_notices_v1',
  followUps: 'credflow_follow_ups_v1',
  evidence: 'credflow_evidence_v1',
} as const;

export type LayoutDensity = 'comfortable' | 'compact';

export interface UiPreferences {
  language: DraftLanguage;
  density: LayoutDensity;
  localOnlyMode?: boolean;
}

export interface ReminderLogEntry {
  id: string;
  buyerName: string;
  invoiceNos: string[];
  stage: ReminderStage;
  language: DraftLanguage;
  channel: DraftChannel;
  source: 'ai' | 'template';
  action: 'copied' | 'opened_whatsapp' | 'opened_email';
  createdAt: string; // ISO timestamp
  preview: string;
}

export type LegalNoticeStatus =
  | 'drafted'
  | 'sent_awaiting_response'
  | 'buyer_responded'
  | 'escalated';

export type LegalNoticeDelivery =
  | 'email'
  | 'whatsapp'
  | 'printed'
  | 'downloaded'
  | 'copied';

export interface LegalNoticeLogEntry {
  id: string;
  noticeRef: string;
  buyerName: string;
  invoiceNos: string[];
  principal: number;
  interest: number;
  daysLate: number;
  cureDays: 7 | 15 | 30;
  language: DraftLanguage;
  deliveryChannel: LegalNoticeDelivery;
  recipientContact: string;
  status: LegalNoticeStatus;
  createdAt: string; // ISO timestamp
  responseDeadlineDate: string; // YYYY-MM-DD
}

export type FollowUpStatus = 'scheduled' | 'completed';
export type BuyerResponseState = 'pending' | 'yes' | 'no';

export interface FollowUpEntry {
  id: string;
  buyerName: string;
  invoiceNos: string[];
  recommendedAction: string;
  actionTaken: string;
  status: FollowUpStatus;
  nextFollowUpDate: string | null; // YYYY-MM-DD
  buyerResponded: BuyerResponseState;
  paymentReceived: boolean;
  promisedDate: string | null; // YYYY-MM-DD
  notes: string;
  createdAt: string; // ISO timestamp
  completedAt: string | null; // ISO timestamp
}

export type EvidenceCategory =
  | 'invoice'
  | 'purchase_order'
  | 'delivery_challan'
  | 'acceptance_record'
  | 'payment_proof'
  | 'communication'
  | 'dispute_note'
  | 'other';

export interface EvidenceDocumentEntry {
  id: string;
  buyerName: string;
  invoiceNo: string;
  category: EvidenceCategory;
  title: string;
  referenceNo: string;
  documentDate: string; // YYYY-MM-DD
  notes: string;
  createdAt: string; // ISO timestamp
}

export const DEFAULT_PREFERENCES: UiPreferences = {
  language: 'en',
  density: 'comfortable',
  localOnlyMode: false,
};

const uiPreferencesSchema = z
  .object({
    language: z.enum(['en', 'hi', 'mr']),
    density: z.enum(['comfortable', 'compact']),
    localOnlyMode: z.boolean().optional(),
  })
  .strict();

const reminderLogEntrySchema = z
  .object({
    id: z.string().min(1).max(80),
    buyerName: z.string().min(1).max(80),
    invoiceNos: z.array(z.string().min(1).max(40)).max(20),
    stage: z.union([
      z.literal(0),
      z.literal(1),
      z.literal(2),
      z.literal(3),
      z.literal(4),
    ]),
    language: z.enum(['en', 'hi', 'mr']),
    channel: z.enum(['email', 'whatsapp']),
    source: z.enum(['ai', 'template']),
    action: z.enum(['copied', 'opened_whatsapp', 'opened_email']),
    createdAt: z.string().min(1).max(40),
    preview: z.string().max(240),
  })
  .strict();

const reminderLogArraySchema = z.array(reminderLogEntrySchema).max(200);

const legalNoticeLogEntrySchema = z
  .object({
    id: z.string().min(1).max(80),
    noticeRef: z.string().min(1).max(60),
    buyerName: z.string().min(1).max(80),
    invoiceNos: z.array(z.string().min(1).max(40)).max(30),
    principal: z.number().finite().min(0),
    interest: z.number().finite().min(0),
    daysLate: z.number().int().min(0),
    cureDays: z.union([z.literal(7), z.literal(15), z.literal(30)]),
    language: z.enum(['en', 'hi', 'mr']),
    deliveryChannel: z.enum(['email', 'whatsapp', 'printed', 'downloaded', 'copied']),
    recipientContact: z.string().max(120),
    status: z.enum(['drafted', 'sent_awaiting_response', 'buyer_responded', 'escalated']),
    createdAt: z.string().min(1).max(40),
    responseDeadlineDate: z.string().min(8).max(20),
  })
  .strict();

const legalNoticeLogArraySchema = z.array(legalNoticeLogEntrySchema).max(200);

const followUpEntrySchema = z
  .object({
    id: z.string().min(1).max(80),
    buyerName: z.string().min(1).max(80),
    invoiceNos: z.array(z.string().min(1).max(40)).max(30),
    recommendedAction: z.string().max(300),
    actionTaken: z.string().max(300),
    status: z.enum(['scheduled', 'completed']),
    nextFollowUpDate: z.string().min(8).max(20).nullable(),
    buyerResponded: z.enum(['pending', 'yes', 'no']),
    paymentReceived: z.boolean(),
    promisedDate: z.string().min(8).max(20).nullable(),
    notes: z.string().max(500),
    createdAt: z.string().min(1).max(40),
    completedAt: z.string().min(1).max(40).nullable(),
  })
  .strict();

const followUpArraySchema = z.array(followUpEntrySchema).max(200);

const evidenceDocumentEntrySchema = z
  .object({
    id: z.string().min(1).max(80),
    buyerName: z.string().min(1).max(80),
    invoiceNo: z.string().max(40),
    category: z.enum([
      'invoice',
      'purchase_order',
      'delivery_challan',
      'acceptance_record',
      'payment_proof',
      'communication',
      'dispute_note',
      'other',
    ]),
    title: z.string().min(1).max(160),
    referenceNo: z.string().max(80),
    documentDate: z.string().min(8).max(20),
    notes: z.string().max(500),
    createdAt: z.string().min(1).max(40),
  })
  .strict();

const evidenceDocumentArraySchema = z.array(evidenceDocumentEntrySchema).max(200);

export interface StorageLoadResult {
  invoices: Invoice[];
  settings: BusinessSettings;
  onboarded: boolean;
  reminders: ReminderLogEntry[];
  legalNotices: LegalNoticeLogEntry[];
  followUps: FollowUpEntry[];
  evidence: EvidenceDocumentEntry[];
  preferences: UiPreferences;
  recoveryNotice: string | null;
}

function readValidatedKey<T>(
  key: string,
  schema: z.ZodType<T>,
  fallback: T,
  notices: string[],
  invalidMsg?: string,
  corruptMsg?: string,
): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    const parsed: unknown = JSON.parse(raw);
    const checked = schema.safeParse(parsed);
    if (checked.success) return checked.data;
    window.localStorage.removeItem(key);
    if (invalidMsg) notices.push(invalidMsg);
    return fallback;
  } catch {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Ignore storage quota / privacy mode error
    }
    if (corruptMsg) notices.push(corruptMsg);
    return fallback;
  }
}

export function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Loads and Zod-validates all persisted data from browser localStorage.
 * If stored data is corrupted or fails schema validation, resets only the invalid
 * key safely and returns a friendly recovery message — never throws.
 */
export function loadPersistedState(): StorageLoadResult {
  const notices: string[] = [];

  if (typeof window === 'undefined') {
    return {
      invoices: [],
      settings: DEFAULT_SETTINGS,
      onboarded: false,
      reminders: [],
      legalNotices: [],
      followUps: [],
      evidence: [],
      preferences: DEFAULT_PREFERENCES,
      recoveryNotice: null,
    };
  }

  const invoices = readValidatedKey(
    KEYS.invoices,
    invoiceArraySchema,
    [],
    notices,
    'Saved invoice data was corrupted and has been safely reset.',
    'Saved invoice data could not be read and has been safely reset.',
  );

  const settings = readValidatedKey(
    KEYS.settings,
    businessSettingsSchema,
    DEFAULT_SETTINGS,
    notices,
    'Saved business settings were invalid and restored to defaults.',
    'Saved business settings could not be read and restored to defaults.',
  );

  const reminders = readValidatedKey(KEYS.reminders, reminderLogArraySchema, [], notices);
  const preferences = readValidatedKey(
    KEYS.preferences,
    uiPreferencesSchema,
    DEFAULT_PREFERENCES,
    notices,
  );

  let onboarded = false;
  try {
    onboarded = window.localStorage.getItem(KEYS.onboarded) === 'true';
  } catch {
    onboarded = false;
  }

  const legalNotices = readValidatedKey(KEYS.legalNotices, legalNoticeLogArraySchema, [], notices);
  const followUps = readValidatedKey(KEYS.followUps, followUpArraySchema, [], notices);
  const evidence = readValidatedKey(KEYS.evidence, evidenceDocumentArraySchema, [], notices);

  return {
    invoices,
    settings,
    onboarded,
    reminders,
    legalNotices,
    followUps,
    evidence,
    preferences,
    recoveryNotice: notices.length > 0 ? notices.join(' ') : null,
  };
}

export function saveInvoices(invoices: Invoice[]): boolean {
  if (typeof window === 'undefined') return false;
  const checked = invoiceArraySchema.safeParse(invoices);
  if (!checked.success) return false;
  try {
    window.localStorage.setItem(KEYS.invoices, JSON.stringify(checked.data));
    return true;
  } catch {
    return false;
  }
}

export function saveSettings(settings: BusinessSettings): boolean {
  if (typeof window === 'undefined') return false;
  const checked = businessSettingsSchema.safeParse(settings);
  if (!checked.success) return false;
  try {
    window.localStorage.setItem(KEYS.settings, JSON.stringify(checked.data));
    return true;
  } catch {
    return false;
  }
}

export function saveReminders(reminders: ReminderLogEntry[]): boolean {
  if (typeof window === 'undefined') return false;
  const trimmed = reminders.slice(0, 200);
  const checked = reminderLogArraySchema.safeParse(trimmed);
  if (!checked.success) return false;
  try {
    window.localStorage.setItem(KEYS.reminders, JSON.stringify(checked.data));
    return true;
  } catch {
    return false;
  }
}

export function savePreferences(preferences: UiPreferences): boolean {
  if (typeof window === 'undefined') return false;
  const checked = uiPreferencesSchema.safeParse(preferences);
  if (!checked.success) return false;
  try {
    window.localStorage.setItem(KEYS.preferences, JSON.stringify(checked.data));
    return true;
  } catch {
    return false;
  }
}

export function saveOnboarded(value: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(KEYS.onboarded, value ? 'true' : 'false');
  } catch {
    // Ignore
  }
}

export function saveLegalNotices(notices: LegalNoticeLogEntry[]): boolean {
  if (typeof window === 'undefined') return false;
  const trimmed = notices.slice(0, 200);
  const checked = legalNoticeLogArraySchema.safeParse(trimmed);
  if (!checked.success) return false;
  try {
    window.localStorage.setItem(KEYS.legalNotices, JSON.stringify(checked.data));
    return true;
  } catch {
    return false;
  }
}

export function saveFollowUps(followUps: FollowUpEntry[]): boolean {
  if (typeof window === 'undefined') return false;
  const trimmed = followUps.slice(0, 200);
  const checked = followUpArraySchema.safeParse(trimmed);
  if (!checked.success) return false;
  try {
    window.localStorage.setItem(KEYS.followUps, JSON.stringify(checked.data));
    return true;
  } catch {
    return false;
  }
}

export function saveEvidence(evidence: EvidenceDocumentEntry[]): boolean {
  if (typeof window === 'undefined') return false;
  const trimmed = evidence.slice(0, 200);
  const checked = evidenceDocumentArraySchema.safeParse(trimmed);
  if (!checked.success) return false;
  try {
    window.localStorage.setItem(KEYS.evidence, JSON.stringify(checked.data));
    return true;
  } catch {
    return false;
  }
}

export function clearAllPersistedData(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(KEYS.invoices);
    window.localStorage.removeItem(KEYS.settings);
    window.localStorage.removeItem(KEYS.onboarded);
    window.localStorage.removeItem(KEYS.reminders);
    window.localStorage.removeItem(KEYS.legalNotices);
    window.localStorage.removeItem(KEYS.followUps);
    window.localStorage.removeItem(KEYS.evidence);
    window.localStorage.removeItem(KEYS.preferences);
  } catch {
    // Ignore
  }
}
