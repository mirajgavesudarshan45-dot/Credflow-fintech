import { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Lock,
  Mail,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { formatHumanDate, formatINR } from '@/lib/engine/dateUtils';
import type {
  DashboardAnalysis,
  DraftChannel,
  DraftLanguage,
  ReminderStage,
} from '@/lib/engine/types';
import type { FollowUpEntry, ReminderLogEntry } from '@/lib/storage';
import { renderLocalTemplate, type DraftFacts } from '@/lib/templates';
import { authedPostJson } from '../lib/apiClient';

interface AiAssistantPageProps {
  analysis: DashboardAnalysis;
  defaultLanguage: DraftLanguage;
  localOnlyMode: boolean;
  reminders: ReminderLogEntry[];
  followUps: FollowUpEntry[];
  onLogReminder: (entry: Omit<ReminderLogEntry, 'id' | 'createdAt'>) => void;
  onNavigate: (path: string) => void;
  onEnterDemoMode: () => void;
}

const TONE_PRESETS: Array<{
  id: 'friendly' | 'professional' | 'firm' | 'formal';
  label: string;
  stage: ReminderStage;
  description: string;
}> = [
  {
    id: 'friendly',
    label: 'Friendly',
    stage: 0,
    description: 'Warm, relationship-first reminder ahead of or around due date.',
  },
  {
    id: 'professional',
    label: 'Professional',
    stage: 1,
    description: 'Courteous business follow-up requesting payment status.',
  },
  {
    id: 'firm',
    label: 'Firm',
    stage: 2,
    description: 'Clear request for a confirmed date (adds est. interest if eligible).',
  },
  {
    id: 'formal',
    label: 'Formal',
    stage: 4,
    description: 'Calm pre-escalation reminder before issuing a statutory notice.',
  },
];

export function AiAssistantPage({
  analysis,
  defaultLanguage,
  localOnlyMode,
  reminders,
  followUps,
  onLogReminder,
  onNavigate,
  onEnterDemoMode,
}: AiAssistantPageProps) {
  const activeBuyers = useMemo(
    () => analysis.buyers.filter((b) => b.totalPending > 0),
    [analysis.buyers],
  );

  const [selectedBuyerName, setSelectedBuyerName] = useState<string>(
    activeBuyers[0]?.buyerName ?? '',
  );
  const [toneId, setToneId] = useState<'friendly' | 'professional' | 'firm' | 'formal'>(
    'professional',
  );
  const [language, setLanguage] = useState<DraftLanguage>(defaultLanguage);
  const [channel, setChannel] = useState<DraftChannel>('whatsapp');
  const [message, setMessage] = useState<string>('');
  const [source, setSource] = useState<'ai' | 'template' | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [approved, setApproved] = useState(false);
  const [copied, setCopied] = useState(false);

  const selectedBuyer = useMemo(
    () =>
      activeBuyers.find((b) => b.buyerName === selectedBuyerName) ?? activeBuyers[0] ?? null,
    [activeBuyers, selectedBuyerName],
  );

  const tone = TONE_PRESETS.find((t) => t.id === toneId) ?? TONE_PRESETS[1];

  const buyerHistoryCounts = useMemo(() => {
    if (!selectedBuyer) return { reminders: 0, followUps: 0 };
    const name = selectedBuyer.buyerName.toLowerCase();
    return {
      reminders: reminders.filter((r) => r.buyerName.toLowerCase() === name).length,
      followUps: followUps.filter((f) => f.buyerName.toLowerCase() === name).length,
    };
  }, [selectedBuyer, reminders, followUps]);

  const facts: DraftFacts | null = useMemo(() => {
    if (!selectedBuyer) return null;
    const open = selectedBuyer.unpaidInvoices.filter((i) => !i.disputed);
    const list = open.length > 0 ? open : selectedBuyer.unpaidInvoices;
    return {
      buyerName: selectedBuyer.buyerName,
      invoiceNos: list.map((i) => i.invoiceNo),
      outstanding: list.reduce((s, i) => s + i.dueInfo.outstanding, 0),
      daysLate: selectedBuyer.maxDaysLate,
      dueDate: selectedBuyer.nearestDueDate ?? analysis.today,
      interest: selectedBuyer.totalInterest,
      taxAtRisk: selectedBuyer.taxAtRisk,
      interestRight: analysis.eligibility.interestRight,
      taxLever: analysis.eligibility.taxLever,
    };
  }, [selectedBuyer, analysis.eligibility, analysis.today]);

  const effectiveStage: ReminderStage = useMemo(() => {
    if (!selectedBuyer) return tone.stage;
    // Relationship guard: cap concentration buyers (>30% exposure) at stage 2 unless user sees warning
    if (selectedBuyer.concentrationWarning && tone.stage > 2) {
      return 2;
    }
    return tone.stage;
  }, [selectedBuyer, tone.stage]);

  const handleGenerate = async () => {
    if (!facts) return;
    setLoading(true);
    setError(null);
    setApproved(false);
    setCopied(false);

    if (localOnlyMode) {
      const localDraft = renderLocalTemplate(effectiveStage, language, channel, facts);
      setMessage(localDraft);
      setSource('template');
      setLoading(false);
      return;
    }

    try {
      const res = await authedPostJson('/api/draft', {
        stage: effectiveStage,
        language,
        channel,
        facts,
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errBody?.error || 'Server returned an error.');
      }
      const data = (await res.json()) as { message: string; source: 'ai' | 'template' };
      setMessage(data.message);
      setSource(data.source);
    } catch (err) {
      const localDraft = renderLocalTemplate(effectiveStage, language, channel, facts);
      setMessage(localDraft);
      setSource('template');
      setError(
        `${err instanceof Error ? err.message : 'AI service unavailable.'} Loaded verified local template instead.`,
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!facts || !message.trim() || !approved) return;
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
      onLogReminder({
        buyerName: facts.buyerName,
        invoiceNos: facts.invoiceNos,
        stage: effectiveStage,
        language,
        channel,
        source: source ?? 'template',
        action: 'copied',
        preview: message.slice(0, 220),
      });
    } catch {
      setError('Could not access clipboard. Select and copy the text manually.');
    }
  };

  const whatsappHref = message
    ? `https://wa.me/?text=${encodeURIComponent(message)}`
    : undefined;
  const emailHref =
    message && facts
      ? `mailto:?subject=${encodeURIComponent(
          `Payment reminder — ${facts.invoiceNos.join(', ')}`,
        )}&body=${encodeURIComponent(message)}`
      : undefined;

  if (activeBuyers.length === 0) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-[28px] sm:text-[32px] font-bold tracking-tight text-[#172033]">
            AI Collection Assistant
          </h1>
          <p className="text-base text-[#667085] mt-1">
            Relationship-safe payment reminders in English, Hindi, and Marathi backed by verified
            invoice data.
          </p>
        </div>
        <div className="bg-white border border-[#E5EAF2] rounded-xl p-10 text-center space-y-4 max-w-2xl">
          <p className="text-lg font-bold text-[#172033]">No unpaid buyers to draft for</p>
          <p className="text-sm text-[#667085]">
            Add unpaid invoices or switch on Demo Mode to compose verified multilingual collection
            reminders.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onNavigate('/invoices')}
              className="min-h-[44px] px-5 py-2.5 bg-[#142B52] hover:bg-[#1C3A6D] text-white text-sm font-semibold rounded-lg cursor-pointer"
            >
              Add invoices
            </button>
            <button
              type="button"
              onClick={onEnterDemoMode}
              className="min-h-[44px] px-5 py-2.5 bg-white hover:bg-[#F7F9FC] text-[#142B52] border border-[#E5EAF2] text-sm font-semibold rounded-lg cursor-pointer"
            >
              Open Demo Mode
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-[28px] sm:text-[32px] font-bold tracking-tight text-[#172033]">
          AI Collection Assistant
        </h1>
        <p className="text-base text-[#667085] mt-1">
          Generate relationship-safe reminders in English, Hindi, or Marathi. Buyer names are
          masked before any external AI call, and every number is strictly validated against your
          ledger.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Controls */}
        <section className="lg:col-span-5 bg-white border border-[#E5EAF2] rounded-xl p-5 sm:p-6 space-y-5">
          <div>
            <label htmlFor="ai-buyer" className="block text-xs font-semibold text-[#172033] mb-1.5">
              1. Select buyer
            </label>
            <select
              id="ai-buyer"
              value={selectedBuyer?.buyerName ?? ''}
              onChange={(e) => {
                setSelectedBuyerName(e.target.value);
                setMessage('');
                setSource(null);
                setApproved(false);
              }}
              className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#E5EAF2] rounded-lg text-sm font-medium text-[#172033]"
            >
              {activeBuyers.map((b) => (
                <option key={b.buyerName} value={b.buyerName}>
                  {b.buyerName} — {formatINR(b.totalPending)}
                  {b.maxDaysLate > 0 ? ` (${b.maxDaysLate}d late)` : ' (upcoming)'}
                </option>
              ))}
            </select>
            {selectedBuyer && (
              <p className="text-xs text-[#667085] mt-1.5">
                Prior drafts: {buyerHistoryCounts.reminders} · Logged follow-ups:{' '}
                {buyerHistoryCounts.followUps} · Risk: {selectedBuyer.risk.band} (
                {selectedBuyer.risk.score}/100)
              </p>
            )}
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-[#172033]">2. Communication style</p>
            <div className="grid grid-cols-2 gap-2">
              {TONE_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setToneId(preset.id)}
                  className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                    toneId === preset.id
                      ? 'bg-[#EFF6FF] border-[#2563EB] text-[#142B52]'
                      : 'bg-white border-[#E5EAF2] text-[#172033] hover:bg-[#F7F9FC]'
                  }`}
                >
                  <p className="text-xs font-bold">{preset.label}</p>
                  <p className="text-[11px] text-[#667085] mt-0.5 leading-snug">
                    {preset.description}
                  </p>
                </button>
              ))}
            </div>
            {selectedBuyer?.concentrationWarning && tone.stage > 2 && (
              <p className="text-[11px] text-[#92400E] bg-[#FFFBEB] border border-[#FDE68A] rounded-lg px-3 py-2">
                <strong>Relationship guard active:</strong> {selectedBuyer.buyerName} represents{' '}
                {Math.round(selectedBuyer.exposureShare * 100)}% of your pending receivables. Tone
                is automatically capped at Firm (Stage 2) to protect this key account.
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="ai-lang" className="block text-xs font-semibold text-[#172033] mb-1">
                3. Language
              </label>
              <select
                id="ai-lang"
                value={language}
                onChange={(e) => setLanguage(e.target.value as DraftLanguage)}
                className="w-full min-h-[42px] px-3 py-2 bg-white border border-[#E5EAF2] rounded-lg text-sm"
              >
                <option value="en">English</option>
                <option value="hi">हिन्दी (Hindi)</option>
                <option value="mr">मराठी (Marathi)</option>
              </select>
            </div>
            <div>
              <label htmlFor="ai-chan" className="block text-xs font-semibold text-[#172033] mb-1">
                4. Channel
              </label>
              <select
                id="ai-chan"
                value={channel}
                onChange={(e) => setChannel(e.target.value as DraftChannel)}
                className="w-full min-h-[42px] px-3 py-2 bg-white border border-[#E5EAF2] rounded-lg text-sm"
              >
                <option value="whatsapp">WhatsApp</option>
                <option value="email">Email</option>
              </select>
            </div>
          </div>

          <button
            type="button"
            disabled={loading || !facts}
            onClick={() => void handleGenerate()}
            className="w-full min-h-[46px] px-4 py-2.5 bg-[#142B52] hover:bg-[#1C3A6D] disabled:opacity-60 text-white text-sm font-semibold rounded-lg inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            {loading ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>Generating draft…</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>
                  {localOnlyMode ? 'Generate local template' : 'Generate verified AI draft'}
                </span>
              </>
            )}
          </button>

          <p className="text-[11px] text-[#667085] flex items-start gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#16A36A] shrink-0 mt-0.5" />
            <span>
              {localOnlyMode
                ? 'Strict Local-Only Privacy Mode is ON — drafts run 100% on deterministic local templates.'
                : 'Customer names are masked as VALUED_BUYER before external AI calls and checked for unverified numbers. Automatic template fallback if AI is offline.'}
            </span>
          </p>
        </section>

        {/* Right: Verified Facts + Editable Draft + Human Approval */}
        <section className="lg:col-span-7 bg-white border border-[#E5EAF2] rounded-xl p-5 sm:p-6 space-y-5">
          {facts && (
            <div className="bg-[#F7F9FC] border border-[#E5EAF2] rounded-lg p-3.5 space-y-1.5 text-xs">
              <p className="font-semibold text-[#142B52] inline-flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-[#2563EB]" />
                <span>Verified fact-lock (LLM cannot invent numbers outside these)</span>
              </p>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[#667085] font-mono tabular-nums">
                <span>Invoices: {facts.invoiceNos.join(', ')}</span>
                <span>Balance: {formatINR(facts.outstanding)}</span>
                <span>Due: {formatHumanDate(facts.dueDate)}</span>
                <span>Delay: {facts.daysLate}d</span>
                {facts.interestRight && facts.interest > 0 && (
                  <span>Est. Int: {formatINR(facts.interest, 2)}</span>
                )}
              </div>
            </div>
          )}

          {error && (
            <div
              role="status"
              className="bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] text-xs rounded-lg px-3.5 py-2.5"
            >
              {error}
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label htmlFor="ai-output" className="text-sm font-bold text-[#172033]">
                Message preview (editable before approval)
              </label>
              {source && (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[#EFF6FF] text-[#142B52]">
                  Source: {source === 'ai' ? 'Gemini AI (validated)' : 'Verified local template'}
                </span>
              )}
            </div>
            <textarea
              id="ai-output"
              rows={9}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder='Click "Generate verified AI draft" on the left to compose a reminder.'
              className="w-full px-3.5 py-3 border border-[#E5EAF2] rounded-lg text-sm text-[#172033] leading-relaxed"
            />
          </div>

          <label className="flex items-start gap-2.5 p-3 rounded-lg bg-[#F7F9FC] border border-[#E5EAF2] text-xs text-[#172033] cursor-pointer">
            <input
              type="checkbox"
              checked={approved}
              onChange={(e) => setApproved(e.target.checked)}
              disabled={!message.trim()}
              className="mt-0.5 w-4 h-4 accent-[#16A36A]"
            />
            <span>
              <strong>Human approval required:</strong> I have reviewed the buyer name, invoice
              numbers, amounts, and tone above. I understand CredFlow launches WhatsApp/email or
              copies text and <strong>does not confirm delivery automatically</strong>.
            </span>
          </label>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={!approved || !message.trim()}
              onClick={() => void handleCopy()}
              className="min-h-[42px] px-4 py-2 bg-[#142B52] hover:bg-[#1C3A6D] disabled:opacity-50 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? 'Copied & logged' : 'Copy draft & log'}</span>
            </button>

            {approved && whatsappHref && facts && (
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() =>
                  onLogReminder({
                    buyerName: facts.buyerName,
                    invoiceNos: facts.invoiceNos,
                    stage: effectiveStage,
                    language,
                    channel: 'whatsapp',
                    source: source ?? 'template',
                    action: 'opened_whatsapp',
                    preview: message.slice(0, 220),
                  })
                }
                className="min-h-[42px] px-4 py-2 bg-[#16A36A] hover:bg-[#15803D] text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5"
              >
                <MessageSquare className="w-4 h-4" />
                <span>Open in WhatsApp</span>
              </a>
            )}

            {approved && emailHref && facts && (
              <a
                href={emailHref}
                onClick={() =>
                  onLogReminder({
                    buyerName: facts.buyerName,
                    invoiceNos: facts.invoiceNos,
                    stage: effectiveStage,
                    language,
                    channel: 'email',
                    source: source ?? 'template',
                    action: 'opened_email',
                    preview: message.slice(0, 220),
                  })
                }
                className="min-h-[42px] px-4 py-2 bg-white hover:bg-[#F7F9FC] text-[#142B52] border border-[#E5EAF2] text-xs font-semibold rounded-lg inline-flex items-center gap-1.5"
              >
                <Mail className="w-4 h-4 text-[#2563EB]" />
                <span>Open in Email</span>
              </a>
            )}
          </div>
        </section>
      </div>

      {/* Recent Logged Draft History */}
      <section className="bg-white border border-[#E5EAF2] rounded-xl p-5 sm:p-6 space-y-3">
        <h2 className="text-base font-bold text-[#172033]">
          Recent Communication Log ({reminders.length})
        </h2>
        <p className="text-xs text-[#667085]">
          Logs record when a draft was copied or opened in WhatsApp/Email — not carrier delivery
          confirmation.
        </p>
        {reminders.length === 0 ? (
          <p className="text-sm text-[#667085] py-2">No drafts logged yet.</p>
        ) : (
          <div className="divide-y divide-[#E5EAF2]">
            {reminders.slice(0, 12).map((r) => (
              <div key={r.id} className="py-3 space-y-1 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#16A36A]" />
                    <span className="font-bold text-[#172033]">{r.buyerName}</span>
                    <span className="text-[#667085]">
                      · Stage {r.stage} · {r.language.toUpperCase()} · {r.channel} ·{' '}
                      {r.action.replace('_', ' ')}
                    </span>
                  </div>
                  <span className="text-[#667085] font-mono">
                    {r.createdAt.slice(0, 16).replace('T', ' ')}
                  </span>
                </div>
                <p className="text-[#667085] line-clamp-2 pl-5">{r.preview}</p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
