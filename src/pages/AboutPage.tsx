import { ArrowLeft } from 'lucide-react';
import { CredFlowLogo } from '../components/CredFlowLogo';

interface AboutPageProps {
  onNavigate: (path: string) => void;
}

export function AboutPage({ onNavigate }: AboutPageProps) {
  return (
    <div className="space-y-8 max-w-3xl">
      <button
        type="button"
        onClick={() => onNavigate('/')}
        className="min-h-[44px] px-2 text-sm font-medium text-[#142B52] hover:text-[#2563EB] inline-flex items-center gap-1.5 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        <span>Back to Today</span>
      </button>

      <header className="space-y-3">
        <div className="flex items-center gap-2.5">
          <CredFlowLogo size={32} />
          <div>
            <p className="text-sm font-bold text-[#142B52] leading-tight">CredFlow</p>
            <p className="text-xs text-[#667085]">
              AI-Powered MSME Financial Assistant · Get Paid On Time.
            </p>
          </div>
        </div>
        <h1 className="text-[28px] sm:text-[32px] font-bold tracking-tight text-[#172033]">
          About &amp; calculation methodology
        </h1>
        <p className="text-base text-[#667085] leading-relaxed">
          Indian MSMEs have an estimated ₹8.1 lakh crore tied up in delayed payments (Economic
          Survey 2025–26). CredFlow helps business owners track statutory due dates, predict
          buyer payments, prevent cash shortfalls, and follow up politely without damaging
          customer relationships.
        </p>
      </header>

      <section className="bg-white border border-[#E5EAF2] rounded-xl p-6 space-y-5 text-sm text-[#172033] leading-relaxed">
        <div>
          <h2 className="text-base font-bold text-[#172033] mb-1">
            1. Statutory due date (MSMED Act Section 15)
          </h2>
          <p className="text-[#667085]">
            Effective acceptance date defaults to{' '}
            <span className="font-mono text-xs text-[#172033]">acceptance_date</span> if
            provided, otherwise{' '}
            <span className="font-mono text-xs text-[#172033]">invoice_date</span>. With a
            written agreement and agreed credit period, the due date is capped at{' '}
            <strong className="text-[#172033]">45 days</strong>. Without a written agreement,
            the statutory due date is <strong className="text-[#172033]">15 days</strong>.
          </p>
        </div>

        <div className="pt-4 border-t border-[#E5EAF2]">
          <h2 className="text-base font-bold text-[#172033] mb-1">
            2. Compound interest estimate (MSMED Act Section 16)
          </h2>
          <p className="font-mono text-xs bg-[#F7F9FC] border border-[#E5EAF2] rounded-lg p-3 my-2 text-[#142B52]">
            monthly = (3 × bankRate / 100) / 12
            <br />
            interest = outstanding × ((1 + monthly)^(daysLate / 30.4167) − 1)
          </p>
          <p className="text-[#667085]">
            Calculated strictly on the unpaid outstanding balance, rounded to 2 decimal places.
            Only marked claimable when business settings indicate eligible Udyam status.
          </p>
        </div>

        <div className="pt-4 border-t border-[#E5EAF2]">
          <h2 className="text-base font-bold text-[#172033] mb-1">
            3. Section 43B(h) buyer tax deduction estimate
          </h2>
          <p className="text-[#667085]">
            For Udyam-registered Micro and Small manufacturing or service suppliers, estimated
            buyer tax impact is{' '}
            <span className="font-mono text-xs text-[#172033]">
              overdueEligible × buyerTaxRate / 100
            </span>
            . This represents a potential income-tax deduction timing consequence for the buyer
            if overdue across 31 March — it is <strong className="text-[#172033]">not</strong>{' '}
            money automatically owed to the supplier and not a guaranteed tax loss.
          </p>
        </div>

        <div className="pt-4 border-t border-[#E5EAF2]">
          <h2 className="text-base font-bold text-[#172033] mb-1">
            4. Payment-delay predictor (EWMA α = 0.5)
          </h2>
          <p className="text-[#667085]">
            Uses exponentially weighted moving average (α = 0.5) of historical paid invoice
            delays, adjusted with a single damped linear trend step (0.5 × slope) when at least
            3 paid invoices exist to avoid double-counting trends. Confidence: fewer than 3 paid
            invoices (low), 3–5 (medium), 6 or more (high).
          </p>
        </div>

        <div className="pt-4 border-t border-[#E5EAF2]">
          <h2 className="text-base font-bold text-[#172033] mb-1">
            5. Buyer risk score, health indicator &amp; collection priority
          </h2>
          <p className="text-[#667085]">
            Buyer risk score (0–100) weights average delay (35), delay trend (20), partial
            payment ratio (15), dispute ratio (15), and exposure share (15). The Business
            Health Score (0–100) is an estimated operational indicator derived from overdue
            share, shortfall severity, high-risk buyer share, single-buyer concentration, and
            disputes — it is not an official credit rating.
          </p>
        </div>

        <div className="pt-4 border-t border-[#E5EAF2]">
          <h2 className="text-base font-bold text-[#172033] mb-1">
            6. Privacy &amp; offline resilience
          </h2>
          <p className="text-[#667085]">
            All invoice CSV imports, reminder draft logs, and settings remain strictly inside
            your browser&apos;s{' '}
            <span className="font-mono text-xs text-[#172033]">localStorage</span>. CredFlow
            works completely without any API key using 30 verified local reminder templates
            across English, Hindi, and Marathi. When AI drafting is enabled on the server, only
            sanitized financial facts (never your business name or full ledger) are sent, and
            every number in AI output is verified against the supplied facts before display.
          </p>
        </div>
      </section>
    </div>
  );
}
