import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  History,
  Scale,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { formatHumanDate, formatINR } from '@/lib/engine/dateUtils';
import { calculatePaidDelayDays } from '@/lib/engine/dueDate';
import type {
  BusinessSettings,
  BuyerSummary,
  DashboardAnalysis,
  LadderResult,
  RiskBand,
} from '@/lib/engine/types';
import type { ExplainResponsePayload } from '@/lib/explainService';
import type { LegalNoticeLogEntry, ReminderLogEntry } from '@/lib/storage';
import type { DraftFacts } from '@/lib/templates';
import { WhatIfSimulator } from '../components/WhatIfSimulator';
import { authedPostJson } from '../lib/apiClient';

interface BuyersPageProps {
  analysis: DashboardAnalysis;
  settings: BusinessSettings;
  reminders: ReminderLogEntry[];
  legalNotices: LegalNoticeLogEntry[];
  localOnlyMode?: boolean;
  onNavigate: (path: string) => void;
  onOpenReminder: (facts: DraftFacts, ladder: LadderResult) => void;
  onLoadSampleData: () => void;
}

type RiskFilter = 'all' | RiskBand;

function RiskIndicator({ band, score }: { band: RiskBand; score: number }) {
  if (band === 'High risk') {
    return (
      <span className="inline-flex items-center gap-1.5 text-[#DC4444] font-semibold tabular-nums">
        <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>High risk ({score}/100)</span>
      </span>
    );
  }
  if (band === 'Watch') {
    return (
      <span className="inline-flex items-center gap-1.5 text-[#92400E] font-semibold tabular-nums">
        <AlertTriangle className="w-4 h-4 shrink-0 text-[#F59E0B]" aria-hidden="true" />
        <span>Watch ({score}/100)</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-[#16A36A] font-semibold tabular-nums">
      <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span>Reliable ({score}/100)</span>
    </span>
  );
}

function actionText(action: ReminderLogEntry['action']): string {
  if (action === 'opened_whatsapp') return 'Opened in WhatsApp';
  if (action === 'opened_email') return 'Opened in Email';
  return 'Copied draft';
}

export function BuyersPage({
  analysis,
  settings,
  reminders,
  legalNotices,
  localOnlyMode = false,
  onNavigate,
  onOpenReminder,
  onLoadSampleData,
}: BuyersPageProps) {
  const [search, setSearch] = useState('');
  const [riskFilter, setRiskFilter] = useState<RiskFilter>('all');
  const [expandedBuyer, setExpandedBuyer] = useState<string | null>(null);
  const [buyerInsights, setBuyerInsights] = useState<Record<string, ExplainResponsePayload>>({});
  const [loadingBuyer, setLoadingBuyer] = useState<string | null>(null);

  const handleExplainBuyer = async (buyer: BuyerSummary) => {
    setLoadingBuyer(buyer.buyerName);
    try {
      const res = await authedPostJson(
        '/api/explain',
        {
          mode: 'buyer',
          buyerName: buyer.buyerName,
          totalPending: buyer.totalPending,
          totalOverdue: buyer.totalOverdue,
          maxDaysLate: buyer.maxDaysLate,
          paidInvoiceCount: buyer.paidInvoiceCount,
          overdueInvoiceCount: buyer.overdueInvoiceCount,
          predictedDaysLate: buyer.prediction.predictedDaysLate,
          confidence: buyer.prediction.confidence,
          trendSlope: buyer.prediction.trendSlope,
          riskScore: buyer.risk.score,
          riskBand: buyer.risk.band,
          exposurePct: Math.round(buyer.exposureShare * 100),
          estimatedInterest: buyer.totalInterest,
          interestRight: analysis.eligibility.interestRight,
          taxLever: analysis.eligibility.taxLever,
        },
        { localOnly: localOnlyMode },
      );
      if (res.ok) {
        const data = (await res.json()) as ExplainResponsePayload;
        setBuyerInsights((prev) => ({ ...prev, [buyer.buyerName]: data }));
      }
    } catch {
      setBuyerInsights((prev) => ({
        ...prev,
        [buyer.buyerName]: {
          summary: `${buyer.buyerName} has ${formatINR(buyer.totalPending)} pending (${formatINR(buyer.totalOverdue)} overdue). Predicted delay is ${buyer.prediction.predictedDaysLate} days (${buyer.prediction.confidence} confidence).`,
          recommendedAction: buyer.ladder.reason,
          followUpInterval:
            buyer.maxDaysLate > 30
              ? 'Follow up every 3–4 days until payment date is confirmed.'
              : 'Follow up every 5–7 days with a polite reminder.',
          source: 'deterministic',
          caveat: 'Shown using local deterministic summary because the server was unreachable.',
        },
      }));
    } finally {
      setLoadingBuyer(null);
    }
  };

  const summary = useMemo(() => {
    const highRiskCount = analysis.buyers.filter((b) => b.risk.band === 'High risk').length;
    const buyersWithHistory = analysis.buyers.filter((b) => b.risk.hasHistory);
    const avgDelay =
      buyersWithHistory.length > 0
        ? Math.round(
            buyersWithHistory.reduce((s, b) => s + b.risk.avgDaysLate, 0) /
              buyersWithHistory.length,
          )
        : 0;
    return {
      totalBuyers: analysis.buyers.length,
      totalExposure: analysis.totals.totalPending,
      highRiskCount,
      avgDelay,
      hasHistoryCount: buyersWithHistory.length,
    };
  }, [analysis.buyers, analysis.totals.totalPending]);

  const filteredBuyers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return analysis.buyers.filter((b) => {
      if (riskFilter !== 'all' && b.risk.band !== riskFilter) return false;
      if (q && !b.buyerName.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [analysis.buyers, search, riskFilter]);

  if (analysis.buyers.length === 0) {
    return (
      <div className="space-y-4">
        <h1 className="text-[28px] sm:text-[32px] font-bold tracking-tight text-[#172033]">
          Buyer intelligence
        </h1>
        <div className="bg-white border border-[#E5EAF2] rounded-xl p-10 text-center space-y-4">
          <p className="text-lg font-semibold text-[#172033]">No buyer history yet</p>
          <p className="text-sm text-[#667085] max-w-md mx-auto">
            Upload your invoice CSV or load sample data to inspect buyer risk scores, payment
            predictions, and run the what-if cash simulator.
          </p>
          <button
            type="button"
            onClick={onLoadSampleData}
            className="min-h-[44px] px-5 py-2.5 bg-[#142B52] hover:bg-[#1C3A6D] text-white text-sm font-semibold rounded-lg cursor-pointer"
          >
            Try with sample data
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-[28px] sm:text-[32px] font-bold tracking-tight text-[#172033]">
          Buyer intelligence
        </h1>
        <p className="text-base text-[#667085] mt-1">
          Payment-delay predictions (EWMA α = 0.5), normalized risk scores, historical payment
          timelines, and cash-flow simulation.
        </p>
      </div>

      {/* Top Buyer Summary Strip */}
      <section aria-label="Buyer portfolio summary" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E5EAF2] rounded-xl p-4 sm:p-5">
          <p className="text-sm text-[#667085]">Total buyers</p>
          <p className="text-2xl font-mono font-bold text-[#172033] tabular-nums mt-1">
            {summary.totalBuyers}
          </p>
        </div>
        <div className="bg-white border border-[#E5EAF2] rounded-xl p-4 sm:p-5">
          <p className="text-sm text-[#667085]">Total exposure</p>
          <p className="text-2xl font-mono font-bold text-[#172033] tabular-nums mt-1">
            {formatINR(summary.totalExposure)}
          </p>
        </div>
        <div className="bg-white border border-[#E5EAF2] rounded-xl p-4 sm:p-5">
          <p className="text-sm text-[#667085]">High-risk buyers</p>
          <p
            className={`text-2xl font-mono font-bold tabular-nums mt-1 ${
              summary.highRiskCount > 0 ? 'text-[#DC4444]' : 'text-[#16A36A]'
            }`}
          >
            {summary.highRiskCount}
          </p>
        </div>
        <div className="bg-white border border-[#E5EAF2] rounded-xl p-4 sm:p-5">
          <p className="text-sm text-[#667085]">Avg payment delay</p>
          <p className="text-2xl font-mono font-bold text-[#172033] tabular-nums mt-1">
            {summary.hasHistoryCount > 0 ? `${summary.avgDelay} days` : '—'}
          </p>
        </div>
      </section>

      {/* Interactive What-If Simulator */}
      <WhatIfSimulator
        buyers={analysis.buyers}
        enrichedInvoices={analysis.enrichedInvoices}
        settings={settings}
        baselineForecast={analysis.forecast}
        today={analysis.today}
        eligibleForInterest={analysis.eligibility.interestRight}
      />

      {/* Search & Risk Filter Controls */}
      <section
        aria-label="Filter buyers"
        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3"
      >
        <div className="relative flex-1 max-w-md">
          <Search
            className="w-4 h-4 text-[#667085] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <label htmlFor="buyer-search" className="sr-only">
            Search buyers
          </label>
          <input
            id="buyer-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search buyer by name..."
            className="w-full min-h-[44px] pl-9 pr-3 py-2 bg-white border border-[#E5EAF2] rounded-lg text-sm text-[#172033]"
          />
        </div>

        <div
          role="group"
          aria-label="Filter by risk category"
          className="inline-flex flex-wrap items-center gap-1 p-1 bg-white border border-[#E5EAF2] rounded-lg"
        >
          {(['all', 'High risk', 'Watch', 'Reliable'] as const).map((band) => {
            const active = riskFilter === band;
            return (
              <button
                key={band}
                type="button"
                onClick={() => setRiskFilter(band)}
                className={`min-h-[36px] px-3 py-1.5 text-sm font-medium rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#142B52] text-white'
                    : 'text-[#667085] hover:text-[#172033] hover:bg-[#F7F9FC]'
                }`}
              >
                {band === 'all' ? 'All buyers' : band}
              </button>
            );
          })}
        </div>
      </section>

      {/* Buyer Cards */}
      {filteredBuyers.length === 0 ? (
        <div className="bg-white border border-[#E5EAF2] rounded-xl p-10 text-center space-y-2">
          <p className="text-base font-semibold text-[#172033]">No buyers match this filter</p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setRiskFilter('all');
            }}
            className="min-h-[44px] px-4 py-2 text-sm font-medium text-[#2563EB] hover:underline cursor-pointer"
          >
            Show all buyers
          </button>
        </div>
      ) : (
        <section aria-label="Buyer directory" className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          {filteredBuyers.map((buyer) => {
            const activeUnpaid = buyer.unpaidInvoices.filter((i) => !i.disputed);
            const canRemind = activeUnpaid.length > 0 && buyer.nearestDueDate !== null;
            const sharePct = Math.round(buyer.exposureShare * 100);
            const isExpanded = expandedBuyer === buyer.buyerName;
            const buyerReminders = reminders.filter(
              (r) => r.buyerName.toLowerCase() === buyer.buyerName.toLowerCase(),
            );
            const sortedHistory = [...buyer.allInvoices].sort((a, b) =>
              a.invoiceDate > b.invoiceDate ? -1 : 1,
            );

            return (
              <article
                key={buyer.buyerName}
                className="bg-white border border-[#E5EAF2] rounded-xl p-5 sm:p-6 flex flex-col justify-between gap-5"
              >
                <div className="space-y-4">
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="text-xl font-bold text-[#172033] truncate">
                        {buyer.buyerName}
                      </h2>
                      <p className="text-sm text-[#667085] mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <RiskIndicator band={buyer.risk.band} score={buyer.risk.score} />
                        <span aria-hidden="true">·</span>
                        <span>{buyer.ladder.label}</span>
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xl font-mono font-bold text-[#172033] tabular-nums">
                        {formatINR(buyer.totalPending)}
                      </p>
                      <p className="text-xs text-[#667085] tabular-nums">
                        {buyer.unpaidInvoiceCount} unpaid · {sharePct}% share
                      </p>
                    </div>
                  </div>

                  {/* Relationship concentration warning */}
                  {buyer.concentrationWarning && (
                    <p className="text-sm text-[#92400E] bg-[#FFFBEB] border border-[#FCD34D] rounded-lg px-3.5 py-2.5 leading-relaxed">
                      <strong>Concentration warning:</strong> {sharePct}% of your pending
                      receivables.{' '}
                      {buyer.ladder.cappedByRelationshipGuard
                        ? 'Escalation capped at Stage 3. '
                        : ''}
                      Call personally. Consider TReDS invoice discounting.
                    </p>
                  )}

                  {/* Key metrics */}
                  <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-3 pt-3 border-t border-[#E5EAF2] text-sm">
                    <div>
                      <dt className="text-xs text-[#667085]">Total invoiced</dt>
                      <dd className="font-mono font-semibold text-[#172033] tabular-nums mt-0.5">
                        {formatINR(buyer.totalInvoiced)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[#667085]">Total paid</dt>
                      <dd className="font-mono font-semibold text-[#16A36A] tabular-nums mt-0.5">
                        {formatINR(buyer.totalPaid)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[#667085]">Overdue invoices</dt>
                      <dd
                        className={`font-mono font-semibold tabular-nums mt-0.5 ${
                          buyer.overdueInvoiceCount > 0 ? 'text-[#DC4444]' : 'text-[#172033]'
                        }`}
                      >
                        {buyer.overdueInvoiceCount} of {buyer.unpaidInvoiceCount} open
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[#667085]">Average payment delay</dt>
                      <dd className="font-mono font-semibold text-[#172033] tabular-nums mt-0.5">
                        {buyer.risk.hasHistory
                          ? `${Math.round(buyer.risk.avgDaysLate)} days`
                          : 'No history yet'}
                      </dd>
                    </div>
                    <div className="sm:col-span-2">
                      <dt className="text-xs text-[#667085]">Predicted next delay</dt>
                      <dd className="font-mono font-semibold text-[#172033] tabular-nums mt-0.5">
                        {buyer.prediction.paidInvoiceCount === 0
                          ? 'Preliminary (no paid history)'
                          : `${buyer.prediction.predictedDaysLate} days (${buyer.prediction.confidence} confidence)`}
                      </dd>
                    </div>
                    <div className="col-span-2">
                      <dt className="text-xs text-[#667085]">Predicted payment date</dt>
                      <dd className="text-sm text-[#172033] mt-0.5">
                        {buyer.predictedPaymentDate
                          ? `Expected around ${formatHumanDate(buyer.predictedPaymentDate, true)} (${buyer.prediction.confidence} confidence, ${buyer.prediction.basis}).`
                          : 'No unpaid non-disputed invoices pending.'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[#667085]">Estimated interest</dt>
                      <dd className="font-mono font-semibold text-[#142B52] tabular-nums mt-0.5">
                        {formatINR(buyer.totalInterest, 2)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-[#667085]">Tax deduction at risk</dt>
                      <dd className="font-mono font-semibold text-[#172033] tabular-nums mt-0.5">
                        {analysis.eligibility.taxLever
                          ? formatINR(buyer.taxAtRisk)
                          : 'Not applicable'}
                      </dd>
                      {analysis.eligibility.taxLever && buyer.taxAtRisk > 0 && (
                        <p className="text-xs text-[#667085] leading-snug mt-0.5">
                          Buyer 43B(h) impact, not owed to you.
                        </p>
                      )}
                    </div>
                  </dl>

                  {/* Risk explanation + on-demand AI plain-language brief */}
                  <div className="pt-3 border-t border-[#E5EAF2] space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-[#667085]">
                        Risk explanation
                      </p>
                      <button
                        type="button"
                        disabled={loadingBuyer === buyer.buyerName}
                        onClick={() => handleExplainBuyer(buyer)}
                        className="text-xs font-semibold text-[#2563EB] hover:text-[#142B52] inline-flex items-center gap-1 disabled:opacity-60 cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>
                          {loadingBuyer === buyer.buyerName
                            ? 'Explaining...'
                            : buyerInsights[buyer.buyerName]
                              ? 'Refresh insight'
                              : 'Explain with AI'}
                        </span>
                      </button>
                    </div>
                    <ul className="list-disc pl-5 text-sm text-[#172033] space-y-1">
                      {buyer.risk.reasons.map((r, idx) => (
                        <li key={idx}>{r}</li>
                      ))}
                    </ul>
                    {buyerInsights[buyer.buyerName] && (
                      <div className="bg-[#EFF6FF] border border-[#BFDBFE] rounded-lg p-3 text-xs space-y-1.5">
                        <p className="font-semibold text-[#142B52]">
                          {buyerInsights[buyer.buyerName].source === 'ai'
                            ? 'AI payment-risk brief'
                            : 'Deterministic payment-risk brief'}
                        </p>
                        <p className="text-[#172033] leading-relaxed">
                          {buyerInsights[buyer.buyerName].summary}
                        </p>
                        <p className="text-[#142B52] font-medium">
                          Next step: {buyerInsights[buyer.buyerName].recommendedAction}
                        </p>
                        <p className="text-[#667085]">
                          Suggested cadence: {buyerInsights[buyer.buyerName].followUpInterval}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Expandable Buyer Details (Historical invoices, delays & reminder log) */}
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedBuyer(isExpanded ? null : buyer.buyerName)
                      }
                      aria-expanded={isExpanded}
                      className="text-sm font-medium text-[#2563EB] hover:text-[#142B52] hover:underline underline-offset-4 inline-flex items-center gap-1 min-h-[40px] cursor-pointer"
                    >
                      <span>
                        {isExpanded
                          ? 'Hide history & timeline'
                          : `View ${buyer.invoiceCount} invoices & reminder history`}
                      </span>
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>

                    {isExpanded && (
                      <div className="mt-3 pt-3 border-t border-[#E5EAF2] space-y-4">
                        {/* Payment Timeline / Historical Invoices */}
                        <div>
                          <p className="text-xs font-semibold text-[#667085] mb-2">
                            Invoice &amp; payment timeline
                          </p>
                          <div className="overflow-x-auto">
                            <table className="w-full text-xs text-left border-collapse">
                              <thead>
                                <tr className="border-b border-[#E5EAF2] text-[#667085]">
                                  <th scope="col" className="py-1.5 pr-2 font-semibold">Invoice</th>
                                  <th scope="col" className="py-1.5 px-2 font-semibold">Due</th>
                                  <th scope="col" className="py-1.5 px-2 font-semibold text-right">Amount</th>
                                  <th scope="col" className="py-1.5 pl-2 font-semibold text-right">Outcome / Delay</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[#E5EAF2] tabular-nums">
                                {sortedHistory.map((inv) => {
                                  const paidDelay = calculatePaidDelayDays(inv);
                                  return (
                                    <tr key={inv.invoiceNo}>
                                      <td className="py-2 pr-2 font-mono text-[#172033]">
                                        {inv.invoiceNo}
                                      </td>
                                      <td className="py-2 px-2 text-[#667085] whitespace-nowrap">
                                        {formatHumanDate(inv.dueInfo.dueDate)}
                                      </td>
                                      <td className="py-2 px-2 text-right font-mono text-[#172033]">
                                        {formatINR(inv.amount)}
                                      </td>
                                      <td className="py-2 pl-2 text-right whitespace-nowrap">
                                        {inv.dueInfo.isPaid ? (
                                          <span className="text-[#16A36A]">
                                            Paid
                                            {paidDelay !== null
                                              ? paidDelay === 0
                                                ? ' on time'
                                                : ` (+${paidDelay}d)`
                                              : ''}
                                          </span>
                                        ) : inv.disputed ? (
                                          <span className="text-[#92400E]">Disputed</span>
                                        ) : inv.dueInfo.daysLate > 0 ? (
                                          <span className="text-[#DC4444] font-medium">
                                            {inv.dueInfo.daysLate}d late
                                          </span>
                                        ) : (
                                          <span className="text-[#667085]">Upcoming</span>
                                        )}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </div>

                        {/* Reminder Draft History */}
                        <div>
                          <p className="text-xs font-semibold text-[#667085] mb-1.5 flex items-center gap-1.5">
                            <History className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Reminder draft history ({buyerReminders.length})</span>
                          </p>
                          {buyerReminders.length === 0 ? (
                            <p className="text-xs text-[#667085]">
                              No reminder drafts logged yet for this buyer.
                            </p>
                          ) : (
                            <ul className="space-y-1.5 text-xs text-[#172033]">
                              {buyerReminders.slice(0, 5).map((log) => (
                                <li
                                  key={log.id}
                                  className="py-1.5 border-b last:border-b-0 border-[#E5EAF2]"
                                >
                                  <span className="font-medium">
                                    Stage {log.stage} · {log.channel.toUpperCase()} (
                                    {log.language.toUpperCase()})
                                  </span>{' '}
                                  · {actionText(log.action)} ·{' '}
                                  <span className="text-[#667085]">
                                    {log.createdAt.slice(0, 10)}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Card Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-[#E5EAF2]">
                  {canRemind ? (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenReminder(
                          {
                            buyerName: buyer.buyerName,
                            invoiceNos: activeUnpaid.map((i) => i.invoiceNo),
                            outstanding: activeUnpaid.reduce(
                              (s, i) => s + i.dueInfo.outstanding,
                              0,
                            ),
                            daysLate: buyer.maxDaysLate,
                            dueDate: buyer.nearestDueDate as string,
                            interest: buyer.totalInterest,
                            taxAtRisk: buyer.taxAtRisk,
                            interestRight: analysis.eligibility.interestRight,
                            taxLever: analysis.eligibility.taxLever,
                          },
                          buyer.ladder,
                        )
                      }
                      className="min-h-[44px] px-4 py-2 bg-[#142B52] hover:bg-[#1C3A6D] text-white text-sm font-semibold rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Send className="w-4 h-4" aria-hidden="true" />
                      <span>Send reminder</span>
                    </button>
                  ) : (
                    <span className="text-sm text-[#16A36A] font-medium">All settled</span>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    {buyer.maxDaysLate > 30 && canRemind && (
                      <button
                        type="button"
                        onClick={() =>
                          onNavigate(`/legal-notice/${encodeURIComponent(buyer.buyerName)}`)
                        }
                        className="min-h-[44px] px-3.5 py-2 bg-white hover:bg-[#FEF2F2] text-[#DC4444] border border-[#FECACA] text-sm font-semibold rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Scale className="w-4 h-4" aria-hidden="true" />
                        <span>
                          {legalNotices.some(
                            (n) => n.buyerName.toLowerCase() === buyer.buyerName.toLowerCase(),
                          )
                            ? 'Legal notice (logged)'
                            : 'Send legal notice'}
                        </span>
                      </button>
                    )}

                    {buyer.ladder.stage === 4 && (
                      <button
                        type="button"
                        onClick={() =>
                          onNavigate(`/case-pack/${encodeURIComponent(buyer.buyerName)}`)
                        }
                        className="min-h-[44px] px-3.5 py-2 bg-white hover:bg-[#F7F9FC] text-[#142B52] border border-[#E5EAF2] text-sm font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <FileText className="w-4 h-4" aria-hidden="true" />
                        <span>Case pack</span>
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
