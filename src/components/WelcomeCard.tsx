import { ArrowRight, ShieldCheck, Upload } from 'lucide-react';
import { CredFlowLogo } from './CredFlowLogo';

interface WelcomeCardProps {
  onLoadSampleData: () => void;
  onGoToInvoices: () => void;
  onGoToSettings: () => void;
}

export function WelcomeCard({
  onLoadSampleData,
  onGoToInvoices,
  onGoToSettings,
}: WelcomeCardProps) {
  return (
    <section
      aria-labelledby="welcome-heading"
      className="bg-white border border-[#E5EAF2] rounded-2xl p-6 sm:p-10 lg:p-12 max-w-4xl mx-auto"
    >
      <div className="flex items-center gap-3 mb-6">
        <CredFlowLogo size={40} />
        <div>
          <p className="text-base font-bold text-[#142B52] leading-tight">CredFlow</p>
          <p className="text-sm text-[#667085]">
            AI-Powered MSME Financial Assistant · Get Paid On Time.
          </p>
        </div>
      </div>

      <h1
        id="welcome-heading"
        className="text-3xl sm:text-4xl font-bold tracking-tight text-[#172033] max-w-2xl"
      >
        Track invoices. Predict payments. Protect cash flow.
      </h1>
      <p className="mt-3 text-base text-[#667085] max-w-2xl leading-relaxed">
        Show the money, understand delays under the MSMED Act, and know exactly which buyer
        to follow up with today — politely and in English, Hindi, or Marathi.
      </p>

      {/* 3-Step Onboarding Strip */}
      <ol className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-6 border-t border-[#E5EAF2] pt-8">
        <li className="space-y-1.5">
          <p className="text-sm font-mono font-semibold text-[#2563EB] tabular-nums">01.</p>
          <h2 className="text-base font-semibold text-[#172033]">
            Enter your business details
          </h2>
          <p className="text-sm text-[#667085] leading-relaxed">
            Set Udyam registration, enterprise type, opening cash, and recurring monthly
            payments such as salaries and GST.
          </p>
        </li>
        <li className="space-y-1.5">
          <p className="text-sm font-mono font-semibold text-[#2563EB] tabular-nums">02.</p>
          <h2 className="text-base font-semibold text-[#172033]">
            Upload invoices or try sample data
          </h2>
          <p className="text-sm text-[#667085] leading-relaxed">
            Drag and drop a CSV exported from Tally or Excel, or explore immediately with a
            9-buyer Pune CNC workshop dataset.
          </p>
        </li>
        <li className="space-y-1.5">
          <p className="text-sm font-mono font-semibold text-[#2563EB] tabular-nums">03.</p>
          <h2 className="text-base font-semibold text-[#172033]">
            See who to chase today
          </h2>
          <p className="text-sm text-[#667085] leading-relaxed">
            Get ranked collection priorities, 90-day cash shortfall warnings, and verified
            WhatsApp or email reminder drafts.
          </p>
        </li>
      </ol>

      {/* Actions */}
      <div className="mt-8 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <button
          type="button"
          onClick={onLoadSampleData}
          className="min-h-[48px] px-6 py-3 bg-[#142B52] hover:bg-[#1C3A6D] text-white text-base font-semibold rounded-lg inline-flex items-center justify-center gap-2 transition-colors duration-150 cursor-pointer"
        >
          <span>Try with sample data</span>
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={onGoToInvoices}
          className="min-h-[48px] px-5 py-3 bg-white hover:bg-[#F7F9FC] text-[#172033] border border-[#E5EAF2] text-base font-medium rounded-lg inline-flex items-center justify-center gap-2 transition-colors duration-150 cursor-pointer"
        >
          <Upload className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
          <span>Upload invoice CSV</span>
        </button>

        <button
          type="button"
          onClick={onGoToSettings}
          className="min-h-[48px] px-4 py-3 text-[#142B52] hover:text-[#2563EB] text-base font-medium underline underline-offset-4 transition-colors duration-150 cursor-pointer"
        >
          Business details
        </button>
      </div>

      <p className="mt-6 pt-5 border-t border-[#E5EAF2] text-sm text-[#667085] flex items-center gap-2">
        <ShieldCheck className="w-4 h-4 text-[#16A36A] shrink-0" aria-hidden="true" />
        <span>
          Private by default: your invoice ledger stays inside your browser storage and works
          completely without an API key.
        </span>
      </p>
    </section>
  );
}
