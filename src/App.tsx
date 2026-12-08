import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  analyzePortfolio,
  deleteInvoiceByNo,
  recordInvoicePayment,
  upsertInvoice,
} from '@/lib/engine';
import type {
  BusinessSettings,
  DraftLanguage,
  Invoice,
  LadderResult,
  PaymentRecord,
} from '@/lib/engine/types';
import {
  loadUserWorkspace,
  syncAddEvidence,
  syncAddFollowUp,
  syncAddLegalNotice,
  syncAddReminder,
  syncAppendInvoices,
  syncBusinessSettings,
  syncClearUserWorkspace,
  syncDeleteEvidence,
  syncDeleteFollowUp,
  syncDeleteInvoice,
  syncImportLocalBundle,
  syncOnboarded,
  syncPreferences,
  syncRecordPayment,
  syncReplaceAllInvoices,
  syncUpdateFollowUp,
  syncUpdateLegalNoticeStatus,
  syncUpsertInvoice,
  toInvoiceDocId,
} from '@/lib/firestoreSync';
import { buildInitialDemoSandbox, type DemoSandboxState } from '@/lib/demoSandbox';
import { DEFAULT_SETTINGS } from '@/lib/sampleData';
import {
  clearAllPersistedData,
  DEFAULT_PREFERENCES,
  type EvidenceDocumentEntry,
  type FollowUpEntry,
  getTodayIso,
  type LegalNoticeLogEntry,
  type LegalNoticeStatus,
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
  type StorageLoadResult,
  type UiPreferences,
} from '@/lib/storage';
import type { DraftFacts } from '@/lib/templates';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import { Layout, type SignedInUserInfo } from './components/Layout';
import { ReminderDrawer } from './components/ReminderDrawer';
import { FullPageLoader, NotFoundView, WorkspaceErrorView } from './components/StatusViews';
import { Toast, type ToastMessage } from './components/Toast';
import { auth } from './firebase';
import { TodayPage } from './pages/TodayPage';

const AboutPage = lazy(() => import('./pages/AboutPage').then((m) => ({ default: m.AboutPage })));
const AiAssistantPage = lazy(() =>
  import('./pages/AiAssistantPage').then((m) => ({ default: m.AiAssistantPage })),
);
const BuyersPage = lazy(() =>
  import('./pages/BuyersPage').then((m) => ({ default: m.BuyersPage })),
);
const CasePackPage = lazy(() =>
  import('./pages/CasePackPage').then((m) => ({ default: m.CasePackPage })),
);
const CollectionIntelligencePage = lazy(() =>
  import('./pages/CollectionIntelligencePage').then((m) => ({
    default: m.CollectionIntelligencePage,
  })),
);
const ForecastPage = lazy(() =>
  import('./pages/ForecastPage').then((m) => ({ default: m.ForecastPage })),
);
const InvoicesPage = lazy(() =>
  import('./pages/InvoicesPage').then((m) => ({ default: m.InvoicesPage })),
);
const LegalNoticePage = lazy(() =>
  import('./pages/LegalNoticePage').then((m) => ({ default: m.LegalNoticePage })),
);
const PaymentRightsPage = lazy(() =>
  import('./pages/PaymentRightsPage').then((m) => ({ default: m.PaymentRightsPage })),
);
const ReportsPage = lazy(() =>
  import('./pages/ReportsPage').then((m) => ({ default: m.ReportsPage })),
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);

interface ReminderState {
  open: boolean;
  facts: DraftFacts;
  ladder: LadderResult;
}

function getCurrentPathname(): string {
  if (typeof window === 'undefined') return '/';
  return window.location.pathname || '/';
}

export default function App() {
  const [today] = useState<string>(() => getTodayIso());
  const [path, setPath] = useState<string>(() => getCurrentPathname());

  // Authentication & workspace loading state
  const [user, setUser] = useState<User | null>(null);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [pendingLocalImport, setPendingLocalImport] = useState<StorageLoadResult | null>(null);
  const [importingLocal, setImportingLocal] = useState(false);

  // Initial local state so visitors enter the app immediately without a login screen
  const [initialLocal] = useState<StorageLoadResult>(() => loadPersistedState());

  // Workspace data (localStorage by default; private Firestore /users/{uid} when signed in)
  const [realInvoices, setRealInvoices] = useState<Invoice[]>(() => initialLocal.invoices);
  const [realSettings, setRealSettings] = useState<BusinessSettings>(() => initialLocal.settings);
  const [realReminders, setRealReminders] = useState<ReminderLogEntry[]>(() => initialLocal.reminders);
  const [realLegalNotices, setRealLegalNotices] = useState<LegalNoticeLogEntry[]>(
    () => initialLocal.legalNotices,
  );
  const [realFollowUps, setRealFollowUps] = useState<FollowUpEntry[]>(
    () => initialLocal.followUps,
  );
  const [realEvidence, setRealEvidence] = useState<EvidenceDocumentEntry[]>(
    () => initialLocal.evidence,
  );
  const [preferences, setPreferences] = useState<UiPreferences>(() => initialLocal.preferences);

  // Isolated Demo Mode sandbox (NEVER writes to Firestore or modifies real data)
  const [demoSandbox, setDemoSandbox] = useState<DemoSandboxState | null>(null);
  const demoMode = demoSandbox !== null;

  const [recoveryNotice, setRecoveryNotice] = useState<string | null>(
    () => initialLocal.recoveryNotice,
  );
  const [reminder, setReminder] = useState<ReminderState | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  // Active view data
  const invoices = demoSandbox ? demoSandbox.invoices : realInvoices;
  const settings = demoSandbox ? demoSandbox.settings : realSettings;
  const reminders = demoSandbox ? demoSandbox.reminders : realReminders;
  const legalNotices = demoSandbox ? demoSandbox.legalNotices : realLegalNotices;
  const followUps = demoSandbox ? demoSandbox.followUps : realFollowUps;
  const evidence = demoSandbox ? demoSandbox.evidence : realEvidence;

  const notify = useCallback((text: string, tone: 'success' | 'info' = 'success') => {
    const id = Date.now();
    setToast({ id, text, tone });
  }, []);

  const reportSyncFailure = useCallback((actionLabel: string) => {
    setRecoveryNotice(
      `Could not sync "${actionLabel}" to your cloud account. Please check your connection and try again.`,
    );
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    const onPopState = () => setPath(getCurrentPathname());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const hydrateWorkspace = useCallback(
    async (signedInUser: User) => {
      setWorkspaceLoading(true);
      setWorkspaceError(null);
      try {
        const loaded = await loadUserWorkspace(signedInUser);
        setRealInvoices(loaded.invoices);
        setRealSettings(loaded.settings);
        setRealReminders(loaded.reminders);
        setRealLegalNotices(loaded.legalNotices);
        setRealFollowUps(loaded.followUps);
        setRealEvidence(loaded.evidence);
        setPreferences(loaded.preferences);
        setRecoveryNotice(null);

        if (loaded.invoices.length === 0) {
          const local = loadPersistedState();
          setPendingLocalImport(local.invoices.length > 0 ? local : null);
        } else {
          setPendingLocalImport(null);
        }

        if (loaded.isNewUser) {
          notify('Welcome! Your private CredFlow workspace is ready.');
        }
      } catch {
        setWorkspaceError(
          'We could not load your workspace from the database. Please check your connection and retry.',
        );
      } finally {
        setWorkspaceLoading(false);
      }
    },
    [notify],
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);

      if (nextUser) {
        void hydrateWorkspace(nextUser);
      } else {
        const local = loadPersistedState();
        setRealInvoices(local.invoices);
        setRealSettings(local.settings);
        setRealReminders(local.reminders);
        setRealLegalNotices(local.legalNotices);
        setRealFollowUps(local.followUps);
        setRealEvidence(local.evidence);
        setPreferences(local.preferences);
        setPendingLocalImport(null);
        setRecoveryNotice(local.recoveryNotice);
        setWorkspaceError(null);
        setWorkspaceLoading(false);
      }
    });
    return () => unsubscribe();
  }, [hydrateWorkspace]);

  const navigate = useCallback((nextPath: string) => {
    if (typeof window !== 'undefined' && window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setPath(nextPath);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const handleSignOut = useCallback(async () => {
    try {
      await signOut(auth);
      navigate('/');
    } catch {
      notify('Could not sign out. Please try again.', 'info');
    }
  }, [navigate, notify]);

  // Isolated Demo Mode controls
  const handleEnterDemoMode = useCallback(() => {
    setDemoSandbox(buildInitialDemoSandbox(today));
    setRecoveryNotice(null);
    notify('Demo Mode active — exploring fictional sample data (real account untouched).', 'info');
  }, [today, notify]);

  const handleResetDemoMode = useCallback(() => {
    setDemoSandbox(buildInitialDemoSandbox(today));
    notify('Demo Mode sample dataset reset.', 'info');
  }, [today, notify]);

  const handleExitDemoMode = useCallback(() => {
    setDemoSandbox(null);
    setReminder(null);
    navigate('/');
    notify('Returned to your real private account workspace.', 'info');
  }, [navigate, notify]);

  const handleImportLocalData = useCallback(async () => {
    if (!user || !pendingLocalImport || importingLocal) return;
    setImportingLocal(true);
    try {
      await syncImportLocalBundle(user.uid, {
        invoices: pendingLocalImport.invoices,
        settings: pendingLocalImport.settings,
        preferences: pendingLocalImport.preferences,
        reminders: pendingLocalImport.reminders,
        legalNotices: pendingLocalImport.legalNotices,
      });
      setRealInvoices(pendingLocalImport.invoices);
      setRealSettings(pendingLocalImport.settings);
      setPreferences(pendingLocalImport.preferences);
      setRealReminders(pendingLocalImport.reminders);
      setRealLegalNotices(pendingLocalImport.legalNotices);
      const count = pendingLocalImport.invoices.length;
      clearAllPersistedData();
      setPendingLocalImport(null);
      notify(`Imported ${count} invoice${count === 1 ? '' : 's'} into your private account.`);
    } catch {
      reportSyncFailure('import local ledger');
    } finally {
      setImportingLocal(false);
    }
  }, [user, pendingLocalImport, importingLocal, notify, reportSyncFailure]);

  const handleImportInvoices = useCallback(
    (incoming: Invoice[], mode: 'append' | 'replace') => {
      if (demoSandbox) {
        setDemoSandbox((prev) =>
          prev
            ? { ...prev, invoices: mode === 'replace' ? incoming : [...prev.invoices, ...incoming] }
            : prev,
        );
        return;
      }
      const prevNos = realInvoices.map((i) => i.invoiceNo);
      const next = mode === 'replace' ? incoming : [...realInvoices, ...incoming];
      setRealInvoices(next);
      setPendingLocalImport(null);

      if (!user) {
        saveInvoices(next);
        saveOnboarded(true);
        return;
      }

      const op =
        mode === 'replace'
          ? syncReplaceAllInvoices(user.uid, incoming, prevNos)
          : syncAppendInvoices(user.uid, incoming, prevNos);
      void Promise.all([op, syncOnboarded(user.uid, true)]).catch(() =>
        reportSyncFailure('CSV import'),
      );
    },
    [demoSandbox, user, realInvoices, reportSyncFailure],
  );

  const handleUpsertInvoice = useCallback(
    (candidate: Invoice, editingOriginalNo: string | null): string | null => {
      const outcome = upsertInvoice(invoices, candidate, editingOriginalNo);
      if (!outcome.ok) return outcome.error;

      if (demoSandbox) {
        setDemoSandbox((prev) => (prev ? { ...prev, invoices: outcome.invoices } : prev));
        notify(
          editingOriginalNo
            ? `Updated demo invoice ${outcome.updated.invoiceNo}.`
            : `Added demo invoice ${outcome.updated.invoiceNo}.`,
        );
        return null;
      }

      setRealInvoices(outcome.invoices);
      setPendingLocalImport(null);
      notify(
        editingOriginalNo
          ? `Updated invoice ${outcome.updated.invoiceNo}.`
          : `Added invoice ${outcome.updated.invoiceNo}.`,
      );

      if (!user) {
        saveInvoices(outcome.invoices);
        saveOnboarded(true);
        return null;
      }

      const isSameId =
        editingOriginalNo !== null &&
        toInvoiceDocId(editingOriginalNo) === toInvoiceDocId(outcome.updated.invoiceNo);

      void Promise.all([
        syncUpsertInvoice(user.uid, outcome.updated, isSameId, editingOriginalNo),
        syncOnboarded(user.uid, true),
      ]).catch(() => reportSyncFailure(`save invoice ${outcome.updated.invoiceNo}`));
      return null;
    },
    [demoSandbox, user, invoices, notify, reportSyncFailure],
  );

  const handleToggleDispute = useCallback(
    (invoiceNo: string, disputed: boolean) => {
      const target = invoices.find((i) => i.invoiceNo === invoiceNo);
      if (!target) return;
      const updated: Invoice = { ...target, disputed };
      handleUpsertInvoice(updated, target.invoiceNo);
    },
    [invoices, handleUpsertInvoice],
  );

  const handleRecordPayment = useCallback(
    (
      invoiceNo: string,
      amount: number,
      date: string,
      mode: PaymentRecord['mode'],
      note: string,
    ): string | null => {
      const recordId = `pay-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const outcome = recordInvoicePayment(invoices, {
        invoiceNo,
        amount,
        date,
        mode,
        note,
        recordId,
      });
      if (!outcome.ok) return outcome.error;
      const isFull = outcome.updated.amountPaid >= outcome.updated.amount;

      if (demoSandbox) {
        setDemoSandbox((prev) => (prev ? { ...prev, invoices: outcome.invoices } : prev));
        notify(
          isFull
            ? `Recorded full demo payment for ${outcome.updated.invoiceNo}.`
            : `Recorded partial demo payment of ₹${amount.toLocaleString('en-IN')}.`,
        );
        return null;
      }

      setRealInvoices(outcome.invoices);
      notify(
        isFull
          ? `Recorded full payment for ${outcome.updated.invoiceNo}.`
          : `Recorded partial payment of ₹${amount.toLocaleString('en-IN')} on ${outcome.updated.invoiceNo}.`,
      );
      if (!user) {
        saveInvoices(outcome.invoices);
        return null;
      }
      void syncRecordPayment(user.uid, outcome.updated).catch(() =>
        reportSyncFailure(`payment on ${outcome.updated.invoiceNo}`),
      );
      return null;
    },
    [demoSandbox, user, invoices, notify, reportSyncFailure],
  );

  const handleDeleteInvoice = useCallback(
    (invoiceNo: string) => {
      if (demoSandbox) {
        setDemoSandbox((prev) =>
          prev ? { ...prev, invoices: deleteInvoiceByNo(prev.invoices, invoiceNo) } : prev,
        );
        notify(`Deleted demo invoice ${invoiceNo}.`, 'info');
        return;
      }
      setRealInvoices((prev) => {
        const next = deleteInvoiceByNo(prev, invoiceNo);
        if (!user) saveInvoices(next);
        return next;
      });
      notify(`Deleted invoice ${invoiceNo}.`, 'info');
      if (!user) return;
      void syncDeleteInvoice(user.uid, invoiceNo).catch(() =>
        reportSyncFailure(`delete invoice ${invoiceNo}`),
      );
    },
    [demoSandbox, user, notify, reportSyncFailure],
  );

  const handleSaveSettings = useCallback(
    (next: BusinessSettings) => {
      if (demoSandbox) {
        setDemoSandbox((prev) => (prev ? { ...prev, settings: next } : prev));
        notify('Updated Demo Mode assumptions (real account unchanged).', 'info');
        return;
      }
      setRealSettings(next);
      if (!user) {
        saveSettings(next);
        notify('Business settings saved locally.');
        return;
      }
      notify('Business settings saved to your account.');
      void syncBusinessSettings(user.uid, next).catch(() =>
        reportSyncFailure('save business settings'),
      );
    },
    [demoSandbox, user, notify, reportSyncFailure],
  );

  const handleUpdatePreferences = useCallback(
    (next: UiPreferences) => {
      setPreferences(next);
      if (!user) {
        savePreferences(next);
        return;
      }
      void syncPreferences(user.uid, next).catch(() => reportSyncFailure('save preferences'));
    },
    [user, reportSyncFailure],
  );

  const handleChangeLanguage = useCallback(
    (lang: DraftLanguage) => {
      const next: UiPreferences = { ...preferences, language: lang };
      setPreferences(next);
      const label = lang === 'en' ? 'English' : lang === 'hi' ? 'Hindi' : 'Marathi';
      notify(`Default reminder language set to ${label}.`, 'info');
      if (!user) {
        savePreferences(next);
        return;
      }
      void syncPreferences(user.uid, next).catch(() => reportSyncFailure('change language'));
    },
    [user, preferences, notify, reportSyncFailure],
  );

  const handleLogReminder = useCallback(
    (entry: Omit<ReminderLogEntry, 'id' | 'createdAt'>) => {
      const full: ReminderLogEntry = {
        ...entry,
        id: `rem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: new Date().toISOString(),
      };
      if (demoSandbox) {
        setDemoSandbox((prev) =>
          prev ? { ...prev, reminders: [full, ...prev.reminders].slice(0, 200) } : prev,
        );
        if (entry.action === 'copied') notify('Reminder draft copied & logged in demo.');
        return;
      }
      setRealReminders((prev) => {
        const next = [full, ...prev].slice(0, 200);
        if (!user) saveReminders(next);
        return next;
      });
      if (entry.action === 'copied') {
        notify(
          user
            ? 'Reminder draft copied & saved to your account.'
            : 'Reminder draft copied & saved locally.',
        );
      }
      if (!user) return;
      void syncAddReminder(user.uid, full).catch(() => reportSyncFailure('log reminder'));
    },
    [demoSandbox, user, notify, reportSyncFailure],
  );

  const handleLogLegalNotice = useCallback(
    (entry: Omit<LegalNoticeLogEntry, 'id' | 'createdAt'>) => {
      const full: LegalNoticeLogEntry = {
        ...entry,
        id: `ln-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: new Date().toISOString(),
      };
      if (demoSandbox) {
        setDemoSandbox((prev) =>
          prev ? { ...prev, legalNotices: [full, ...prev.legalNotices].slice(0, 200) } : prev,
        );
        return;
      }
      setRealLegalNotices((prev) => {
        const next = [full, ...prev].slice(0, 200);
        if (!user) saveLegalNotices(next);
        return next;
      });
      if (!user) return;
      void syncAddLegalNotice(user.uid, full).catch(() => reportSyncFailure('log legal notice'));
    },
    [demoSandbox, user, reportSyncFailure],
  );

  const handleUpdateNoticeStatus = useCallback(
    (id: string, status: LegalNoticeStatus) => {
      if (demoSandbox) {
        setDemoSandbox((prev) =>
          prev
            ? {
                ...prev,
                legalNotices: prev.legalNotices.map((n) => (n.id === id ? { ...n, status } : n)),
              }
            : prev,
        );
        notify('Updated demo legal notice status.', 'info');
        return;
      }
      setRealLegalNotices((prev) => {
        const next = prev.map((n) => (n.id === id ? { ...n, status } : n));
        if (!user) saveLegalNotices(next);
        return next;
      });
      notify('Updated legal notice status.', 'info');
      if (!user) return;
      void syncUpdateLegalNoticeStatus(user.uid, id, status).catch(() =>
        reportSyncFailure('update legal notice status'),
      );
    },
    [demoSandbox, user, notify, reportSyncFailure],
  );

  // Follow-up & outcome feedback CRUD
  const handleAddFollowUp = useCallback(
    (entry: Omit<FollowUpEntry, 'id' | 'createdAt'>) => {
      const full: FollowUpEntry = {
        ...entry,
        id: `fu-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: new Date().toISOString(),
      };
      if (demoSandbox) {
        setDemoSandbox((prev) =>
          prev ? { ...prev, followUps: [full, ...prev.followUps].slice(0, 200) } : prev,
        );
        notify(`Saved demo follow-up for ${full.buyerName}.`);
        return;
      }
      setRealFollowUps((prev) => {
        const next = [full, ...prev].slice(0, 200);
        if (!user) saveFollowUps(next);
        return next;
      });
      notify(`Saved follow-up for ${full.buyerName}.`);
      if (!user) return;
      void syncAddFollowUp(user.uid, full).catch(() => reportSyncFailure('save follow-up'));
    },
    [demoSandbox, user, notify, reportSyncFailure],
  );

  const handleUpdateFollowUp = useCallback(
    (
      id: string,
      patch: Partial<
        Pick<
          FollowUpEntry,
          | 'status'
          | 'buyerResponded'
          | 'paymentReceived'
          | 'nextFollowUpDate'
          | 'promisedDate'
          | 'notes'
          | 'completedAt'
        >
      >,
    ) => {
      const existing = followUps.find((f) => f.id === id);
      if (!existing) return;
      const merged: FollowUpEntry = { ...existing, ...patch };
      if (demoSandbox) {
        setDemoSandbox((prev) =>
          prev
            ? { ...prev, followUps: prev.followUps.map((f) => (f.id === id ? merged : f)) }
            : prev,
        );
        return;
      }
      setRealFollowUps((prev) => {
        const next = prev.map((f) => (f.id === id ? merged : f));
        if (!user) saveFollowUps(next);
        return next;
      });
      if (!user) return;
      void syncUpdateFollowUp(user.uid, merged).catch(() => reportSyncFailure('update follow-up'));
    },
    [demoSandbox, user, followUps, reportSyncFailure],
  );

  const handleDeleteFollowUp = useCallback(
    (id: string) => {
      if (demoSandbox) {
        setDemoSandbox((prev) =>
          prev ? { ...prev, followUps: prev.followUps.filter((f) => f.id !== id) } : prev,
        );
        return;
      }
      setRealFollowUps((prev) => {
        const next = prev.filter((f) => f.id !== id);
        if (!user) saveFollowUps(next);
        return next;
      });
      notify('Removed follow-up record.', 'info');
      if (!user) return;
      void syncDeleteFollowUp(user.uid, id).catch(() => reportSyncFailure('delete follow-up'));
    },
    [demoSandbox, user, notify, reportSyncFailure],
  );

  // Evidence document index CRUD
  const handleAddEvidence = useCallback(
    (entry: Omit<EvidenceDocumentEntry, 'id' | 'createdAt'>) => {
      const full: EvidenceDocumentEntry = {
        ...entry,
        id: `ev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: new Date().toISOString(),
      };
      if (demoSandbox) {
        setDemoSandbox((prev) =>
          prev ? { ...prev, evidence: [full, ...prev.evidence].slice(0, 200) } : prev,
        );
        notify('Added demo document to evidence index.');
        return;
      }
      setRealEvidence((prev) => {
        const next = [full, ...prev].slice(0, 200);
        if (!user) saveEvidence(next);
        return next;
      });
      notify('Added supporting document to evidence index.');
      if (!user) return;
      void syncAddEvidence(user.uid, full).catch(() => reportSyncFailure('save evidence record'));
    },
    [demoSandbox, user, notify, reportSyncFailure],
  );

  const handleDeleteEvidence = useCallback(
    (id: string) => {
      if (demoSandbox) {
        setDemoSandbox((prev) =>
          prev ? { ...prev, evidence: prev.evidence.filter((e) => e.id !== id) } : prev,
        );
        return;
      }
      setRealEvidence((prev) => {
        const next = prev.filter((e) => e.id !== id);
        if (!user) saveEvidence(next);
        return next;
      });
      notify('Removed evidence index record.', 'info');
      if (!user) return;
      void syncDeleteEvidence(user.uid, id).catch(() =>
        reportSyncFailure('delete evidence record'),
      );
    },
    [demoSandbox, user, notify, reportSyncFailure],
  );

  const handleExportBackup = useCallback(() => {
    const payload = {
      app: 'CredFlow',
      mode: demoMode ? 'demo-sample' : 'private-account',
      exportedAt: new Date().toISOString(),
      settings,
      invoices,
      reminders,
      legalNotices,
      followUps,
      evidence,
      preferences,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `credflow-backup-${today}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    notify('Exported JSON backup.');
  }, [demoMode, settings, invoices, reminders, legalNotices, followUps, evidence, preferences, today, notify]);

  const handleClearAllData = useCallback(() => {
    if (demoSandbox) {
      setDemoSandbox({
        invoices: [],
        settings: DEFAULT_SETTINGS,
        reminders: [],
        legalNotices: [],
        followUps: [],
        evidence: [],
      });
      notify('Cleared demo sandbox data (real account untouched).', 'info');
      return;
    }
    const invNos = realInvoices.map((i) => i.invoiceNo);
    const remIds = realReminders.map((r) => r.id);
    const notIds = realLegalNotices.map((n) => n.id);
    const fuIds = realFollowUps.map((f) => f.id);
    const evIds = realEvidence.map((e) => e.id);

    clearAllPersistedData();
    setRealInvoices([]);
    setRealSettings(DEFAULT_SETTINGS);
    setRealReminders([]);
    setRealLegalNotices([]);
    setRealFollowUps([]);
    setRealEvidence([]);
    setPreferences(DEFAULT_PREFERENCES);
    setPendingLocalImport(null);
    setReminder(null);
    navigate('/');
    notify(user ? 'All CredFlow account data cleared.' : 'All local CredFlow data cleared.', 'info');

    if (!user) return;
    void syncClearUserWorkspace(user.uid, invNos, remIds, notIds, fuIds, evIds).catch(() =>
      reportSyncFailure('clear all data'),
    );
  }, [
    demoSandbox,
    user,
    realInvoices,
    realReminders,
    realLegalNotices,
    realFollowUps,
    realEvidence,
    navigate,
    notify,
    reportSyncFailure,
  ]);

  const handleOpenReminder = useCallback((facts: DraftFacts, ladder: LadderResult) => {
    setReminder({ open: true, facts, ladder });
  }, []);

  const analysis = useMemo(
    () => analyzePortfolio(invoices, settings, today),
    [invoices, settings, today],
  );

  const userInfo: SignedInUserInfo | null = useMemo(() => {
    if (!user) return null;
    const email = user.email ?? '';
    return {
      displayName: user.displayName || email.split('@')[0] || 'CredFlow User',
      email,
      photoURL: user.photoURL,
    };
  }, [user]);

  if (user && workspaceLoading) {
    return (
      <FullPageLoader
        message="Loading your private workspace…"
        subtitle={userInfo?.email}
        accent
      />
    );
  }

  if (user && workspaceError) {
    return (
      <WorkspaceErrorView
        message={workspaceError}
        onRetry={() => void hydrateWorkspace(user)}
        onSignOut={() => void handleSignOut()}
      />
    );
  }

  const renderRoute = () => {
    if (path === '/' || path === '') {
      return (
        <TodayPage
          analysis={analysis}
          settings={settings}
          hasInvoices={invoices.length > 0}
          language={preferences.language}
          localOnlyMode={Boolean(preferences.localOnlyMode)}
          onChangeLanguage={handleChangeLanguage}
          onLoadSampleData={handleEnterDemoMode}
          onNavigate={navigate}
          onOpenReminder={handleOpenReminder}
        />
      );
    }

    if (path === '/invoices') {
      return (
        <InvoicesPage
          analysis={analysis}
          onImportInvoices={handleImportInvoices}
          onUpsertInvoice={handleUpsertInvoice}
          onRecordPayment={handleRecordPayment}
          onDeleteInvoice={handleDeleteInvoice}
          onLoadSampleData={handleEnterDemoMode}
          onOpenReminder={handleOpenReminder}
          onNotify={notify}
        />
      );
    }

    if (path === '/buyers') {
      return (
        <BuyersPage
          analysis={analysis}
          settings={settings}
          reminders={reminders}
          legalNotices={legalNotices}
          localOnlyMode={Boolean(preferences.localOnlyMode)}
          onNavigate={navigate}
          onOpenReminder={handleOpenReminder}
          onLoadSampleData={handleEnterDemoMode}
        />
      );
    }

    if (path === '/collections') {
      return (
        <CollectionIntelligencePage
          analysis={analysis}
          followUps={followUps}
          onOpenReminder={handleOpenReminder}
          onAddFollowUp={handleAddFollowUp}
          onUpdateFollowUp={handleUpdateFollowUp}
          onDeleteFollowUp={handleDeleteFollowUp}
          onToggleDispute={handleToggleDispute}
          onNavigate={navigate}
          onEnterDemoMode={handleEnterDemoMode}
        />
      );
    }

    if (path === '/forecast') {
      return (
        <ForecastPage
          key={`${demoMode ? 'demo' : 'real'}-${settings.openingCash}-${settings.fixedPayments.length}`}
          analysis={analysis}
          settings={settings}
          onSaveSettings={handleSaveSettings}
          onNavigate={navigate}
          onEnterDemoMode={handleEnterDemoMode}
        />
      );
    }

    if (path === '/payment-rights') {
      return (
        <PaymentRightsPage
          analysis={analysis}
          settings={settings}
          onNavigate={navigate}
        />
      );
    }

    if (path === '/assistant') {
      return (
        <AiAssistantPage
          analysis={analysis}
          defaultLanguage={preferences.language}
          localOnlyMode={Boolean(preferences.localOnlyMode)}
          reminders={reminders}
          followUps={followUps}
          onLogReminder={handleLogReminder}
          onNavigate={navigate}
          onEnterDemoMode={handleEnterDemoMode}
        />
      );
    }

    if (path === '/reports') {
      return (
        <ReportsPage
          analysis={analysis}
          evidence={evidence}
          onAddEvidence={handleAddEvidence}
          onDeleteEvidence={handleDeleteEvidence}
          onExportBackup={handleExportBackup}
          onNavigate={navigate}
          onNotify={notify}
        />
      );
    }

    if (path === '/settings') {
      return (
        <SettingsPage
          key={`${demoMode ? 'demo' : 'real'}-${settings.businessName}-${settings.openingCash}-${settings.fixedPayments.length}`}
          settings={settings}
          preferences={preferences}
          invoiceCount={invoices.length}
          reminderCount={reminders.length}
          user={userInfo}
          onSignOut={() => void handleSignOut()}
          onSaveSettings={handleSaveSettings}
          onUpdatePreferences={handleUpdatePreferences}
          onExportBackup={handleExportBackup}
          onClearAllData={handleClearAllData}
        />
      );
    }

    if (path === '/about') {
      return <AboutPage onNavigate={navigate} />;
    }

    if (path.startsWith('/case-pack/')) {
      const buyerSlug = path.slice('/case-pack/'.length);
      return (
        <CasePackPage
          buyerSlug={buyerSlug}
          analysis={analysis}
          settings={settings}
          reminders={reminders}
          followUps={followUps}
          evidence={evidence}
          onNavigate={navigate}
        />
      );
    }

    if (path.startsWith('/legal-notice/')) {
      const buyerSlug = path.slice('/legal-notice/'.length);
      return (
        <LegalNoticePage
          buyerSlug={buyerSlug}
          analysis={analysis}
          settings={settings}
          defaultLanguage={preferences.language}
          reminders={reminders}
          legalNotices={legalNotices}
          onLogLegalNotice={handleLogLegalNotice}
          onUpdateNoticeStatus={handleUpdateNoticeStatus}
          onNavigate={navigate}
          onNotify={notify}
        />
      );
    }

    return <NotFoundView onGoHome={() => navigate('/')} />;
  };

  return (
    <AppErrorBoundary>
      <Layout
        currentPath={path}
        onNavigate={navigate}
        hasInvoices={invoices.length > 0}
        demoMode={demoMode}
        onEnterDemoMode={handleEnterDemoMode}
        onExitDemoMode={handleExitDemoMode}
        onResetDemoMode={handleResetDemoMode}
        recoveryNotice={recoveryNotice}
        onDismissRecovery={() => setRecoveryNotice(null)}
        density={preferences.density}
        user={userInfo}
        onSignOut={() => void handleSignOut()}
        localImportCount={pendingLocalImport?.invoices.length ?? 0}
        onImportLocalData={() => void handleImportLocalData()}
        onDismissLocalImport={() => setPendingLocalImport(null)}
        importingLocal={importingLocal}
      >
        <Suspense
          fallback={
            <div className="py-16 flex items-center justify-center text-sm text-[#667085]">
              Loading view…
            </div>
          }
        >
          {renderRoute()}
        </Suspense>
      </Layout>

      {reminder && (
        <ReminderDrawer
          open={reminder.open}
          defaultLanguage={preferences.language}
          localOnlyMode={Boolean(preferences.localOnlyMode)}
          onClose={() => setReminder(null)}
          facts={reminder.facts}
          recommendedLadder={reminder.ladder}
          onLogReminder={handleLogReminder}
        />
      )}

      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </AppErrorBoundary>
  );
}
