import { lazy, Suspense, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Globe,
  Scale,
  Send,
  Settings as SettingsIcon,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import {
  formatCompactINR,
  formatHumanDate,
  formatINR,
  formatShortDate,
} from '@/lib/engine/dateUtils';
import { calculateForecastScenarios } from '@/lib/engine/forecast';
import { calculateBusinessHealth } from '@/lib/engine/health';
import type { ExplainResponsePayload } from '@/lib/explainService';
import { authedPostJson } from '../lib/apiClient';
import type {
  BusinessSettings,
  DashboardAnalysis,
  DraftLanguage,
  LadderResult,
  QueueAction,
  RiskBand,
} from '@/lib/engine/types';
import type { DraftFacts } from '@/lib/templates';
import { CredFlowLogo } from '../components/CredFlowLogo';
import { WelcomeCard } from '../components/WelcomeCard';

const LazyCashFlowChart = lazy(() => import('../components/CashFlowChart'));

interface TodayPageProps {
  analysis: DashboardAnalysis;
  settings: BusinessSettings;
  hasInvoices: boolean;
  language: DraftLanguage;
  localOnlyMode?: boolean;
  onChangeLanguage: (lang: DraftLanguage) => void;
  onLoadSampleData: () => void;
  onNavigate: (path: string) => void;
  onOpenReminder: (facts: DraftFacts, ladder: LadderResult) => void;
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function RiskLabel({ band }: { band: RiskBand }) {
  if (band === 'High risk') {
    return (
      <span className="inline-flex items-center gap-1 text-[#DC4444] font-semibold">
        <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>High risk</span>
      </span>
    );
  }
  if (band === 'Watch') {
    return (
      <span className="inline-flex items-center gap-1 text-[#92400E] font-semibold">
        <AlertTriangle className="w-4 h-4 shrink-0 text-[#F59E0B]" aria-hidden="true" />
        <span>Watch</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[#16A36A] font-semibold">
      <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span>Reliable</span>
    </span>
  );
}

interface ActionCardProps {
  action: QueueAction;
  onSendReminder: () => void;
  onOpenLegalNotice: () => void;
  onOpenCasePack: () => void;
}

function ActionCard({
  action,
  onSendReminder,
  onOpenLegalNotice,
  onOpenCasePack,
}: ActionCardProps) {
  const [expanded, setExpanded] = useState(false);

  return (
    <article className="py-5 first:pt-2 last:pb-2 border-b last:border-b-0 border-[#E5EAF2] transition-colors">
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div className="space-y-1.5 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-[#667085]">
            <span className="font-mono text-xs font-semibold text-[#2563EB] tabular-nums">
              0{action.rank}.
            </span>
            <h3 className="text-lg font-bold text-[#172033]">{action.buyerName}</h3>
            <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
            <span
              className={
                action.daysLate > 0
                  ? 'text-[#DC4444] font-semibold tabular-nums'
                  : 'text-[#667085]'
              }
            >
              {action.daysLate > 0 ? `${action.daysLate} days overdue` : action.statusLabel}
            </span>
            <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
            <RiskLabel band={action.riskBand} />
          </div>

          <p className="text-base text-[#172033] leading-relaxed">{action.primaryReason}</p>

          <p className="text-sm text-[#667085] tabular-nums">
            {action.ladder.label}
            {action.expectedPaymentDate
              ? ` · Expected around ${formatHumanDate(action.expectedPaymentDate)} (${action.predictionConfidence} confidence, ${action.predictionBasis})`
              : ''}
          </p>

          {action.ladder.guardSuggestions.length > 0 && (
            <p className="text-sm text-[#92400E] pt-0.5">
              Relationship guard ({Math.round(action.exposureShare * 100)}% share):{' '}
              {action.ladder.guardSuggestions.join(' ')}
            </p>
          )}
        </div>

        <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end justify-between gap-3 shrink-0">
          <div className="lg:text-right">
            <p className="text-2xl font-mono font-bold text-[#172033] tabular-nums">
              {formatINR(action.outstanding)}
            </p>
            <p className="text-sm text-[#667085] tabular-nums">
              {action.invoiceNos.length}{' '}
              {action.invoiceNos.length === 1 ? 'invoice' : 'invoices'}
              {action.interest > 0 ? ` · Est. int. ${formatINR(action.interest)}` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {action.daysLate > 30 && (
              <button
                type="button"
                onClick={onOpenLegalNotice}
                className="min-h-[44px] px-3.5 py-2 text-sm font-medium text-[#DC4444] border border-[#FECACA] hover:bg-[#FEF2F2] rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
              >
                <Scale className="w-4 h-4" aria-hidden="true" />
                <span>Legal notice</span>
              </button>
            )}
            {action.ladder.stage === 4 && (
              <button
                type="button"
                onClick={onOpenCasePack}
                className="min-h-[44px] px-3 py-2 text-sm font-medium text-[#142B52] border border-[#E5EAF2] hover:bg-[#F7F9FC] rounded-lg whitespace-nowrap transition-colors cursor-pointer"
              >
                Case pack
              </button>
            )}
            <button
              type="button"
              onClick={onSendReminder}
              className="flex-1 sm:flex-none min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-[#142B52] hover:bg-[#1C3A6D] rounded-lg inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors duration-150 cursor-pointer"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
              <span>Send reminder</span>
            </button>
          </div>
        </div>
      </div>

      {/* Expandable Why this recommendation? */}
      <div className="mt-3">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="text-sm font-medium text-[#2563EB] hover:text-[#142B52] hover:underline underline-offset-4 inline-flex items-center gap-1 min-h-[36px] cursor-pointer"
        >
          <span>Why this recommendation?</span>
          {expanded ? (
            <ChevronUp className="w-4 h-4" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4" aria-hidden="true" />
          )}
        </button>

        {expanded && (
          <div className="mt-2 pt-3 border-t border-[#E5EAF2] text-sm text-[#667085] space-y-2">
            <ul className="list-disc pl-5 space-y-1 text-[#172033]">
              {action.factors.map((factor, idx) => (
                <li key={idx}>{factor}</li>
              ))}
            </ul>
            <p className="text-xs text-[#667085] pt-1 tabular-nums">
              Heuristic priority index: {formatINR(action.priorityScore)} ={' '}
              {formatINR(action.outstanding)} × {action.pPayHeuristic.toFixed(2)} (risk-adjusted
              weight, not a guaranteed probability) × {action.urgencyFactor.toFixed(2)} (urgency).
            </p>
          </div>
        )}
      </div>
    </article>
  );
}

interface CalendarEvent {
  id: string;
  date: string;
  title: string;
  subtitle: string;
  amount: number;
  type: 'inflow' | 'outflow';
}

export function TodayPage({
  analysis,
  settings,
  hasInvoices,
  language,
  localOnlyMode = false,
  onChangeLanguage,
  onLoadSampleData,
  onNavigate,
  onOpenReminder,
}: TodayPageProps) {
  const [openWhy, setOpenWhy] = useState<'pending' | 'late' | 'interest' | null>(null);
  const [aiBrief, setAiBrief] = useState<ExplainResponsePayload | null>(null);
  const [aiBriefLoading, setAiBriefLoading] = useState(false);

  const health = useMemo(() => calculateBusinessHealth(analysis), [analysis]);

  const scenarios = useMemo(() => {
    const predMap = Object.fromEntries(
      analysis.buyers.map((b) => [b.buyerName, b.prediction]),
    );
    return calculateForecastScenarios(
      analysis.enrichedInvoices,
      predMap,
      settings.openingCash,
      settings.fixedPayments,
      analysis.today,
    );
  }, [analysis.buyers, analysis.enrichedInvoices, analysis.today, settings.fixedPayments, settings.openingCash]);

  const handleExplainPortfolio = async () => {
    setAiBriefLoading(true);
    try {
      const res = await authedPostJson(
        '/api/explain',
        {
          mode: 'portfolio',
          totalPending: analysis.totals.totalPending,
          totalOverdue: analysis.totals.totalOverdue,
          totalPaid: analysis.totals.totalPaid,
          overdueBuyerCount: analysis.totals.overdueBuyerCount,
          unpaidInvoiceCount: analysis.totals.unpaidInvoiceCount,
          openingCash: settings.openingCash,
          expectedInflows90d: analysis.forecast.totalExpectedCollections,
          fixedOutflows90d: analysis.forecast.totalFixedPayments,
          lowestBalance90d: analysis.forecast.lowestBalance,
          hasShortfall: analysis.forecast.hasShortfall,
          shortfallAmount: analysis.forecast.shortfallAmount,
          shortfallDate: analysis.forecast.shortfallDate,
          topBuyerName: analysis.queue[0]?.buyerName ?? null,
          avgCollectionDays: analysis.ageing.averageDaysToReceivePayment,
          healthScore: health.score,
        },
        { localOnly: localOnlyMode },
      );
      if (res.ok) {
        const data = (await res.json()) as ExplainResponsePayload;
        setAiBrief(data);
      }
    } catch {
      setAiBrief({
        summary: analysis.dailySummary,
        recommendedAction: analysis.forecast.hasShortfall
          ? 'Focus on collecting the highest-priority overdue balance before the projected shortfall date.'
          : 'Continue regular follow-ups on overdue accounts and record incoming payments promptly.',
        followUpInterval: 'Review receivables twice weekly.',
        source: 'deterministic',
        caveat: 'Offline deterministic summary shown because the server could not be reached.',
      });
    } finally {
      setAiBriefLoading(false);
    }
  };

  const upcomingEvents = useMemo<CalendarEvent[]>(() => {
    const items: CalendarEvent[] = [];
    const windowDays = analysis.forecast.days.slice(0, 35);
    for (const day of windowDays) {
      for (const p of day.paymentDetails) {
        items.push({
          id: `out-${p.id}`,
          date: day.date,
          title: p.label,
          subtitle: 'Scheduled fixed payment',
          amount: p.amount,
          type: 'outflow',
        });
      }
      for (const c of day.collectionDetails) {
        items.push({
          id: `in-${c.invoiceNo}`,
          date: day.date,
          title: c.buyerName,
          subtitle: `Expected collection · ${c.invoiceNo} (${c.confidence} conf.)`,
          amount: c.amount,
          type: 'inflow',
        });
      }
    }
    return items.slice(0, 10);
  }, [analysis.forecast.days]);

  if (!hasInvoices) {
    return (
      <WelcomeCard
        onLoadSampleData={onLoadSampleData}
        onGoToInvoices={() => onNavigate('/invoices')}
        onGoToSettings={() => onNavigate('/settings')}
      />
    );
  }

  const { totals, forecast, queue, eligibility, ageing } = analysis;
  const toggleWhy = (key: 'pending' | 'late' | 'interest') => {
    setOpenWhy((prev) => (prev === key ? null : key));
  };

  const healthBarColor =
    health.category === 'Healthy'
      ? 'bg-[#16A36A]'
      : health.category === 'Needs attention'
        ? 'bg-[#F59E0B]'
        : 'bg-[#DC4444]';

  const healthTextColor =
    health.category === 'Healthy'
      ? 'text-[#16A36A]'
      : health.category === 'Needs attention'
        ? 'text-[#92400E]'
        : 'text-[#DC4444]';

  const nextFixed = forecast.upcomingFixedPayments[0] ?? null;

  return (
    <div className="space-y-8">
      {/* A. Header: Greeting, Business Name, Date, Language Selector, Settings Shortcut */}
      <section
        aria-labelledby="today-heading"
        className="flex flex-col lg:flex-row lg:items-end justify-between gap-4"
      >
        <div className="space-y-1">
          <p className="text-sm font-medium text-[#667085]">
            {settings.businessName || 'Your MSME Workspace'} ·{' '}
            {formatHumanDate(analysis.today, true)}
          </p>
          <h1
            id="today-heading"
            className="text-[28px] sm:text-[32px] font-bold tracking-tight text-[#172033]"
          >
            {getGreeting()}
          </h1>
          <p className="text-base text-[#667085]">
            Here is your business financial overview and collection plan for today.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-2 bg-white border border-[#E5EAF2] rounded-lg px-3 min-h-[44px]">
            <Globe className="w-4 h-4 text-[#667085] shrink-0" aria-hidden="true" />
            <label htmlFor="today-lang" className="sr-only">
              Preferred reminder language
            </label>
            <select
              id="today-lang"
              value={language}
              onChange={(e) => onChangeLanguage(e.target.value as DraftLanguage)}
              className="bg-transparent text-sm font-medium text-[#172033] pr-1 focus:outline-none cursor-pointer"
            >
              <option value="en">English</option>
              <option value="hi">हिन्दी (Hindi)</option>
              <option value="mr">मराठी (Marathi)</option>
            </select>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('/settings')}
            className="min-h-[44px] px-3.5 py-2 bg-white hover:bg-[#F7F9FC] border border-[#E5EAF2] rounded-lg text-sm font-medium text-[#142B52] inline-flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer"
          >
            <SettingsIcon className="w-4 h-4 text-[#667085]" aria-hidden="true" />
            <span>Business settings</span>
          </button>
        </div>
      </section>

      {/* D. Smart Daily Summary (Restrained AI Insights Panel) */}
      <section
        aria-labelledby="ai-summary-heading"
        className="bg-[#EFF6FF] border border-[#BFDBFE] rounded-xl p-5 sm:p-6"
      >
        <div className="flex items-start gap-3">
          <Sparkles className="w-5 h-5 text-[#2563EB] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-2 min-w-0">
            <h2
              id="ai-summary-heading"
              className="text-sm font-semibold text-[#142B52]"
            >
              Smart daily summary
            </h2>
            <p className="text-base sm:text-[17px] text-[#172033] leading-relaxed max-w-4xl">
              {analysis.dailySummary}
            </p>
            <p className="text-sm text-[#667085] tabular-nums">
              {queue[0] ? `Priority #1: ${queue[0].buyerName}` : 'No immediate chases'}
              {nextFixed
                ? ` · Next fixed payment: ${nextFixed.label} (${formatINR(nextFixed.amount)}) on ${formatShortDate(nextFixed.date)}`
                : ''}
              {eligibility.taxLever
                ? ` · ${totals.daysUntilMarch31} days until 31 March`
                : ''}
            </p>
            <div className="pt-1 flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={aiBriefLoading}
                onClick={handleExplainPortfolio}
                className="min-h-[38px] px-3.5 py-1.5 text-xs font-semibold text-[#142B52] bg-white hover:bg-[#F7F9FC] border border-[#BFDBFE] rounded-lg inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#2563EB]" aria-hidden="true" />
                <span>
                  {aiBriefLoading
                    ? 'Generating explanation...'
                    : aiBrief
                      ? 'Refresh cash-flow explanation'
                      : 'Explain cash-flow trends'}
                </span>
              </button>
              {aiBrief && (
                <button
                  type="button"
                  onClick={() => setAiBrief(null)}
                  className="text-xs text-[#667085] hover:text-[#172033] underline cursor-pointer"
                >
                  Hide
                </button>
              )}
            </div>

            {aiBrief && (
              <div className="mt-3 bg-white border border-[#BFDBFE] rounded-lg p-4 space-y-2 text-sm">
                <div className="flex items-center justify-between gap-2 text-xs text-[#667085]">
                  <span className="font-semibold text-[#142B52]">
                    {aiBrief.source === 'ai'
                      ? 'AI-assisted explanation (grounded in engine facts)'
                      : 'Deterministic explanation (local fallback)'}
                  </span>
                </div>
                <p className="text-[#172033] leading-relaxed">{aiBrief.summary}</p>
                <p className="text-[#142B52] font-medium">
                  Recommended action: {aiBrief.recommendedAction}
                </p>
                <p className="text-xs text-[#667085]">
                  Cadence: {aiBrief.followUpInterval} · {aiBrief.caveat}
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* B. Three Primary Financial KPI Cards */}
      <section
        aria-label="Financial overview"
        className="grid grid-cols-1 md:grid-cols-3 gap-5"
      >
        {/* 1. Money pending */}
        <div className="bg-white border border-[#E5EAF2] rounded-xl p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 text-sm text-[#667085]">
              <span className="font-medium">Money pending</span>
              <span className="inline-flex items-center gap-1 text-[#142B52] font-medium">
                <Clock className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
                <span>Open</span>
              </span>
            </div>
            <p className="mt-3 text-3xl font-mono font-bold text-[#172033] tabular-nums">
              {formatINR(totals.totalPending)}
            </p>
            <p className="mt-1.5 text-sm text-[#667085] tabular-nums">
              {formatCompactINR(totals.totalPending)} across {totals.unpaidInvoiceCount} unpaid{' '}
              {totals.unpaidInvoiceCount === 1 ? 'invoice' : 'invoices'}
            </p>
          </div>
          <div className="mt-4 pt-3 border-t border-[#E5EAF2]">
            <button
              type="button"
              onClick={() => toggleWhy('pending')}
              aria-expanded={openWhy === 'pending'}
              className="text-sm font-medium text-[#2563EB] hover:text-[#142B52] hover:underline underline-offset-4 inline-flex items-center gap-1 min-h-[36px] cursor-pointer"
            >
              <span>Why?</span>
              {openWhy === 'pending' ? (
                <ChevronUp className="w-4 h-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
            {openWhy === 'pending' && (
              <p className="mt-2 text-sm text-[#667085] leading-relaxed tabular-nums">
                Sum of (invoice amount − amount paid) for all unpaid invoices:{' '}
                {formatINR(totals.totalOverdue)} overdue,{' '}
                {formatINR(
                  Math.max(0, totals.totalPending - totals.totalOverdue - totals.totalDisputed),
                )}{' '}
                upcoming, and {formatINR(totals.totalDisputed)} disputed.
              </p>
            )}
          </div>
        </div>

        {/* 2. Money late */}
        <div className="bg-white border border-[#E5EAF2] rounded-xl p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 text-sm text-[#667085]">
              <span className="font-medium">Money late</span>
              {totals.totalOverdue > 0 ? (
                <span className="inline-flex items-center gap-1 text-[#DC4444] font-semibold">
                  <AlertCircle className="w-4 h-4" aria-hidden="true" />
                  <span>Overdue</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[#16A36A] font-semibold">
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>On track</span>
                </span>
              )}
            </div>
            <p
              className={`mt-3 text-3xl font-mono font-bold tabular-nums ${
                totals.totalOverdue > 0 ? 'text-[#DC4444]' : 'text-[#16A36A]'
              }`}
            >
              {formatINR(totals.totalOverdue)}
            </p>
            <p className="mt-1.5 text-sm text-[#667085] tabular-nums">
              {totals.overdueInvoiceCount} overdue{' '}
              {totals.overdueInvoiceCount === 1 ? 'invoice' : 'invoices'} ·{' '}
              {totals.overdueBuyerCount}{' '}
              {totals.overdueBuyerCount === 1 ? 'buyer' : 'buyers'}
            </p>
          </div>
          <div className="mt-4 pt-3 border-t border-[#E5EAF2]">
            <button
              type="button"
              onClick={() => toggleWhy('late')}
              aria-expanded={openWhy === 'late'}
              className="text-sm font-medium text-[#2563EB] hover:text-[#142B52] hover:underline underline-offset-4 inline-flex items-center gap-1 min-h-[36px] cursor-pointer"
            >
              <span>Why?</span>
              {openWhy === 'late' ? (
                <ChevronUp className="w-4 h-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
            {openWhy === 'late' && (
              <p className="mt-2 text-sm text-[#667085] leading-relaxed">
                Unpaid non-disputed balances past their MSMED Act Section 15 due date
                (acceptance date + 15 days without a written agreement, or + up to 45 days
                with a written agreement).
              </p>
            )}
          </div>
        </div>

        {/* 3. Interest you may be able to claim */}
        <div className="bg-white border border-[#E5EAF2] rounded-xl p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 text-sm text-[#667085]">
              <span className="font-medium">Interest you may be able to claim</span>
              <span
                className={`font-medium ${
                  eligibility.interestRight ? 'text-[#142B52]' : 'text-[#667085]'
                }`}
              >
                {eligibility.interestRight ? 'Eligible' : 'Not enabled'}
              </span>
            </div>
            <p className="mt-3 text-3xl font-mono font-bold text-[#142B52] tabular-nums">
              {formatINR(totals.totalClaimableInterest, 2)}
            </p>
            <p className="mt-1.5 text-sm text-[#667085] tabular-nums">
              {eligibility.interestRight
                ? `Estimate at ${(settings.bankRate * 3).toFixed(2)}% p.a. compounded monthly`
                : 'Withheld based on current Udyam / activity settings'}
            </p>
          </div>
          <div className="mt-4 pt-3 border-t border-[#E5EAF2]">
            <button
              type="button"
              onClick={() => toggleWhy('interest')}
              aria-expanded={openWhy === 'interest'}
              className="text-sm font-medium text-[#2563EB] hover:text-[#142B52] hover:underline underline-offset-4 inline-flex items-center gap-1 min-h-[36px] cursor-pointer"
            >
              <span>Why?</span>
              {openWhy === 'interest' ? (
                <ChevronUp className="w-4 h-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
            {openWhy === 'interest' && (
              <p className="mt-2 text-sm text-[#667085] leading-relaxed tabular-nums">
                MSMED Act Section 16 estimate on unpaid principal: outstanding × ((1 + (3 ×{' '}
                {settings.bankRate}% / 12))^(daysLate / 30.4167) − 1). Disputed invoices
                excluded.{' '}
                {!eligibility.interestRight
                  ? `Raw formula figure: ${formatINR(totals.totalFormulaInterest, 2)}.`
                  : 'Verify eligibility before claiming.'}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* E. Cash-Flow Warning OR Positive Status */}
      {forecast.hasShortfall && forecast.shortfallDate ? (
        <section
          role="alert"
          aria-labelledby="shortfall-heading"
          className="bg-[#FFFBEB] border border-[#FCD34D] rounded-xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-start justify-between gap-4"
        >
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-[#92400E] font-bold text-base">
              <AlertTriangle className="w-5 h-5 text-[#F59E0B] shrink-0" aria-hidden="true" />
              <h2 id="shortfall-heading">
                Projected cash shortfall of {formatINR(forecast.shortfallAmount)} on{' '}
                {formatHumanDate(forecast.shortfallDate)}
              </h2>
            </div>
            <p className="text-sm sm:text-base text-[#172033] leading-relaxed">
              Expense responsible:{' '}
              <span className="font-semibold">{forecast.shortfallCause}</span>.
              {forecast.recoveryInvoices.length > 0
                ? ` Collecting ${
                    forecast.recoveryInvoices.length === 1
                      ? 'this invoice'
                      : `these ${forecast.recoveryInvoices.length} invoices`
                  } before ${formatHumanDate(forecast.shortfallDate)} could cover the shortage:`
                : ' Accelerate overdue receivables or update your opening cash in Settings.'}
            </p>
            {forecast.recoveryInvoices.length > 0 && (
              <ul className="text-sm text-[#172033] list-disc pl-5 space-y-1 tabular-nums">
                {forecast.recoveryInvoices.map((inv) => (
                  <li key={inv.invoiceNo}>
                    <span className="font-semibold">{inv.buyerName}</span> ({inv.invoiceNo}:{' '}
                    {formatINR(inv.dueInfo.outstanding)})
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('/invoices')}
              className="min-h-[44px] px-4 py-2 bg-white hover:bg-[#F7F9FC] text-[#172033] border border-[#E5EAF2] text-sm font-medium rounded-lg whitespace-nowrap cursor-pointer"
            >
              View invoices
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/buyers')}
              className="min-h-[44px] px-4 py-2 bg-[#142B52] hover:bg-[#1C3A6D] text-white text-sm font-semibold rounded-lg whitespace-nowrap cursor-pointer"
            >
              Simulate cash fix
            </button>
          </div>
        </section>
      ) : (
        <section
          aria-labelledby="cashflow-ok-heading"
          className="bg-[#ECFDF5] border border-[#A7F3D0] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-[#16A36A] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h2 id="cashflow-ok-heading" className="text-base font-bold text-[#172033]">
                Positive 90-day cash-flow outlook
              </h2>
              <p className="text-sm text-[#172033]/80 tabular-nums">
                No cash shortfall is projected over the next 90 days. Lowest estimated balance
                is {formatINR(forecast.lowestBalance)} on{' '}
                {formatHumanDate(forecast.lowestBalanceDate)}.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/buyers')}
            className="min-h-[44px] px-4 py-2 bg-white hover:bg-[#F7F9FC] text-[#142B52] border border-[#E5EAF2] text-sm font-medium rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            Open simulator
          </button>
        </section>
      )}

      {/* C. Business Health Score + H. Payment Calendar (2-column balanced desktop split) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* C. Estimated Business Health Indicator */}
        <section
          aria-labelledby="health-heading"
          className="lg:col-span-6 bg-white border border-[#E5EAF2] rounded-xl p-5 sm:p-6 flex flex-col justify-between space-y-5"
        >
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="health-heading" className="text-xl font-bold text-[#172033]">
                  Business health score
                </h2>
                <p className="text-sm text-[#667085] mt-0.5">
                  Estimated cash-flow indicator · not an official credit rating
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="text-3xl font-mono font-bold text-[#172033] tabular-nums">
                  {health.score}
                  <span className="text-base font-normal text-[#667085]">/100</span>
                </p>
                <p className={`text-sm font-semibold ${healthTextColor}`}>{health.category}</p>
              </div>
            </div>

            {/* Progress indicator */}
            <div
              role="progressbar"
              aria-valuenow={health.score}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`Estimated business health score ${health.score} out of 100 (${health.category})`}
              className="h-2.5 w-full bg-[#F1F5F9] rounded-full overflow-hidden"
            >
              <div
                className={`h-full rounded-full transition-all duration-200 ${healthBarColor}`}
                style={{ width: `${health.score}%` }}
              />
            </div>

            <p className="text-sm text-[#667085] leading-relaxed">{health.explanation}</p>
          </div>

          <div className="pt-4 border-t border-[#E5EAF2] space-y-2">
            <p className="text-sm font-semibold text-[#172033]">
              Three ways to improve this score
            </p>
            <ol className="list-decimal pl-5 space-y-1.5 text-sm text-[#172033] leading-relaxed">
              {health.suggestions.map((tip, idx) => (
                <li key={idx}>{tip}</li>
              ))}
            </ol>
            <p className="text-xs text-[#667085] pt-2">{health.disclaimer}</p>
          </div>
        </section>

        {/* H. Upcoming Payment Calendar (Next 35 days) */}
        <section
          aria-labelledby="calendar-heading"
          className="lg:col-span-6 bg-white border border-[#E5EAF2] rounded-xl p-5 sm:p-6 flex flex-col"
        >
          <div className="flex items-center justify-between gap-2 pb-4 border-b border-[#E5EAF2]">
            <div className="flex items-center gap-2">
              <Calendar className="w-5 h-5 text-[#2563EB]" aria-hidden="true" />
              <h2 id="calendar-heading" className="text-xl font-bold text-[#172033]">
                Upcoming payment calendar
              </h2>
            </div>
            <span className="text-xs text-[#667085]">Next 35 days</span>
          </div>

          {upcomingEvents.length === 0 ? (
            <p className="py-8 text-sm text-[#667085] text-center">
              No scheduled outflows or expected collections in the next 35 days.
            </p>
          ) : (
            <ul className="divide-y divide-[#E5EAF2] flex-1">
              {upcomingEvents.map((ev) => (
                <li
                  key={ev.id}
                  className="py-3 flex items-center justify-between gap-3 text-sm"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono text-xs text-[#667085] w-14 shrink-0 tabular-nums">
                      {formatShortDate(ev.date)}
                    </span>
                    {ev.type === 'inflow' ? (
                      <ArrowDownLeft
                        className="w-4 h-4 text-[#16A36A] shrink-0"
                        aria-label="Expected inflow"
                      />
                    ) : (
                      <ArrowUpRight
                        className="w-4 h-4 text-[#DC4444] shrink-0"
                        aria-label="Fixed outflow"
                      />
                    )}
                    <div className="min-w-0">
                      <p className="font-medium text-[#172033] truncate">{ev.title}</p>
                      <p className="text-xs text-[#667085] truncate">{ev.subtitle}</p>
                    </div>
                  </div>
                  <span
                    className={`font-mono font-semibold tabular-nums whitespace-nowrap shrink-0 ${
                      ev.type === 'inflow' ? 'text-[#16A36A]' : 'text-[#DC4444]'
                    }`}
                  >
                    {ev.type === 'inflow' ? '+' : '-'}
                    {formatINR(ev.amount)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* F. Who to chase today (Top 5 Collection Action Cards) */}
      <section
        aria-labelledby="chase-heading"
        className="bg-white border border-[#E5EAF2] rounded-xl p-5 sm:p-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-[#E5EAF2] pb-4">
          <div>
            <h2 id="chase-heading" className="text-xl font-bold text-[#172033]">
              Who to chase today
            </h2>
            <p className="text-sm text-[#667085] mt-0.5">
              Top {queue.length} recommended collection actions ranked by pending amount,
              risk-adjusted weight, and urgency.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/buyers')}
            className="text-sm font-medium text-[#2563EB] hover:text-[#142B52] hover:underline underline-offset-4 whitespace-nowrap shrink-0 min-h-[36px] cursor-pointer"
          >
            View all {analysis.buyers.length} buyers
          </button>
        </div>

        {queue.length === 0 ? (
          <p className="py-8 text-center text-[#667085]">
            No active non-disputed unpaid invoices require follow-up today.
          </p>
        ) : (
          <div className="mt-2">
            {queue.map((action) => (
              <ActionCard
                key={action.buyerName}
                action={action}
                onSendReminder={() =>
                  onOpenReminder(
                    {
                      buyerName: action.buyerName,
                      invoiceNos: action.invoiceNos,
                      outstanding: action.outstanding,
                      daysLate: action.daysLate,
                      dueDate: action.nearestDueDate,
                      interest: action.interest,
                      taxAtRisk: action.taxAtRisk,
                      interestRight: eligibility.interestRight,
                      taxLever: eligibility.taxLever,
                    },
                    action.ladder,
                  )
                }
                onOpenLegalNotice={() =>
                  onNavigate(`/legal-notice/${encodeURIComponent(action.buyerName)}`)
                }
                onOpenCasePack={() =>
                  onNavigate(`/case-pack/${encodeURIComponent(action.buyerName)}`)
                }
              />
            ))}
          </div>
        )}
      </section>

      {/* G. Lazy-loaded 90-day Cash-Flow Chart */}
      <Suspense
        fallback={
          <div className="bg-white border border-[#E5EAF2] rounded-xl p-8 h-96 flex flex-col items-center justify-center gap-3 text-sm text-[#667085]">
            <CredFlowLogo size={32} />
            <p>Loading 90-day cash-flow forecast chart...</p>
          </div>
        }
      >
        <LazyCashFlowChart forecast={forecast} scenarios={scenarios} />
      </Suspense>

      {/* Ageing Breakdown Strip */}
      <section
        aria-labelledby="ageing-heading"
        className="bg-white border border-[#E5EAF2] rounded-xl p-5 sm:p-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-[#E5EAF2]">
          <h2 id="ageing-heading" className="text-lg font-bold text-[#172033]">
            Receivables ageing breakdown
          </h2>
          <p className="text-sm text-[#667085] tabular-nums">
            {ageing.averageDaysToReceivePayment !== null
              ? `Average days to receive payment: ${Math.round(ageing.averageDaysToReceivePayment)} days (${ageing.paidSampleCount} paid invoices)`
              : 'Add paid invoices to calculate average collection days'}
          </p>
        </div>

        <div className="mt-4 grid grid-cols-2 md:grid-cols-4 gap-5">
          {ageing.buckets.map((bucket) => (
            <div key={bucket.key} className="space-y-1.5">
              <p className="text-sm text-[#667085]">{bucket.label}</p>
              <p className="text-xl font-mono font-bold text-[#172033] tabular-nums">
                {formatINR(bucket.amount)}
              </p>
              <p className="text-xs text-[#667085] tabular-nums">
                {bucket.count} {bucket.count === 1 ? 'invoice' : 'invoices'} ·{' '}
                {Math.round(bucket.share * 100)}%
              </p>
              <div className="h-2 w-full bg-[#F1F5F9] rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full ${
                    bucket.key === '90+'
                      ? 'bg-[#DC4444]'
                      : bucket.key === '46-90'
                        ? 'bg-[#F59E0B]'
                        : 'bg-[#2563EB]'
                  }`}
                  style={{ width: `${Math.min(100, Math.round(bucket.share * 100))}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
