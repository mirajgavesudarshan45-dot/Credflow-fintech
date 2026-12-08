import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Mail,
  MessageSquare,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import { formatHumanDate, formatINR } from '@/lib/engine/dateUtils';
import { STAGE_METADATA } from '@/lib/engine/ladder';
import type {
  DraftChannel,
  DraftLanguage,
  LadderResult,
  ReminderStage,
} from '@/lib/engine/types';
import type { ReminderLogEntry } from '@/lib/storage';
import { renderLocalTemplate, type DraftFacts } from '@/lib/templates';
import { authedPostJson } from '../lib/apiClient';

interface ReminderDrawerProps {
  open: boolean;
  defaultLanguage: DraftLanguage;
  localOnlyMode?: boolean;
  onClose: () => void;
  facts: DraftFacts;
  recommendedLadder: LadderResult;
  onLogReminder: (entry: Omit<ReminderLogEntry, 'id' | 'createdAt'>) => void;
}

const LANGUAGES: Array<{ code: DraftLanguage; label: string }> = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'हिन्दी (Hindi)' },
  { code: 'mr', label: 'मराठी (Marathi)' },
];

const STAGES: ReminderStage[] = [0, 1, 2, 3, 4];

export function ReminderDrawer({
  open,
  defaultLanguage,
  localOnlyMode = false,
  onClose,
  facts,
  recommendedLadder,
  onLogReminder,
}: ReminderDrawerProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const [stage, setStage] = useState<ReminderStage>(recommendedLadder.stage);
  const [language, setLanguage] = useState<DraftLanguage>(defaultLanguage);
  const [channel, setChannel] = useState<DraftChannel>('whatsapp');
  const [message, setMessage] = useState<string>('');
  const [source, setSource] = useState<'ai' | 'template'>('template');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  // Sync stage and default language when opening for a new buyer
  useEffect(() => {
    if (open) {
      setStage(recommendedLadder.stage);
      setLanguage(defaultLanguage);
      setCopied(false);
      setErrorMsg(null);
    }
  }, [open, facts.buyerName, recommendedLadder.stage, defaultLanguage]);

  // Focus management & focus trap inside modal
  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    closeBtnRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), select:not([disabled]), textarea:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      previouslyFocused?.focus();
    };
  }, [open, onClose]);

  const fetchDraft = useCallback(
    async (isCancelled: () => boolean) => {
      setErrorMsg(null);
      if (localOnlyMode) {
        if (!isCancelled()) {
          setMessage(renderLocalTemplate(stage, language, channel, facts));
          setSource('template');
          setLoading(false);
        }
        return;
      }
      setLoading(true);
      try {
        const res = await authedPostJson('/api/draft', {
          stage,
          language,
          channel,
          facts,
        });

        if (isCancelled()) return;

        if (res.status === 429) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          setErrorMsg(
            data.error ??
              'Rate limit reached (10 drafts/minute). Showing verified local template.',
          );
          setMessage(renderLocalTemplate(stage, language, channel, facts));
          setSource('template');
          return;
        }

        if (!res.ok) {
          setMessage(renderLocalTemplate(stage, language, channel, facts));
          setSource('template');
          return;
        }

        const data = (await res.json()) as { message: string; source: 'ai' | 'template' };
        setMessage(data.message);
        setSource(data.source);
      } catch {
        if (isCancelled()) return;
        setMessage(renderLocalTemplate(stage, language, channel, facts));
        setSource('template');
      } finally {
        if (!isCancelled()) setLoading(false);
      }
    },
    [stage, language, channel, facts],
  );

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void fetchDraft(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [open, fetchDraft, reloadTick]);

  if (!open) return null;

  const recordLog = (action: ReminderLogEntry['action']) => {
    onLogReminder({
      buyerName: facts.buyerName,
      invoiceNos: facts.invoiceNos,
      stage,
      language,
      channel,
      source,
      action,
      preview: message.slice(0, 200),
    });
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      recordLog('copied');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setErrorMsg('Could not copy automatically. Select the text below and copy manually.');
    }
  };

  const handleRegenerate = () => {
    setReloadTick((t) => t + 1);
  };

  const mailtoSubject = `Payment reminder: ${facts.invoiceNos.join(', ')}`;
  const mailtoHref = `mailto:?subject=${encodeURIComponent(mailtoSubject)}&body=${encodeURIComponent(message)}`;
  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(message)}`;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#172033]/50 flex items-stretch sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reminder-modal-title"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        className="bg-white w-full h-full sm:h-auto sm:max-w-2xl sm:max-h-[92vh] overflow-y-auto sm:rounded-xl border-0 sm:border border-[#E5EAF2] p-5 sm:p-6 flex flex-col justify-between"
        onClick={(e) => e.stopPropagation()}
      >
        <div>
          {/* Modal Header */}
          <div className="flex items-start justify-between gap-4 border-b border-[#E5EAF2] pb-4">
            <div className="min-w-0">
              <p className="text-sm text-[#667085] truncate">
                Message composer · {facts.invoiceNos.join(', ')}
              </p>
              <h2
                id="reminder-modal-title"
                className="text-xl font-bold text-[#172033] mt-0.5 truncate"
              >
                {facts.buyerName}
              </h2>
              <p className="text-sm text-[#172033] mt-1 tabular-nums">
                <strong>{formatINR(facts.outstanding)}</strong> pending · Due{' '}
                {formatHumanDate(facts.dueDate)}
                {facts.daysLate > 0 ? (
                  <span className="text-[#DC4444] font-semibold">
                    {' '}
                    · {facts.daysLate} days overdue
                  </span>
                ) : null}
                {facts.interestRight && facts.interest > 0
                  ? ` · Est. int. ${formatINR(facts.interest, 2)}`
                  : ''}
              </p>
            </div>
            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              aria-label="Close reminder composer"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[#667085] hover:text-[#172033] hover:bg-[#F7F9FC] cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Relationship Guard */}
          {recommendedLadder.guardSuggestions.length > 0 && (
            <div className="mt-4 p-3.5 rounded-lg bg-[#FFFBEB] border border-[#FCD34D] text-sm text-[#92400E]">
              <p className="font-semibold">Relationship guard active</p>
              <p className="mt-0.5">
                This buyer represents over 30% of your pending money.{' '}
                {recommendedLadder.cappedByRelationshipGuard
                  ? 'Recommended stage is capped at Stage 3. '
                  : ''}
                Suggestions: {recommendedLadder.guardSuggestions.join(' ')}
              </p>
            </div>
          )}

          {!facts.interestRight && (
            <p className="mt-3 text-sm text-[#667085]">
              Statutory MSMED interest and legal entitlement wording are withheld based on your
              current Udyam / activity settings.
            </p>
          )}

          {/* Stage & Language Controls */}
          <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="draft-stage"
                className="block text-sm font-medium text-[#172033] mb-1.5"
              >
                Reminder stage
              </label>
              <select
                id="draft-stage"
                value={stage}
                onChange={(e) => setStage(Number(e.target.value) as ReminderStage)}
                className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#E5EAF2] rounded-lg text-sm text-[#172033]"
              >
                {STAGES.map((s) => {
                  const blockedByGuard =
                    recommendedLadder.cappedByRelationshipGuard && s === 4;
                  const label =
                    s === 3 && !facts.taxLever
                      ? 'Stage 3: Senior escalation'
                      : STAGE_METADATA[s].label;
                  return (
                    <option key={s} value={s} disabled={blockedByGuard}>
                      {label}
                      {s === recommendedLadder.stage ? ' (Recommended)' : ''}
                      {blockedByGuard ? ' (Capped)' : ''}
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label
                htmlFor="draft-language"
                className="block text-sm font-medium text-[#172033] mb-1.5"
              >
                Language
              </label>
              <select
                id="draft-language"
                value={language}
                onChange={(e) => setLanguage(e.target.value as DraftLanguage)}
                className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#E5EAF2] rounded-lg text-sm text-[#172033]"
              >
                {LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Channel Segmented Toggle + Source Label + Regenerate */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div
              role="group"
              aria-label="Channel"
              className="inline-flex p-1 bg-[#F7F9FC] border border-[#E5EAF2] rounded-lg"
            >
              <button
                type="button"
                onClick={() => setChannel('whatsapp')}
                className={`min-h-[38px] px-3.5 py-1.5 text-sm font-medium rounded-md inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  channel === 'whatsapp'
                    ? 'bg-white text-[#142B52] font-semibold shadow-xs'
                    : 'text-[#667085] hover:text-[#172033]'
                }`}
              >
                <MessageSquare className="w-4 h-4" aria-hidden="true" />
                <span>WhatsApp</span>
              </button>
              <button
                type="button"
                onClick={() => setChannel('email')}
                className={`min-h-[38px] px-3.5 py-1.5 text-sm font-medium rounded-md inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  channel === 'email'
                    ? 'bg-white text-[#142B52] font-semibold shadow-xs'
                    : 'text-[#667085] hover:text-[#172033]'
                }`}
              >
                <Mail className="w-4 h-4" aria-hidden="true" />
                <span>Email</span>
              </button>
            </div>

            <div className="flex items-center gap-3 text-xs text-[#667085]">
              <span className="inline-flex items-center gap-1">
                {source === 'ai' && !loading && (
                  <Sparkles className="w-3.5 h-3.5 text-[#2563EB]" aria-hidden="true" />
                )}
                <span>
                  {loading
                    ? 'Drafting message...'
                    : source === 'ai'
                      ? 'Source: AI draft (numbers verified)'
                      : 'Source: Verified local template'}
                </span>
              </span>
              <button
                type="button"
                onClick={handleRegenerate}
                disabled={loading}
                className="text-[#2563EB] hover:text-[#142B52] font-medium inline-flex items-center gap-1 underline underline-offset-2 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Regenerate</span>
              </button>
            </div>
          </div>

          {errorMsg && (
            <p
              role="alert"
              className="mt-3 text-sm text-[#92400E] bg-[#FFFBEB] border border-[#FCD34D] rounded-lg px-3 py-2"
            >
              {errorMsg}
            </p>
          )}

          {/* Message Editor */}
          <div className="mt-4">
            <label
              htmlFor="draft-textarea"
              className="block text-xs font-medium text-[#667085] mb-1.5"
            >
              Editable message draft
            </label>
            <textarea
              id="draft-textarea"
              rows={9}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              disabled={loading}
              className="w-full p-3.5 text-base leading-relaxed text-[#172033] bg-[#F7F9FC] border border-[#E5EAF2] rounded-lg focus:bg-white"
            />
            <p className="mt-1.5 text-xs text-[#667085]">
              CredFlow never sends messages automatically. Copying or opening WhatsApp/Email
              only saves a draft record locally so you can track follow-ups.
            </p>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="mt-5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pt-4 border-t border-[#E5EAF2]">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <button
              type="button"
              onClick={handleCopy}
              className="min-h-[44px] px-5 py-2.5 bg-[#142B52] hover:bg-[#1C3A6D] text-white text-sm font-semibold rounded-lg inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4" aria-hidden="true" />
                  <span>Copied message</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" aria-hidden="true" />
                  <span>Copy message</span>
                </>
              )}
            </button>

            {channel === 'whatsapp' ? (
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => recordLog('opened_whatsapp')}
                className="min-h-[44px] px-4 py-2.5 bg-[#EFF6FF] hover:bg-[#DBEAFE] text-[#142B52] border border-[#BFDBFE] text-sm font-semibold rounded-lg inline-flex items-center justify-center gap-2 transition-colors"
              >
                <MessageSquare className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
                <span>Open WhatsApp</span>
              </a>
            ) : (
              <a
                href={mailtoHref}
                onClick={() => recordLog('opened_email')}
                className="min-h-[44px] px-4 py-2.5 bg-[#EFF6FF] hover:bg-[#DBEAFE] text-[#142B52] border border-[#BFDBFE] text-sm font-semibold rounded-lg inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Mail className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
                <span>Open Email</span>
              </a>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 py-2.5 text-sm font-medium text-[#667085] hover:text-[#172033] border border-[#E5EAF2] hover:bg-[#F7F9FC] rounded-lg cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
