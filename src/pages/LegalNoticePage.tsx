import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Mail,
  MessageSquare,
  Printer,
  RotateCcw,
  Scale,
} from 'lucide-react';
import { formatHumanDate, formatINR } from '@/lib/engine/dateUtils';
import {
  analyzeApplicableLaws,
  evaluateLegalNoticeEligibility,
  generateLegalNoticeText,
  LEGAL_NOTICE_MIN_DAYS_LATE,
} from '@/lib/engine/legalNotice';
import type {
  BusinessSettings,
  DashboardAnalysis,
  DraftLanguage,
} from '@/lib/engine/types';
import type {
  LegalNoticeDelivery,
  LegalNoticeLogEntry,
  LegalNoticeStatus,
  ReminderLogEntry,
} from '@/lib/storage';
import { CredFlowLogo } from '../components/CredFlowLogo';

interface LegalNoticePageProps {
  buyerSlug: string;
  analysis: DashboardAnalysis;
  settings: BusinessSettings;
  defaultLanguage: DraftLanguage;
  reminders: ReminderLogEntry[];
  legalNotices: LegalNoticeLogEntry[];
  onLogLegalNotice: (entry: Omit<LegalNoticeLogEntry, 'id' | 'createdAt'>) => void;
  onUpdateNoticeStatus: (id: string, status: LegalNoticeStatus) => void;
  onNavigate: (path: string) => void;
  onNotify: (text: string, tone?: 'success' | 'info') => void;
}

const STATUS_LABELS: Record<LegalNoticeStatus, string> = {
  drafted: 'Drafted',
  sent_awaiting_response: 'Sent · awaiting response',
  buyer_responded: 'Buyer responded',
  escalated: 'Escalated (MSEFC / Court)',
};

function sanitizePhoneForWhatsApp(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export function LegalNoticePage({
  buyerSlug,
  analysis,
  settings,
  defaultLanguage,
  reminders,
  legalNotices,
  onLogLegalNotice,
  onUpdateNoticeStatus,
  onNavigate,
  onNotify,
}: LegalNoticePageProps) {
  let decodedName = buyerSlug;
  try {
    decodedName = decodeURIComponent(buyerSlug);
  } catch {
    decodedName = buyerSlug;
  }

  const buyer = analysis.buyers.find(
    (b) => b.buyerName.toLowerCase() === decodedName.toLowerCase(),
  );

  const [language, setLanguage] = useState<DraftLanguage>(defaultLanguage);
  const [cureDays, setCureDays] = useState<7 | 15 | 30>(15);
  const [includeConstitutionalBasis, setIncludeConstitutionalBasis] = useState(true);
  const [supplierAddress, setSupplierAddress] = useState('');
  const [udyamNumber, setUdyamNumber] = useState('');
  const [signatoryName, setSignatoryName] = useState('');
  const [buyerAddress, setBuyerAddress] = useState('');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');
  const [customBody, setCustomBody] = useState<string | null>(null);
  const [showLawDetails, setShowLawDetails] = useState(true);
  const [copied, setCopied] = useState(false);

  const buyerReminders = useMemo(
    () =>
      buyer
        ? reminders.filter(
            (r) => r.buyerName.toLowerCase() === buyer.buyerName.toLowerCase(),
          )
        : [],
    [buyer, reminders],
  );

  const buyerNotices = useMemo(
    () =>
      buyer
        ? legalNotices.filter(
            (n) => n.buyerName.toLowerCase() === buyer.buyerName.toLowerCase(),
          )
        : [],
    [buyer, legalNotices],
  );

  const buyerMarkedResponded = buyerNotices.some(
    (n) => n.status === 'buyer_responded',
  );

  const priorReminderDates = useMemo(
    () => buyerReminders.map((r) => r.createdAt.slice(0, 10)),
    [buyerReminders],
  );

  const noticeEligibility = useMemo(
    () =>
      buyer
        ? evaluateLegalNoticeEligibility(
            buyer,
            analysis.today,
            priorReminderDates,
            buyerMarkedResponded,
          )
        : null,
    [buyer, analysis.today, priorReminderDates, buyerMarkedResponded],
  );

  const applicableLaws = useMemo(
    () => analyzeApplicableLaws(analysis.eligibility),
    [analysis.eligibility],
  );

  const generated = useMemo(() => {
    if (!buyer) return null;
    return generateLegalNoticeText(buyer, analysis.eligibility, settings.bankRate, {
      today: analysis.today,
      supplierName: settings.businessName,
      supplierAddress,
      udyamNumber,
      signatoryName,
      buyerAddress,
      cureDays,
      language,
      priorReminderDates,
      includeConstitutionalBasis,
    });
  }, [
    buyer,
    analysis.eligibility,
    analysis.today,
    settings.bankRate,
    settings.businessName,
    supplierAddress,
    udyamNumber,
    signatoryName,
    buyerAddress,
    cureDays,
    language,
    priorReminderDates,
    includeConstitutionalBasis,
  ]);

  if (!buyer || !noticeEligibility || !generated) {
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
  const effectiveBody = customBody ?? generated.body;
  const mailtoRecipient = recipientEmail.trim();
  const mailtoHref = `mailto:${encodeURIComponent(mailtoRecipient)}?subject=${encodeURIComponent(generated.subject)}&body=${encodeURIComponent(effectiveBody)}`;
  const waPhone = sanitizePhoneForWhatsApp(recipientPhone);
  const whatsappHref = waPhone
    ? `https://wa.me/${waPhone}?text=${encodeURIComponent(effectiveBody)}`
    : `https://wa.me/?text=${encodeURIComponent(effectiveBody)}`;

  const recordDispatch = (
    channel: LegalNoticeDelivery,
    status: LegalNoticeStatus = 'sent_awaiting_response',
  ) => {
    onLogLegalNotice({
      noticeRef: generated.noticeRef,
      buyerName: buyer.buyerName,
      invoiceNos: activeUnpaid.map((i) => i.invoiceNo),
      principal: noticeEligibility.undisputedPrincipal,
      interest: analysis.eligibility.interestRight ? noticeEligibility.estimatedInterest : 0,
      daysLate: buyer.maxDaysLate,
      cureDays,
      language,
      deliveryChannel: channel,
      recipientContact:
        channel === 'email'
          ? recipientEmail.trim() || 'Email client'
          : channel === 'whatsapp'
            ? recipientPhone.trim() || 'WhatsApp'
            : channel,
      status,
      responseDeadlineDate: generated.responseDeadlineDate,
    });
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(effectiveBody);
      setCopied(true);
      recordDispatch('copied', 'drafted');
      onNotify('Legal notice draft copied & logged locally.');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify('Could not copy automatically. Select the text below manually.', 'info');
    }
  };

  const handleDownloadTxt = () => {
    const blob = new Blob([effectiveBody], { type: 'text/plain;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${generated.noticeRef}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    recordDispatch('downloaded', 'drafted');
    onNotify(`Downloaded ${generated.noticeRef}.txt.`);
  };

  const handlePrint = () => {
    recordDispatch('printed', 'sent_awaiting_response');
    window.print();
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Top Breadcrumb Actions */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => onNavigate('/buyers')}
          className="min-h-[44px] px-2 text-sm font-medium text-[#142B52] hover:text-[#2563EB] inline-flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back to Buyers</span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate(`/case-pack/${encodeURIComponent(buyer.buyerName)}`)}
          className="min-h-[44px] px-4 py-2 bg-white hover:bg-[#F7F9FC] text-[#142B52] border border-[#E5EAF2] text-sm font-medium rounded-lg cursor-pointer"
        >
          Open supporting case pack
        </button>
      </div>

      {/* Page Heading */}
      <header className="no-print space-y-1.5">
        <div className="flex items-center gap-2 text-sm font-medium text-[#142B52]">
          <Scale className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
          <span>Legal Notice &amp; Non-Response Escalation</span>
        </div>
        <h1 className="text-[28px] sm:text-[32px] font-bold tracking-tight text-[#172033]">
          {buyer.buyerName}
        </h1>
        <p className="text-base text-[#667085] tabular-nums">
          Ref. <span className="font-mono text-[#172033]">{generated.noticeRef}</span> ·{' '}
          {formatINR(noticeEligibility.undisputedPrincipal)} undisputed principal ·{' '}
          {buyer.maxDaysLate} days overdue
          {analysis.eligibility.interestRight && noticeEligibility.estimatedInterest > 0
            ? ` · Est. interest ${formatINR(noticeEligibility.estimatedInterest, 2)}`
            : ''}
        </p>
      </header>

      {/* Delay & Non-Response Status Banner */}
      <section
        aria-label="Notice readiness status"
        className={`no-print rounded-xl border p-4 sm:p-5 space-y-2 ${
          !noticeEligibility.eligibleByDelay
            ? 'bg-[#F7F9FC] border-[#E5EAF2] text-[#172033]'
            : noticeEligibility.readinessLevel === 'ready'
              ? 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
              : 'bg-[#FFFBEB] border-[#FCD34D] text-[#92400E]'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-bold inline-flex items-center gap-2">
            {noticeEligibility.eligibleByDelay ? (
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-[#16A36A] shrink-0" aria-hidden="true" />
            )}
            <span>{noticeEligibility.readinessLabel}</span>
          </p>
          <span className="text-xs font-mono tabular-nums">
            Threshold: &gt; {LEGAL_NOTICE_MIN_DAYS_LATE} days late
          </span>
        </div>
        <p className="text-sm leading-relaxed opacity-90">
          {!noticeEligibility.eligibleByDelay
            ? `This buyer is currently ${buyer.maxDaysLate} days overdue. CredFlow activates legal demand notices once an undisputed balance exceeds ${LEGAL_NOTICE_MIN_DAYS_LATE} days overdue.`
            : noticeEligibility.priorReminderCount === 0
              ? 'No prior reminder draft is logged in CredFlow yet. Sending a polite reminder first strengthens your record of non-response, though you may still prepare and send this notice now.'
              : `${noticeEligibility.priorReminderCount} prior reminder draft(s) logged (most recent ${noticeEligibility.daysSinceLastReminder} day(s) ago) with unpaid balance remaining.`}
        </p>
        {noticeEligibility.relationshipGuardAdvisory && (
          <p className="text-sm pt-2 border-t border-current/15 font-medium">
            Relationship guard advisory: {noticeEligibility.relationshipGuardAdvisory}
          </p>
        )}
      </section>

      {/* Indian Constitutional & Statutory Law Analysis */}
      <section
        aria-labelledby="law-analysis-heading"
        className="no-print bg-white border border-[#E5EAF2] rounded-xl p-5 sm:p-6"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-5 h-5 text-[#2563EB] shrink-0" aria-hidden="true" />
            <div>
              <h2 id="law-analysis-heading" className="text-lg font-bold text-[#172033]">
                Applicable Indian Constitution &amp; statutory laws
              </h2>
              <p className="text-sm text-[#667085]">
                Tailored to your Udyam registration, enterprise size, and activity in Settings.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowLawDetails((v) => !v)}
            aria-expanded={showLawDetails}
            className="min-h-[40px] px-3 py-1.5 text-sm font-medium text-[#2563EB] hover:underline inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
          >
            <span>{showLawDetails ? 'Hide laws' : 'Show laws'}</span>
            {showLawDetails ? (
              <ChevronUp className="w-4 h-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        </div>

        {showLawDetails && (
          <div className="mt-4 pt-4 border-t border-[#E5EAF2] space-y-4">
            <p className="text-xs text-[#667085] bg-[#EFF6FF] border border-[#BFDBFE] rounded-lg px-3.5 py-2.5 leading-relaxed">
              <strong className="text-[#142B52]">Important constitutional distinction:</strong>{' '}
              Fundamental Rights under the Constitution of India (such as Articles 19(1)(g) and
              21) are generally enforceable against the State, whereas private B2B payment
              recovery is enforced through statutory laws enacted by Parliament (MSMED Act,
              Contract Act, CPC, Income Tax Act).
            </p>

            <div className="divide-y divide-[#E5EAF2]">
              {applicableLaws.map((law) => (
                <div
                  key={law.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-start justify-between gap-2 text-sm"
                >
                  <div className="space-y-0.5 max-w-3xl">
                    <p className="text-xs text-[#667085]">
                      {law.categoryLabel} ·{' '}
                      <span className="font-mono text-[#142B52] font-semibold">
                        {law.citation}
                      </span>
                    </p>
                    <p className="font-semibold text-[#172033]">{law.title}</p>
                    <p className="text-sm text-[#667085] leading-relaxed">{law.summary}</p>
                    <p className="text-xs text-[#667085] pt-0.5">{law.applicabilityNote}</p>
                  </div>
                  <span
                    className={`text-xs font-semibold whitespace-nowrap shrink-0 ${
                      law.applicable ? 'text-[#16A36A]' : 'text-[#667085]'
                    }`}
                  >
                    {law.applicable ? 'Applicable' : 'Not enabled'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Notice Configuration (only interactive when >30 days overdue, or previewable) */}
      <section
        aria-labelledby="notice-config-heading"
        className="no-print bg-white border border-[#E5EAF2] rounded-xl p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5EAF2] pb-4">
          <h2 id="notice-config-heading" className="text-lg font-bold text-[#172033]">
            Configure &amp; send legal notice
          </h2>
          {customBody !== null && (
            <button
              type="button"
              onClick={() => setCustomBody(null)}
              className="text-sm font-medium text-[#2563EB] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset to generated text</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label htmlFor="ln-lang" className="block text-xs font-medium text-[#667085] mb-1">
              Notice language
            </label>
            <select
              id="ln-lang"
              value={language}
              onChange={(e) => {
                setLanguage(e.target.value as DraftLanguage);
                setCustomBody(null);
              }}
              className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#E5EAF2] rounded-lg text-sm text-[#172033]"
            >
              <option value="en">English</option>
              <option value="hi">हिन्दी (Hindi)</option>
              <option value="mr">मराठी (Marathi)</option>
            </select>
          </div>

          <div>
            <label htmlFor="ln-cure" className="block text-xs font-medium text-[#667085] mb-1">
              Response / payment deadline
            </label>
            <select
              id="ln-cure"
              value={cureDays}
              onChange={(e) => {
                setCureDays(Number(e.target.value) as 7 | 15 | 30);
                setCustomBody(null);
              }}
              className="w-full min-h-[44px] px-3 py-2 bg-white border border-[#E5EAF2] rounded-lg text-sm text-[#172033]"
            >
              <option value={7}>7 days ({formatHumanDate(generated.responseDeadlineDate)})</option>
              <option value={15}>15 days (standard legal notice)</option>
              <option value={30}>30 days (extended cure window)</option>
            </select>
          </div>

          <div className="flex items-end pb-2">
            <label className="inline-flex items-center gap-2 text-sm text-[#172033] cursor-pointer">
              <input
                type="checkbox"
                checked={includeConstitutionalBasis}
                onChange={(e) => {
                  setIncludeConstitutionalBasis(e.target.checked);
                  setCustomBody(null);
                }}
                className="w-4 h-4 accent-[#2563EB]"
              />
              <span>Include Constitution references</span>
            </label>
          </div>

          <div>
            <label htmlFor="ln-email" className="block text-xs font-medium text-[#667085] mb-1">
              Buyer email (for Email dispatch)
            </label>
            <input
              id="ln-email"
              type="email"
              maxLength={100}
              value={recipientEmail}
              onChange={(e) => setRecipientEmail(e.target.value)}
              placeholder="accounts@buyercompany.in"
              className="w-full min-h-[44px] px-3 py-2 border border-[#E5EAF2] rounded-lg text-sm text-[#172033]"
            />
          </div>

          <div>
            <label htmlFor="ln-phone" className="block text-xs font-medium text-[#667085] mb-1">
              Buyer WhatsApp / phone
            </label>
            <input
              id="ln-phone"
              type="tel"
              maxLength={20}
              value={recipientPhone}
              onChange={(e) => setRecipientPhone(e.target.value)}
              placeholder="e.g. 9822012345"
              className="w-full min-h-[44px] px-3 py-2 border border-[#E5EAF2] rounded-lg text-sm text-[#172033]"
            />
          </div>

          <div>
            <label htmlFor="ln-udyam" className="block text-xs font-medium text-[#667085] mb-1">
              Your Udyam number (optional)
            </label>
            <input
              id="ln-udyam"
              type="text"
              maxLength={30}
              value={udyamNumber}
              onChange={(e) => {
                setUdyamNumber(e.target.value);
                setCustomBody(null);
              }}
              placeholder="UDYAM-MH-26-0012345"
              className="w-full min-h-[44px] px-3 py-2 border border-[#E5EAF2] rounded-lg text-sm font-mono text-[#172033]"
            />
          </div>

          <div>
            <label htmlFor="ln-saddr" className="block text-xs font-medium text-[#667085] mb-1">
              Your business address (optional)
            </label>
            <input
              id="ln-saddr"
              type="text"
              maxLength={160}
              value={supplierAddress}
              onChange={(e) => {
                setSupplierAddress(e.target.value);
                setCustomBody(null);
              }}
              placeholder="Plot B-14, Talegaon MIDC, Pune"
              className="w-full min-h-[44px] px-3 py-2 border border-[#E5EAF2] rounded-lg text-sm text-[#172033]"
            />
          </div>

          <div>
            <label htmlFor="ln-baddr" className="block text-xs font-medium text-[#667085] mb-1">
              Buyer registered address (optional)
            </label>
            <input
              id="ln-baddr"
              type="text"
              maxLength={160}
              value={buyerAddress}
              onChange={(e) => {
                setBuyerAddress(e.target.value);
                setCustomBody(null);
              }}
              placeholder="Chakan Industrial Area, Pune"
              className="w-full min-h-[44px] px-3 py-2 border border-[#E5EAF2] rounded-lg text-sm text-[#172033]"
            />
          </div>

          <div>
            <label htmlFor="ln-sig" className="block text-xs font-medium text-[#667085] mb-1">
              Signatory / Advocate name (optional)
            </label>
            <input
              id="ln-sig"
              type="text"
              maxLength={80}
              value={signatoryName}
              onChange={(e) => {
                setSignatoryName(e.target.value);
                setCustomBody(null);
              }}
              placeholder="Rahul Patil, Proprietor"
              className="w-full min-h-[44px] px-3 py-2 border border-[#E5EAF2] rounded-lg text-sm text-[#172033]"
            />
          </div>
        </div>

        {/* Editable Draft Textarea */}
        <div>
          <label
            htmlFor="ln-body"
            className="block text-xs font-semibold text-[#667085] mb-1.5"
          >
            Editable formal notice draft (Deadline: {formatHumanDate(generated.responseDeadlineDate, true)})
          </label>
          <textarea
            id="ln-body"
            rows={18}
            value={effectiveBody}
            onChange={(e) => setCustomBody(e.target.value)}
            className="w-full p-4 text-sm font-mono leading-relaxed text-[#172033] bg-[#F7F9FC] border border-[#E5EAF2] rounded-lg focus:bg-white"
          />
          <p className="mt-1.5 text-xs text-[#667085]">
            CredFlow prepares your notice and opens your email/WhatsApp app or print dialog for
            Registered Post AD. It never transmits legal notices automatically without your
            confirmation. Have a qualified advocate review before formal dispatch.
          </p>
        </div>

        {/* Send / Dispatch Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-[#E5EAF2]">
          <a
            href={mailtoHref}
            onClick={() => {
              recordDispatch('email', 'sent_awaiting_response');
              onNotify('Opened email client & logged legal notice dispatch.');
            }}
            className="min-h-[46px] px-5 py-2.5 bg-[#DC4444] hover:bg-[#B91C1C] text-white text-sm font-semibold rounded-lg inline-flex items-center gap-2 transition-colors"
          >
            <Mail className="w-4 h-4" aria-hidden="true" />
            <span>Send via Email</span>
          </a>

          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => {
              recordDispatch('whatsapp', 'sent_awaiting_response');
              onNotify('Opened WhatsApp & logged legal notice dispatch.');
            }}
            className="min-h-[46px] px-4 py-2.5 bg-[#142B52] hover:bg-[#1C3A6D] text-white text-sm font-semibold rounded-lg inline-flex items-center gap-2 transition-colors"
          >
            <MessageSquare className="w-4 h-4" aria-hidden="true" />
            <span>Send via WhatsApp</span>
          </a>

          <button
            type="button"
            onClick={handlePrint}
            className="min-h-[46px] px-4 py-2.5 bg-[#EFF6FF] hover:bg-[#DBEAFE] text-[#142B52] border border-[#BFDBFE] text-sm font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer"
          >
            <Printer className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
            <span>Print / Save PDF (Speed Post AD)</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadTxt}
            className="min-h-[46px] px-4 py-2.5 bg-white hover:bg-[#F7F9FC] text-[#172033] border border-[#E5EAF2] text-sm font-medium rounded-lg inline-flex items-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4 text-[#667085]" aria-hidden="true" />
            <span>Download .txt</span>
          </button>

          <button
            type="button"
            onClick={handleCopy}
            className="min-h-[46px] px-4 py-2.5 bg-white hover:bg-[#F7F9FC] text-[#172033] border border-[#E5EAF2] text-sm font-medium rounded-lg inline-flex items-center gap-2 cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-[#16A36A]" aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 text-[#667085]" aria-hidden="true" />
                <span>Copy text</span>
              </>
            )}
          </button>
        </div>
      </section>

      {/* Printable Legal Notice Sheet (visible in print mode cleanly) */}
      <article className="hidden print:block bg-white p-8 space-y-5">
        <div className="flex items-center justify-between border-b border-black/20 pb-4">
          <div className="flex items-center gap-2">
            <CredFlowLogo size={24} />
            <span className="font-bold text-sm">
              {settings.businessName || 'CredFlow Legal Notice Draft'}
            </span>
          </div>
          <span className="text-xs font-mono">{generated.noticeRef}</span>
        </div>
        <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-black">
          {effectiveBody}
        </pre>
      </article>

      {/* Sent Legal Notice & Response Tracker */}
      <section
        aria-labelledby="notice-log-heading"
        className="no-print bg-white border border-[#E5EAF2] rounded-xl p-5 sm:p-6 space-y-4"
      >
        <div>
          <h2 id="notice-log-heading" className="text-lg font-bold text-[#172033]">
            Legal notice log &amp; response tracker ({buyerNotices.length})
          </h2>
          <p className="text-sm text-[#667085]">
            Track whether the buyer responded before the cure deadline or escalate to MSEFC
            Samadhaan.
          </p>
        </div>

        {buyerNotices.length === 0 ? (
          <p className="text-sm text-[#667085]">
            No legal notices logged yet for {buyer.buyerName}.
          </p>
        ) : (
          <div className="divide-y divide-[#E5EAF2]">
            {buyerNotices.map((log) => (
              <div
                key={log.id}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm"
              >
                <div className="space-y-0.5 tabular-nums">
                  <p className="font-semibold text-[#172033]">
                    <span className="font-mono text-xs text-[#142B52]">{log.noticeRef}</span> ·{' '}
                    {formatINR(log.principal + log.interest, log.interest > 0 ? 2 : 0)} ·{' '}
                    {log.deliveryChannel.toUpperCase()} ({log.language.toUpperCase()})
                  </p>
                  <p className="text-xs text-[#667085]">
                    Logged {log.createdAt.slice(0, 10)} · Cure deadline:{' '}
                    {formatHumanDate(log.responseDeadlineDate)} · Status:{' '}
                    <span className="font-semibold text-[#172033]">
                      {STATUS_LABELS[log.status]}
                    </span>
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <label htmlFor={`status-${log.id}`} className="sr-only">
                    Update notice status for {log.noticeRef}
                  </label>
                  <select
                    id={`status-${log.id}`}
                    value={log.status}
                    onChange={(e) =>
                      onUpdateNoticeStatus(log.id, e.target.value as LegalNoticeStatus)
                    }
                    className="min-h-[40px] px-3 py-1.5 bg-white border border-[#E5EAF2] rounded-lg text-xs font-medium text-[#172033]"
                  >
                    <option value="drafted">Drafted</option>
                    <option value="sent_awaiting_response">Sent · awaiting response</option>
                    <option value="buyer_responded">Buyer responded</option>
                    <option value="escalated">Escalated (MSEFC / Court)</option>
                  </select>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
