import { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Calculator,
  CheckCircle2,
  ExternalLink,
  FileText,
  Scale,
} from 'lucide-react';
import {
  addDays,
  calculateInterest,
  formatHumanDate,
  formatINR,
  RBI_BANK_RATE_REFERENCE,
} from '@/lib/engine';
import type { BusinessSettings, DashboardAnalysis } from '@/lib/engine/types';

interface PaymentRightsPageProps {
  analysis: DashboardAnalysis;
  settings: BusinessSettings;
  onNavigate: (path: string) => void;
}

export function PaymentRightsPage({
  analysis,
  settings,
  onNavigate,
}: PaymentRightsPageProps) {
  const [calcPrincipal, setCalcPrincipal] = useState(500_000);
  const [calcDaysLate, setCalcDaysLate] = useState(45);
  const [calcBankRate, setCalcBankRate] = useState(settings.bankRate);

  const calcResult = useMemo(
    () => calculateInterest(calcPrincipal, calcDaysLate, calcBankRate, true),
    [calcPrincipal, calcDaysLate, calcBankRate],
  );

  const activeInvoices = useMemo(
    () =>
      analysis.enrichedInvoices
        .filter((inv) => !inv.dueInfo.isPaid)
        .sort((a, b) => b.dueInfo.daysLate - a.dueInfo.daysLate),
    [analysis.enrichedInvoices],
  );

  const { eligibility, totals } = analysis;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-[28px] sm:text-[32px] font-bold tracking-tight text-[#172033]">
            MSME Payment Rights
          </h1>
          <p className="text-base text-[#667085] mt-1">
            Statutory delayed-payment reference, verified RBI Bank Rate, Section 15/16 interest
            breakdowns, and Section 43B(h) eligibility checks.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('/settings')}
          className="min-h-[42px] px-4 py-2 bg-white hover:bg-[#F7F9FC] text-[#142B52] border border-[#E5EAF2] text-sm font-semibold rounded-lg cursor-pointer"
        >
          Edit Udyam &amp; rate settings
        </button>
      </div>

      {/* Legal Disclaimer Notice */}
      <div className="bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] rounded-xl p-4 text-xs sm:text-sm leading-relaxed flex items-start gap-3">
        <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
        <p>
          <strong>Important notice:</strong> CredFlow is a financial operations tool — not a law
          firm and not a substitute for qualified legal or chartered accountant advice. Statutory
          figures are informational estimates based on your entered profile. Always verify Udyam
          registration validity, NIC activity codes, written agreements, and delivery/acceptance
          dates before making any formal claim.
        </p>
      </div>

      {/* Eligibility & Verified RBI Bank Rate Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="bg-white border border-[#E5EAF2] rounded-xl p-5 sm:p-6 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#172033] inline-flex items-center gap-2">
              <CheckCircle2
                className={`w-5 h-5 ${eligibility.interestRight ? 'text-[#16A36A]' : 'text-[#667085]'}`}
              />
              <span>Your Profile Eligibility</span>
            </h2>
            <span className="text-xs font-semibold capitalize px-2.5 py-0.5 rounded bg-[#F7F9FC] border border-[#E5EAF2] text-[#142B52]">
              {settings.enterpriseType} · {settings.businessActivity}
            </span>
          </div>
          <p className="text-sm text-[#172033] leading-relaxed">{eligibility.message}</p>
          <ul className="text-xs text-[#667085] space-y-1 list-disc pl-4">
            {eligibility.reasons.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
            {settings.enterpriseType === 'medium' && (
              <li className="text-[#92400E] font-medium">
                Caution: Under Section 2(n) of the MSMED Act, 2006, statutory &ldquo;supplier&rdquo;
                status strictly defines Micro and Small enterprises. Confirm invoice-level Section
                15/16 eligibility with legal counsel before issuing any statutory notice.
              </li>
            )}
          </ul>
        </section>

        <section className="bg-white border border-[#E5EAF2] rounded-xl p-5 sm:p-6 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#172033] inline-flex items-center gap-2">
              <Scale className="w-5 h-5 text-[#2563EB]" />
              <span>Applicable RBI Bank Rate</span>
            </h2>
            <span className="text-xs font-mono font-bold text-[#142B52] bg-[#EFF6FF] px-2.5 py-0.5 rounded">
              {settings.bankRate}% p.a. (3× = {(settings.bankRate * 3).toFixed(2)}%)
            </span>
          </div>
          <p className="text-sm text-[#667085] leading-relaxed">
            MSMED Act Section 16 prescribes compound interest with monthly rests at{' '}
            <strong className="text-[#172033]">three times the Bank Rate</strong> notified by the
            Reserve Bank of India.
          </p>
          <div className="text-xs bg-[#F7F9FC] border border-[#E5EAF2] rounded-lg p-3 space-y-1 text-[#172033]">
            <p>
              <strong>Verified Reference Rate:</strong> {RBI_BANK_RATE_REFERENCE.ratePercent}% p.a.
              (Effective {formatHumanDate(RBI_BANK_RATE_REFERENCE.effectiveDate)})
            </p>
            <p className="text-[#667085]">
              Source: {RBI_BANK_RATE_REFERENCE.sourceLabel} ·{' '}
              <a
                href={RBI_BANK_RATE_REFERENCE.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#2563EB] hover:underline inline-flex items-center gap-0.5"
              >
                rbi.org.in
                <ExternalLink className="w-3 h-3" />
              </a>
            </p>
            <p className="text-[#667085]">
              Buyer Tax Rate assumption (Sec. 43B(h) illustrative only):{' '}
              <strong className="font-mono">{settings.buyerTaxRate}%</strong> · Days until 31
              March: <strong className="font-mono">{totals.daysUntilMarch31}d</strong>
            </p>
          </div>
        </section>
      </div>

      {/* Key Indian Statutory Provisions Summary */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-[#E5EAF2] rounded-xl p-5 space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#2563EB]">
            MSMED Act, 2006
          </p>
          <h3 className="text-base font-bold text-[#172033]">Section 15 — Payment Deadline</h3>
          <p className="text-xs text-[#667085] leading-relaxed">
            Without a written agreement, payment is due within <strong>15 days</strong> from the
            day of acceptance / deemed acceptance. With a written agreement, the credit period
            cannot exceed <strong>45 days</strong>. Written objections must be raised within 15 days
            of delivery.
          </p>
        </div>

        <div className="bg-white border border-[#E5EAF2] rounded-xl p-5 space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#2563EB]">
            MSMED Act, 2006
          </p>
          <h3 className="text-base font-bold text-[#172033]">Section 16 — Compound Interest</h3>
          <p className="text-xs text-[#667085] leading-relaxed">
            If a buyer fails to pay by the Section 15 deadline, compound interest with monthly rests
            applies from the appointed day at <strong>3× RBI Bank Rate</strong> on the unpaid
            balance — overriding lower contractual terms.
          </p>
        </div>

        <div className="bg-white border border-[#E5EAF2] rounded-xl p-5 space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#2563EB]">
            Income-tax Act, 1961
          </p>
          <h3 className="text-base font-bold text-[#172033]">Section 43B(h) — Tax Deduction</h3>
          <p className="text-xs text-[#667085] leading-relaxed">
            Sums payable to Udyam-registered <strong>Micro &amp; Small</strong> enterprises beyond
            the Section 15 limit are deductible for the buyer only in the year of actual payment if
            unpaid past financial year-end (31 March). Does not apply to Medium or Trading entities.
          </p>
        </div>
      </section>

      {/* Interactive Section 16 Interest Calculator */}
      <section className="bg-white border border-[#E5EAF2] rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Calculator className="w-5 h-5 text-[#2563EB]" aria-hidden="true" />
          <h2 className="text-lg font-bold text-[#172033]">
            Statutory Section 16 Interest Estimator
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="pr-amt" className="block text-xs font-semibold text-[#172033] mb-1">
              Unpaid Principal (₹)
            </label>
            <input
              id="pr-amt"
              type="number"
              min="0"
              step="10000"
              value={calcPrincipal}
              onChange={(e) => setCalcPrincipal(Math.max(0, Number(e.target.value)))}
              className="w-full min-h-[42px] px-3 py-2 border border-[#E5EAF2] rounded-lg text-sm font-mono tabular-nums"
            />
          </div>
          <div>
            <label htmlFor="pr-days" className="block text-xs font-semibold text-[#172033] mb-1">
              Days Past Statutory Deadline
            </label>
            <input
              id="pr-days"
              type="number"
              min="0"
              max="3650"
              value={calcDaysLate}
              onChange={(e) => setCalcDaysLate(Math.max(0, Math.floor(Number(e.target.value))))}
              className="w-full min-h-[42px] px-3 py-2 border border-[#E5EAF2] rounded-lg text-sm font-mono tabular-nums"
            />
          </div>
          <div>
            <label htmlFor="pr-rate" className="block text-xs font-semibold text-[#172033] mb-1">
              RBI Bank Rate (% p.a.)
            </label>
            <input
              id="pr-rate"
              type="number"
              min="0.1"
              max="30"
              step="0.05"
              value={calcBankRate}
              onChange={(e) => setCalcBankRate(Math.max(0.1, Number(e.target.value)))}
              className="w-full min-h-[42px] px-3 py-2 border border-[#E5EAF2] rounded-lg text-sm font-mono tabular-nums"
            />
          </div>
        </div>

        <div className="bg-[#F7F9FC] border border-[#E5EAF2] rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1 text-xs text-[#667085]">
            <p>{calcResult.explanation}</p>
            <p className="font-mono">
              Formula: P × ((1 + (3 × r / 100) / 12)^(days / 30.4167) − 1)
            </p>
          </div>
          <div className="text-left sm:text-right shrink-0">
            <p className="text-[11px] uppercase font-semibold text-[#667085]">Est. Interest</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-[#142B52]">
              {formatINR(calcResult.interest, 2)}
            </p>
          </div>
        </div>
      </section>

      {/* Invoice-by-Invoice Contractual vs Statutory Due Date Breakdown */}
      <section className="bg-white border border-[#E5EAF2] rounded-xl p-5 sm:p-6 space-y-4">
        <div>
          <h2 className="text-lg font-bold text-[#172033]">
            Open Invoices — Contractual vs. Statutory Breakdown
          </h2>
          <p className="text-xs text-[#667085] mt-0.5">
            Shows where Section 15 caps credit days at 45 days (written) or 15 days (unwritten).
            Disputed invoices are flagged separately.
          </p>
        </div>

        {activeInvoices.length === 0 ? (
          <p className="text-sm text-[#667085] py-3">No unpaid invoices in your ledger.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E5EAF2] uppercase text-[#667085]">
                  <th className="py-2.5 pr-3">Invoice</th>
                  <th className="py-2.5 pr-3">Buyer</th>
                  <th className="py-2.5 pr-3">Contractual Due</th>
                  <th className="py-2.5 pr-3">Statutory Due (Sec 15)</th>
                  <th className="py-2.5 pr-3 text-right">Delay</th>
                  <th className="py-2.5 pr-3 text-right">Outstanding</th>
                  <th className="py-2.5 pr-3 text-right">Est. Sec 16 Int.</th>
                  <th className="py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5EAF2]">
                {activeInvoices.map((inv) => {
                  const baseDate = inv.acceptanceDate ?? inv.invoiceDate;
                  const contractualDue =
                    inv.agreedCreditDays !== null
                      ? addDays(baseDate, inv.agreedCreditDays)
                      : inv.dueInfo.dueDate;
                  return (
                    <tr key={inv.invoiceNo}>
                      <td className="py-2.5 pr-3 font-mono font-semibold text-[#172033]">
                        {inv.invoiceNo}
                        {inv.disputed && (
                          <span className="ml-1.5 text-[10px] font-sans font-semibold text-[#92400E] bg-[#FFFBEB] px-1.5 py-0.5 rounded">
                            Disputed
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 text-[#172033]">{inv.buyerName}</td>
                      <td className="py-2.5 pr-3 text-[#667085] font-mono">
                        {contractualDue}
                        {inv.agreedCreditDays ? ` (${inv.agreedCreditDays}d)` : ''}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-[#142B52] font-semibold">
                        {inv.dueInfo.dueDate} ({inv.dueInfo.effectiveCreditDays}d)
                        {inv.dueInfo.cappedByLaw && (
                          <span className="ml-1 text-[10px] font-sans text-[#2563EB]">capped</span>
                        )}
                      </td>
                      <td
                        className={`py-2.5 pr-3 text-right font-mono tabular-nums ${
                          inv.dueInfo.daysLate > 30
                            ? 'text-[#DC4444] font-bold'
                            : inv.dueInfo.daysLate > 0
                              ? 'text-[#92400E] font-semibold'
                              : 'text-[#667085]'
                        }`}
                      >
                        {inv.dueInfo.daysLate > 0 ? `${inv.dueInfo.daysLate}d` : 'On time'}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums font-semibold">
                        {formatINR(inv.dueInfo.outstanding)}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                        {inv.disputed ? 'Paused' : formatINR(inv.interestInfo.interest, 2)}
                      </td>
                      <td className="py-2.5 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() =>
                            onNavigate(`/case-pack/${encodeURIComponent(inv.buyerName)}`)
                          }
                          className="text-[#2563EB] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                        >
                          <FileText className="w-3 h-3" />
                          <span>Pack</span>
                        </button>
                        {inv.dueInfo.daysLate > 30 && !inv.disputed && (
                          <button
                            type="button"
                            onClick={() =>
                              onNavigate(`/legal-notice/${encodeURIComponent(inv.buyerName)}`)
                            }
                            className="text-[#DC4444] hover:underline font-semibold cursor-pointer"
                          >
                            Notice
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Dispute Resolution Channels */}
      <section className="bg-white border border-[#E5EAF2] rounded-xl p-5 sm:p-6 space-y-3">
        <div className="flex items-center gap-2">
          <BookOpen className="w-5 h-5 text-[#142B52]" aria-hidden="true" />
          <h2 className="text-base font-bold text-[#172033]">
            Official India MSME Dispute-Resolution Channels
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-[#667085]">
          <div className="p-3.5 rounded-lg bg-[#F7F9FC] border border-[#E5EAF2] space-y-1">
            <p className="font-bold text-[#172033]">1. Direct Demand &amp; Settlement</p>
            <p>
              Issue a polite structured demand notice with invoice copies, PO, delivery challan, and
              interest calculation. Give 15–30 days to cure while keeping goodwill intact.
            </p>
          </div>
          <div className="p-3.5 rounded-lg bg-[#F7F9FC] border border-[#E5EAF2] space-y-1">
            <p className="font-bold text-[#172033]">2. MSME Samadhaan Portal (MSEFC)</p>
            <p>
              Eligible Micro &amp; Small suppliers can file a reference to the Micro and Small
              Enterprises Facilitation Council (Section 18) for conciliation and arbitration.
              CredFlow never submits filings automatically.
            </p>
          </div>
          <div className="p-3.5 rounded-lg bg-[#F7F9FC] border border-[#E5EAF2] space-y-1">
            <p className="font-bold text-[#172033]">3. TReDS Invoice Financing</p>
            <p>
              For key corporate buyers where escalation could harm a high-value relationship,
              consider RBI-regulated TReDS platforms (RXIL, M1xchange, Invoicemart) for early
              working capital.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
