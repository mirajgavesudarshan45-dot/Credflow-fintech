import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  Scale,
  Send,
  ShieldAlert,
} from 'lucide-react';
import {
  addDays,
  buildCollectionQueue,
  formatCompactINR,
  formatHumanDate,
  formatINR,
  runPredictionBacktest,
} from '@/lib/engine';
import type { DashboardAnalysis, LadderResult, QueueAction } from '@/lib/engine/types';
import type { BuyerResponseState, FollowUpEntry } from '@/lib/storage';
import type { DraftFacts } from '@/lib/templates';
import { FollowUpTrackerCard } from '../components/FollowUpTrackerCard';

interface CollectionIntelligencePageProps {
  analysis: DashboardAnalysis;
  followUps: FollowUpEntry[];
  onOpenReminder: (facts: DraftFacts, ladder: LadderResult) => void;
  onAddFollowUp: (entry: Omit<FollowUpEntry, 'id' | 'createdAt'>) => void;
  onUpdateFollowUp: (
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
  ) => void;
  onDeleteFollowUp: (id: string) => void;
  onToggleDispute: (invoiceNo: string, disputed: boolean) => void;
  onNavigate: (path: string) => void;
  onEnterDemoMode: () => void;
}

export function CollectionIntelligencePage({
  analysis,
  followUps,
  onOpenReminder,
  onAddFollowUp,
  onUpdateFollowUp,
  onDeleteFollowUp,
  onToggleDispute,
  onNavigate,
  onEnterDemoMode,
}: CollectionIntelligencePageProps) {
  const [expandedBuyer, setExpandedBuyer] = useState<string | null>(null);
  const [schedulingFor, setSchedulingFor] = useState<QueueAction | null>(null);
  const [actionTaken, setActionTaken] = useState('Called accounts team & sent reminder');
  const [nextDate, setNextDate] = useState(() => addDays(analysis.today, 3));
  const [promisedDate, setPromisedDate] = useState('');
  const [buyerResponded, setBuyerResponded] = useState<BuyerResponseState>('pending');
  const [notes, setNotes] = useState('');
  const [markDoneNow, setMarkDoneNow] = useState(false);

  const fullQueue = useMemo(
    () =>
      buildCollectionQueue(
        analysis.buyers,
        analysis.forecast.upcomingFixedPayments,
        analysis.eligibility,
        analysis.totals.daysUntilMarch31,
        50,
      ),
    [analysis],
  );

  const backtest = useMemo(
    () => runPredictionBacktest(analysis.enrichedInvoices),
    [analysis.enrichedInvoices],
  );

  const outcomeStats = useMemo(() => {
    const total = followUps.length;
    const completed = followUps.filter((f) => f.status === 'completed').length;
    const responded = followUps.filter((f) => f.buyerResponded === 'yes').length;
    const paid = followUps.filter((f) => f.paymentReceived).length;
    const scheduled = followUps.filter((f) => f.status === 'scheduled').length;
    return { total, completed, responded, paid, scheduled };
  }, [followUps]);

  const openScheduleForm = (item: QueueAction) => {
    setSchedulingFor(item);
    setActionTaken(`Stage ${item.ladder.stage} follow-up (${item.ladder.label})`);
    setNextDate(addDays(analysis.today, 3));
    setPromisedDate('');
    setBuyerResponded('pending');
    setNotes('');
    setMarkDoneNow(false);
  };

  const handleSaveFollowUp = (e: React.FormEvent) => {
    e.preventDefault();
    if (!schedulingFor || !actionTaken.trim()) return;
    onAddFollowUp({
      buyerName: schedulingFor.buyerName,
      invoiceNos: schedulingFor.invoiceNos,
      recommendedAction: schedulingFor.primaryReason,
      actionTaken: actionTaken.trim(),
      status: markDoneNow ? 'completed' : 'scheduled',
      nextFollowUpDate: nextDate || null,
      buyerResponded,
      paymentReceived: false,
      promisedDate: promisedDate || null,
      notes: notes.trim(),
      completedAt: markDoneNow ? new Date().toISOString() : null,
    });
    setSchedulingFor(null);
  };

  if (analysis.enrichedInvoices.length === 0) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-[28px] sm:text-[32px] font-bold tracking-tight text-[#172033]">
            Collection Intelligence
          </h1>
          <p className="text-base text-[#667085] mt-1">
            Prioritised follow-up queue, explainable buyer risk factors, outcome tracking, and
            delay-prediction backtesting.
          </p>
        </div>
        <div className="bg-white border border-[#E5EAF2] rounded-xl p-10 text-center space-y-4 max-w-2xl">
          <p className="text-lg font-bold text-[#172033]">No receivables data loaded yet</p>
          <p className="text-sm text-[#667085]">
            Add invoices, upload a CSV ledger, or explore the isolated Demo Mode to see the live
            prioritised collection queue and walk-forward prediction metrics.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => onNavigate('/invoices')}
              className="min-h-[44px] px-5 py-2.5 bg-[#142B52] hover:bg-[#1C3A6D] text-white text-sm font-semibold rounded-lg cursor-pointer"
            >
              Add or import invoices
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
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-[28px] sm:text-[32px] font-bold tracking-tight text-[#172033]">
            Collection Intelligence
          </h1>
          <p className="text-base text-[#667085] mt-1">
            Full ranked action queue, transparent 5-factor risk scoring, recorded follow-up
            outcomes, and walk-forward prediction accuracy.
          </p>
        </div>
      </div>

      {/* Outcome Feedback KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E5EAF2] rounded-xl p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#667085]">
            Active Queue
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#142B52] mt-1">
            {fullQueue.length}
          </p>
          <p className="text-xs text-[#667085] mt-0.5">Buyers with active open balance</p>
        </div>
        <div className="bg-white border border-[#E5EAF2] rounded-xl p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#667085]">
            Scheduled Follow-Ups
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#2563EB] mt-1">
            {outcomeStats.scheduled}
          </p>
          <p className="text-xs text-[#667085] mt-0.5">{outcomeStats.completed} completed</p>
        </div>
        <div className="bg-white border border-[#E5EAF2] rounded-xl p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#667085]">
            Buyer Responses Logged
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#16A36A] mt-1">
            {outcomeStats.responded}
          </p>
          <p className="text-xs text-[#667085] mt-0.5">
            {outcomeStats.paid} resulted in recorded payment
          </p>
        </div>
        <div className="bg-white border border-[#E5EAF2] rounded-xl p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#667085]">
            EWMA Forecast MAE
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#142B52] mt-1">
            {backtest.ewmaMae !== null ? `${backtest.ewmaMae}d` : '—'}
          </p>
          <p className="text-xs text-[#667085] mt-0.5">
            {backtest.evaluatedCount > 0
              ? `vs ${backtest.baselineMae}d simple mean (n=${backtest.evaluatedCount})`
              : 'Need >= 2 paid invoices/buyer'}
          </p>
        </div>
      </div>

      {/* Inline Follow-Up Modal/Drawer */}
      {schedulingFor && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="fu-dialog-title"
          className="fixed inset-0 z-50 bg-[#172033]/50 flex items-center justify-center p-4"
          onClick={() => setSchedulingFor(null)}
        >
          <form
            onSubmit={handleSaveFollowUp}
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-[#E5EAF2] rounded-xl max-w-lg w-full p-6 space-y-4"
          >
            <div>
              <h2 id="fu-dialog-title" className="text-lg font-bold text-[#172033]">
                Log / Schedule Follow-Up — {schedulingFor.buyerName}
              </h2>
              <p className="text-xs text-[#667085] mt-0.5">
                Recommended reason: {schedulingFor.primaryReason}
              </p>
            </div>

            <div>
              <label htmlFor="fu-action" className="block text-xs font-semibold text-[#172033] mb-1">
                Action taken or planned
              </label>
              <input
                id="fu-action"
                type="text"
                required
                maxLength={200}
                value={actionTaken}
                onChange={(e) => setActionTaken(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 border border-[#E5EAF2] rounded-lg text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="fu-next" className="block text-xs font-semibold text-[#172033] mb-1">
                  Next follow-up date
                </label>
                <input
                  id="fu-next"
                  type="date"
                  value={nextDate}
                  onChange={(e) => setNextDate(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 border border-[#E5EAF2] rounded-lg text-sm"
                />
              </div>
              <div>
                <label htmlFor="fu-resp" className="block text-xs font-semibold text-[#172033] mb-1">
                  Buyer response
                </label>
                <select
                  id="fu-resp"
                  value={buyerResponded}
                  onChange={(e) => setBuyerResponded(e.target.value as BuyerResponseState)}
                  className="w-full min-h-[42px] px-3 py-2 bg-white border border-[#E5EAF2] rounded-lg text-sm"
                >
                  <option value="pending">Awaiting response</option>
                  <option value="yes">Responded</option>
                  <option value="no">No response</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="fu-promised" className="block text-xs font-semibold text-[#172033] mb-1">
                Promised payment date (optional)
              </label>
              <input
                id="fu-promised"
                type="date"
                value={promisedDate}
                onChange={(e) => setPromisedDate(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 border border-[#E5EAF2] rounded-lg text-sm"
              />
            </div>

            <div>
              <label htmlFor="fu-notes" className="block text-xs font-semibold text-[#172033] mb-1">
                Notes (optional)
              </label>
              <textarea
                id="fu-notes"
                rows={2}
                maxLength={400}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Spoke with accounts manager, UTR expected Friday."
                className="w-full px-3 py-2 border border-[#E5EAF2] rounded-lg text-sm"
              />
            </div>

            <label className="flex items-center gap-2 text-sm text-[#172033] cursor-pointer">
              <input
                type="checkbox"
                checked={markDoneNow}
                onChange={(e) => setMarkDoneNow(e.target.checked)}
                className="w-4 h-4 accent-[#16A36A]"
              />
              <span>Mark this follow-up completed now</span>
            </label>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSchedulingFor(null)}
                className="min-h-[42px] px-4 py-2 text-sm font-medium text-[#172033] border border-[#E5EAF2] rounded-lg hover:bg-[#F7F9FC] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[42px] px-5 py-2 text-sm font-semibold text-white bg-[#142B52] hover:bg-[#1C3A6D] rounded-lg cursor-pointer"
              >
                Save follow-up
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Full Prioritised Collection Queue */}
      <section className="bg-white border border-[#E5EAF2] rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-[#172033]">
              What should I do today? (Full Ranked Queue)
            </h2>
            <p className="text-xs text-[#667085] mt-0.5">
              Ranked by heuristic priority = Outstanding × Rule-based collection weight × Urgency
              (not a statistically calibrated probability).
            </p>
          </div>
        </div>

        {fullQueue.length === 0 ? (
          <p className="text-sm text-[#16A36A] font-medium py-4">
            No active non-disputed unpaid invoices require follow-up today.
          </p>
        ) : (
          <div className="divide-y divide-[#E5EAF2]">
            {fullQueue.map((item) => {
              const buyer = analysis.buyers.find((b) => b.buyerName === item.buyerName);
              const isExpanded = expandedBuyer === item.buyerName;
              const openInvoice = buyer?.unpaidInvoices.find((inv) => !inv.disputed);
              return (
                <article key={item.buyerName} className="py-5 space-y-3">
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                    <div className="space-y-1.5 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-mono text-xs font-bold text-[#2563EB] bg-[#EFF6FF] px-2 py-0.5 rounded">
                          #{item.rank}
                        </span>
                        <h3 className="text-base font-bold text-[#172033]">{item.buyerName}</h3>
                        <span
                          className={`inline-flex items-center gap-1 text-xs font-semibold ${
                            item.riskBand === 'High risk'
                              ? 'text-[#DC4444]'
                              : item.riskBand === 'Watch'
                                ? 'text-[#92400E]'
                                : 'text-[#16A36A]'
                          }`}
                        >
                          {item.riskBand === 'High risk' ? (
                            <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : item.riskBand === 'Watch' ? (
                            <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>
                            {item.riskBand} ({item.riskScore}/100)
                          </span>
                        </span>
                        {buyer?.risk.insufficientData && (
                          <span className="text-[11px] font-medium text-[#92400E] bg-[#FFFBEB] border border-[#FDE68A] px-2 py-0.5 rounded">
                            Limited history
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-[#172033]">{item.primaryReason}</p>
                      <p className="text-xs text-[#667085] tabular-nums">
                        {item.invoiceNos.length} open invoice
                        {item.invoiceNos.length === 1 ? '' : 's'} ({item.invoiceNos.join(', ')}) ·
                        Due {formatHumanDate(item.nearestDueDate)} · Stage {item.ladder.stage}:{' '}
                        {item.ladder.label}
                      </p>
                    </div>

                    <div className="text-left lg:text-right shrink-0">
                      <p className="text-xl font-bold font-mono tabular-nums text-[#142B52]">
                        {formatINR(item.outstanding)}
                      </p>
                      <p className="text-xs text-[#667085] tabular-nums">
                        Priority score: {formatCompactINR(item.priorityScore)}
                        {item.interest > 0 && ` · Est. interest ${formatINR(item.interest)}`}
                      </p>
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onOpenReminder(
                          {
                            buyerName: item.buyerName,
                            invoiceNos: item.invoiceNos,
                            outstanding: item.outstanding,
                            daysLate: item.daysLate,
                            dueDate: item.nearestDueDate,
                            interest: item.interest,
                            taxAtRisk: item.taxAtRisk,
                            interestRight: analysis.eligibility.interestRight,
                            taxLever: analysis.eligibility.taxLever,
                          },
                          item.ladder,
                        )
                      }
                      className="min-h-[38px] px-3.5 py-1.5 bg-[#142B52] hover:bg-[#1C3A6D] text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Draft reminder</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => openScheduleForm(item)}
                      className="min-h-[38px] px-3.5 py-1.5 bg-[#EFF6FF] hover:bg-[#DBEAFE] text-[#142B52] text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <CalendarClock className="w-3.5 h-3.5 text-[#2563EB]" aria-hidden="true" />
                      <span>Log / schedule follow-up</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onNavigate('/invoices')}
                      className="min-h-[38px] px-3 py-1.5 bg-white hover:bg-[#F7F9FC] text-[#172033] border border-[#E5EAF2] text-xs font-medium rounded-lg cursor-pointer"
                    >
                      Record payment
                    </button>

                    {openInvoice && (
                      <button
                        type="button"
                        onClick={() => onToggleDispute(openInvoice.invoiceNo, true)}
                        className="min-h-[38px] px-3 py-1.5 bg-white hover:bg-[#FFFBEB] text-[#92400E] border border-[#E5EAF2] text-xs font-medium rounded-lg cursor-pointer"
                      >
                        Mark {openInvoice.invoiceNo} disputed
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        onNavigate(`/case-pack/${encodeURIComponent(item.buyerName)}`)
                      }
                      className="min-h-[38px] px-3 py-1.5 bg-white hover:bg-[#F7F9FC] text-[#142B52] border border-[#E5EAF2] text-xs font-medium rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Evidence pack</span>
                    </button>

                    {item.daysLate > 30 && (
                      <button
                        type="button"
                        onClick={() =>
                          onNavigate(`/legal-notice/${encodeURIComponent(item.buyerName)}`)
                        }
                        className="min-h-[38px] px-3 py-1.5 bg-white hover:bg-[#FEF2F2] text-[#DC4444] border border-[#FECACA] text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Scale className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Legal notice</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setExpandedBuyer(isExpanded ? null : item.buyerName)}
                      className="min-h-[38px] px-3 py-1.5 text-xs font-medium text-[#2563EB] hover:underline inline-flex items-center gap-1 ml-auto cursor-pointer"
                    >
                      <span>{isExpanded ? 'Hide breakdown' : 'Explain score'}</span>
                      {isExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>

                  {/* Explainable Weighted Risk Breakdown */}
                  {isExpanded && buyer && (
                    <div className="bg-[#F7F9FC] border border-[#E5EAF2] rounded-lg p-4 grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
                      <div className="space-y-2">
                        <p className="font-semibold text-[#172033]">
                          5-Factor Risk Indicator Breakdown ({buyer.risk.score}/100)
                        </p>
                        {buyer.risk.factors.map((f) => (
                          <div key={f.key} className="space-y-1">
                            <div className="flex items-center justify-between text-[#172033]">
                              <span>
                                {f.label}{' '}
                                <span className="text-[#667085]">({f.rawSummary})</span>
                              </span>
                              <span className="font-mono font-semibold tabular-nums">
                                {f.points}/{f.weight}
                              </span>
                            </div>
                            <div className="h-1.5 bg-[#E5EAF2] rounded-full overflow-hidden">
                              <div
                                className="h-full bg-[#2563EB] rounded-full"
                                style={{
                                  width: `${Math.min(100, Math.round((f.points / f.weight) * 100))}%`,
                                }}
                              />
                            </div>
                          </div>
                        ))}
                        <p className="text-[11px] text-[#667085] pt-1">
                          Recommended next step: {buyer.risk.recommendedAction}
                        </p>
                      </div>

                      <div className="space-y-2">
                        <p className="font-semibold text-[#172033]">Why ranked #{item.rank}</p>
                        <ul className="space-y-1 text-[#667085] list-disc pl-4">
                          {item.factors.map((reason, idx) => (
                            <li key={idx}>{reason}</li>
                          ))}
                        </ul>
                        <p className="text-[11px] text-[#667085] pt-1">
                          Rule weight: pPay heuristic = {item.pPayHeuristic}, urgency ={' '}
                          {item.urgencyFactor}×. Indicator only — not a guarantee of payment.
                        </p>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Persisted Follow-Up & Outcome Feedback Tracker */}
      <FollowUpTrackerCard
        followUps={followUps}
        onUpdateFollowUp={onUpdateFollowUp}
        onDeleteFollowUp={onDeleteFollowUp}
      />

      {/* Walk-Forward Prediction Backtest Evaluation */}
      <section className="bg-white border border-[#E5EAF2] rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-start gap-3">
          <Activity className="w-5 h-5 text-[#2563EB] shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <h2 className="text-lg font-bold text-[#172033]">
              Prediction Accuracy Backtest (EWMA vs Historical Mean)
            </h2>
            <p className="text-sm text-[#667085] mt-0.5">{backtest.summary}</p>
          </div>
        </div>

        {backtest.evaluatedCount > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
            <div className="p-3.5 rounded-lg bg-[#F7F9FC] border border-[#E5EAF2]">
              <p className="text-xs text-[#667085]">Mean Absolute Error (MAE)</p>
              <p className="font-mono font-bold text-[#142B52] text-lg tabular-nums mt-0.5">
                {backtest.ewmaMae}d{' '}
                <span className="text-xs font-normal text-[#667085]">
                  (baseline: {backtest.baselineMae}d)
                </span>
              </p>
            </div>
            <div className="p-3.5 rounded-lg bg-[#F7F9FC] border border-[#E5EAF2]">
              <p className="text-xs text-[#667085]">Root Mean Squared Error (RMSE)</p>
              <p className="font-mono font-bold text-[#142B52] text-lg tabular-nums mt-0.5">
                {backtest.ewmaRmse}d{' '}
                <span className="text-xs font-normal text-[#667085]">
                  (baseline: {backtest.baselineRmse}d)
                </span>
              </p>
            </div>
            <div className="p-3.5 rounded-lg bg-[#F7F9FC] border border-[#E5EAF2]">
              <p className="text-xs text-[#667085]">Within ±5 Days of Actual</p>
              <p className="font-mono font-bold text-[#16A36A] text-lg tabular-nums mt-0.5">
                {backtest.within5DaysPct}%{' '}
                <span className="text-xs font-normal text-[#667085]">
                  (baseline: {backtest.baselineWithin5DaysPct}%)
                </span>
              </p>
            </div>
          </div>
        )}

        <p className="text-xs bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] rounded-lg px-3.5 py-2.5">
          <strong>Methodology &amp; limitations:</strong> {backtest.limitationNote}
        </p>
      </section>
    </div>
  );
}
