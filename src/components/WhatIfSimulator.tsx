import { useMemo, useState } from 'react';
import { CheckCircle2, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { formatHumanDate, formatINR, formatShortDate } from '@/lib/engine/dateUtils';
import type {
  BusinessSettings,
  BuyerSummary,
  EnrichedInvoice,
  ForecastResult,
  PredictionResult,
} from '@/lib/engine/types';
import { runWhatIfSimulation } from '@/lib/engine/whatif';

interface WhatIfSimulatorProps {
  buyers: BuyerSummary[];
  enrichedInvoices: EnrichedInvoice[];
  settings: BusinessSettings;
  baselineForecast: ForecastResult;
  today: string;
  eligibleForInterest: boolean;
}

export function WhatIfSimulator({
  buyers,
  enrichedInvoices,
  settings,
  baselineForecast,
  today,
  eligibleForInterest,
}: WhatIfSimulatorProps) {
  const activeBuyers = useMemo(
    () => buyers.filter((b) => b.unpaidInvoices.some((i) => !i.disputed)),
    [buyers],
  );
  const activeInvoices = useMemo(
    () =>
      enrichedInvoices
        .filter((i) => !i.dueInfo.isPaid && !i.disputed)
        .sort((a, b) => b.dueInfo.outstanding - a.dueInfo.outstanding),
    [enrichedInvoices],
  );

  const [selectedBuyer, setSelectedBuyer] = useState<string>(
    activeBuyers[0]?.buyerName ?? '',
  );
  const [daysEarlier, setDaysEarlier] = useState<number>(10);
  const [selectedInvoiceNo, setSelectedInvoiceNo] = useState<string>('');

  const predictionsByBuyer = useMemo(() => {
    const map: Record<string, PredictionResult> = {};
    for (const b of buyers) {
      map[b.buyerName] = b.prediction;
    }
    return map;
  }, [buyers]);

  const sim = useMemo(() => {
    return runWhatIfSimulation(
      enrichedInvoices,
      predictionsByBuyer,
      settings,
      baselineForecast,
      today,
      {
        buyerShift:
          selectedBuyer && daysEarlier > 0
            ? { buyerName: selectedBuyer, daysEarlier }
            : null,
        collectInvoiceThisWeek: selectedInvoiceNo
          ? { invoiceNo: selectedInvoiceNo, daysFromToday: 2 }
          : null,
      },
      eligibleForInterest,
    );
  }, [
    enrichedInvoices,
    predictionsByBuyer,
    settings,
    baselineForecast,
    today,
    selectedBuyer,
    daysEarlier,
    selectedInvoiceNo,
    eligibleForInterest,
  ]);

  if (activeInvoices.length === 0) return null;

  const handleReset = () => {
    setSelectedBuyer(activeBuyers[0]?.buyerName ?? '');
    setDaysEarlier(0);
    setSelectedInvoiceNo('');
  };

  const lowestDelta = sim.simulatedLowestBalance - sim.baselineLowestBalance;

  return (
    <section
      aria-labelledby="whatif-heading"
      className="bg-white border border-[#E5EAF2] rounded-xl p-5 sm:p-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E5EAF2] pb-4">
        <div className="flex items-start gap-2.5">
          <SlidersHorizontal
            className="w-5 h-5 text-[#2563EB] shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div>
            <h2 id="whatif-heading" className="text-xl font-bold text-[#172033]">
              What-if cash simulator
            </h2>
            <p className="text-sm text-[#667085] mt-0.5">
              Compare your current forecast against faster buyer payments or collecting one
              invoice this week.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleReset}
          className="min-h-[44px] px-3.5 py-2 text-sm font-medium text-[#142B52] hover:bg-[#F7F9FC] border border-[#E5EAF2] rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" aria-hidden="true" />
          <span>Reset</span>
        </button>
      </div>

      {/* Controls A & B */}
      <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="space-y-3">
          <p className="text-sm font-semibold text-[#172033]">
            A. If a buyer pays earlier
          </p>
          <div>
            <label htmlFor="sim-buyer" className="block text-xs text-[#667085] mb-1">
              Select buyer
            </label>
            <select
              id="sim-buyer"
              value={selectedBuyer}
              onChange={(e) => setSelectedBuyer(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#E5EAF2] rounded-lg text-sm text-[#172033]"
            >
              <option value="">None</option>
              {activeBuyers.map((b) => (
                <option key={b.buyerName} value={b.buyerName}>
                  {b.buyerName} ({formatINR(b.totalPending)} pending)
                </option>
              ))}
            </select>
          </div>
          <div>
            <div className="flex items-center justify-between text-xs text-[#667085] mb-1">
              <label htmlFor="sim-days">Days earlier than predicted</label>
              <span className="font-mono font-semibold text-[#142B52] tabular-nums">
                {daysEarlier} days
              </span>
            </div>
            <input
              id="sim-days"
              type="range"
              min={0}
              max={45}
              step={1}
              value={daysEarlier}
              onChange={(e) => setDaysEarlier(Number(e.target.value))}
              className="w-full accent-[#2563EB] cursor-pointer"
            />
          </div>
        </div>

        <div className="space-y-3">
          <p className="text-sm font-semibold text-[#172033]">
            B. If I collect an invoice this week
          </p>
          <div>
            <label htmlFor="sim-invoice" className="block text-xs text-[#667085] mb-1">
              Collect within 2 days
            </label>
            <select
              id="sim-invoice"
              value={selectedInvoiceNo}
              onChange={(e) => setSelectedInvoiceNo(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#E5EAF2] rounded-lg text-sm text-[#172033]"
            >
              <option value="">Select an unpaid invoice (optional)</option>
              {activeInvoices.map((inv) => (
                <option key={inv.invoiceNo} value={inv.invoiceNo}>
                  {inv.invoiceNo} · {inv.buyerName} · {formatINR(inv.dueInfo.outstanding)}
                  {inv.dueInfo.daysLate > 0 ? ` (${inv.dueInfo.daysLate}d late)` : ''}
                </option>
              ))}
            </select>
          </div>
          <p className="text-xs text-[#667085]">
            Disputed invoices are automatically excluded from guaranteed cash projections.
          </p>
        </div>
      </div>

      {/* Current vs Simulated Output Comparison */}
      <div className="mt-6 pt-5 border-t border-[#E5EAF2] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div>
          <p className="text-xs text-[#667085]">Lowest projected cash</p>
          <p
            className={`text-xl font-mono font-bold tabular-nums mt-0.5 ${
              sim.simulatedLowestBalance < 0 ? 'text-[#DC4444]' : 'text-[#16A36A]'
            }`}
          >
            {formatINR(sim.simulatedLowestBalance)}
          </p>
          <p className="text-xs text-[#667085] tabular-nums mt-0.5">
            Current: {formatINR(sim.baselineLowestBalance)}
            {lowestDelta > 0 ? ` (+${formatINR(lowestDelta)})` : ''}
          </p>
        </div>

        <div>
          <p className="text-xs text-[#667085]">Revised shortfall</p>
          <p
            className={`text-xl font-mono font-bold tabular-nums mt-0.5 ${
              sim.simulatedShortfall > 0 ? 'text-[#DC4444]' : 'text-[#16A36A]'
            }`}
          >
            {sim.simulatedShortfall > 0 ? formatINR(sim.simulatedShortfall) : '₹0'}
          </p>
          <p className="text-xs text-[#667085] mt-0.5 inline-flex items-center gap-1">
            {sim.shortfallRemoved ? (
              <span className="text-[#16A36A] font-semibold inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                Shortfall removed
              </span>
            ) : sim.baselineShortfall === 0 ? (
              'No baseline shortfall'
            ) : sim.shortfallDelta > 0 ? (
              `Reduced by ${formatINR(sim.shortfallDelta)}`
            ) : (
              `Current: ${formatINR(sim.baselineShortfall)}`
            )}
          </p>
        </div>

        <div>
          <p className="text-xs text-[#667085]">
            Cash before {sim.nextSalaryLabel ?? 'next payment'}
          </p>
          <p
            className={`text-xl font-mono font-bold tabular-nums mt-0.5 ${
              sim.salaryCoveredAfterSim ? 'text-[#16A36A]' : 'text-[#92400E]'
            }`}
          >
            {formatINR(sim.cashBeforeSalarySimulated)}
          </p>
          {sim.nextSalaryDate && (
            <p className="text-xs text-[#667085] tabular-nums mt-0.5">
              Need {formatINR(sim.nextSalaryAmount)} on {formatShortDate(sim.nextSalaryDate)} (
              {sim.salaryCoveredAfterSim ? 'Covered' : 'Short'})
            </p>
          )}
        </div>

        <div>
          <p className="text-xs text-[#667085]">Est. interest accrual avoided</p>
          <p className="text-xl font-mono font-bold text-[#142B52] tabular-nums mt-0.5">
            {formatINR(sim.estimatedInterestSaved)}
          </p>
          <p className="text-xs text-[#667085] mt-0.5 tabular-nums">
            {sim.collectionDateChanges.length}{' '}
            {sim.collectionDateChanges.length === 1 ? 'invoice' : 'invoices'} shifted earlier
          </p>
        </div>
      </div>

      {/* Shifted collection dates */}
      {sim.collectionDateChanges.length > 0 && (
        <div className="mt-5 pt-4 border-t border-[#E5EAF2]">
          <p className="text-xs font-semibold text-[#667085] mb-2">
            Expected collection date shifts
          </p>
          <ul className="space-y-1.5 text-sm text-[#172033]">
            {sim.collectionDateChanges.slice(0, 6).map((ch) => (
              <li
                key={ch.invoiceNo}
                className="flex flex-wrap items-center justify-between gap-2 tabular-nums"
              >
                <span>
                  <span className="font-mono text-xs text-[#142B52]">{ch.invoiceNo}</span> ·{' '}
                  {ch.buyerName} ({formatINR(ch.amount)})
                </span>
                <span className="text-xs text-[#667085]">
                  {formatHumanDate(ch.oldDate)} →{' '}
                  <span className="font-semibold text-[#16A36A]">
                    {formatHumanDate(ch.newDate)}
                  </span>{' '}
                  ({ch.daysSaved}d earlier)
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
