import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { formatINR } from '@/lib/engine/dateUtils';
import type { EnrichedInvoice, Invoice, PaymentRecord } from '@/lib/engine/types';

interface InvoiceFormModalProps {
  open: boolean;
  today: string;
  initialInvoice: Invoice | null;
  existingBuyers: string[];
  onClose: () => void;
  onSave: (candidate: Invoice, editingOriginalNo: string | null) => string | null;
}

export function InvoiceFormModal({
  open,
  today,
  initialInvoice,
  existingBuyers,
  onClose,
  onSave,
}: InvoiceFormModalProps) {
  const isEditing = initialInvoice !== null;
  const [invoiceNo, setInvoiceNo] = useState(initialInvoice?.invoiceNo ?? '');
  const [buyerName, setBuyerName] = useState(initialInvoice?.buyerName ?? '');
  const [invoiceDate, setInvoiceDate] = useState(initialInvoice?.invoiceDate ?? today);
  const [acceptanceDate, setAcceptanceDate] = useState(initialInvoice?.acceptanceDate ?? '');
  const [amount, setAmount] = useState(initialInvoice ? String(initialInvoice.amount) : '');
  const [amountPaid, setAmountPaid] = useState(
    initialInvoice ? String(initialInvoice.amountPaid) : '0',
  );
  const [hasWrittenAgreement, setHasWrittenAgreement] = useState(
    initialInvoice?.hasWrittenAgreement ?? true,
  );
  const [agreedCreditDays, setAgreedCreditDays] = useState(
    initialInvoice?.agreedCreditDays ? String(initialInvoice.agreedCreditDays) : '30',
  );
  const [disputed, setDisputed] = useState(initialInvoice?.disputed ?? false);
  const [paidDate, setPaidDate] = useState(initialInvoice?.paidDate ?? '');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const parsedAmt = Number(amount);
  const parsedPaid = Number(amountPaid || '0');
  const isFullyPaid = Number.isFinite(parsedAmt) && parsedAmt > 0 && parsedPaid >= parsedAmt;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!Number.isFinite(parsedAmt) || parsedAmt <= 0) {
      setError('Enter a valid invoice amount greater than ₹0.');
      return;
    }
    if (!Number.isFinite(parsedPaid) || parsedPaid < 0) {
      setError('Amount paid cannot be negative.');
      return;
    }
    if (parsedPaid > parsedAmt) {
      setError('Amount paid cannot exceed the invoice amount.');
      return;
    }

    const creditVal = hasWrittenAgreement ? Number(agreedCreditDays) : null;
    if (
      hasWrittenAgreement &&
      (creditVal === null || !Number.isInteger(creditVal) || creditVal < 1 || creditVal > 365)
    ) {
      setError('Agreed credit days must be a whole number between 1 and 365.');
      return;
    }

    const candidate: Invoice = {
      invoiceNo: invoiceNo.trim(),
      buyerName: buyerName.trim(),
      invoiceDate,
      acceptanceDate: acceptanceDate.trim() || null,
      amount: parsedAmt,
      amountPaid: parsedPaid,
      hasWrittenAgreement,
      agreedCreditDays: creditVal,
      disputed,
      paidDate: isFullyPaid ? paidDate.trim() || today : null,
      paymentHistory: initialInvoice?.paymentHistory,
    };

    const err = onSave(candidate, initialInvoice?.invoiceNo ?? null);
    if (err) {
      setError(err);
      return;
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#142B52]/40 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="invoice-modal-title"
    >
      <div className="bg-white border border-[#E5EAF2] rounded-xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-5">
        <div className="flex items-start justify-between gap-3 border-b border-[#E5EAF2] pb-3.5">
          <div>
            <h2 id="invoice-modal-title" className="text-lg font-bold text-[#172033]">
              {isEditing ? `Edit invoice ${initialInvoice.invoiceNo}` : 'Add new invoice'}
            </h2>
            <p className="text-xs text-[#667085] mt-0.5">
              Saved privately in your browser. Statutory due dates cap written credit at 45 days.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 text-[#667085] hover:text-[#172033] rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-sm rounded-lg px-3.5 py-2.5"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="f-inv-no" className="block text-xs font-semibold text-[#172033] mb-1">
                Invoice number *
              </label>
              <input
                id="f-inv-no"
                type="text"
                required
                maxLength={40}
                value={invoiceNo}
                onChange={(e) => setInvoiceNo(e.target.value)}
                placeholder="e.g. CF-2026-301"
                className="w-full min-h-[42px] px-3 py-2 border border-[#E5EAF2] rounded-lg text-sm font-mono text-[#172033]"
              />
            </div>

            <div>
              <label htmlFor="f-buyer" className="block text-xs font-semibold text-[#172033] mb-1">
                Buyer / customer name *
              </label>
              <input
                id="f-buyer"
                type="text"
                required
                maxLength={60}
                list="credflow-existing-buyers"
                value={buyerName}
                onChange={(e) => setBuyerName(e.target.value)}
                placeholder="e.g. Pune Precision Pvt Ltd"
                className="w-full min-h-[42px] px-3 py-2 border border-[#E5EAF2] rounded-lg text-sm text-[#172033]"
              />
              <datalist id="credflow-existing-buyers">
                {existingBuyers.map((b) => (
                  <option key={b} value={b} />
                ))}
              </datalist>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="f-inv-date" className="block text-xs font-semibold text-[#172033] mb-1">
                Invoice date *
              </label>
              <input
                id="f-inv-date"
                type="date"
                required
                value={invoiceDate}
                onChange={(e) => setInvoiceDate(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 border border-[#E5EAF2] rounded-lg text-sm text-[#172033]"
              />
            </div>

            <div>
              <label htmlFor="f-acc-date" className="block text-xs font-semibold text-[#172033] mb-1">
                Acceptance date (optional)
              </label>
              <input
                id="f-acc-date"
                type="date"
                value={acceptanceDate}
                onChange={(e) => setAcceptanceDate(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 border border-[#E5EAF2] rounded-lg text-sm text-[#172033]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="f-amount" className="block text-xs font-semibold text-[#172033] mb-1">
                Invoice amount (₹) *
              </label>
              <input
                id="f-amount"
                type="number"
                required
                min="1"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="250000"
                className="w-full min-h-[42px] px-3 py-2 border border-[#E5EAF2] rounded-lg text-sm font-mono text-[#172033]"
              />
            </div>

            <div>
              <label htmlFor="f-paid" className="block text-xs font-semibold text-[#172033] mb-1">
                Amount already paid (₹)
              </label>
              <input
                id="f-paid"
                type="number"
                min="0"
                step="0.01"
                value={amountPaid}
                onChange={(e) => setAmountPaid(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 border border-[#E5EAF2] rounded-lg text-sm font-mono text-[#172033]"
              />
            </div>
          </div>

          {isFullyPaid && (
            <div>
              <label htmlFor="f-paid-date" className="block text-xs font-semibold text-[#172033] mb-1">
                Full payment date
              </label>
              <input
                id="f-paid-date"
                type="date"
                value={paidDate || today}
                onChange={(e) => setPaidDate(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 border border-[#E5EAF2] rounded-lg text-sm text-[#172033]"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-center pt-1">
            <label className="inline-flex items-center gap-2 text-sm text-[#172033] cursor-pointer">
              <input
                type="checkbox"
                checked={hasWrittenAgreement}
                onChange={(e) => setHasWrittenAgreement(e.target.checked)}
                className="accent-[#2563EB] w-4 h-4"
              />
              <span>Written credit agreement</span>
            </label>

            {hasWrittenAgreement ? (
              <div>
                <label htmlFor="f-credit" className="block text-xs font-semibold text-[#172033] mb-1">
                  Agreed credit days
                </label>
                <input
                  id="f-credit"
                  type="number"
                  min="1"
                  max="365"
                  value={agreedCreditDays}
                  onChange={(e) => setAgreedCreditDays(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-1.5 border border-[#E5EAF2] rounded-lg text-sm font-mono text-[#172033]"
                />
              </div>
            ) : (
              <p className="text-xs text-[#667085]">Defaults to 15 days under MSMED Sec. 15.</p>
            )}
          </div>

          <label className="inline-flex items-center gap-2 text-sm text-[#172033] cursor-pointer">
            <input
              type="checkbox"
              checked={disputed}
              onChange={(e) => setDisputed(e.target.checked)}
              className="accent-[#F59E0B] w-4 h-4"
            />
            <span>Mark as disputed (excluded from guaranteed cash-flow forecast)</span>
          </label>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#E5EAF2]">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-4 py-2 text-sm font-medium text-[#172033] border border-[#E5EAF2] hover:bg-[#F7F9FC] rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[42px] px-5 py-2 text-sm font-semibold text-white bg-[#142B52] hover:bg-[#1C3A6D] rounded-lg cursor-pointer"
            >
              {isEditing ? 'Save changes' : 'Create invoice'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface RecordPaymentModalProps {
  invoice: EnrichedInvoice | null;
  today: string;
  onClose: () => void;
  onRecord: (
    invoiceNo: string,
    amount: number,
    date: string,
    mode: PaymentRecord['mode'],
    note: string,
  ) => string | null;
}

export function RecordPaymentModal({
  invoice,
  today,
  onClose,
  onRecord,
}: RecordPaymentModalProps) {
  const remaining = invoice ? invoice.dueInfo.outstanding : 0;
  const [amount, setAmount] = useState(remaining > 0 ? String(remaining) : '');
  const [date, setDate] = useState(today);
  const [mode, setMode] = useState<NonNullable<PaymentRecord['mode']>>('NEFT');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!invoice) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [invoice, onClose]);

  if (!invoice) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const val = Number(amount);
    if (!Number.isFinite(val) || val <= 0) {
      setError('Enter a payment amount greater than ₹0.');
      return;
    }
    if (val > remaining) {
      setError(`Payment cannot exceed remaining balance (${formatINR(remaining)}).`);
      return;
    }
    const err = onRecord(invoice.invoiceNo, val, date, mode, note.trim());
    if (err) {
      setError(err);
      return;
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#142B52]/40 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="payment-modal-title"
    >
      <div className="bg-white border border-[#E5EAF2] rounded-xl max-w-md w-full p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3 border-b border-[#E5EAF2] pb-3">
          <div>
            <h2 id="payment-modal-title" className="text-lg font-bold text-[#172033]">
              Record payment
            </h2>
            <p className="text-xs text-[#667085] mt-0.5 font-mono">
              {invoice.invoiceNo} · {invoice.buyerName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 text-[#667085] hover:text-[#172033] rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="bg-[#F7F9FC] border border-[#E5EAF2] rounded-lg px-3.5 py-2.5 flex items-center justify-between text-sm tabular-nums">
          <span className="text-[#667085]">Remaining balance</span>
          <span className="font-mono font-bold text-[#172033]">{formatINR(remaining)}</span>
        </div>

        {error && (
          <div
            role="alert"
            className="bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] text-sm rounded-lg px-3.5 py-2.5"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="p-amount" className="text-xs font-semibold text-[#172033]">
                Amount received (₹) *
              </label>
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setAmount(String(Math.round(remaining * 0.5)))}
                  className="text-[#2563EB] hover:underline cursor-pointer"
                >
                  50% partial
                </button>
                <span className="text-[#CBD5E1]">·</span>
                <button
                  type="button"
                  onClick={() => setAmount(String(remaining))}
                  className="text-[#2563EB] hover:underline cursor-pointer"
                >
                  Full balance
                </button>
              </div>
            </div>
            <input
              id="p-amount"
              type="number"
              required
              min="0.01"
              max={remaining}
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 border border-[#E5EAF2] rounded-lg text-sm font-mono text-[#172033]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="p-date" className="block text-xs font-semibold text-[#172033] mb-1">
                Payment date *
              </label>
              <input
                id="p-date"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 border border-[#E5EAF2] rounded-lg text-sm text-[#172033]"
              />
            </div>

            <div>
              <label htmlFor="p-mode" className="block text-xs font-semibold text-[#172033] mb-1">
                Mode
              </label>
              <select
                id="p-mode"
                value={mode}
                onChange={(e) => setMode(e.target.value as NonNullable<PaymentRecord['mode']>)}
                className="w-full min-h-[42px] px-3 py-2 bg-white border border-[#E5EAF2] rounded-lg text-sm text-[#172033]"
              >
                <option value="NEFT">NEFT</option>
                <option value="RTGS">RTGS</option>
                <option value="UPI">UPI</option>
                <option value="Cheque">Cheque</option>
                <option value="Cash">Cash</option>
                <option value="Other">Other</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="p-note" className="block text-xs font-semibold text-[#172033] mb-1">
              UTR / reference note (optional)
            </label>
            <input
              id="p-note"
              type="text"
              maxLength={120}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. UTR HDFC26120788412"
              className="w-full min-h-[42px] px-3 py-2 border border-[#E5EAF2] rounded-lg text-sm text-[#172033]"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#E5EAF2]">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-4 py-2 text-sm font-medium text-[#172033] border border-[#E5EAF2] hover:bg-[#F7F9FC] rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[42px] px-5 py-2 text-sm font-semibold text-white bg-[#16A36A] hover:bg-[#15803D] rounded-lg cursor-pointer"
            >
              Save payment
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
