import { useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  formatCompactINR,
  formatHumanDate,
  formatINR,
  formatShortDate,
} from '@/lib/engine/dateUtils';
import type { ForecastResult, ForecastScenarios } from '@/lib/engine/types';

interface CashFlowChartProps {
  forecast: ForecastResult;
  scenarios?: ForecastScenarios;
}

interface TooltipPayloadItem {
  payload: {
    date: string;
    openingBalance: number;
    collections: number;
    fixedPayments: number;
    closingBalance: number;
    bestBalance?: number;
    worstBalance?: number;
  };
}

function CustomTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: TooltipPayloadItem[];
}) {
  if (!active || !payload || payload.length === 0) return null;
  const d = payload[0].payload;
  return (
    <div className="bg-white border border-[#E5EAF2] rounded-lg px-3.5 py-2.5 shadow-sm text-sm text-[#172033] space-y-1">
      <p className="font-semibold text-[#142B52]">{formatHumanDate(d.date)}</p>
      <p className="flex justify-between gap-5 tabular-nums text-xs">
        <span className="text-[#667085]">Opening:</span>
        <span>{formatINR(d.openingBalance)}</span>
      </p>
      {d.collections > 0 && (
        <p className="flex justify-between gap-5 tabular-nums text-xs text-[#16A36A] font-medium">
          <span>Expected inflows:</span>
          <span>+{formatINR(d.collections)}</span>
        </p>
      )}
      {d.fixedPayments > 0 && (
        <p className="flex justify-between gap-5 tabular-nums text-xs text-[#DC4444] font-medium">
          <span>Fixed outflows:</span>
          <span>-{formatINR(d.fixedPayments)}</span>
        </p>
      )}
      <p
        className={`flex justify-between gap-5 pt-1.5 border-t border-[#E5EAF2] text-xs font-semibold tabular-nums ${
          d.closingBalance < 0 ? 'text-[#DC4444]' : 'text-[#142B52]'
        }`}
      >
        <span>Projected (expected):</span>
        <span>{formatINR(d.closingBalance)}</span>
      </p>
      {typeof d.bestBalance === 'number' && typeof d.worstBalance === 'number' && (
        <div className="pt-1 border-t border-[#E5EAF2] space-y-0.5 text-[11px] tabular-nums text-[#667085]">
          <p className="flex justify-between gap-5 text-[#16A36A]">
            <span>Best case:</span>
            <span>{formatINR(d.bestBalance)}</span>
          </p>
          <p className="flex justify-between gap-5 text-[#92400E]">
            <span>Worst case:</span>
            <span>{formatINR(d.worstBalance)}</span>
          </p>
        </div>
      )}
    </div>
  );
}

export default function CashFlowChart({ forecast, scenarios }: CashFlowChartProps) {
  const [showTable, setShowTable] = useState(false);
  const [showScenarios, setShowScenarios] = useState(Boolean(scenarios));

  const chartData = forecast.days.map((d, idx) => ({
    date: d.date,
    label: formatShortDate(d.date),
    openingBalance: d.openingBalance,
    collections: d.collections,
    fixedPayments: d.fixedPayments,
    closingBalance: d.closingBalance,
    ...(showScenarios && scenarios
      ? {
          bestBalance: scenarios.bestCase.days[idx]?.closingBalance,
          worstBalance: scenarios.worstCase.days[idx]?.closingBalance,
        }
      : {}),
  }));

  const eventDays = forecast.days.filter(
    (d, idx) =>
      idx === 0 ||
      idx === forecast.days.length - 1 ||
      d.collections > 0 ||
      d.fixedPayments > 0,
  );

  const formatYAxis = (value: number) => {
    if (value === 0) return '₹0';
    const abs = Math.abs(value);
    const sign = value < 0 ? '-' : '';
    if (abs >= 1_00_000) return `${sign}₹${(abs / 1_00_000).toFixed(1).replace(/\.0$/, '')}L`;
    if (abs >= 1_000) return `${sign}₹${Math.round(abs / 1_000)}k`;
    return `${sign}₹${abs}`;
  };

  return (
    <section
      aria-labelledby="forecast-heading"
      className="bg-white border border-[#E5EAF2] rounded-xl p-5 sm:p-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 id="forecast-heading" className="text-xl font-bold text-[#172033]">
            90-day cash-flow forecast (estimate)
          </h2>
          <p className="text-sm text-[#667085] mt-1 max-w-2xl leading-relaxed">
            Starts from{' '}
            <span className="font-semibold text-[#172033] tabular-nums">
              {formatINR(forecast.openingCash)}
            </span>
            , adds{' '}
            <span className="font-semibold text-[#16A36A] tabular-nums">
              {formatCompactINR(forecast.totalExpectedCollections)}
            </span>{' '}
            in predicted collections, and deducts{' '}
            <span className="font-semibold text-[#172033] tabular-nums">
              {formatCompactINR(forecast.totalFixedPayments)}
            </span>{' '}
            in fixed payments.
            {forecast.excludedDisputedAmount > 0
              ? ` Excludes ${formatCompactINR(forecast.excludedDisputedAmount)} disputed.`
              : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {scenarios && (
            <button
              type="button"
              onClick={() => setShowScenarios((prev) => !prev)}
              aria-pressed={showScenarios}
              className={`min-h-[44px] px-3.5 py-2 text-sm font-medium border rounded-lg whitespace-nowrap transition-colors cursor-pointer ${
                showScenarios
                  ? 'bg-[#EFF6FF] border-[#2563EB] text-[#142B52]'
                  : 'bg-white border-[#E5EAF2] text-[#667085] hover:bg-[#F7F9FC]'
              }`}
            >
              {showScenarios ? 'Hide best / worst case' : 'Compare best / worst case'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowTable((prev) => !prev)}
            className="min-h-[44px] px-3.5 py-2 text-sm font-medium text-[#142B52] hover:bg-[#F7F9FC] border border-[#E5EAF2] rounded-lg whitespace-nowrap transition-colors cursor-pointer"
          >
            {showTable ? 'Hide schedule table' : 'View schedule table'}
          </button>
        </div>
      </div>

      {/* Summary metrics + legend (Actual vs Estimated clearly labeled) */}
      <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-y border-[#E5EAF2] text-sm">
        <div>
          <p className="text-[#667085] text-sm">Opening cash (actual)</p>
          <p className="font-mono font-semibold text-[#172033] tabular-nums mt-0.5 text-base">
            {formatINR(forecast.openingCash)}
          </p>
        </div>
        <div>
          <p className="text-[#667085] text-sm">Expected inflows (est.)</p>
          <p className="font-mono font-semibold text-[#16A36A] tabular-nums mt-0.5 text-base">
            +{formatCompactINR(forecast.totalExpectedCollections)}
          </p>
        </div>
        <div>
          <p className="text-[#667085] text-sm">Fixed outflows (sched.)</p>
          <p className="font-mono font-semibold text-[#172033] tabular-nums mt-0.5 text-base">
            -{formatCompactINR(forecast.totalFixedPayments)}
          </p>
        </div>
        <div>
          <p className="text-[#667085] text-sm">Lowest balance (est.)</p>
          <p
            className={`font-mono font-semibold tabular-nums mt-0.5 text-base ${
              forecast.lowestBalance < 0 ? 'text-[#DC4444]' : 'text-[#16A36A]'
            }`}
          >
            {formatINR(forecast.lowestBalance)}{' '}
            <span className="font-sans text-xs font-normal text-[#667085]">
              ({formatShortDate(forecast.lowestBalanceDate)})
            </span>
          </p>
        </div>
      </div>

      {/* Best / Worst case scenario summary strip */}
      {showScenarios && scenarios && (
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="bg-[#ECFDF5] border border-[#A7F3D0] rounded-lg px-3.5 py-2.5">
            <p className="font-semibold text-[#065F46]">Best-case scenario</p>
            <p className="font-mono font-bold text-[#065F46] text-sm tabular-nums mt-0.5">
              Low: {formatINR(scenarios.bestCase.lowestBalance)}
            </p>
            <p className="text-[#065F46]/80 mt-0.5">{scenarios.bestCaseAssumption}</p>
          </div>
          <div className="bg-[#EFF6FF] border border-[#BFDBFE] rounded-lg px-3.5 py-2.5">
            <p className="font-semibold text-[#142B52]">Expected (EWMA baseline)</p>
            <p className="font-mono font-bold text-[#142B52] text-sm tabular-nums mt-0.5">
              Low: {formatINR(forecast.lowestBalance)}
            </p>
            <p className="text-[#667085] mt-0.5">
              Based on historical buyer payment delays &amp; damped trend.
            </p>
          </div>
          <div className="bg-[#FFFBEB] border border-[#FCD34D] rounded-lg px-3.5 py-2.5">
            <p className="font-semibold text-[#92400E]">Worst-case stress test</p>
            <p className="font-mono font-bold text-[#92400E] text-sm tabular-nums mt-0.5">
              Low: {formatINR(scenarios.worstCase.lowestBalance)}
            </p>
            <p className="text-[#92400E]/80 mt-0.5">{scenarios.worstCaseAssumption}</p>
          </div>
        </div>
      )}

      {/* Clean inline chart legend */}
      <div className="mt-4 flex flex-wrap items-center gap-5 text-xs text-[#667085]">
        <span className="inline-flex items-center gap-2">
          <span className="inline-block w-4 h-0.5 bg-[#2563EB]" aria-hidden="true" />
          <span>Expected daily balance (₹)</span>
        </span>
        {showScenarios && scenarios && (
          <>
            <span className="inline-flex items-center gap-2">
              <span
                className="inline-block w-4 border-t-2 border-dashed border-[#16A36A]"
                aria-hidden="true"
              />
              <span>Best case</span>
            </span>
            <span className="inline-flex items-center gap-2">
              <span
                className="inline-block w-4 border-t-2 border-dashed border-[#F59E0B]"
                aria-hidden="true"
              />
              <span>Worst case</span>
            </span>
          </>
        )}
        <span className="inline-flex items-center gap-2">
          <span
            className="inline-block w-4 border-t-2 border-dashed border-[#DC4444]"
            aria-hidden="true"
          />
          <span>₹0 shortfall threshold</span>
        </span>
      </div>

      {/* Recharts AreaChart */}
      <div
        className="mt-3 h-72 sm:h-80 w-full"
        role="img"
        aria-label={`90-day projected daily cash balance chart from ${formatHumanDate(forecast.startDate)} to ${formatHumanDate(forecast.endDate)}. Opening cash ${formatINR(forecast.openingCash)}, lowest balance ${formatINR(forecast.lowestBalance)} on ${formatHumanDate(forecast.lowestBalanceDate)}, ending balance ${formatINR(forecast.endingCash)}.`}
      >
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={chartData} margin={{ top: 10, right: 12, left: 4, bottom: 0 }}>
            <defs>
              <linearGradient id="credflowBalanceGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#2563EB" stopOpacity={0.14} />
                <stop offset="95%" stopColor="#2563EB" stopOpacity={0.01} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#E5EAF2" vertical={false} />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 12, fill: '#667085' }}
              tickLine={false}
              axisLine={{ stroke: '#E5EAF2' }}
              interval={13}
            />
            <YAxis
              tickFormatter={formatYAxis}
              tick={{ fontSize: 12, fill: '#667085' }}
              tickLine={false}
              axisLine={false}
              width={66}
            />
            <Tooltip content={<CustomTooltip />} />
            <ReferenceLine y={0} stroke="#DC4444" strokeDasharray="4 4" strokeWidth={1.5} />
            <Area
              type="monotone"
              dataKey="closingBalance"
              stroke="#2563EB"
              strokeWidth={2.25}
              fill="url(#credflowBalanceGrad)"
              isAnimationActive={false}
            />
            {showScenarios && scenarios && (
              <>
                <Line
                  type="monotone"
                  dataKey="bestBalance"
                  stroke="#16A36A"
                  strokeWidth={1.5}
                  strokeDasharray="4 4"
                  dot={false}
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="worstBalance"
                  stroke="#F59E0B"
                  strokeWidth={1.5}
                  strokeDasharray="4 4"
                  dot={false}
                  isAnimationActive={false}
                />
              </>
            )}
          </AreaChart>
        </ResponsiveContainer>
      </div>

      {/* Accessible data table */}
      <div className={showTable ? 'mt-6 overflow-x-auto border-t border-[#E5EAF2] pt-4' : 'sr-only'}>
        <table className="w-full text-sm text-left border-collapse">
          <caption className="text-left text-xs text-[#667085] mb-2">
            Projected cash-flow schedule showing opening balance, expected invoice collections,
            scheduled fixed payments, and closing daily balance.
          </caption>
          <thead>
            <tr className="border-b border-[#E5EAF2] text-[#667085]">
              <th scope="col" className="py-2.5 pr-4 font-semibold">Date</th>
              <th scope="col" className="py-2.5 px-3 font-semibold">Events</th>
              <th scope="col" className="py-2.5 px-3 font-semibold text-right">Opening</th>
              <th scope="col" className="py-2.5 px-3 font-semibold text-right">Collections</th>
              <th scope="col" className="py-2.5 px-3 font-semibold text-right">Fixed payments</th>
              <th scope="col" className="py-2.5 pl-3 font-semibold text-right">Closing balance</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E5EAF2]">
            {eventDays.map((d) => {
              const eventSummary = [
                ...d.collectionDetails.map((c) => `${c.buyerName} (${c.invoiceNo})`),
                ...d.paymentDetails.map((p) => p.label),
              ].join(', ');
              return (
                <tr key={d.date} className="hover:bg-[#F7F9FC]">
                  <td className="py-2.5 pr-4 whitespace-nowrap font-mono text-xs text-[#172033]">
                    {formatHumanDate(d.date)}
                  </td>
                  <td className="py-2.5 px-3 text-[#667085] max-w-xs truncate">
                    {eventSummary || 'Balance checkpoint'}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#172033]">
                    {formatINR(d.openingBalance)}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#16A36A]">
                    {d.collections > 0 ? `+${formatINR(d.collections)}` : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#DC4444]">
                    {d.fixedPayments > 0 ? `-${formatINR(d.fixedPayments)}` : '—'}
                  </td>
                  <td
                    className={`py-2.5 pl-3 text-right font-mono tabular-nums font-semibold ${
                      d.closingBalance < 0 ? 'text-[#DC4444]' : 'text-[#172033]'
                    }`}
                  >
                    {formatINR(d.closingBalance)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
