import { useEffect, useState } from 'react';
import { Check, Download, LogOut, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { evaluateEligibility } from '@/lib/engine/eligibility';
import type {
  BusinessActivity,
  BusinessSettings,
  DraftLanguage,
  EnterpriseType,
  FixedPayment,
} from '@/lib/engine/types';
import type { LayoutDensity, UiPreferences } from '@/lib/storage';
import { businessSettingsSchema } from '@/lib/validation';
import type { SignedInUserInfo } from '../components/Layout';

interface SettingsPageProps {
  settings: BusinessSettings;
  preferences: UiPreferences;
  invoiceCount: number;
  reminderCount: number;
  user: SignedInUserInfo | null;
  onSignOut: () => void;
  onSaveSettings: (next: BusinessSettings) => void;
  onUpdatePreferences: (next: UiPreferences) => void;
  onExportBackup: () => void;
  onClearAllData: () => void;
}

export function SettingsPage({
  settings,
  preferences,
  invoiceCount,
  reminderCount,
  user,
  onSignOut,
  onSaveSettings,
  onUpdatePreferences,
  onExportBackup,
  onClearAllData,
}: SettingsPageProps) {
  const [form, setForm] = useState<BusinessSettings>(settings);
  const [savedNotice, setSavedNotice] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const liveEligibility = evaluateEligibility(form);

  useEffect(() => {
    if (!confirmClearOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setConfirmClearOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirmClearOpen]);

  const updateFixedPayment = (id: string, patch: Partial<FixedPayment>) => {
    setForm((prev) => ({
      ...prev,
      fixedPayments: prev.fixedPayments.map((fp) =>
        fp.id === id ? { ...fp, ...patch } : fp,
      ),
    }));
  };

  const addFixedPayment = () => {
    setForm((prev) => ({
      ...prev,
      fixedPayments: [
        ...prev.fixedPayments,
        {
          id: `fp-${Date.now()}-${prev.fixedPayments.length}`,
          label: 'New fixed payment',
          amount: 25_000,
          dayOfMonth: 15,
        },
      ],
    }));
  };

  const removeFixedPayment = (id: string) => {
    setForm((prev) => ({
      ...prev,
      fixedPayments: prev.fixedPayments.filter((fp) => fp.id !== id),
    }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);
    setSavedNotice(false);

    const parsed = businessSettingsSchema.safeParse(form);
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      setValidationError(
        first
          ? `${first.path.join('.') || 'Settings'}: ${first.message}`
          : 'Please check the settings values entered.',
      );
      return;
    }

    onSaveSettings(parsed.data);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 3000);
  };

  return (
    <div className="space-y-8 max-w-4xl">
      <div>
        <h1 className="text-[28px] sm:text-[32px] font-bold tracking-tight text-[#172033]">
          Settings
        </h1>
        <p className="text-base text-[#667085] mt-1">
          Configure your business profile, statutory eligibility, financial rates, fixed
          expenses, language, appearance, and account data.
        </p>
      </div>

      {/* Signed-in Account */}
      {user && (
        <section className="bg-white border border-[#E5EAF2] rounded-xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.displayName}
                referrerPolicy="no-referrer"
                className="w-11 h-11 rounded-full border border-[#E5EAF2] object-cover shrink-0"
              />
            ) : (
              <div className="w-11 h-11 rounded-full bg-[#EFF6FF] border border-[#BFDBFE] text-[#142B52] text-sm font-bold flex items-center justify-center shrink-0">
                {(user.displayName || user.email || 'U').slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#2563EB]">
                Signed-in account
              </p>
              <p className="text-base font-bold text-[#172033] truncate">{user.displayName}</p>
              <p className="text-sm text-[#667085] truncate">{user.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="min-h-[44px] px-4 py-2 text-sm font-medium text-[#142B52] hover:text-[#DC4444] hover:bg-[#FEF2F2] border border-[#E5EAF2] hover:border-[#FECACA] rounded-lg inline-flex items-center gap-2 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </section>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* 1. Business profile */}
        <section className="bg-white border border-[#E5EAF2] rounded-xl p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="text-lg font-bold text-[#172033]">1. Business profile</h2>
            <p className="text-sm text-[#667085] mt-0.5">
              Displayed on your Today dashboard and printed legal case packs. Never sent in AI
              drafting prompts.
            </p>
          </div>

          <div>
            <label
              htmlFor="s-name"
              className="block text-sm font-medium text-[#172033] mb-1.5"
            >
              Business name
            </label>
            <input
              id="s-name"
              type="text"
              maxLength={100}
              value={form.businessName}
              onChange={(e) => setForm({ ...form, businessName: e.target.value })}
              placeholder="e.g. Patil Precision CNC Works"
              className="w-full min-h-[44px] px-3.5 py-2 border border-[#E5EAF2] rounded-lg text-base text-[#172033]"
            />
          </div>
        </section>

        {/* 2. Udyam and eligibility */}
        <section className="bg-white border border-[#E5EAF2] rounded-xl p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="text-lg font-bold text-[#172033]">2. Udyam and eligibility</h2>
            <p className="text-sm text-[#667085] mt-0.5">
              Controls whether MSMED Act Section 16 interest and Section 43B(h) notes appear in
              your calculations and reminder drafts.
            </p>
          </div>

          <div className="flex items-center gap-3 pt-1">
            <input
              id="s-udyam"
              type="checkbox"
              checked={form.udyamRegistered}
              onChange={(e) => setForm({ ...form, udyamRegistered: e.target.checked })}
              className="w-5 h-5 accent-[#2563EB] cursor-pointer"
            />
            <label
              htmlFor="s-udyam"
              className="text-sm font-medium text-[#172033] cursor-pointer"
            >
              Registered on Udyam portal (active Udyam Registration Number)
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="s-type"
                className="block text-sm font-medium text-[#172033] mb-1.5"
              >
                Enterprise type
              </label>
              <select
                id="s-type"
                value={form.enterpriseType}
                onChange={(e) =>
                  setForm({ ...form, enterpriseType: e.target.value as EnterpriseType })
                }
                className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#E5EAF2] rounded-lg text-sm text-[#172033]"
              >
                <option value="micro">Micro</option>
                <option value="small">Small</option>
                <option value="medium">Medium</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="s-activity"
                className="block text-sm font-medium text-[#172033] mb-1.5"
              >
                Business activity
              </label>
              <select
                id="s-activity"
                value={form.businessActivity}
                onChange={(e) =>
                  setForm({ ...form, businessActivity: e.target.value as BusinessActivity })
                }
                className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#E5EAF2] rounded-lg text-sm text-[#172033]"
              >
                <option value="manufacturing">Manufacturing</option>
                <option value="services">Services</option>
                <option value="trading">Trading (Wholesale / Retail)</option>
              </select>
            </div>
          </div>

          <div
            className={`mt-2 p-4 rounded-lg border text-sm space-y-1.5 ${
              liveEligibility.interestRight && liveEligibility.taxLever
                ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
                : liveEligibility.interestRight
                  ? 'bg-[#FFFBEB] border-[#FCD34D] text-[#92400E]'
                  : 'bg-[#F7F9FC] border-[#E5EAF2] text-[#172033]'
            }`}
          >
            <p className="font-semibold">
              Interest right: {liveEligibility.interestRight ? 'Eligible (estimate)' : 'Not enabled'} ·
              Section 43B(h) lever: {liveEligibility.taxLever ? 'Eligible (estimate)' : 'Not enabled'}
            </p>
            <p className="leading-relaxed">{liveEligibility.message}</p>
            <p className="text-xs opacity-80">
              Disclaimer: Verify current law and actual Udyam eligibility with your advisor.
            </p>
          </div>
        </section>

        {/* 3. Financial rates */}
        <section className="bg-white border border-[#E5EAF2] rounded-xl p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="text-lg font-bold text-[#172033]">3. Financial rates</h2>
            <p className="text-sm text-[#667085] mt-0.5">
              Used for MSMED Section 16 compound monthly interest (3× bank rate) and buyer
              Section 43B(h) tax impact estimates.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="s-bank"
                className="block text-sm font-medium text-[#172033] mb-1.5"
              >
                RBI bank rate (% p.a.)
              </label>
              <input
                id="s-bank"
                type="number"
                step="0.05"
                min="0.1"
                max="30"
                value={form.bankRate}
                onChange={(e) => setForm({ ...form, bankRate: Number(e.target.value) })}
                className="w-full min-h-[44px] px-3 py-2 border border-[#E5EAF2] rounded-lg text-sm font-mono tabular-nums text-[#172033]"
              />
              <p className="text-xs text-[#667085] mt-1">
                Verified reference: 6.25% effective 4 Dec 2026 (RBI MPC, rbi.org.in) · 3× rate:{' '}
                {(form.bankRate * 3).toFixed(2)}% p.a.
              </p>
            </div>

            <div>
              <label
                htmlFor="s-tax"
                className="block text-sm font-medium text-[#172033] mb-1.5"
              >
                Buyer corporate tax rate (%)
              </label>
              <input
                id="s-tax"
                type="number"
                step="0.001"
                min="0"
                max="60"
                value={form.buyerTaxRate}
                onChange={(e) => setForm({ ...form, buyerTaxRate: Number(e.target.value) })}
                className="w-full min-h-[44px] px-3 py-2 border border-[#E5EAF2] rounded-lg text-sm font-mono tabular-nums text-[#172033]"
              />
              <p className="text-xs text-[#667085] mt-1">
                Default: 25.168% (domestic corporate tax rate incl. surcharge &amp; cess)
              </p>
            </div>
          </div>
        </section>

        {/* 4. Opening cash */}
        <section className="bg-white border border-[#E5EAF2] rounded-xl p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="text-lg font-bold text-[#172033]">4. Opening cash</h2>
            <p className="text-sm text-[#667085] mt-0.5">
              Starting bank/cash balance used as day 0 of your 90-day cash-flow forecast.
            </p>
          </div>

          <div className="max-w-sm">
            <label
              htmlFor="s-cash"
              className="block text-sm font-medium text-[#172033] mb-1.5"
            >
              Available cash today (₹)
            </label>
            <input
              id="s-cash"
              type="number"
              step="1000"
              value={form.openingCash}
              onChange={(e) => setForm({ ...form, openingCash: Number(e.target.value) })}
              className="w-full min-h-[44px] px-3 py-2 border border-[#E5EAF2] rounded-lg text-base font-mono tabular-nums text-[#172033]"
            />
          </div>
        </section>

        {/* 5. Fixed payment schedule */}
        <section className="bg-white border border-[#E5EAF2] rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-[#172033]">5. Fixed payment schedule</h2>
              <p className="text-sm text-[#667085] mt-0.5">
                Recurring monthly outflows deducted automatically in your cash forecast and
                payment calendar.
              </p>
            </div>
            <button
              type="button"
              onClick={addFixedPayment}
              className="min-h-[44px] px-3.5 py-2 text-sm font-medium text-[#142B52] border border-[#E5EAF2] hover:bg-[#F7F9FC] rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Add payment</span>
            </button>
          </div>

          <div className="space-y-3">
            {form.fixedPayments.map((fp, idx) => (
              <div
                key={fp.id}
                className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end pb-3 border-b last:border-b-0 border-[#E5EAF2]"
              >
                <div className="sm:col-span-5">
                  <label
                    htmlFor={`fp-label-${idx}`}
                    className="block text-xs text-[#667085] mb-1"
                  >
                    Payment name
                  </label>
                  <input
                    id={`fp-label-${idx}`}
                    type="text"
                    maxLength={60}
                    value={fp.label}
                    onChange={(e) => updateFixedPayment(fp.id, { label: e.target.value })}
                    className="w-full min-h-[44px] px-3 py-2 border border-[#E5EAF2] rounded-lg text-sm text-[#172033]"
                  />
                </div>

                <div className="sm:col-span-4">
                  <label
                    htmlFor={`fp-amt-${idx}`}
                    className="block text-xs text-[#667085] mb-1"
                  >
                    Amount (₹)
                  </label>
                  <input
                    id={`fp-amt-${idx}`}
                    type="number"
                    min="1"
                    step="500"
                    value={fp.amount}
                    onChange={(e) =>
                      updateFixedPayment(fp.id, { amount: Number(e.target.value) })
                    }
                    className="w-full min-h-[44px] px-3 py-2 border border-[#E5EAF2] rounded-lg text-sm font-mono tabular-nums text-[#172033]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor={`fp-day-${idx}`}
                    className="block text-xs text-[#667085] mb-1"
                  >
                    Day (1–31)
                  </label>
                  <input
                    id={`fp-day-${idx}`}
                    type="number"
                    min="1"
                    max="31"
                    value={fp.dayOfMonth}
                    onChange={(e) =>
                      updateFixedPayment(fp.id, {
                        dayOfMonth: Math.floor(Number(e.target.value)),
                      })
                    }
                    className="w-full min-h-[44px] px-3 py-2 border border-[#E5EAF2] rounded-lg text-sm font-mono tabular-nums text-[#172033]"
                  />
                </div>

                <div className="sm:col-span-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() => removeFixedPayment(fp.id)}
                    aria-label={`Remove ${fp.label}`}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center text-[#667085] hover:text-[#DC4444] hover:bg-[#FEF2F2] rounded-lg cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {validationError && (
          <p
            role="alert"
            className="text-sm text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-lg px-4 py-3"
          >
            {validationError}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            className="min-h-[48px] px-6 py-2.5 bg-[#142B52] hover:bg-[#1C3A6D] text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
          >
            Save financial settings
          </button>
          {savedNotice && (
            <span
              role="status"
              className="text-sm font-semibold text-[#16A36A] inline-flex items-center gap-1.5"
            >
              <Check className="w-4 h-4" aria-hidden="true" />
              Settings saved to your account
            </span>
          )}
        </div>
      </form>

      {/* 6. Language */}
      <section className="bg-white border border-[#E5EAF2] rounded-xl p-5 sm:p-6 space-y-3">
        <div>
          <h2 className="text-lg font-bold text-[#172033]">6. Language</h2>
          <p className="text-sm text-[#667085] mt-0.5">
            Default language used when drafting payment reminders on WhatsApp or email.
          </p>
        </div>
        <div className="max-w-sm">
          <label htmlFor="pref-lang" className="sr-only">
            Default reminder language
          </label>
          <select
            id="pref-lang"
            value={preferences.language}
            onChange={(e) =>
              onUpdatePreferences({
                ...preferences,
                language: e.target.value as DraftLanguage,
              })
            }
            className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#E5EAF2] rounded-lg text-sm text-[#172033]"
          >
            <option value="en">English</option>
            <option value="hi">हिन्दी (Hindi)</option>
            <option value="mr">मराठी (Marathi)</option>
          </select>
        </div>
      </section>

      {/* 7. Appearance */}
      <section className="bg-white border border-[#E5EAF2] rounded-xl p-5 sm:p-6 space-y-3">
        <div>
          <h2 className="text-lg font-bold text-[#172033]">7. Appearance</h2>
          <p className="text-sm text-[#667085] mt-0.5">
            CredFlow uses a high-contrast Light Theme designed for daylight shop-floor and
            mobile readability. Choose your preferred page spacing below.
          </p>
        </div>
        <div
          role="group"
          aria-label="Layout spacing density"
          className="inline-flex p-1 bg-[#F7F9FC] border border-[#E5EAF2] rounded-lg"
        >
          {(['comfortable', 'compact'] as LayoutDensity[]).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => onUpdatePreferences({ ...preferences, density: mode })}
              className={`min-h-[40px] px-4 py-1.5 text-sm font-medium rounded-md capitalize cursor-pointer transition-colors ${
                preferences.density === mode
                  ? 'bg-white text-[#142B52] font-semibold shadow-xs'
                  : 'text-[#667085] hover:text-[#172033]'
              }`}
            >
              {mode}
            </button>
          ))}
        </div>
      </section>

      {/* 8. Privacy, security & data management */}
      <section className="bg-white border border-[#E5EAF2] rounded-xl p-5 sm:p-6 space-y-5">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-[#16A36A] shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <h2 className="text-lg font-bold text-[#172033]">
              8. Privacy, security &amp; data management
            </h2>
            <p className="text-sm text-[#667085] mt-0.5 tabular-nums">
              Saved privately to your account: {invoiceCount} invoices · {reminderCount} logged
              reminder drafts. Access is restricted strictly to your verified sign-in — no other
              user can view or edit your ledger.
            </p>
          </div>
        </div>

        <label className="flex items-start justify-between gap-4 p-4 rounded-lg border border-[#E5EAF2] bg-[#F7F9FC] cursor-pointer">
          <div className="space-y-1">
            <span className="block text-sm font-semibold text-[#172033]">
              Strict Local-Only Privacy Mode (Zero external AI calls)
            </span>
            <span className="block text-xs text-[#667085] leading-relaxed">
              When turned on, reminder drafts and risk explanations run strictly on local
              templates and deterministic math — no invoice facts are ever sent to external AI.
              When off, optional AI polishing still masks your business and customer names on the
              server before sending.
            </span>
          </div>
          <input
            type="checkbox"
            checked={Boolean(preferences.localOnlyMode)}
            onChange={(e) =>
              onUpdatePreferences({ ...preferences, localOnlyMode: e.target.checked })
            }
            className="mt-1 w-4 h-4 accent-[#16A36A] shrink-0"
          />
        </label>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onExportBackup}
            className="min-h-[44px] px-4 py-2 bg-white hover:bg-[#F7F9FC] text-[#142B52] border border-[#E5EAF2] text-sm font-medium rounded-lg inline-flex items-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
            <span>Export JSON backup</span>
          </button>

          <button
            type="button"
            onClick={() => setConfirmClearOpen(true)}
            className="min-h-[44px] px-4 py-2 text-sm font-semibold text-[#DC4444] hover:bg-[#FEF2F2] border border-[#FECACA] rounded-lg cursor-pointer"
          >
            Clear all data
          </button>
        </div>
      </section>

      {/* Accessible Inline Confirmation Dialog */}
      {confirmClearOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#172033]/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="clear-dialog-title"
          onClick={() => setConfirmClearOpen(false)}
        >
          <div
            className="bg-white border border-[#E5EAF2] rounded-xl max-w-md w-full p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="clear-dialog-title" className="text-lg font-bold text-[#172033]">
              Clear all CredFlow data?
            </h2>
            <p className="text-sm text-[#667085] leading-relaxed">
              This will permanently remove all saved invoices, reminder draft logs, legal notice
              logs, and reset your business settings in your private account. Consider exporting a
              JSON backup first.
            </p>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmClearOpen(false)}
                className="min-h-[44px] px-4 py-2 text-sm font-medium text-[#172033] border border-[#E5EAF2] hover:bg-[#F7F9FC] rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmClearOpen(false);
                  onClearAllData();
                }}
                className="min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-[#DC4444] hover:bg-[#B91C1C] rounded-lg cursor-pointer"
              >
                Yes, clear all data
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
