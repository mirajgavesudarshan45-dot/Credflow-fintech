import { useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Plus,
  Printer,
  Trash2,
} from 'lucide-react';
import { downloadCsvFile } from '@/lib/csvExport';
import { formatCompactINR, formatINR } from '@/lib/engine/dateUtils';
import type { DashboardAnalysis } from '@/lib/engine/types';
import type { EvidenceCategory, EvidenceDocumentEntry } from '@/lib/storage';

interface ReportsPageProps {
  analysis: DashboardAnalysis;
  evidence: EvidenceDocumentEntry[];
  onAddEvidence: (entry: Omit<EvidenceDocumentEntry, 'id' | 'createdAt'>) => void;
  onDeleteEvidence: (id: string) => void;
  onExportBackup: () => void;
  onNavigate: (path: string) => void;
  onNotify: (msg: string, tone?: 'success' | 'info') => void;
}

const EVIDENCE_LABELS: Record<EvidenceCategory, string> = {
  invoice: 'Tax Invoice',
  purchase_order: 'Purchase Order (PO)',
  delivery_challan: 'Delivery Challan / LR',
  acceptance_record: 'Acceptance / GRN Record',
  payment_proof: 'Payment Proof / UTR',
  communication: 'Buyer Communication',
  dispute_note: 'Dispute / Objection Note',
  other: 'Supporting Document',
};

export function ReportsPage({
  analysis,
  evidence,
  onAddEvidence,
  onDeleteEvidence,
  onExportBackup,
  onNavigate,
  onNotify,
}: ReportsPageProps) {
  const buyerNames = analysis.buyers.map((b) => b.buyerName);
  const [buyerName, setBuyerName] = useState(buyerNames[0] ?? '');
  const [invoiceNo, setInvoiceNo] = useState('');
  const [category, setCategory] = useState<EvidenceCategory>('purchase_order');
  const [title, setTitle] = useState('');
  const [referenceNo, setReferenceNo] = useState('');
  const [documentDate, setDocumentDate] = useState(analysis.today);
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const handleExportAgeingCsv = () => {
    downloadCsvFile(
      `credflow-ageing-${analysis.today}.csv`,
      ['Bucket', 'Invoice Count', 'Amount (INR)', 'Share (%)'],
      analysis.ageing.buckets.map((b) => [
        b.label,
        b.count,
        b.amount,
        Math.round(b.share * 100),
      ]),
    );
    onNotify('Exported Ageing Summary CSV.');
  };

  const handleExportBuyersCsv = () => {
    downloadCsvFile(
      `credflow-buyer-risk-${analysis.today}.csv`,
      [
        'Buyer',
        'Total Invoiced (INR)',
        'Total Paid (INR)',
        'Pending (INR)',
        'Overdue (INR)',
        'Max Days Late',
        'Risk Score (0-100)',
        'Risk Band',
        'Est. Interest (INR)',
        'Predicted Delay (Days)',
        'Confidence',
      ],
      analysis.buyers.map((b) => [
        b.buyerName,
        b.totalInvoiced,
        b.totalPaid,
        b.totalPending,
        b.totalOverdue,
        b.maxDaysLate,
        b.risk.score,
        b.risk.band,
        b.totalInterest,
        b.prediction.predictedDaysLate,
        b.prediction.confidence,
      ]),
    );
    onNotify('Exported Buyer Risk Report CSV.');
  };

  const handleExportEvidenceCsv = () => {
    downloadCsvFile(
      `credflow-evidence-index-${analysis.today}.csv`,
      ['Buyer', 'Invoice No', 'Category', 'Title', 'Reference No', 'Document Date', 'Notes'],
      evidence.map((e) => [
        e.buyerName,
        e.invoiceNo,
        EVIDENCE_LABELS[e.category],
        e.title,
        e.referenceNo,
        e.documentDate,
        e.notes,
      ]),
    );
    onNotify('Exported Evidence Document Index CSV.');
  };

  const handleSubmitEvidence = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const chosenBuyer = (buyerName || buyerNames[0] || '').trim();
    if (!chosenBuyer) {
      setFormError('Enter or select a buyer name.');
      return;
    }
    if (!title.trim()) {
      setFormError('Document title is required.');
      return;
    }
    onAddEvidence({
      buyerName: chosenBuyer,
      invoiceNo: invoiceNo.trim(),
      category,
      title: title.trim(),
      referenceNo: referenceNo.trim(),
      documentDate,
      notes: notes.trim(),
    });
    setTitle('');
    setReferenceNo('');
    setInvoiceNo('');
    setNotes('');
  };

  const { totals, ageing } = analysis;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-[28px] sm:text-[32px] font-bold tracking-tight text-[#172033]">
            Reports &amp; Evidence Index
          </h1>
          <p className="text-base text-[#667085] mt-1">
            Download receivables CSVs, JSON backups, printable executive summaries, and organize
            supporting documents for MSME resolution packs.
          </p>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="no-print min-h-[42px] px-4 py-2 bg-[#142B52] hover:bg-[#1C3A6D] text-white text-sm font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer"
        >
          <Printer className="w-4 h-4" />
          <span>Print / Save PDF</span>
        </button>
      </div>

      {/* Export Action Grid */}
      <section className="no-print grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={handleExportBuyersCsv}
          className="bg-white border border-[#E5EAF2] hover:border-[#2563EB] rounded-xl p-4 text-left space-y-2 transition-colors cursor-pointer"
        >
          <FileSpreadsheet className="w-5 h-5 text-[#2563EB]" />
          <p className="text-sm font-bold text-[#172033]">Buyer Risk Report</p>
          <p className="text-xs text-[#667085]">CSV with scores, delays &amp; interest</p>
        </button>

        <button
          type="button"
          onClick={handleExportAgeingCsv}
          className="bg-white border border-[#E5EAF2] hover:border-[#2563EB] rounded-xl p-4 text-left space-y-2 transition-colors cursor-pointer"
        >
          <FileText className="w-5 h-5 text-[#2563EB]" />
          <p className="text-sm font-bold text-[#172033]">Ageing Buckets</p>
          <p className="text-xs text-[#667085]">0–15, 16–45, 46–90, 90+ days CSV</p>
        </button>

        <button
          type="button"
          onClick={handleExportEvidenceCsv}
          disabled={evidence.length === 0}
          className="bg-white border border-[#E5EAF2] hover:border-[#2563EB] disabled:opacity-50 rounded-xl p-4 text-left space-y-2 transition-colors cursor-pointer"
        >
          <FolderOpen className="w-5 h-5 text-[#2563EB]" />
          <p className="text-sm font-bold text-[#172033]">Evidence Index</p>
          <p className="text-xs text-[#667085]">{evidence.length} indexed records (CSV)</p>
        </button>

        <button
          type="button"
          onClick={onExportBackup}
          className="bg-white border border-[#E5EAF2] hover:border-[#16A36A] rounded-xl p-4 text-left space-y-2 transition-colors cursor-pointer"
        >
          <Download className="w-5 h-5 text-[#16A36A]" />
          <p className="text-sm font-bold text-[#172033]">Full Account Backup</p>
          <p className="text-xs text-[#667085]">Complete JSON export of workspace</p>
        </button>
      </section>

      {/* Executive Summary Snapshot */}
      <section className="bg-white border border-[#E5EAF2] rounded-xl p-5 sm:p-6 space-y-4">
        <h2 className="text-lg font-bold text-[#172033]">
          Executive Receivables Summary (as of {analysis.today})
        </h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
          <div className="p-3.5 rounded-lg bg-[#F7F9FC] border border-[#E5EAF2]">
            <p className="text-xs text-[#667085]">Total Invoiced</p>
            <p className="font-mono font-bold text-lg text-[#142B52] tabular-nums mt-0.5">
              {formatCompactINR(totals.totalInvoiced)}
            </p>
          </div>
          <div className="p-3.5 rounded-lg bg-[#F7F9FC] border border-[#E5EAF2]">
            <p className="text-xs text-[#667085]">Total Collected</p>
            <p className="font-mono font-bold text-lg text-[#16A36A] tabular-nums mt-0.5">
              {formatCompactINR(totals.totalPaid)}
            </p>
          </div>
          <div className="p-3.5 rounded-lg bg-[#F7F9FC] border border-[#E5EAF2]">
            <p className="text-xs text-[#667085]">Outstanding Pending</p>
            <p className="font-mono font-bold text-lg text-[#142B52] tabular-nums mt-0.5">
              {formatCompactINR(totals.totalPending)}
            </p>
          </div>
          <div className="p-3.5 rounded-lg bg-[#F7F9FC] border border-[#E5EAF2]">
            <p className="text-xs text-[#667085]">Overdue (Non-Disputed)</p>
            <p className="font-mono font-bold text-lg text-[#DC4444] tabular-nums mt-0.5">
              {formatCompactINR(totals.totalOverdue)}
            </p>
          </div>
        </div>

        {/* Ageing Table */}
        <div className="overflow-x-auto pt-2">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E5EAF2] uppercase text-[#667085]">
                <th className="py-2 pr-4">Ageing Bucket</th>
                <th className="py-2 pr-4 text-right">Invoices</th>
                <th className="py-2 pr-4 text-right">Amount</th>
                <th className="py-2 text-right">Share</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5EAF2] font-mono tabular-nums">
              {ageing.buckets.map((b) => (
                <tr key={b.key}>
                  <td className="py-2 pr-4 font-sans font-semibold text-[#172033]">{b.label}</td>
                  <td className="py-2 pr-4 text-right text-[#667085]">{b.count}</td>
                  <td className="py-2 pr-4 text-right font-semibold text-[#142B52]">
                    {formatINR(b.amount)}
                  </td>
                  <td className="py-2 text-right text-[#667085]">{Math.round(b.share * 100)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* MSME Evidence Document Index Manager */}
      <section className="bg-white border border-[#E5EAF2] rounded-xl p-5 sm:p-6 space-y-5">
        <div>
          <h2 className="text-lg font-bold text-[#172033]">
            Supporting Evidence Document Index
          </h2>
          <p className="text-xs text-[#667085] mt-0.5">
            Catalog POs, delivery challans, GRN acceptance records, UTR proofs, and dispute notes.
            Indexed entries automatically appear inside each buyer&rsquo;s printable PDF Case Pack.
          </p>
        </div>

        <form
          onSubmit={handleSubmitEvidence}
          className="no-print bg-[#F7F9FC] border border-[#E5EAF2] rounded-xl p-4 space-y-3"
        >
          <p className="text-xs font-bold text-[#142B52] inline-flex items-center gap-1.5">
            <Plus className="w-3.5 h-3.5 text-[#2563EB]" />
            <span>Add evidence record</span>
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="ev-buyer" className="block text-[11px] font-medium text-[#667085] mb-1">
                Buyer
              </label>
              {buyerNames.length > 0 ? (
                <select
                  id="ev-buyer"
                  value={buyerName || buyerNames[0]}
                  onChange={(e) => setBuyerName(e.target.value)}
                  className="w-full min-h-[38px] px-2.5 py-1.5 bg-white border border-[#E5EAF2] rounded-lg text-xs"
                >
                  {buyerNames.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  id="ev-buyer"
                  type="text"
                  maxLength={100}
                  value={buyerName}
                  onChange={(e) => setBuyerName(e.target.value)}
                  placeholder="Buyer name"
                  className="w-full min-h-[38px] px-2.5 py-1.5 bg-white border border-[#E5EAF2] rounded-lg text-xs"
                />
              )}
            </div>

            <div>
              <label htmlFor="ev-cat" className="block text-[11px] font-medium text-[#667085] mb-1">
                Category
              </label>
              <select
                id="ev-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value as EvidenceCategory)}
                className="w-full min-h-[38px] px-2.5 py-1.5 bg-white border border-[#E5EAF2] rounded-lg text-xs"
              >
                {(Object.keys(EVIDENCE_LABELS) as EvidenceCategory[]).map((k) => (
                  <option key={k} value={k}>
                    {EVIDENCE_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="ev-date" className="block text-[11px] font-medium text-[#667085] mb-1">
                Document date
              </label>
              <input
                id="ev-date"
                type="date"
                required
                value={documentDate}
                onChange={(e) => setDocumentDate(e.target.value)}
                className="w-full min-h-[38px] px-2.5 py-1.5 bg-white border border-[#E5EAF2] rounded-lg text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="ev-title" className="block text-[11px] font-medium text-[#667085] mb-1">
                Document title *
              </label>
              <input
                id="ev-title"
                type="text"
                required
                maxLength={140}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Signed Delivery Challan #418"
                className="w-full min-h-[38px] px-2.5 py-1.5 bg-white border border-[#E5EAF2] rounded-lg text-xs"
              />
            </div>
            <div>
              <label htmlFor="ev-ref" className="block text-[11px] font-medium text-[#667085] mb-1">
                Reference / PO / UTR no.
              </label>
              <input
                id="ev-ref"
                type="text"
                maxLength={80}
                value={referenceNo}
                onChange={(e) => setReferenceNo(e.target.value)}
                placeholder="e.g. PO/2026/884"
                className="w-full min-h-[38px] px-2.5 py-1.5 bg-white border border-[#E5EAF2] rounded-lg text-xs"
              />
            </div>
            <div>
              <label htmlFor="ev-inv" className="block text-[11px] font-medium text-[#667085] mb-1">
                Related invoice no.
              </label>
              <input
                id="ev-inv"
                type="text"
                maxLength={60}
                value={invoiceNo}
                onChange={(e) => setInvoiceNo(e.target.value)}
                placeholder="e.g. CF-2026-201"
                className="w-full min-h-[38px] px-2.5 py-1.5 bg-white border border-[#E5EAF2] rounded-lg text-xs"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
            <div className="flex-1">
              <label htmlFor="ev-notes" className="block text-[11px] font-medium text-[#667085] mb-1">
                Storage location / note (optional)
              </label>
              <input
                id="ev-notes"
                type="text"
                maxLength={400}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Physical binder Shelf B / Tally attachment"
                className="w-full min-h-[38px] px-2.5 py-1.5 bg-white border border-[#E5EAF2] rounded-lg text-xs"
              />
            </div>
            <button
              type="submit"
              className="min-h-[38px] px-4 py-1.5 bg-[#142B52] hover:bg-[#1C3A6D] text-white text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
            >
              Add to index
            </button>
          </div>
          {formError && <p className="text-xs text-[#DC4444]">{formError}</p>}
        </form>

        {evidence.length === 0 ? (
          <p className="text-sm text-[#667085]">
            No supporting documents indexed yet. Add purchase orders, delivery acknowledgements, or
            acceptance records above to enrich your MSME evidence packs.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E5EAF2] uppercase text-[#667085]">
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">Buyer</th>
                  <th className="py-2 pr-3">Category</th>
                  <th className="py-2 pr-3">Title &amp; Ref</th>
                  <th className="py-2 pr-3">Invoice</th>
                  <th className="no-print py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5EAF2]">
                {evidence.map((ev) => (
                  <tr key={ev.id}>
                    <td className="py-2.5 pr-3 font-mono text-[#667085]">{ev.documentDate}</td>
                    <td className="py-2.5 pr-3 font-semibold text-[#172033]">{ev.buyerName}</td>
                    <td className="py-2.5 pr-3 text-[#667085]">{EVIDENCE_LABELS[ev.category]}</td>
                    <td className="py-2.5 pr-3 text-[#172033]">
                      <span className="font-medium">{ev.title}</span>
                      {ev.referenceNo && (
                        <span className="ml-1.5 font-mono text-[#667085]">({ev.referenceNo})</span>
                      )}
                      {ev.notes && <p className="text-[11px] text-[#667085]">{ev.notes}</p>}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[#667085]">{ev.invoiceNo || '—'}</td>
                    <td className="no-print py-2.5 text-right whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        onClick={() =>
                          onNavigate(`/case-pack/${encodeURIComponent(ev.buyerName)}`)
                        }
                        className="text-[#2563EB] hover:underline cursor-pointer"
                      >
                        Case pack
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteEvidence(ev.id)}
                        aria-label={`Delete ${ev.title}`}
                        className="text-[#667085] hover:text-[#DC4444] inline-flex align-middle cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
