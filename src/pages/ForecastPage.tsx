import { lazy, Suspense, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  analyzePortfolio,
  calculateForecastScenarios,
  formatCompactINR,
  formatHumanDate,
  formatINR,
  formatShortDate,
} from '@/lib/engine';
import type { BusinessSettings, DashboardAnalysis, FixedPayment } from '@/lib/engine/types';
import { WhatIfSimulator } from '../components/WhatIfSimulator';

const LazyCashFlowChart = lazy(() => import('../components/CashFlowChart'));

interface ForecastPageProps {
  analysis: DashboardAnalysis;
  settings: BusinessSettings;
  onSaveSettings: (next: BusinessSettings) => void;
  onNavigate: (path: string) => void;
  onEnterDemoMode: () => void;
}

export function ForecastPage({
  analysis,
  settings,
  onSaveSettings,
  onNavigate,
  onEnterDemoMode,
}: ForecastPageProps) {
  const [draftCash, setDraftCash] = useState<number>(settings.openingCash);
  const [draftPayments, setDraftPayments] = useState<FixedPayment[]>(settings.fixedPayments);
  const [granularity, setGranularity] = useState<'weekly' | 'daily'>('weekly');
  const [savedBanner, setSavedBanner] = useState(false);

  const isDirty = useMemo(
    () =>
      draftCash !== settings.openingCash ||
      JSON.stringify(draftPayments) !== JSON.stringify(settings.fixedPayments),
    [draftCash, draftPayments, settings],
  );

  const liveSettings = useMemo<BusinessSettings>(
    () => ({
      ...settings,
      openingCash: Number.isFinite(draftCash) ? draftCash : settings.openingCash,
      fixedPayments: draftPayments.filter(
        (fp) => fp.label.trim().length > 0 && Number.isFinite(fp.amount) && fp.amount > 0,
      ),
    }),
    [settings, draftCash, draftPayments],
  );

  const liveAnalysis = useMemo(
    () =>
      isDirty
        ? analyzePortfolio(analysis.enrichedInvoices, liveSettings, analysis.today)
        : analysis,
    [isDirty, analysis, liveSettings],
  );

  const predictionsByBuyer = useMemo(() => {
    const map: Record<string, (typeof liveAnalysis.buyers)[number]['prediction']> = {};
    for (const b of liveAnalysis.buyers) {
      map[b.buyerName] = b.prediction;
    }
    return map;
  }, [liveAnalysis.buyers]);

  const scenarios = useMemo(
    () =>
      calculateForecastScenarios(
        liveAnalysis.enrichedInvoices,
        predictionsByBuyer,
        liveSettings.openingCash,
        liveSettings.fixedPayments,
        liveAnalysis.today,
      ),
    [liveAnalysis, predictionsByBuyer, liveSettings],
  );

  const weeklyBuckets = useMemo(() => {
    const weeks: Array<{
      weekNo: number;
      startDate: string;
      endDate: string;
      inflows: number;
      outflows: number;
      closingBalance: number;
      minBalance: number;
    }> = [];
    const days = liveAnalysis.forecast.days;
    for (let i = 0; i < days.length; i += 7) {
      const slice = days.slice(i, i + 7);
      if (slice.length === 0) continue;
      weeks.push({
        weekNo: Math.floor(i / 7) + 1,
        startDate: slice[0].date,
        endDate: slice[slice.length - 1].date,
        inflows: slice.reduce((s, d) => s + d.collections, 0),
        outflows: slice.reduce((s, d) => s + d.fixedPayments, 0),
        closingBalance: slice[slice.length - 1].closingBalance,
        minBalance: Math.min(...slice.map((d) => d.closingBalance)),
      });
    }
    return weeks;
  }, [liveAnalysis.forecast.days]);

  const handleAddExpense = () => {
    setDraftPayments((prev) => [
      ...prev,
      {
        id: `fp-${Date.now()}-${prev.length}`,
        label: 'GST / Supplier / EMI',
        amount: 35_000,
        dayOfMonth: 20,
      },
    ]);
  };

  const handleSaveAssumptions = () => {
    onSaveSettings(liveSettings);
    setSavedBanner(true);
    setTimeout(() => setSavedBanner(false), 3000);
  };

  const handleResetAssumptions = () => {
    setDraftCash(settings.openingCash);
    setDraftPayments(settings.fixedPayments);
  };

  if (analysis.enrichedInvoices.length === 0) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-[28px] sm:text-[32px] font-bold tracking-tight text-[#172033]">
            Cash-Flow Forecast
          </h1>
          <p className="text-base text-[#667085] mt-1">
            90-day early warning projections combining expected invoice collections with recurring
            obligations.
          </p>
        </div>
        <div className="bg-white border border-[#E5EAF2] rounded-xl p-10 text-center space-y-4 max-w-2xl">
          <p className="text-lg font-bold text-[#172033]">Add invoices to forecast cash flow</p>
          <p className="text-sm text-[#667085]">
            Once you add receivables (or switch on Demo Mode), CredFlow projects daily and weekly
            balances across Best, Baseline, and Worst-case scenarios.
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

  const f = liveAnalysis.forecast;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-[28px] sm:text-[32px] font-bold tracking-tight text-[#172033]">
          Cash-Flow Forecast (90 Days)
        </h1>
        <p className="text-base text-[#667085] mt-1">
          Early warning projections based on historical buyer delays and recurring salaries, rent,
          EMI, GST, and supplier bills. Edit assumptions below to recalculate immediately.
        </p>
      </div>

      {/* Shortage Early Warning Banner */}
      {f.hasShortfall && f.shortfallDate ? (
        <div
          role="status"
          className="bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-[#DC4444] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <p className="text-sm font-bold text-[#991B1B]">
                Projected cash shortage of {formatINR(f.shortfallAmount)} on{' '}
                {formatHumanDate(f.shortfallDate)}
              </p>
              <p className="text-xs text-[#991B1B]/90">
                {f.shortfallCause || 'Expected fixed obligations exceed projected cash balance.'}
                {f.recoveryInvoices.length > 0 &&
                  ` Priority recovery invoices: ${f.recoveryInvoices
                    .slice(0, 3)
                    .map((i) => `${i.invoiceNo} (${i.buyerName})`)
                    .join(', ')}.`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/collections')}
            className="min-h-[40px] px-4 py-2 bg-[#DC4444] hover:bg-[#B91C1C] text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            Open Action Queue
          </button>
        </div>
      ) : (
        <div className="bg-[#ECFDF5] border border-[#A7F3D0] rounded-xl p-4 flex items-center gap-3 text-sm text-[#065F46]">
          <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
          <p>
            No cash shortfall projected in the baseline 90-day scenario. Lowest expected balance is{' '}
            <strong className="font-mono tabular-nums">{formatINR(f.lowestBalance)}</strong> on{' '}
            {formatHumanDate(f.lowestBalanceDate)}.
          </p>
        </div>
      )}

      {/* 4 Forecast KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E5EAF2] rounded-xl p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#667085]">
            Expected Inflows (90d)
          </p>
          <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-[#16A36A] mt-1">
            {formatCompactINR(f.totalExpectedCollections)}
          </p>
          <p className="text-xs text-[#667085] mt-0.5">Excludes disputed balances</p>
        </div>
        <div className="bg-white border border-[#E5EAF2] rounded-xl p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#667085]">
            Scheduled Outflows (90d)
          </p>
          <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-[#142B52] mt-1">
            {formatCompactINR(f.totalFixedPayments)}
          </p>
          <p className="text-xs text-[#667085] mt-0.5">
            {liveSettings.fixedPayments.length} recurring payment rules
          </p>
        </div>
        <div className="bg-white border border-[#E5EAF2] rounded-xl p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#667085]">
            Lowest Balance
          </p>
          <p
            className={`text-xl sm:text-2xl font-bold font-mono tabular-nums mt-1 ${
              f.lowestBalance < 0 ? 'text-[#DC4444]' : 'text-[#142B52]'
            }`}
          >
            {formatCompactINR(f.lowestBalance)}
          </p>
          <p className="text-xs text-[#667085] mt-0.5">{formatShortDate(f.lowestBalanceDate)}</p>
        </div>
        <div className="bg-white border border-[#E5EAF2] rounded-xl p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#667085]">
            Ending Cash (Day 90)
          </p>
          <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-[#142B52] mt-1">
            {formatCompactINR(f.endingCash)}
          </p>
          <p className="text-xs text-[#667085] mt-0.5">
            Worst: {formatCompactINR(scenarios.worstCase.endingCash)}
          </p>
        </div>
      </div>

      {/* Interactive Scenario Chart */}
      <section className="bg-white border border-[#E5EAF2] rounded-xl p-5 sm:p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-[#172033]">90-Day Scenario Curves</h2>
            <p className="text-xs text-[#667085]">
              Estimated projections only — future buyer payments are never guaranteed.
              {f.excludedDisputedAmount > 0 &&
                ` Excludes ${formatINR(f.excludedDisputedAmount)} in disputed invoices.`}
            </p>
          </div>
          {isDirty && (
            <span className="text-xs font-semibold text-[#92400E] bg-[#FFFBEB] border border-[#FDE68A] px-2.5 py-1 rounded-md">
              Live unsaved preview
            </span>
          )}
        </div>
        <Suspense
          fallback={
            <div className="h-[300px] flex items-center justify-center text-sm text-[#667085]">
              Loading cash-flow chart…
            </div>
          }
        >
          <LazyCashFlowChart forecast={f} scenarios={scenarios} />
        </Suspense>
      </section>

      {/* Inline Editable Expense Assumptions */}
      <section className="bg-white border border-[#E5EAF2] rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#172033]">
              Edit Cash &amp; Expense Assumptions (Instant Recalculation)
            </h2>
            <p className="text-xs text-[#667085] mt-0.5">
              Adjust opening cash, salaries, rent, supplier bills, EMI, or GST to stress-test your
              liquidity immediately.
            </p>
          </div>
          <button
            type="button"
            onClick={handleAddExpense}
            className="min-h-[40px] px-3.5 py-2 text-xs font-semibold text-[#142B52] border border-[#E5EAF2] hover:bg-[#F7F9FC] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Add recurring expense</span>
          </button>
        </div>

        <div className="max-w-xs">
          <label htmlFor="fc-cash" className="block text-xs font-semibold text-[#172033] mb-1">
            Opening cash balance today (₹)
          </label>
          <input
            id="fc-cash"
            type="number"
            step="5000"
            value={draftCash}
            onChange={(e) => setDraftCash(Number(e.target.value))}
            className="w-full min-h-[42px] px-3 py-2 border border-[#E5EAF2] rounded-lg text-sm font-mono tabular-nums"
          />
        </div>

        <div className="space-y-2.5">
          {draftPayments.map((fp, idx) => (
            <div
              key={fp.id}
              className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end pb-2.5 border-b last:border-b-0 border-[#E5EAF2]"
            >
              <div className="sm:col-span-5">
                <label htmlFor={`fc-lbl-${idx}`} className="block text-[11px] text-[#667085] mb-1">
                  Obligation (Salary / Rent / GST / EMI / Supplier)
                </label>
                <input
                  id={`fc-lbl-${idx}`}
                  type="text"
                  maxLength={60}
                  value={fp.label}
                  onChange={(e) =>
                    setDraftPayments((prev) =>
                      prev.map((x) => (x.id === fp.id ? { ...x, label: e.target.value } : x)),
                    )
                  }
                  className="w-full min-h-[40px] px-3 py-1.5 border border-[#E5EAF2] rounded-lg text-sm"
                />
              </div>
              <div className="sm:col-span-4">
                <label htmlFor={`fc-amt-${idx}`} className="block text-[11px] text-[#667085] mb-1">
                  Monthly amount (₹)
                </label>
                <input
                  id={`fc-amt-${idx}`}
                  type="number"
                  min="1"
                  step="1000"
                  value={fp.amount}
                  onChange={(e) =>
                    setDraftPayments((prev) =>
                      prev.map((x) =>
                        x.id === fp.id ? { ...x, amount: Number(e.target.value) } : x,
                      ),
                    )
                  }
                  className="w-full min-h-[40px] px-3 py-1.5 border border-[#E5EAF2] rounded-lg text-sm font-mono tabular-nums"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor={`fc-day-${idx}`} className="block text-[11px] text-[#667085] mb-1">
                  Day (1–31)
                </label>
                <input
                  id={`fc-day-${idx}`}
                  type="number"
                  min="1"
                  max="31"
                  value={fp.dayOfMonth}
                  onChange={(e) =>
                    setDraftPayments((prev) =>
                      prev.map((x) =>
                        x.id === fp.id
                          ? { ...x, dayOfMonth: Math.max(1, Math.min(31, Number(e.target.value))) }
                          : x,
                      ),
                    )
                  }
                  className="w-full min-h-[40px] px-3 py-1.5 border border-[#E5EAF2] rounded-lg text-sm font-mono tabular-nums"
                />
              </div>
              <div className="sm:col-span-1 flex justify-end">
                <button
                  type="button"
                  aria-label={`Remove ${fp.label}`}
                  onClick={() =>
                    setDraftPayments((prev) => prev.filter((x) => x.id !== fp.id))
                  }
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center text-[#667085] hover:text-[#DC4444] hover:bg-[#FEF2F2] rounded-lg cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            disabled={!isDirty}
            onClick={handleSaveAssumptions}
            className="min-h-[42px] px-5 py-2 bg-[#142B52] hover:bg-[#1C3A6D] disabled:opacity-50 text-white text-xs font-semibold rounded-lg cursor-pointer"
          >
            Save assumptions to account
          </button>
          {isDirty && (
            <button
              type="button"
              onClick={handleResetAssumptions}
              className="min-h-[42px] px-4 py-2 text-xs font-medium text-[#172033] border border-[#E5EAF2] hover:bg-[#F7F9FC] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Revert</span>
            </button>
          )}
          {savedBanner && (
            <span className="text-xs font-semibold text-[#16A36A] inline-flex items-center gap-1">
              <Check className="w-4 h-4" />
              Saved
            </span>
          )}
        </div>
      </section>

      {/* What-If Collection Simulator */}
      <WhatIfSimulator
        buyers={liveAnalysis.buyers}
        enrichedInvoices={liveAnalysis.enrichedInvoices}
        settings={liveSettings}
        baselineForecast={f}
        today={liveAnalysis.today}
        eligibleForInterest={liveAnalysis.eligibility.interestRight}
      />

      {/* Weekly / Daily Projected Balances Table */}
      <section className="bg-white border border-[#E5EAF2] rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#172033]">
              Projected Balance Schedule (Estimated)
            </h2>
            <p className="text-xs text-[#667085]">
              Switch between 13-week rollup and day-by-day liquidity table.
            </p>
          </div>
          <div className="inline-flex p-1 bg-[#F7F9FC] border border-[#E5EAF2] rounded-lg">
            {(['weekly', 'daily'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setGranularity(mode)}
                className={`min-h-[34px] px-3 text-xs font-semibold rounded-md capitalize cursor-pointer ${
                  granularity === mode
                    ? 'bg-white text-[#142B52] shadow-xs'
                    : 'text-[#667085] hover:text-[#172033]'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          {granularity === 'weekly' ? (
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E5EAF2] text-xs uppercase text-[#667085]">
                  <th className="py-2.5 pr-4">Week</th>
                  <th className="py-2.5 pr-4">Period</th>
                  <th className="py-2.5 pr-4 text-right">Est. Inflows</th>
                  <th className="py-2.5 pr-4 text-right">Fixed Outflows</th>
                  <th className="py-2.5 pr-4 text-right">Lowest Point</th>
                  <th className="py-2.5 text-right">Closing Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5EAF2] font-mono text-xs tabular-nums">
                {weeklyBuckets.map((w) => (
                  <tr key={w.weekNo}>
                    <td className="py-2.5 pr-4 font-sans font-semibold text-[#172033]">
                      Week {w.weekNo}
                    </td>
                    <td className="py-2.5 pr-4 font-sans text-[#667085]">
                      {formatShortDate(w.startDate)} – {formatShortDate(w.endDate)}
                    </td>
                    <td className="py-2.5 pr-4 text-right text-[#16A36A]">
                      {w.inflows > 0 ? `+${formatINR(w.inflows)}` : '—'}
                    </td>
                    <td className="py-2.5 pr-4 text-right text-[#172033]">
                      {w.outflows > 0 ? `-${formatINR(w.outflows)}` : '—'}
                    </td>
                    <td
                      className={`py-2.5 pr-4 text-right font-semibold ${
                        w.minBalance < 0 ? 'text-[#DC4444]' : 'text-[#172033]'
                      }`}
                    >
                      {formatINR(w.minBalance)}
                    </td>
                    <td
                      className={`py-2.5 text-right font-semibold ${
                        w.closingBalance < 0 ? 'text-[#DC4444]' : 'text-[#142B52]'
                      }`}
                    >
                      {formatINR(w.closingBalance)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="max-h-96 overflow-y-auto">
              <table className="w-full text-sm text-left border-collapse">
                <thead className="sticky top-0 bg-white">
                  <tr className="border-b border-[#E5EAF2] text-xs uppercase text-[#667085]">
                    <th className="py-2.5 pr-4">Date</th>
                    <th className="py-2.5 pr-4 text-right">Inflows</th>
                    <th className="py-2.5 pr-4 text-right">Outflows</th>
                    <th className="py-2.5 text-right">Closing</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5EAF2] font-mono text-xs tabular-nums">
                  {f.days.map((d) => (
                    <tr key={d.date} className={d.closingBalance < 0 ? 'bg-[#FEF2F2]/60' : ''}>
                      <td className="py-2 pr-4 font-sans text-[#172033]">
                        {formatShortDate(d.date)}
                      </td>
                      <td className="py-2 pr-4 text-right text-[#16A36A]">
                        {d.collections > 0 ? `+${formatINR(d.collections)}` : '—'}
                      </td>
                      <td className="py-2 pr-4 text-right text-[#172033]">
                        {d.fixedPayments > 0 ? `-${formatINR(d.fixedPayments)}` : '—'}
                      </td>
                      <td
                        className={`py-2 text-right font-semibold ${
                          d.closingBalance < 0 ? 'text-[#DC4444]' : 'text-[#142B52]'
                        }`}
                      >
                        {formatINR(d.closingBalance)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
