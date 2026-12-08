import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../src/firebase';
import type { BusinessSettings, Invoice, PaymentRecord } from './engine/types';
import { DEFAULT_SETTINGS } from './sampleData';
import {
  DEFAULT_PREFERENCES,
  type EvidenceCategory,
  type EvidenceDocumentEntry,
  type FollowUpEntry,
  type LegalNoticeLogEntry,
  type LegalNoticeStatus,
  type ReminderLogEntry,
  type UiPreferences,
} from './storage';
import { toInvoiceDocId, toSafeDocId } from './firestoreIds';
import { businessSettingsSchema, invoiceSchema } from './validation';

export { toInvoiceDocId, toSafeDocId };

const MAX_INVOICES = 1000;
const MAX_LOGS = 200;
const BATCH_CHUNK = 400;

export interface WorkspaceLoadResult {
  isNewUser: boolean;
  invoices: Invoice[];
  settings: BusinessSettings;
  preferences: UiPreferences;
  reminders: ReminderLogEntry[];
  legalNotices: LegalNoticeLogEntry[];
  followUps: FollowUpEntry[];
  evidence: EvidenceDocumentEntry[];
  onboarded: boolean;
}

function cleanPaymentRecord(rec: PaymentRecord): Record<string, string | number> {
  const out: Record<string, string | number> = {
    id: rec.id,
    date: rec.date,
    amount: Number(rec.amount),
  };
  if (rec.mode) out.mode = rec.mode;
  if (rec.note !== undefined && rec.note !== '') out.note = rec.note;
  return out;
}

function cleanSettings(settings: BusinessSettings): BusinessSettings {
  return {
    businessName: settings.businessName.slice(0, 100),
    udyamRegistered: Boolean(settings.udyamRegistered),
    enterpriseType: settings.enterpriseType,
    businessActivity: settings.businessActivity,
    bankRate: Number(settings.bankRate),
    buyerTaxRate: Number(settings.buyerTaxRate),
    openingCash: Number(settings.openingCash),
    fixedPayments: settings.fixedPayments.slice(0, 50).map((fp) => ({
      id: fp.id,
      label: fp.label.slice(0, 60),
      amount: Number(fp.amount),
      dayOfMonth: Math.max(1, Math.min(31, Math.floor(Number(fp.dayOfMonth)))),
    })),
  };
}

function cleanPreferences(prefs: UiPreferences): {
  language: UiPreferences['language'];
  density: UiPreferences['density'];
  localOnlyMode: boolean;
} {
  return {
    language: prefs.language,
    density: prefs.density,
    localOnlyMode: Boolean(prefs.localOnlyMode),
  };
}

function buildInvoiceMutableFields(invoice: Invoice) {
  const amount = Math.round(Number(invoice.amount) * 100) / 100;
  const rawPaid = Math.round(Number(invoice.amountPaid) * 100) / 100;
  const amountPaid = Math.max(0, Math.min(amount, rawPaid));
  return {
    invoiceNo: invoice.invoiceNo.trim().slice(0, 60),
    buyerName: invoice.buyerName.trim().slice(0, 100),
    invoiceDate: invoice.invoiceDate,
    acceptanceDate: invoice.acceptanceDate ?? null,
    amount,
    amountPaid,
    agreedCreditDays:
      invoice.agreedCreditDays === null || invoice.agreedCreditDays === undefined
        ? null
        : Math.max(0, Math.min(365, Math.floor(Number(invoice.agreedCreditDays)))),
    hasWrittenAgreement: Boolean(invoice.hasWrittenAgreement),
    disputed: Boolean(invoice.disputed),
    paidDate: invoice.paidDate ?? null,
    paymentHistory: (invoice.paymentHistory ?? []).slice(0, 100).map(cleanPaymentRecord),
  };
}

function parseInvoiceDoc(raw: Record<string, unknown>): Invoice | null {
  const candidate = {
    invoiceNo: raw.invoiceNo,
    buyerName: raw.buyerName,
    invoiceDate: raw.invoiceDate,
    acceptanceDate: raw.acceptanceDate ?? null,
    amount: raw.amount,
    amountPaid: raw.amountPaid,
    agreedCreditDays: raw.agreedCreditDays ?? null,
    hasWrittenAgreement: raw.hasWrittenAgreement,
    disputed: raw.disputed,
    paidDate: raw.paidDate ?? null,
    paymentHistory: Array.isArray(raw.paymentHistory) ? raw.paymentHistory : undefined,
  };
  const checked = invoiceSchema.safeParse(candidate);
  return checked.success ? checked.data : null;
}

function parseReminderDoc(raw: Record<string, unknown>): ReminderLogEntry | null {
  if (
    typeof raw.id !== 'string' ||
    typeof raw.buyerName !== 'string' ||
    !Array.isArray(raw.invoiceNos) ||
    typeof raw.stage !== 'number' ||
    typeof raw.createdAt !== 'string'
  ) {
    return null;
  }
  const stage = raw.stage;
  if (stage !== 0 && stage !== 1 && stage !== 2 && stage !== 3 && stage !== 4) return null;
  const language = raw.language === 'hi' || raw.language === 'mr' ? raw.language : 'en';
  const channel = raw.channel === 'email' ? 'email' : 'whatsapp';
  const source = raw.source === 'ai' ? 'ai' : 'template';
  const action =
    raw.action === 'opened_whatsapp' || raw.action === 'opened_email' ? raw.action : 'copied';
  return {
    id: raw.id,
    buyerName: raw.buyerName,
    invoiceNos: raw.invoiceNos.filter((x): x is string => typeof x === 'string'),
    stage,
    language,
    channel,
    source,
    action,
    createdAt: raw.createdAt,
    preview: typeof raw.preview === 'string' ? raw.preview : '',
  };
}

function parseLegalNoticeDoc(raw: Record<string, unknown>): LegalNoticeLogEntry | null {
  if (
    typeof raw.id !== 'string' ||
    typeof raw.noticeRef !== 'string' ||
    typeof raw.buyerName !== 'string' ||
    !Array.isArray(raw.invoiceNos) ||
    typeof raw.principal !== 'number' ||
    typeof raw.interest !== 'number' ||
    typeof raw.daysLate !== 'number' ||
    typeof raw.createdAt !== 'string' ||
    typeof raw.responseDeadlineDate !== 'string'
  ) {
    return null;
  }
  const cureDays = raw.cureDays === 7 || raw.cureDays === 30 ? raw.cureDays : 15;
  const language = raw.language === 'hi' || raw.language === 'mr' ? raw.language : 'en';
  const deliveryChannel =
    raw.deliveryChannel === 'email' ||
    raw.deliveryChannel === 'whatsapp' ||
    raw.deliveryChannel === 'printed' ||
    raw.deliveryChannel === 'downloaded'
      ? raw.deliveryChannel
      : 'copied';
  const status: LegalNoticeStatus =
    raw.status === 'sent_awaiting_response' ||
    raw.status === 'buyer_responded' ||
    raw.status === 'escalated'
      ? raw.status
      : 'drafted';

  return {
    id: raw.id,
    noticeRef: raw.noticeRef,
    buyerName: raw.buyerName,
    invoiceNos: raw.invoiceNos.filter((x): x is string => typeof x === 'string'),
    principal: raw.principal,
    interest: raw.interest,
    daysLate: raw.daysLate,
    cureDays,
    language,
    deliveryChannel,
    recipientContact: typeof raw.recipientContact === 'string' ? raw.recipientContact : '',
    status,
    createdAt: raw.createdAt,
    responseDeadlineDate: raw.responseDeadlineDate,
  };
}

function parseFollowUpDoc(raw: Record<string, unknown>): FollowUpEntry | null {
  if (
    typeof raw.id !== 'string' ||
    typeof raw.buyerName !== 'string' ||
    !Array.isArray(raw.invoiceNos) ||
    typeof raw.recommendedAction !== 'string' ||
    typeof raw.actionTaken !== 'string' ||
    typeof raw.createdAt !== 'string'
  ) {
    return null;
  }
  const status = raw.status === 'completed' ? 'completed' : 'scheduled';
  const buyerResponded =
    raw.buyerResponded === 'yes' || raw.buyerResponded === 'no' ? raw.buyerResponded : 'pending';
  return {
    id: raw.id,
    buyerName: raw.buyerName,
    invoiceNos: raw.invoiceNos.filter((x): x is string => typeof x === 'string'),
    recommendedAction: raw.recommendedAction,
    actionTaken: raw.actionTaken,
    status,
    nextFollowUpDate: typeof raw.nextFollowUpDate === 'string' ? raw.nextFollowUpDate : null,
    buyerResponded,
    paymentReceived: Boolean(raw.paymentReceived),
    promisedDate: typeof raw.promisedDate === 'string' ? raw.promisedDate : null,
    notes: typeof raw.notes === 'string' ? raw.notes : '',
    createdAt: raw.createdAt,
    completedAt: typeof raw.completedAt === 'string' ? raw.completedAt : null,
  };
}

const VALID_EVIDENCE_CATEGORIES: ReadonlySet<string> = new Set([
  'invoice',
  'purchase_order',
  'delivery_challan',
  'acceptance_record',
  'payment_proof',
  'communication',
  'dispute_note',
  'other',
]);

function parseEvidenceDoc(raw: Record<string, unknown>): EvidenceDocumentEntry | null {
  if (
    typeof raw.id !== 'string' ||
    typeof raw.buyerName !== 'string' ||
    typeof raw.invoiceNo !== 'string' ||
    typeof raw.title !== 'string' ||
    typeof raw.documentDate !== 'string' ||
    typeof raw.createdAt !== 'string'
  ) {
    return null;
  }
  const category: EvidenceCategory =
    typeof raw.category === 'string' && VALID_EVIDENCE_CATEGORIES.has(raw.category)
      ? (raw.category as EvidenceCategory)
      : 'other';
  return {
    id: raw.id,
    buyerName: raw.buyerName,
    invoiceNo: raw.invoiceNo,
    category,
    title: raw.title,
    referenceNo: typeof raw.referenceNo === 'string' ? raw.referenceNo : '',
    documentDate: raw.documentDate,
    notes: typeof raw.notes === 'string' ? raw.notes : '',
    createdAt: raw.createdAt,
  };
}

export async function loadUserWorkspace(user: User): Promise<WorkspaceLoadResult> {
  const uid = user.uid;
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);

  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, userPath);
  }

  if (!snap.exists()) {
    const email = (user.email ?? '').slice(0, 254);
    const displayName = (user.displayName ?? email.split('@')[0] ?? 'CredFlow User').slice(0, 120);
    try {
      await setDoc(userRef, {
        uid,
        email,
        displayName,
        onboarded: false,
        businessSettings: cleanSettings(DEFAULT_SETTINGS),
        preferences: cleanPreferences(DEFAULT_PREFERENCES),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, userPath);
    }

    return {
      isNewUser: true,
      invoices: [],
      settings: DEFAULT_SETTINGS,
      preferences: DEFAULT_PREFERENCES,
      reminders: [],
      legalNotices: [],
      followUps: [],
      evidence: [],
      onboarded: false,
    };
  }

  const data = snap.data() as Record<string, unknown>;
  const parsedSettings = businessSettingsSchema.safeParse(data.businessSettings);
  const settings = parsedSettings.success ? parsedSettings.data : DEFAULT_SETTINGS;

  const rawPrefs =
    typeof data.preferences === 'object' && data.preferences !== null
      ? (data.preferences as Record<string, unknown>)
      : {};
  const preferences: UiPreferences = {
    language:
      rawPrefs.language === 'hi' || rawPrefs.language === 'mr' ? rawPrefs.language : 'en',
    density: rawPrefs.density === 'compact' ? 'compact' : 'comfortable',
    localOnlyMode: Boolean(rawPrefs.localOnlyMode),
  };
  const onboarded = Boolean(data.onboarded);

  // Sync latest Google profile displayName/email only if changed
  const nextEmail = (user.email ?? '').slice(0, 254);
  const nextName = (user.displayName ?? nextEmail.split('@')[0] ?? 'CredFlow User').slice(0, 120);
  if (data.email !== nextEmail || data.displayName !== nextName) {
    try {
      await updateDoc(userRef, {
        email: nextEmail,
        displayName: nextName,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      // Non-fatal metadata update failure
      console.warn('Could not refresh profile metadata:', err);
    }
  }

  const invoicesPath = `users/${uid}/invoices`;
  const remindersPath = `users/${uid}/reminders`;
  const noticesPath = `users/${uid}/legalNotices`;
  const followUpsPath = `users/${uid}/followUps`;
  const evidencePath = `users/${uid}/evidence`;

  const [invSnap, remSnap, notSnap, fuSnap, evSnap] = await Promise.all([
    getDocs(
      query(
        collection(db, 'users', uid, 'invoices'),
        where('ownerId', '==', uid),
        limit(MAX_INVOICES),
      ),
    ).catch((err) => handleFirestoreError(err, OperationType.LIST, invoicesPath)),
    getDocs(
      query(
        collection(db, 'users', uid, 'reminders'),
        where('ownerId', '==', uid),
        limit(MAX_LOGS),
      ),
    ).catch((err) => handleFirestoreError(err, OperationType.LIST, remindersPath)),
    getDocs(
      query(
        collection(db, 'users', uid, 'legalNotices'),
        where('ownerId', '==', uid),
        limit(MAX_LOGS),
      ),
    ).catch((err) => handleFirestoreError(err, OperationType.LIST, noticesPath)),
    getDocs(
      query(
        collection(db, 'users', uid, 'followUps'),
        where('ownerId', '==', uid),
        limit(MAX_LOGS),
      ),
    ).catch((err) => handleFirestoreError(err, OperationType.LIST, followUpsPath)),
    getDocs(
      query(
        collection(db, 'users', uid, 'evidence'),
        where('ownerId', '==', uid),
        limit(MAX_LOGS),
      ),
    ).catch((err) => handleFirestoreError(err, OperationType.LIST, evidencePath)),
  ]);

  const invoices: Invoice[] = [];
  invSnap.forEach((d) => {
    const parsed = parseInvoiceDoc(d.data() as Record<string, unknown>);
    if (parsed) invoices.push(parsed);
  });
  invoices.sort((a, b) => a.invoiceDate.localeCompare(b.invoiceDate));

  const reminders: ReminderLogEntry[] = [];
  remSnap.forEach((d) => {
    const parsed = parseReminderDoc(d.data() as Record<string, unknown>);
    if (parsed) reminders.push(parsed);
  });
  reminders.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const legalNotices: LegalNoticeLogEntry[] = [];
  notSnap.forEach((d) => {
    const parsed = parseLegalNoticeDoc(d.data() as Record<string, unknown>);
    if (parsed) legalNotices.push(parsed);
  });
  legalNotices.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const followUps: FollowUpEntry[] = [];
  fuSnap.forEach((d) => {
    const parsed = parseFollowUpDoc(d.data() as Record<string, unknown>);
    if (parsed) followUps.push(parsed);
  });
  followUps.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const evidence: EvidenceDocumentEntry[] = [];
  evSnap.forEach((d) => {
    const parsed = parseEvidenceDoc(d.data() as Record<string, unknown>);
    if (parsed) evidence.push(parsed);
  });
  evidence.sort((a, b) => b.documentDate.localeCompare(a.documentDate));

  return {
    isNewUser: false,
    invoices,
    settings,
    preferences,
    reminders,
    legalNotices,
    followUps,
    evidence,
    onboarded,
  };
}

export async function syncBusinessSettings(
  uid: string,
  settings: BusinessSettings,
  onboarded?: boolean,
): Promise<void> {
  const path = `users/${uid}`;
  try {
    if (onboarded !== undefined) {
      await updateDoc(doc(db, 'users', uid), {
        businessSettings: cleanSettings(settings),
        onboarded,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'users', uid), {
        businessSettings: cleanSettings(settings),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function syncPreferences(uid: string, preferences: UiPreferences): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      preferences: cleanPreferences(preferences),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function syncOnboarded(uid: string, onboarded: boolean): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      onboarded,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function syncUpsertInvoice(
  uid: string,
  invoice: Invoice,
  isExistingSameId: boolean,
  renamedFromNo: string | null,
): Promise<void> {
  const docId = toInvoiceDocId(invoice.invoiceNo);
  const path = `users/${uid}/invoices/${docId}`;
  const ref = doc(db, 'users', uid, 'invoices', docId);
  const fields = buildInvoiceMutableFields(invoice);

  try {
    if (isExistingSameId) {
      await updateDoc(ref, {
        ...fields,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    if (renamedFromNo && toInvoiceDocId(renamedFromNo) !== docId) {
      const oldId = toInvoiceDocId(renamedFromNo);
      await deleteDoc(doc(db, 'users', uid, 'invoices', oldId));
    }
  } catch (err) {
    handleFirestoreError(
      err,
      isExistingSameId ? OperationType.UPDATE : OperationType.CREATE,
      path,
    );
  }
}

export async function syncRecordPayment(uid: string, invoice: Invoice): Promise<void> {
  const docId = toInvoiceDocId(invoice.invoiceNo);
  const path = `users/${uid}/invoices/${docId}`;
  const fields = buildInvoiceMutableFields(invoice);
  try {
    await updateDoc(doc(db, 'users', uid, 'invoices', docId), {
      amountPaid: fields.amountPaid,
      paidDate: fields.paidDate,
      paymentHistory: fields.paymentHistory,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function syncDeleteInvoice(uid: string, invoiceNo: string): Promise<void> {
  const docId = toInvoiceDocId(invoiceNo);
  const path = `users/${uid}/invoices/${docId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'invoices', docId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function syncReplaceAllInvoices(
  uid: string,
  nextInvoices: Invoice[],
  prevInvoiceNos: string[],
): Promise<void> {
  const path = `users/${uid}/invoices`;
  const nextById = new Map<string, Invoice>();
  for (const inv of nextInvoices) {
    nextById.set(toInvoiceDocId(inv.invoiceNo), inv);
  }
  const prevIdSet = new Set(prevInvoiceNos.map(toInvoiceDocId));

  type Op =
    | { kind: 'delete'; id: string }
    | { kind: 'create'; id: string; inv: Invoice }
    | { kind: 'update'; id: string; inv: Invoice };

  const ops: Op[] = [];
  for (const oldId of prevIdSet) {
    if (!nextById.has(oldId)) {
      ops.push({ kind: 'delete', id: oldId });
    }
  }
  for (const [id, inv] of nextById.entries()) {
    ops.push({ kind: prevIdSet.has(id) ? 'update' : 'create', id, inv });
  }

  try {
    for (let i = 0; i < ops.length; i += BATCH_CHUNK) {
      const batch = writeBatch(db);
      const slice = ops.slice(i, i + BATCH_CHUNK);
      for (const op of slice) {
        const ref = doc(db, 'users', uid, 'invoices', op.id);
        if (op.kind === 'delete') {
          batch.delete(ref);
        } else if (op.kind === 'update') {
          batch.update(ref, {
            ...buildInvoiceMutableFields(op.inv),
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(ref, {
            ownerId: uid,
            ...buildInvoiceMutableFields(op.inv),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncAppendInvoices(
  uid: string,
  incoming: Invoice[],
  existingInvoiceNos: string[],
): Promise<void> {
  const path = `users/${uid}/invoices`;
  const existingIds = new Set(existingInvoiceNos.map(toInvoiceDocId));
  const deduped = new Map<string, Invoice>();
  for (const inv of incoming) {
    deduped.set(toInvoiceDocId(inv.invoiceNo), inv);
  }
  const entries = Array.from(deduped.entries());

  try {
    for (let i = 0; i < entries.length; i += BATCH_CHUNK) {
      const batch = writeBatch(db);
      const slice = entries.slice(i, i + BATCH_CHUNK);
      for (const [id, inv] of slice) {
        const ref = doc(db, 'users', uid, 'invoices', id);
        if (existingIds.has(id)) {
          batch.update(ref, {
            ...buildInvoiceMutableFields(inv),
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(ref, {
            ownerId: uid,
            ...buildInvoiceMutableFields(inv),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncAddReminder(uid: string, entry: ReminderLogEntry): Promise<void> {
  const docId = toSafeDocId(entry.id, 'rem');
  const path = `users/${uid}/reminders/${docId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'reminders', docId), {
      ownerId: uid,
      id: entry.id.slice(0, 80),
      buyerName: entry.buyerName.slice(0, 80),
      invoiceNos: entry.invoiceNos.slice(0, 20),
      stage: entry.stage,
      language: entry.language,
      channel: entry.channel,
      source: entry.source,
      action: entry.action,
      createdAt: entry.createdAt.slice(0, 40),
      preview: entry.preview.slice(0, 240),
      serverCreatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function syncAddLegalNotice(uid: string, entry: LegalNoticeLogEntry): Promise<void> {
  const docId = toSafeDocId(entry.id, 'ln');
  const path = `users/${uid}/legalNotices/${docId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'legalNotices', docId), {
      ownerId: uid,
      id: entry.id.slice(0, 80),
      noticeRef: entry.noticeRef.slice(0, 60),
      buyerName: entry.buyerName.slice(0, 80),
      invoiceNos: entry.invoiceNos.slice(0, 30),
      principal: Math.max(0, Number(entry.principal)),
      interest: Math.max(0, Number(entry.interest)),
      daysLate: Math.max(0, Math.floor(Number(entry.daysLate))),
      cureDays: entry.cureDays,
      language: entry.language,
      deliveryChannel: entry.deliveryChannel,
      recipientContact: entry.recipientContact.slice(0, 120),
      status: entry.status,
      createdAt: entry.createdAt.slice(0, 40),
      responseDeadlineDate: entry.responseDeadlineDate.slice(0, 20),
      serverCreatedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function syncUpdateLegalNoticeStatus(
  uid: string,
  id: string,
  status: LegalNoticeStatus,
): Promise<void> {
  const docId = toSafeDocId(id, 'ln');
  const path = `users/${uid}/legalNotices/${docId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'legalNotices', docId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function syncImportLocalBundle(
  uid: string,
  bundle: {
    invoices: Invoice[];
    settings: BusinessSettings;
    preferences: UiPreferences;
    reminders: ReminderLogEntry[];
    legalNotices: LegalNoticeLogEntry[];
  },
): Promise<void> {
  const userPath = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      businessSettings: cleanSettings(bundle.settings),
      preferences: cleanPreferences(bundle.preferences),
      onboarded: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, userPath);
  }

  if (bundle.invoices.length > 0) {
    await syncReplaceAllInvoices(uid, bundle.invoices, []);
  }

  const reminders = bundle.reminders.slice(0, MAX_LOGS);
  for (let i = 0; i < reminders.length; i += BATCH_CHUNK) {
    const batch = writeBatch(db);
    for (const r of reminders.slice(i, i + BATCH_CHUNK)) {
      const id = toSafeDocId(r.id, 'rem');
      batch.set(doc(db, 'users', uid, 'reminders', id), {
        ownerId: uid,
        id: r.id.slice(0, 80),
        buyerName: r.buyerName.slice(0, 80),
        invoiceNos: r.invoiceNos.slice(0, 20),
        stage: r.stage,
        language: r.language,
        channel: r.channel,
        source: r.source,
        action: r.action,
        createdAt: r.createdAt.slice(0, 40),
        preview: r.preview.slice(0, 240),
        serverCreatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${uid}/reminders`);
    }
  }

  const notices = bundle.legalNotices.slice(0, MAX_LOGS);
  for (let i = 0; i < notices.length; i += BATCH_CHUNK) {
    const batch = writeBatch(db);
    for (const n of notices.slice(i, i + BATCH_CHUNK)) {
      const id = toSafeDocId(n.id, 'ln');
      batch.set(doc(db, 'users', uid, 'legalNotices', id), {
        ownerId: uid,
        id: n.id.slice(0, 80),
        noticeRef: n.noticeRef.slice(0, 60),
        buyerName: n.buyerName.slice(0, 80),
        invoiceNos: n.invoiceNos.slice(0, 30),
        principal: Math.max(0, Number(n.principal)),
        interest: Math.max(0, Number(n.interest)),
        daysLate: Math.max(0, Math.floor(Number(n.daysLate))),
        cureDays: n.cureDays,
        language: n.language,
        deliveryChannel: n.deliveryChannel,
        recipientContact: n.recipientContact.slice(0, 120),
        status: n.status,
        createdAt: n.createdAt.slice(0, 40),
        responseDeadlineDate: n.responseDeadlineDate.slice(0, 20),
        serverCreatedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${uid}/legalNotices`);
    }
  }
}

export async function syncAddFollowUp(uid: string, entry: FollowUpEntry): Promise<void> {
  const docId = toSafeDocId(entry.id, 'fu');
  const path = `users/${uid}/followUps/${docId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'followUps', docId), {
      ownerId: uid,
      id: entry.id.slice(0, 80),
      buyerName: entry.buyerName.slice(0, 100),
      invoiceNos: entry.invoiceNos.slice(0, 30),
      recommendedAction: entry.recommendedAction.slice(0, 200),
      actionTaken: entry.actionTaken.slice(0, 200),
      status: entry.status,
      nextFollowUpDate: entry.nextFollowUpDate,
      buyerResponded: entry.buyerResponded,
      paymentReceived: Boolean(entry.paymentReceived),
      promisedDate: entry.promisedDate,
      notes: entry.notes.slice(0, 400),
      createdAt: entry.createdAt.slice(0, 40),
      completedAt: entry.completedAt,
      serverCreatedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function syncUpdateFollowUp(
  uid: string,
  entry: Pick<
    FollowUpEntry,
    | 'id'
    | 'status'
    | 'buyerResponded'
    | 'paymentReceived'
    | 'nextFollowUpDate'
    | 'promisedDate'
    | 'notes'
    | 'completedAt'
  >,
): Promise<void> {
  const docId = toSafeDocId(entry.id, 'fu');
  const path = `users/${uid}/followUps/${docId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'followUps', docId), {
      status: entry.status,
      buyerResponded: entry.buyerResponded,
      paymentReceived: Boolean(entry.paymentReceived),
      nextFollowUpDate: entry.nextFollowUpDate,
      promisedDate: entry.promisedDate,
      notes: entry.notes.slice(0, 400),
      completedAt: entry.completedAt,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function syncDeleteFollowUp(uid: string, id: string): Promise<void> {
  const docId = toSafeDocId(id, 'fu');
  const path = `users/${uid}/followUps/${docId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'followUps', docId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function syncAddEvidence(uid: string, entry: EvidenceDocumentEntry): Promise<void> {
  const docId = toSafeDocId(entry.id, 'ev');
  const path = `users/${uid}/evidence/${docId}`;
  try {
    await setDoc(doc(db, 'users', uid, 'evidence', docId), {
      ownerId: uid,
      id: entry.id.slice(0, 80),
      buyerName: entry.buyerName.slice(0, 100),
      invoiceNo: entry.invoiceNo.slice(0, 60),
      category: entry.category,
      title: entry.title.slice(0, 140),
      referenceNo: entry.referenceNo.slice(0, 80),
      documentDate: entry.documentDate,
      notes: entry.notes.slice(0, 400),
      createdAt: entry.createdAt.slice(0, 40),
      serverCreatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function syncDeleteEvidence(uid: string, id: string): Promise<void> {
  const docId = toSafeDocId(id, 'ev');
  const path = `users/${uid}/evidence/${docId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'evidence', docId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function syncClearUserWorkspace(
  uid: string,
  invoiceNos: string[],
  reminderIds: string[],
  noticeIds: string[],
  followUpIds: string[] = [],
  evidenceIds: string[] = [],
): Promise<void> {
  const deleteRefs = [
    ...invoiceNos.map((no) => doc(db, 'users', uid, 'invoices', toInvoiceDocId(no))),
    ...reminderIds.map((id) => doc(db, 'users', uid, 'reminders', toSafeDocId(id, 'rem'))),
    ...noticeIds.map((id) => doc(db, 'users', uid, 'legalNotices', toSafeDocId(id, 'ln'))),
    ...followUpIds.map((id) => doc(db, 'users', uid, 'followUps', toSafeDocId(id, 'fu'))),
    ...evidenceIds.map((id) => doc(db, 'users', uid, 'evidence', toSafeDocId(id, 'ev'))),
  ];

  try {
    for (let i = 0; i < deleteRefs.length; i += BATCH_CHUNK) {
      const batch = writeBatch(db);
      for (const ref of deleteRefs.slice(i, i + BATCH_CHUNK)) {
        batch.delete(ref);
      }
      await batch.commit();
    }

    await updateDoc(doc(db, 'users', uid), {
      businessSettings: cleanSettings(DEFAULT_SETTINGS),
      preferences: cleanPreferences(DEFAULT_PREFERENCES),
      onboarded: false,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
  }
}
