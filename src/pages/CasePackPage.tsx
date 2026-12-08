import { ArrowLeft, Printer, Scale } from 'lucide-react';
import { formatHumanDate, formatINR } from '@/lib/engine/dateUtils';
import { calculatePaidDelayDays } from '@/lib/engine/dueDate';
import type { BusinessSettings, DashboardAnalysis } from '@/lib/engine/types';
import type {
  EvidenceDocumentEntry,
  FollowUpEntry,
  ReminderLogEntry,
} from '@/lib/storage';
import { CredFlowLogo } from '../components/CredFlowLogo';

interface CasePackPageProps {
  buyerSlug: string;
  analysis: DashboardAnalysis;
  settings: BusinessSettings;
  reminders: ReminderLogEntry[];
  followUps?: FollowUpEntry[];
  evidence?: EvidenceDocumentEntry[];
  onNavigate: (path: string) => void;
}

export function CasePackPage({
  buyerSlug,
  analysis,
  settings,
  reminders,
  followUps = [],
  evidence = [],
  onNavigate,
}: CasePackPageProps) {
  let decodedName = buyerSlug;
  try {
    decodedName = decodeURIComponent(buyerSlug);
  } catch {
    decodedName = buyerSlug;
  }

  const buyer = analysis.buyers.find(
    (b) => b.buyerName.toLowerCase() === decodedName.toLowerCase(),
  );

  if (!buyer) {
    return (
      <div className="bg-white border border-[#E5EAF2] rounded-xl p-8 space-y-4 max-w-2xl">
        <h1 className="text-2xl font-bold text-[#172033]">Buyer not found</h1>
        <p className="text-sm text-[#667085]">
          No buyer named &ldquo;{decodedName}&rdquo; was found in your current browser ledger.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('/buyers')}
          className="min-h-[44px] px-4 py-2 bg-[#142B52] text-white text-sm font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back to Buyers</span>
        </button>
      </div>
    );
  }

  const activeUnpaid = buyer.unpaidInvoices.filter((i) => !i.disputed);
  const paidHistory = buyer.allInvoices
    .filter((i) => i.dueInfo.isPaid)
    .sort((a, b) => (a.invoiceDate > b.invoiceDate ? -1 : 1));
  const buyerReminders = reminders.filter(
    (r) => r.buyerName.toLowerCase() === buyer.buyerName.toLowerCase(),
  );
  const buyerFollowUps = followUps.filter(
    (f) => f.buyerName.toLowerCase() === buyer.buyerName.toLowerCase(),
  );
  const buyerEvidence = evidence.filter(
    (e) => e.buyerName.toLowerCase() === buyer.buyerName.toLowerCase(),
  );

  const totalPrincipal = activeUnpaid.reduce((s, i) => s + i.dueInfo.outstanding, 0);
  const totalClaimWithInterest = totalPrincipal + buyer.totalInterest;

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => onNavigate('/buyers')}
          className="min-h-[44px] px-3 py-2 text-sm font-medium text-[#142B52] hover:text-[#2563EB] inline-flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back to Buyers</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {buyer.maxDaysLate > 30 && (
            <button
              type="button"
              onClick={() =>
                onNavigate(`/legal-notice/${encodeURIComponent(buyer.buyerName)}`)
              }
              className="min-h-[44px] px-4 py-2 bg-white hover:bg-[#FEF2F2] text-[#DC4444] border border-[#FECACA] text-sm font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer"
            >
              <Scale className="w-4 h-4" aria-hidden="true" />
              <span>Send legal notice</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[44px] px-5 py-2 bg-[#142B52] hover:bg-[#1C3A6D] text-white text-sm font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer"
          >
            <Printer className="w-4 h-4" aria-hidden="true" />
            <span>Print / Save as PDF</span>
          </button>
        </div>
      </div>

      <article className="bg-white border border-[#E5EAF2] rounded-xl p-6 sm:p-10 space-y-7">
        {/* Document Header with Consistent CredFlow Branding */}
        <header className="border-b border-[#E5EAF2] pb-6 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5">
              <CredFlowLogo size={26} />
              <span className="text-sm font-bold text-[#142B52]">
                CredFlow · Get Paid On Time
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#172033] pt-2">
              Delayed Payment Case Pack
            </h1>
            <p className="text-base font-medium text-[#667085]">{buyer.buyerName}</p>
          </div>
          <div className="sm:text-right text-sm text-[#667085] tabular-nums space-y-0.5">
            <p className="font-semibold text-[#172033]">
              Date: {formatHumanDate(analysis.today, true)}
            </p>
            <p>Prepared for MSEFC Samadhaan / legal review</p>
            <p>
              Risk: {buyer.risk.band} ({buyer.risk.score}/100)
            </p>
          </div>
        </header>

        {/* Relationship concentration warning */}
        {buyer.concentrationWarning && (
          <div className="bg-[#FFFBEB] border border-[#FCD34D] rounded-lg p-4 text-sm text-[#92400E]">
            <p className="font-semibold">Relationship concentration note</p>
            <p className="mt-0.5">
              This buyer represents {Math.round(buyer.exposureShare * 100)}% of your pending
              receivables. Consider speaking personally or exploring TReDS invoice discounting
              before initiating formal proceedings.
            </p>
          </div>
        )}

        {/* Supplier & Buyer Details */}
        <section className="grid grid-cols-1 sm:grid-cols-2 gap-6 py-4 border-b border-[#E5EAF2] text-sm">
          <div className="space-y-1">
            <h2 className="text-xs font-semibold text-[#667085]">Supplier details</h2>
            <p className="text-base font-bold text-[#172033]">
              {settings.businessName || 'Not specified (set in Settings)'}
            </p>
            <p className="text-[#667085] capitalize">
              {settings.enterpriseType} · {settings.businessActivity}
            </p>
            <p className="text-[#667085]">
              Udyam registered: {settings.udyamRegistered ? 'Yes' : 'No'}
            </p>
          </div>
          <div className="space-y-1">
            <h2 className="text-xs font-semibold text-[#667085]">Buyer details</h2>
            <p className="text-base font-bold text-[#172033]">{buyer.buyerName}</p>
            <p className="text-[#667085] tabular-nums">
              Max overdue: {buyer.maxDaysLate} days · Exposure share:{' '}
              {Math.round(buyer.exposureShare * 100)}%
            </p>
            <p className="text-[#667085] tabular-nums">
              Recommended stage: {buyer.ladder.label}
            </p>
          </div>
        </section>

        {/* Summary KPI Strip */}
        <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 py-4 border-b border-[#E5EAF2]">
          <div>
            <dt className="text-xs text-[#667085]">Unpaid principal (undisputed)</dt>
            <dd className="text-xl font-mono font-bold text-[#172033] tabular-nums mt-0.5">
              {formatINR(totalPrincipal)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[#667085]">Estimated compound interest</dt>
            <dd className="text-xl font-mono font-bold text-[#142B52] tabular-nums mt-0.5">
              {formatINR(buyer.totalInterest, 2)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[#667085]">Combined principal + interest</dt>
            <dd className="text-xl font-mono font-bold text-[#DC4444] tabular-nums mt-0.5">
              {formatINR(totalClaimWithInterest, 2)}
            </dd>
          </div>
        </dl>

        {/* 1. Eligibility & Formula Explanation */}
        <section className="space-y-1.5">
          <h2 className="text-base font-bold text-[#172033]">
            1. Eligibility &amp; calculation basis
          </h2>
          <p className="text-sm text-[#172033] leading-relaxed">
            {analysis.eligibility.message}
          </p>
          <p className="text-xs text-[#667085] tabular-nums leading-relaxed">
            Due-date rule (MSMED Act Section 15): 15 days from acceptance date without written
            agreement, or agreed days capped at 45 days with written agreement. Interest rule
            (Section 16 estimate): 3 × RBI bank rate ({settings.bankRate}% ={' '}
            {(settings.bankRate * 3).toFixed(2)}% p.a., compounded monthly on unpaid principal).
            {analysis.eligibility.taxLever && buyer.taxAtRisk > 0
              ? ` Potential Section 43B(h) buyer tax-deduction impact: ${formatINR(buyer.taxAtRisk)} (informational only, not money owed to supplier).`
              : ''}
          </p>
        </section>

        {/* 2. Unpaid Invoice Table */}
        <section className="space-y-2">
          <h2 className="text-base font-bold text-[#172033]">
            2. Unpaid invoice schedule ({activeUnpaid.length})
          </h2>
          <div className="overflow-x-auto border border-[#E5EAF2] rounded-lg">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-[#F7F9FC] border-b border-[#E5EAF2] text-[#667085]">
                  <th scope="col" className="py-2.5 px-3 font-semibold">Invoice</th>
                  <th scope="col" className="py-2.5 px-3 font-semibold">Issued</th>
                  <th scope="col" className="py-2.5 px-3 font-semibold">Acceptance</th>
                  <th scope="col" className="py-2.5 px-3 font-semibold">Credit / Due</th>
                  <th scope="col" className="py-2.5 px-3 font-semibold text-right">Days late</th>
                  <th scope="col" className="py-2.5 px-3 font-semibold text-right">Paid</th>
                  <th scope="col" className="py-2.5 px-3 font-semibold text-right">Unpaid</th>
                  <th scope="col" className="py-2.5 px-3 font-semibold text-right">Est. interest</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5EAF2] tabular-nums">
                {activeUnpaid.map((inv) => (
                  <tr key={inv.invoiceNo}>
                    <td className="py-2.5 px-3 font-mono text-[#172033]">{inv.invoiceNo}</td>
                    <td className="py-2.5 px-3">{formatHumanDate(inv.invoiceDate)}</td>
                    <td className="py-2.5 px-3">
                      {formatHumanDate(inv.dueInfo.effectiveAcceptanceDate)}
                    </td>
                    <td className="py-2.5 px-3">
                      {formatHumanDate(inv.dueInfo.dueDate)} ({inv.dueInfo.effectiveCreditDays}d
                      {inv.dueInfo.cappedByLaw ? ', 45d cap' : ''})
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono">{inv.dueInfo.daysLate}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-[#667085]">
                      {formatINR(inv.amountPaid)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-semibold text-[#172033]">
                      {formatINR(inv.dueInfo.outstanding)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-[#142B52]">
                      {formatINR(inv.interestInfo.interest, 2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {buyer.disputedPending > 0 && (
            <p className="text-xs text-[#667085]">
              Note: {formatINR(buyer.disputedPending)} in disputed invoice(s) is excluded from
              this undisputed principal schedule.
            </p>
          )}
        </section>

        {/* 3. Payment History Timeline */}
        <section className="space-y-2">
          <h2 className="text-base font-bold text-[#172033]">
            3. Historical payment timeline ({paidHistory.length} settled invoices)
          </h2>
          {paidHistory.length === 0 ? (
            <p className="text-sm text-[#667085]">No historical settled invoices recorded.</p>
          ) : (
            <div className="overflow-x-auto border border-[#E5EAF2] rounded-lg">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="bg-[#F7F9FC] border-b border-[#E5EAF2] text-[#667085]">
                    <th scope="col" className="py-2 px-3 font-semibold">Invoice</th>
                    <th scope="col" className="py-2 px-3 font-semibold">Due date</th>
                    <th scope="col" className="py-2 px-3 font-semibold">Paid date</th>
                    <th scope="col" className="py-2 px-3 font-semibold text-right">Amount</th>
                    <th scope="col" className="py-2 px-3 font-semibold text-right">Delay</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5EAF2] tabular-nums">
                  {paidHistory.map((inv) => {
                    const delay = calculatePaidDelayDays(inv);
                    return (
                      <tr key={inv.invoiceNo}>
                        <td className="py-2 px-3 font-mono">{inv.invoiceNo}</td>
                        <td className="py-2 px-3">{formatHumanDate(inv.dueInfo.dueDate)}</td>
                        <td className="py-2 px-3">
                          {inv.paidDate ? formatHumanDate(inv.paidDate) : '—'}
                        </td>
                        <td className="py-2 px-3 text-right font-mono">
                          {formatINR(inv.amount)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono">
                          {delay !== null ? (delay === 0 ? 'On time' : `+${delay}d`) : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* 4. Reminder Draft History */}
        <section className="space-y-2">
          <h2 className="text-base font-bold text-[#172033]">
            4. Logged reminder drafts ({buyerReminders.length})
          </h2>
          {buyerReminders.length === 0 ? (
            <p className="text-sm text-[#667085]">
              No reminder drafts logged in CredFlow for this buyer yet. Attach copies of manual
              email or WhatsApp follow-ups separately.
            </p>
          ) : (
            <ul className="divide-y divide-[#E5EAF2] border border-[#E5EAF2] rounded-lg text-xs">
              {buyerReminders.map((log) => (
                <li key={log.id} className="p-3 space-y-1">
                  <p className="font-semibold text-[#172033]">
                    {log.createdAt.slice(0, 10)} · Stage {log.stage} ·{' '}
                    {log.channel.toUpperCase()} ({log.language.toUpperCase()}) ·{' '}
                    {log.action.replace('_', ' ')} (verify manual send)
                  </p>
                  <p className="text-[#667085]">{log.preview}...</p>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* 5. Logged Follow-Ups & Indexed Supporting Evidence */}
        <section className="space-y-3">
          <h2 className="text-base font-bold text-[#172033]">
            5. Follow-up outcomes ({buyerFollowUps.length}) &amp; indexed documents (
            {buyerEvidence.length})
          </h2>

          {buyerFollowUps.length > 0 && (
            <ul className="divide-y divide-[#E5EAF2] border border-[#E5EAF2] rounded-lg text-xs">
              {buyerFollowUps.map((fu) => (
                <li key={fu.id} className="p-3 space-y-0.5">
                  <p className="font-semibold text-[#172033]">
                    {fu.createdAt.slice(0, 10)} · {fu.status.toUpperCase()} · Response:{' '}
                    {fu.buyerResponded} · {fu.actionTaken}
                  </p>
                  {fu.notes && <p className="text-[#667085]">{fu.notes}</p>}
                </li>
              ))}
            </ul>
          )}

          {buyerEvidence.length > 0 ? (
            <div className="overflow-x-auto border border-[#E5EAF2] rounded-lg">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="bg-[#F7F9FC] border-b border-[#E5EAF2] text-[#667085] uppercase">
                    <th className="py-2 px-3">Date</th>
                    <th className="py-2 px-3">Category</th>
                    <th className="py-2 px-3">Document Title</th>
                    <th className="py-2 px-3">Ref / Invoice</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5EAF2]">
                  {buyerEvidence.map((doc) => (
                    <tr key={doc.id}>
                      <td className="py-2 px-3 font-mono text-[#667085]">{doc.documentDate}</td>
                      <td className="py-2 px-3 capitalize text-[#172033]">
                        {doc.category.replace('_', ' ')}
                      </td>
                      <td className="py-2 px-3 font-medium text-[#172033]">{doc.title}</td>
                      <td className="py-2 px-3 font-mono text-[#667085]">
                        {[doc.referenceNo, doc.invoiceNo].filter(Boolean).join(' · ') || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-xs text-[#667085]">
              No supporting documents indexed yet. Add POs, delivery challans, or GRN records in{' '}
              <button
                type="button"
                onClick={() => onNavigate('/reports')}
                className="no-print text-[#2563EB] hover:underline font-medium cursor-pointer"
              >
                Reports &amp; Evidence Index
              </button>
              .
            </p>
          )}
        </section>

        {/* 6. Supporting Documents Checklist */}
        <section className="space-y-2">
          <h2 className="text-base font-bold text-[#172033]">
            6. Supporting documents checklist
          </h2>
          <ul className="space-y-1.5 text-sm text-[#172033] list-disc pl-5">
            <li>Active Udyam Registration Certificate covering the relevant invoice dates.</li>
            <li>Work order, purchase order, or written credit agreement (if applicable).</li>
            <li>GST tax invoices matching the invoice numbers listed above.</li>
            <li>Proof of delivery / signed delivery challan / e-Way bill / acceptance record.</li>
            <li>Customer ledger account extract showing all part-payments received.</li>
            <li>Copies of prior email or WhatsApp payment reminders sent to the buyer.</li>
          </ul>
        </section>

        <footer className="pt-5 border-t border-[#E5EAF2] text-xs text-[#667085] leading-relaxed">
          <strong className="text-[#172033]">Important legal disclaimer:</strong> This summary
          pack is generated by CredFlow from user-supplied invoice records for preparation and
          reference only. It does not constitute legal advice or a formal statutory notice.
          Verify interest figures, RBI bank rates, Udyam applicability, and limitation periods
          with a qualified Chartered Accountant or advocate before filing with the Micro and
          Small Enterprises Facilitation Council (MSEFC / MSME Samadhaan).
        </footer>
      </article>
    </div>
  );
}
