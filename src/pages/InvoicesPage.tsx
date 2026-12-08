import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  FileDown,
  FileSpreadsheet,
  IndianRupee,
  Pencil,
  Plus,
  Search,
  Send,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  type CsvImportResult,
  parseAndValidateCsv,
  validateCsvFileMeta,
} from '@/lib/csv';
import { formatHumanDate, formatINR } from '@/lib/engine/dateUtils';
import type {
  DashboardAnalysis,
  EnrichedInvoice,
  Invoice,
  LadderResult,
  PaymentRecord,
} from '@/lib/engine/types';
import { generateSampleCsv } from '@/lib/sampleData';
import type { DraftFacts } from '@/lib/templates';
import { InvoiceFormModal, RecordPaymentModal } from '../components/InvoiceFormModal';

interface InvoicesPageProps {
  analysis: DashboardAnalysis;
  onImportInvoices: (newInvoices: Invoice[], mode: 'append' | 'replace') => void;
  onUpsertInvoice: (candidate: Invoice, editingOriginalNo: string | null) => string | null;
  onRecordPayment: (
    invoiceNo: string,
    amount: number,
    date: string,
    mode: PaymentRecord['mode'],
    note: string,
  ) => string | null;
  onDeleteInvoice: (invoiceNo: string) => void;
  onLoadSampleData: () => void;
  onOpenReminder: (facts: DraftFacts, ladder: LadderResult) => void;
  onNotify: (text: string, tone?: 'success' | 'info') => void;
}

type StatusFilter = 'all' | 'overdue' | 'upcoming' | 'partial' | 'disputed' | 'paid';
type SortOption = 'due_asc' | 'due_desc' | 'amount_desc' | 'amount_asc';

function escapeCsvFormulaSafe(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (safe.includes(',') || safe.includes('"') || safe.includes('\n')) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function StatusDisplay({ inv }: { inv: EnrichedInvoice }) {
  switch (inv.status) {
    case 'overdue':
    case 'partial_overdue':
      return (
        <span className="inline-flex items-center gap-1.5 text-[#DC4444] font-semibold">
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{inv.statusLabel}</span>
        </span>
      );
    case 'due_soon':
      return (
        <span className="inline-flex items-center gap-1.5 text-[#92400E] font-semibold">
          <Clock className="w-4 h-4 shrink-0 text-[#F59E0B]" aria-hidden="true" />
          <span>{inv.statusLabel}</span>
        </span>
      );
    case 'disputed':
      return (
        <span className="inline-flex items-center gap-1.5 text-[#92400E] font-medium">
          <AlertTriangle className="w-4 h-4 shrink-0 text-[#F59E0B]" aria-hidden="true" />
          <span>Disputed</span>
        </span>
      );
    case 'paid':
      return (
        <span className="inline-flex items-center gap-1.5 text-[#16A36A] font-medium">
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Paid</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-[#667085] font-medium">
          <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{inv.statusLabel}</span>
        </span>
      );
  }
}

export function InvoicesPage({
  analysis,
  onImportInvoices,
  onUpsertInvoice,
  onRecordPayment,
  onDeleteInvoice,
  onLoadSampleData,
  onOpenReminder,
  onNotify,
}: InvoicesPageProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [search, setSearch] = useState('');
  const [buyerFilter, setBuyerFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('due_asc');
  const [importMode, setImportMode] = useState<'append' | 'replace'>('append');
  const [expandedInv, setExpandedInv] = useState<string | null>(null);
  const [importResult, setImportResult] = useState<CsvImportResult | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [showDropZone, setShowDropZone] = useState(analysis.enrichedInvoices.length === 0);
  const [formModal, setFormModal] = useState<{ open: boolean; invoice: Invoice | null }>({
    open: false,
    invoice: null,
  });
  const [paymentTarget, setPaymentTarget] = useState<EnrichedInvoice | null>(null);
  const [confirmDeleteNo, setConfirmDeleteNo] = useState<string | null>(null);

  const buyerNames = useMemo(() => {
    return Array.from(new Set(analysis.enrichedInvoices.map((i) => i.buyerName))).sort();
  }, [analysis.enrichedInvoices]);

  const buyerMap = useMemo(() => {
    return new Map(analysis.buyers.map((b) => [b.buyerName, b]));
  }, [analysis.buyers]);

  const filteredInvoices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return analysis.enrichedInvoices
      .filter((inv) => {
        if (buyerFilter !== 'all' && inv.buyerName !== buyerFilter) return false;
        if (statusFilter === 'overdue' && !(inv.dueInfo.isOverdue && !inv.disputed)) {
          return false;
        }
        if (
          statusFilter === 'upcoming' &&
          (inv.dueInfo.isPaid || inv.dueInfo.isOverdue || inv.disputed)
        ) {
          return false;
        }
        if (
          statusFilter === 'partial' &&
          !(inv.amountPaid > 0 && inv.dueInfo.outstanding > 0)
        ) {
          return false;
        }
        if (statusFilter === 'disputed' && !inv.disputed) return false;
        if (statusFilter === 'paid' && !inv.dueInfo.isPaid) return false;

        if (q) {
          const hay = `${inv.invoiceNo} ${inv.buyerName}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'due_asc') return a.dueInfo.dueDate < b.dueInfo.dueDate ? -1 : 1;
        if (sortBy === 'due_desc') return a.dueInfo.dueDate > b.dueInfo.dueDate ? -1 : 1;
        if (sortBy === 'amount_desc') return b.dueInfo.outstanding - a.dueInfo.outstanding;
        return a.dueInfo.outstanding - b.dueInfo.outstanding;
      });
  }, [analysis.enrichedInvoices, search, buyerFilter, statusFilter, sortBy]);

  const processFile = async (file: File) => {
    setFileError(null);
    setImportResult(null);

    const metaError = validateCsvFileMeta(file);
    if (metaError) {
      setFileError(metaError);
      return;
    }

    setIsProcessing(true);
    try {
      const text = await file.text();
      const existingNos =
        importMode === 'append'
          ? new Set(analysis.enrichedInvoices.map((i) => i.invoiceNo.toLowerCase()))
          : new Set<string>();

      const result = parseAndValidateCsv(text, analysis.today, existingNos);
      setImportResult(result);

      if (!result.fatalError && result.validInvoices.length > 0) {
        onImportInvoices(result.validInvoices, importMode);
        onNotify(
          `Imported ${result.validInvoices.length} invoice${result.validInvoices.length === 1 ? '' : 's'} into your browser ledger.`,
        );
      }
    } catch {
      setFileError('Could not read the selected file. Please verify it is a valid UTF-8 CSV.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processFile(file);
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    await processFile(file);
  };

  const handleDownloadSample = () => {
    const csv = generateSampleCsv(analysis.today);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'credflow-sample-invoices.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onNotify('Downloaded sample invoice CSV.', 'info');
  };

  const handleExportReport = () => {
    if (analysis.enrichedInvoices.length === 0) return;
    const headers = [
      'invoice_no',
      'buyer_name',
      'invoice_date',
      'acceptance_date',
      'statutory_due_date',
      'capped_by_law',
      'invoice_amount_inr',
      'amount_paid_inr',
      'outstanding_inr',
      'days_overdue',
      'estimated_interest_inr',
      'buyer_tax_at_risk_inr',
      'disputed',
      'status',
    ];
    const lines = [headers.join(',')];
    for (const inv of filteredInvoices) {
      const row = [
        inv.invoiceNo,
        inv.buyerName,
        inv.invoiceDate,
        inv.dueInfo.effectiveAcceptanceDate,
        inv.dueInfo.dueDate,
        inv.dueInfo.cappedByLaw ? 'yes' : 'no',
        inv.amount.toFixed(2),
        inv.amountPaid.toFixed(2),
        inv.dueInfo.outstanding.toFixed(2),
        String(inv.dueInfo.daysLate),
        inv.interestInfo.interest.toFixed(2),
        inv.taxAtRisk.toFixed(2),
        inv.disputed ? 'yes' : 'no',
        inv.statusLabel,
      ].map(escapeCsvFormulaSafe);
      lines.push(row.join(','));
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `credflow-report-${analysis.today}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onNotify(`Exported ${filteredInvoices.length} invoices to CSV report.`);
  };

  const triggerRemindInvoice = (inv: EnrichedInvoice) => {
    const buyer = buyerMap.get(inv.buyerName);
    if (!buyer) return;
    onOpenReminder(
      {
        buyerName: inv.buyerName,
        invoiceNos: [inv.invoiceNo],
        outstanding: inv.dueInfo.outstanding,
        daysLate: inv.dueInfo.daysLate,
        dueDate: inv.dueInfo.dueDate,
        interest: inv.interestInfo.interest,
        taxAtRisk: inv.taxAtRisk,
        interestRight: analysis.eligibility.interestRight,
        taxLever: analysis.eligibility.taxLever,
      },
      buyer.ladder,
    );
  };

  return (
    <div className="space-y-6">
      {/* Header & Top Actions */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] sm:text-[32px] font-bold tracking-tight text-[#172033]">
            Invoices
          </h1>
          <p className="text-base text-[#667085] mt-1">
            Import CSV ledgers from Tally or Excel. All data stays privately in your browser.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={handleFileChange}
            className="sr-only"
            aria-label="Upload invoice CSV file"
          />
          <button
            type="button"
            onClick={() => setFormModal({ open: true, invoice: null })}
            className="min-h-[44px] px-4 py-2 bg-[#142B52] hover:bg-[#1C3A6D] text-white text-sm font-semibold rounded-lg inline-flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Add invoice</span>
          </button>

          <button
            type="button"
            onClick={() => setShowDropZone((prev) => !prev)}
            className="min-h-[44px] px-4 py-2 bg-white hover:bg-[#F7F9FC] text-[#142B52] border border-[#E5EAF2] text-sm font-semibold rounded-lg inline-flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer"
          >
            <Upload className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
            <span>Upload CSV</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadSample}
            className="min-h-[44px] px-4 py-2 bg-white hover:bg-[#F7F9FC] text-[#172033] border border-[#E5EAF2] text-sm font-medium rounded-lg inline-flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4 text-[#667085]" aria-hidden="true" />
            <span>Sample CSV</span>
          </button>

          {analysis.enrichedInvoices.length > 0 && (
            <button
              type="button"
              onClick={handleExportReport}
              className="min-h-[44px] px-4 py-2 bg-white hover:bg-[#F7F9FC] text-[#142B52] border border-[#E5EAF2] text-sm font-medium rounded-lg inline-flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer"
            >
              <FileDown className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
              <span>Export report</span>
            </button>
          )}
        </div>
      </div>

      {/* Top Accounting Summary Strip */}
      <section
        aria-label="Invoice totals"
        className="grid grid-cols-2 lg:grid-cols-4 gap-4"
      >
        <div className="bg-white border border-[#E5EAF2] rounded-xl p-4 sm:p-5">
          <p className="text-sm text-[#667085]">Total invoiced</p>
          <p className="text-2xl font-mono font-bold text-[#172033] tabular-nums mt-1">
            {formatINR(analysis.totals.totalInvoiced)}
          </p>
          <p className="text-xs text-[#667085] mt-0.5 tabular-nums">
            {analysis.enrichedInvoices.length} total · {analysis.totals.unpaidInvoiceCount} open
          </p>
        </div>

        <div className="bg-white border border-[#E5EAF2] rounded-xl p-4 sm:p-5">
          <p className="text-sm text-[#667085]">Total collected</p>
          <p className="text-2xl font-mono font-bold text-[#16A36A] tabular-nums mt-1">
            {formatINR(analysis.totals.totalPaid)}
          </p>
          <p className="text-xs text-[#667085] mt-0.5 tabular-nums">
            {analysis.enrichedInvoices.length - analysis.totals.unpaidInvoiceCount} fully paid
          </p>
        </div>

        <div className="bg-white border border-[#E5EAF2] rounded-xl p-4 sm:p-5">
          <p className="text-sm text-[#667085]">Pending amount</p>
          <p className="text-2xl font-mono font-bold text-[#172033] tabular-nums mt-1">
            {formatINR(analysis.totals.totalPending)}
          </p>
          <p className="text-xs text-[#667085] mt-0.5 tabular-nums">
            Includes {formatINR(analysis.totals.totalDisputed)} disputed
          </p>
        </div>

        <div className="bg-white border border-[#E5EAF2] rounded-xl p-4 sm:p-5">
          <p className="text-sm text-[#667085]">Overdue amount</p>
          <p
            className={`text-2xl font-mono font-bold tabular-nums mt-1 ${
              analysis.totals.totalOverdue > 0 ? 'text-[#DC4444]' : 'text-[#16A36A]'
            }`}
          >
            {formatINR(analysis.totals.totalOverdue)}
          </p>
          <p className="text-xs text-[#667085] mt-0.5 tabular-nums">
            {analysis.totals.overdueInvoiceCount} overdue · Est. int.{' '}
            {formatINR(analysis.totals.totalClaimableInterest, 2)}
          </p>
        </div>
      </section>

      {/* Drag & Drop CSV Upload Panel */}
      {showDropZone && (
        <section
          aria-label="CSV file upload"
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`bg-white border-2 border-dashed rounded-xl p-6 sm:p-8 text-center transition-colors ${
            isDragging
              ? 'border-[#2563EB] bg-[#EFF6FF]'
              : 'border-[#CBD5E1] hover:border-[#2563EB]/60'
          }`}
        >
          <FileSpreadsheet
            className="w-9 h-9 text-[#2563EB] mx-auto mb-3"
            aria-hidden="true"
          />
          <p className="text-base font-semibold text-[#172033]">
            {isProcessing
              ? 'Validating your CSV rows...'
              : 'Drag and drop your Tally or Excel CSV here'}
          </p>
          <p className="text-sm text-[#667085] mt-1 max-w-xl mx-auto">
            CSV files only · Max 2 MB · Up to 5,000 rows. Valid rows import even when other
            rows contain validation errors.
          </p>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-4 text-sm text-[#667085]">
            <span className="font-medium text-[#172033]">Import mode:</span>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="importMode"
                checked={importMode === 'append'}
                onChange={() => setImportMode('append')}
                className="accent-[#2563EB]"
              />
              <span>Add to existing</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="importMode"
                checked={importMode === 'replace'}
                onChange={() => setImportMode('replace')}
                className="accent-[#2563EB]"
              />
              <span>Replace ledger</span>
            </label>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[44px] px-5 py-2 bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 text-white text-sm font-semibold rounded-lg cursor-pointer"
            >
              Browse CSV file
            </button>
            <button
              type="button"
              onClick={onLoadSampleData}
              className="min-h-[44px] px-4 py-2 bg-white hover:bg-[#F7F9FC] text-[#142B52] border border-[#E5EAF2] text-sm font-medium rounded-lg cursor-pointer"
            >
              Load sample data
            </button>
          </div>

          {isProcessing && (
            <div className="mt-4 max-w-xs mx-auto h-1.5 bg-[#E5EAF2] rounded-full overflow-hidden">
              <div className="h-full w-2/3 bg-[#2563EB] rounded-full animate-pulse" />
            </div>
          )}
        </section>
      )}

      {/* File-level error */}
      {fileError && (
        <div
          role="alert"
          className="bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-4 text-sm text-[#991B1B]"
        >
          {fileError}
        </div>
      )}

      {/* CSV Import Summary & Row Errors */}
      {importResult && (
        <section
          aria-live="polite"
          className={`rounded-xl border p-4 sm:p-5 space-y-3 ${
            importResult.fatalError
              ? 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
              : importResult.errors.length > 0
                ? 'bg-[#FFFBEB] border-[#FCD34D] text-[#92400E]'
                : 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]'
          }`}
        >
          {importResult.fatalError ? (
            <p className="text-sm font-medium">{importResult.fatalError}</p>
          ) : (
            <p className="text-sm font-semibold tabular-nums">
              Imported {importResult.validInvoices.length} valid{' '}
              {importResult.validInvoices.length === 1 ? 'invoice' : 'invoices'} out of{' '}
              {importResult.totalRows} CSV rows.
              {importResult.errors.length > 0
                ? ` Found ${importResult.errors.length} validation issue(s) to fix below.`
                : ''}
            </p>
          )}

          {importResult.errors.length > 0 && (
            <div className="overflow-x-auto bg-white border border-[#FCD34D] rounded-lg">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E5EAF2] text-[#667085]">
                    <th scope="col" className="py-2 px-3 font-semibold">Row</th>
                    <th scope="col" className="py-2 px-3 font-semibold">Invoice</th>
                    <th scope="col" className="py-2 px-3 font-semibold">Field</th>
                    <th scope="col" className="py-2 px-3 font-semibold">Problem</th>
                    <th scope="col" className="py-2 px-3 font-semibold">How to fix</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5EAF2] text-[#172033]">
                  {importResult.errors.slice(0, 50).map((err, idx) => (
                    <tr key={`${err.rowNumber}-${err.field}-${idx}`}>
                      <td className="py-2 px-3 font-mono tabular-nums">{err.rowNumber}</td>
                      <td className="py-2 px-3 font-mono">{err.invoiceNo ?? '—'}</td>
                      <td className="py-2 px-3 font-mono">{err.field}</td>
                      <td className="py-2 px-3 text-[#DC4444]">{err.message}</td>
                      <td className="py-2 px-3 text-[#667085]">{err.fixHint}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {importResult.errors.length > 50 && (
                <p className="px-3 py-2 text-xs text-[#667085]">
                  Showing first 50 of {importResult.errors.length} issues.
                </p>
              )}
            </div>
          )}
        </section>
      )}

      {/* Eligibility info if disabled */}
      {!analysis.eligibility.interestRight && analysis.enrichedInvoices.length > 0 && (
        <div className="bg-[#EFF6FF] border border-[#BFDBFE] rounded-xl px-4 py-3 text-sm text-[#142B52]">
          {analysis.eligibility.message}
        </div>
      )}

      {/* Search, Filter & Sort Controls */}
      {analysis.enrichedInvoices.length > 0 && (
        <section
          aria-label="Filter invoices"
          className="bg-white border border-[#E5EAF2] rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
        >
          <div className="relative">
            <Search
              className="w-4 h-4 text-[#667085] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="inv-search" className="sr-only">
              Search invoices
            </label>
            <input
              id="inv-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search invoice or buyer..."
              className="w-full min-h-[44px] pl-9 pr-3 py-2 border border-[#E5EAF2] rounded-lg text-sm text-[#172033]"
            />
          </div>

          <div>
            <label htmlFor="inv-buyer-filter" className="sr-only">
              Filter by buyer
            </label>
            <select
              id="inv-buyer-filter"
              value={buyerFilter}
              onChange={(e) => setBuyerFilter(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#E5EAF2] rounded-lg text-sm text-[#172033]"
            >
              <option value="all">All buyers ({buyerNames.length})</option>
              {buyerNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="inv-status-filter" className="sr-only">
              Filter by payment status
            </label>
            <select
              id="inv-status-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
              className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#E5EAF2] rounded-lg text-sm text-[#172033]"
            >
              <option value="all">All statuses</option>
              <option value="overdue">Overdue</option>
              <option value="upcoming">Upcoming / Due soon</option>
              <option value="partial">Partially paid</option>
              <option value="disputed">Disputed</option>
              <option value="paid">Paid</option>
            </select>
          </div>

          <div>
            <label htmlFor="inv-sort" className="sr-only">
              Sort invoices
            </label>
            <select
              id="inv-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#E5EAF2] rounded-lg text-sm text-[#172033]"
            >
              <option value="due_asc">Due date: earliest first</option>
              <option value="due_desc">Due date: latest first</option>
              <option value="amount_desc">Outstanding: highest first</option>
              <option value="amount_asc">Outstanding: lowest first</option>
            </select>
          </div>
        </section>
      )}

      {/* Invoice Ledger */}
      {analysis.enrichedInvoices.length === 0 ? (
        <div className="bg-white border border-[#E5EAF2] rounded-xl p-8 text-center space-y-2">
          <p className="text-base font-semibold text-[#172033]">No invoices in your ledger yet</p>
          <p className="text-sm text-[#667085] max-w-lg mx-auto">
            Expected CSV columns:{' '}
            <span className="font-mono text-xs">
              invoice_no, buyer_name, invoice_date, acceptance_date, amount, amount_paid,
              agreed_credit_days, has_written_agreement, disputed, paid_date
            </span>
          </p>
        </div>
      ) : filteredInvoices.length === 0 ? (
        <div className="bg-white border border-[#E5EAF2] rounded-xl p-10 text-center space-y-3">
          <p className="text-base font-semibold text-[#172033]">
            No invoices match your filters
          </p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setBuyerFilter('all');
              setStatusFilter('all');
            }}
            className="min-h-[44px] px-4 py-2 text-sm font-medium text-[#2563EB] hover:underline cursor-pointer"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className="bg-white border border-[#E5EAF2] rounded-xl overflow-hidden">
          <div className="px-4 sm:px-5 py-3 border-b border-[#E5EAF2] flex items-center justify-between text-xs text-[#667085] tabular-nums">
            <span>
              Showing {filteredInvoices.length} of {analysis.enrichedInvoices.length} invoices
            </span>
            <span>Click Why? to inspect due-date &amp; interest math</span>
          </div>

          {/* Desktop 9-Column Data Table */}
          <div className="hidden lg:block overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E5EAF2] text-[#667085] bg-[#F7F9FC]">
                  <th scope="col" className="py-3 px-4 font-semibold">Invoice no.</th>
                  <th scope="col" className="py-3 px-4 font-semibold">Buyer</th>
                  <th scope="col" className="py-3 px-4 font-semibold text-right">Invoice amt</th>
                  <th scope="col" className="py-3 px-4 font-semibold text-right">Outstanding</th>
                  <th scope="col" className="py-3 px-4 font-semibold">Due date</th>
                  <th scope="col" className="py-3 px-4 font-semibold text-right">Days overdue</th>
                  <th scope="col" className="py-3 px-4 font-semibold text-right">Interest est.</th>
                  <th scope="col" className="py-3 px-4 font-semibold">Status</th>
                  <th scope="col" className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5EAF2]">
                {filteredInvoices.map((inv) => {
                  const isOpen = expandedInv === inv.invoiceNo;
                  const canRemind = !inv.dueInfo.isPaid && !inv.disputed;
                  return (
                    <tr key={inv.invoiceNo} className="align-top hover:bg-[#F7F9FC]/80">
                      <td className="py-3.5 px-4 font-mono text-xs text-[#172033] whitespace-nowrap">
                        {inv.invoiceNo}
                        {isOpen && (
                          <p className="font-sans text-xs text-[#667085] mt-2">
                            Issued: {formatHumanDate(inv.invoiceDate)}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-[#172033] font-medium">
                        {inv.buyerName}
                        {isOpen && (
                          <div className="mt-2 text-xs font-normal text-[#667085] space-y-1 max-w-md leading-relaxed">
                            <p>
                              Acceptance: {formatHumanDate(inv.dueInfo.effectiveAcceptanceDate)} ·
                              Credit: {inv.dueInfo.effectiveCreditDays}d
                              {inv.dueInfo.cappedByLaw
                                ? ` (capped by law from ${inv.agreedCreditDays}d)`
                                : inv.hasWrittenAgreement
                                  ? ' (written agreement)'
                                  : ' (15d default)'}
                            </p>
                            <p>{inv.interestInfo.explanation}</p>
                            {inv.taxAtRisk > 0 && (
                              <p>
                                Est. buyer Section 43B(h) impact: {formatINR(inv.taxAtRisk)} (not
                                money owed to you).
                              </p>
                            )}
                            {inv.paymentHistory && inv.paymentHistory.length > 0 && (
                              <div className="pt-1.5 border-t border-[#E5EAF2] space-y-0.5">
                                <p className="font-semibold text-[#172033]">
                                  Recorded payments ({inv.paymentHistory.length}):
                                </p>
                                {inv.paymentHistory.map((p) => (
                                  <p key={p.id} className="tabular-nums">
                                    • {formatHumanDate(p.date)}: {formatINR(p.amount)}
                                    {p.mode ? ` (${p.mode})` : ''}
                                    {p.note ? ` — ${p.note}` : ''}
                                  </p>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#667085]">
                        {formatINR(inv.amount)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-[#172033]">
                        {formatINR(inv.dueInfo.outstanding)}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap text-[#172033] tabular-nums">
                        {formatHumanDate(inv.dueInfo.dueDate)}
                        {inv.dueInfo.cappedByLaw && (
                          <span className="block text-xs text-[#92400E]">45d legal cap</span>
                        )}
                      </td>
                      <td
                        className={`py-3.5 px-4 text-right font-mono tabular-nums ${
                          inv.dueInfo.daysLate > 0
                            ? 'text-[#DC4444] font-semibold'
                            : 'text-[#667085]'
                        }`}
                      >
                        {inv.dueInfo.daysLate > 0 ? inv.dueInfo.daysLate : '—'}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#142B52]">
                        {inv.interestInfo.interest > 0
                          ? formatINR(inv.interestInfo.interest, 2)
                          : '—'}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap text-xs">
                        <StatusDisplay inv={inv} />
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2.5">
                          {!inv.dueInfo.isPaid && (
                            <button
                              type="button"
                              onClick={() => setPaymentTarget(inv)}
                              title="Record partial or full payment"
                              className="text-xs font-semibold text-[#16A36A] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                            >
                              <IndianRupee className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Pay</span>
                            </button>
                          )}
                          {canRemind && (
                            <button
                              type="button"
                              onClick={() => triggerRemindInvoice(inv)}
                              className="text-xs font-semibold text-[#142B52] hover:text-[#2563EB] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Send className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Remind</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setFormModal({ open: true, invoice: inv })}
                            aria-label={`Edit invoice ${inv.invoiceNo}`}
                            className="p-1 text-[#667085] hover:text-[#142B52] cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          {confirmDeleteNo === inv.invoiceNo ? (
                            <button
                              type="button"
                              onClick={() => {
                                onDeleteInvoice(inv.invoiceNo);
                                setConfirmDeleteNo(null);
                              }}
                              className="text-xs font-semibold text-[#DC4444] hover:underline cursor-pointer"
                            >
                              Confirm?
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteNo(inv.invoiceNo)}
                              aria-label={`Delete invoice ${inv.invoiceNo}`}
                              className="p-1 text-[#667085] hover:text-[#DC4444] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setExpandedInv(isOpen ? null : inv.invoiceNo)}
                            aria-expanded={isOpen}
                            className="text-xs font-medium text-[#2563EB] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                          >
                            <span>{isOpen ? 'Hide' : 'Why?'}</span>
                            {isOpen ? (
                              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile & Tablet Stacked Cards */}
          <div className="lg:hidden divide-y divide-[#E5EAF2]">
            {filteredInvoices.map((inv) => {
              const isOpen = expandedInv === inv.invoiceNo;
              const canRemind = !inv.dueInfo.isPaid && !inv.disputed;
              return (
                <article key={inv.invoiceNo} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-mono text-[#667085]">{inv.invoiceNo}</p>
                      <p className="text-base font-semibold text-[#172033] truncate">
                        {inv.buyerName}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-base font-mono font-bold text-[#172033] tabular-nums">
                        {formatINR(inv.dueInfo.outstanding)}
                      </p>
                      <p className="text-xs text-[#667085] tabular-nums">
                        of {formatINR(inv.amount)}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-[#667085] tabular-nums">
                    <StatusDisplay inv={inv} />
                    <span aria-hidden="true">·</span>
                    <span>Due {formatHumanDate(inv.dueInfo.dueDate)}</span>
                    {inv.interestInfo.interest > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#142B52]">
                          Int. {formatINR(inv.interestInfo.interest, 2)}
                        </span>
                      </>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setExpandedInv(isOpen ? null : inv.invoiceNo)}
                      aria-expanded={isOpen}
                      className="text-sm font-medium text-[#2563EB] hover:underline min-h-[44px] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <span>{isOpen ? 'Hide details' : 'View details'}</span>
                      {isOpen ? (
                        <ChevronUp className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>

                    <div className="flex items-center gap-2">
                      {!inv.dueInfo.isPaid && (
                        <button
                          type="button"
                          onClick={() => setPaymentTarget(inv)}
                          className="min-h-[40px] px-3 py-1.5 text-xs font-semibold text-[#16A36A] border border-[#A7F3D0] bg-[#ECFDF5] rounded-lg inline-flex items-center gap-1 cursor-pointer"
                        >
                          <IndianRupee className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Pay</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setFormModal({ open: true, invoice: inv })}
                        className="min-h-[40px] px-3 py-1.5 text-xs font-medium text-[#172033] border border-[#E5EAF2] rounded-lg inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Edit</span>
                      </button>
                      {canRemind && (
                        <button
                          type="button"
                          onClick={() => triggerRemindInvoice(inv)}
                          className="min-h-[40px] px-3.5 py-1.5 text-xs font-semibold text-white bg-[#142B52] hover:bg-[#1C3A6D] rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Remind</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {isOpen && (
                    <div className="text-sm text-[#667085] pt-2.5 border-t border-[#E5EAF2] space-y-1.5 tabular-nums">
                      <p>
                        Issued {formatHumanDate(inv.invoiceDate)} · Paid{' '}
                        {formatINR(inv.amountPaid)} · Credit {inv.dueInfo.effectiveCreditDays}d
                        {inv.dueInfo.cappedByLaw ? ' (capped at 45d)' : ''}
                      </p>
                      <p>{inv.interestInfo.explanation}</p>
                      {inv.paymentHistory && inv.paymentHistory.length > 0 && (
                        <div className="pt-1 border-t border-[#E5EAF2] text-xs space-y-0.5">
                          <p className="font-semibold text-[#172033]">Recorded payments:</p>
                          {inv.paymentHistory.map((p) => (
                            <p key={p.id}>
                              • {formatHumanDate(p.date)}: {formatINR(p.amount)}
                              {p.mode ? ` (${p.mode})` : ''}
                              {p.note ? ` — ${p.note}` : ''}
                            </p>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      )}

      {formModal.open && (
        <InvoiceFormModal
          key={formModal.invoice ? formModal.invoice.invoiceNo : 'new'}
          open={formModal.open}
          today={analysis.today}
          initialInvoice={formModal.invoice}
          existingBuyers={buyerNames}
          onClose={() => setFormModal({ open: false, invoice: null })}
          onSave={onUpsertInvoice}
        />
      )}

      {paymentTarget && (
        <RecordPaymentModal
          key={`${paymentTarget.invoiceNo}-${paymentTarget.amountPaid}`}
          invoice={paymentTarget}
          today={analysis.today}
          onClose={() => setPaymentTarget(null)}
          onRecord={onRecordPayment}
        />
      )}
    </div>
  );
}
