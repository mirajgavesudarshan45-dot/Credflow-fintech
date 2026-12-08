import { addDays, diffDays, formatHumanDate, formatINR, round2 } from './dateUtils';
import type {
  BuyerSummary,
  DraftLanguage,
  EligibilityResult,
} from './types';

export const LEGAL_NOTICE_MIN_DAYS_LATE = 30;
export const NO_RESPONSE_WINDOW_DAYS = 7;

export type LawCategory = 'constitutional' | 'msmed' | 'tax' | 'civil';

export interface ApplicableLawItem {
  id: string;
  category: LawCategory;
  categoryLabel: string;
  citation: string;
  title: string;
  summary: string;
  applicable: boolean;
  applicabilityNote: string;
}

export interface LegalNoticeEligibility {
  eligibleByDelay: boolean; // maxDaysLate > 30
  daysLate: number;
  priorReminderCount: number;
  daysSinceLastReminder: number | null;
  noResponseTriggered: boolean; // prior reminder >= 7 days ago and still unpaid, or manually flagged
  readinessLabel: string;
  readinessLevel: 'ready' | 'eligible_send_reminder_first' | 'not_yet_due';
  relationshipGuardAdvisory: string | null;
  activeUnpaidCount: number;
  undisputedPrincipal: number;
  estimatedInterest: number;
  estimatedTaxAtRisk: number;
}

export interface LegalNoticeDraftOptions {
  today: string;
  supplierName: string;
  supplierAddress?: string;
  udyamNumber?: string;
  signatoryName?: string;
  buyerAddress?: string;
  cureDays: 7 | 15 | 30;
  language: DraftLanguage;
  priorReminderDates: string[]; // YYYY-MM-DD strings
  includeConstitutionalBasis: boolean;
}

/**
 * Evaluates whether a buyer qualifies for a Legal Demand Notice under the >30 days delay rule
 * and whether non-response after prior reminders has been detected.
 */
export function evaluateLegalNoticeEligibility(
  buyer: BuyerSummary,
  today: string,
  priorReminderDates: string[] = [],
  buyerMarkedResponded = false,
): LegalNoticeEligibility {
  const activeUnpaid = buyer.unpaidInvoices.filter((i) => !i.disputed);
  const undisputedPrincipal = round2(
    activeUnpaid.reduce((s, i) => s + i.dueInfo.outstanding, 0),
  );
  const daysLate = buyer.maxDaysLate;
  const eligibleByDelay = undisputedPrincipal > 0 && daysLate > LEGAL_NOTICE_MIN_DAYS_LATE;

  const sortedDates = [...priorReminderDates]
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort((a, b) => (a > b ? -1 : 1));

  const latestReminderDate = sortedDates[0] ?? null;
  const daysSinceLastReminder = latestReminderDate
    ? Math.max(0, diffDays(latestReminderDate, today))
    : null;

  const noResponseTriggered =
    eligibleByDelay &&
    !buyerMarkedResponded &&
    sortedDates.length > 0 &&
    daysSinceLastReminder !== null &&
    daysSinceLastReminder >= NO_RESPONSE_WINDOW_DAYS;

  let readinessLevel: LegalNoticeEligibility['readinessLevel'];
  let readinessLabel: string;

  if (!eligibleByDelay) {
    readinessLevel = 'not_yet_due';
    readinessLabel =
      undisputedPrincipal <= 0
        ? 'No undisputed unpaid balance'
        : `Overdue ${daysLate}d (legal notice triggers after ${LEGAL_NOTICE_MIN_DAYS_LATE} days)`;
  } else if (buyerMarkedResponded) {
    readinessLevel = 'eligible_send_reminder_first';
    readinessLabel = `Overdue ${daysLate}d · Buyer marked as responded (notice optional)`;
  } else if (noResponseTriggered) {
    readinessLevel = 'ready';
    readinessLabel = `No response for ${daysSinceLastReminder}d after reminder · Ready for legal notice`;
  } else if (sortedDates.length > 0) {
    readinessLevel = 'ready';
    readinessLabel = `Overdue ${daysLate}d · ${sortedDates.length} reminder(s) logged, unpaid`;
  } else {
    readinessLevel = 'eligible_send_reminder_first';
    readinessLabel = `Overdue ${daysLate}d · Eligible for legal notice (no reminder logged yet)`;
  }

  const relationshipGuardAdvisory = buyer.concentrationWarning
    ? `${buyer.buyerName} accounts for ${Math.round(buyer.exposureShare * 100)}% of your pending receivables. Consider a direct personal call or TReDS invoice discounting before dispatching a formal legal notice.`
    : null;

  return {
    eligibleByDelay,
    daysLate,
    priorReminderCount: sortedDates.length,
    daysSinceLastReminder,
    noResponseTriggered,
    readinessLabel,
    readinessLevel,
    relationshipGuardAdvisory,
    activeUnpaidCount: activeUnpaid.length,
    undisputedPrincipal,
    estimatedInterest: buyer.totalInterest,
    estimatedTaxAtRisk: buyer.taxAtRisk,
  };
}

/**
 * Returns an accurate, plain-language analysis of Indian Constitutional principles
 * and applicable statutory remedies tailored to the supplier's EligibilityResult.
 *
 * NOTE: Correctly clarifies that Fundamental Rights are generally enforceable against
 * the State, while private B2B debt recovery is executed under statutes enacted by Parliament.
 */
export function analyzeApplicableLaws(
  eligibility: Pick<EligibilityResult, 'interestRight' | 'taxLever'>,
): ApplicableLawItem[] {
  return [
    {
      id: 'const-19-1-g',
      category: 'constitutional',
      categoryLabel: 'Constitution of India',
      citation: 'Article 19(1)(g)',
      title: 'Right to practise profession, trade, or business',
      summary:
        'Protects every citizen’s freedom to carry on any occupation, trade, or business. Statutory delayed-payment safeguards enacted by Parliament protect MSME working capital so businesses can survive.',
      applicable: true,
      applicabilityNote: 'Constitutional principle (enforced against private buyers via statutory laws below).',
    },
    {
      id: 'const-21',
      category: 'constitutional',
      categoryLabel: 'Constitution of India',
      citation: 'Article 21',
      title: 'Right to life and livelihood',
      summary:
        'Interpreted by the Supreme Court of India to include the right to livelihood — relevant where chronic non-payment jeopardizes salaries and employment of MSME workers.',
      applicable: true,
      applicabilityNote: 'Foundational principle supporting timely statutory recovery remedies.',
    },
    {
      id: 'const-300a',
      category: 'constitutional',
      categoryLabel: 'Constitution of India',
      citation: 'Article 300A',
      title: 'Right to property',
      summary:
        'Provides that no person shall be deprived of lawfully earned property save by authority of law. Lawful contractual receivables represent earned business property.',
      applicable: true,
      applicabilityNote: 'Constitutional protection; private disputes are enforced in civil courts or MSEFC.',
    },
    {
      id: 'const-39a',
      category: 'constitutional',
      categoryLabel: 'Constitution of India',
      citation: 'Articles 38 & 39A',
      title: 'Economic justice & timely access to justice',
      summary:
        'Directive Principles guiding the State to secure economic justice and provide speedy, affordable dispute resolution mechanisms such as statutory conciliation and facilitation councils.',
      applicable: true,
      applicabilityNote: 'Guiding Directive Principle behind the MSMED Facilitation Council framework.',
    },
    {
      id: 'msmed-15-16',
      category: 'msmed',
      categoryLabel: 'MSMED Act, 2006',
      citation: 'Sections 15, 16 & 17',
      title: 'Statutory payment period & compound monthly interest',
      summary:
        'Mandates payment within 15 days (no written agreement) or max 45 days (written agreement), failing which the buyer is liable for compound interest with monthly rests at 3× RBI Bank Rate.',
      applicable: eligibility.interestRight,
      applicabilityNote: eligibility.interestRight
        ? 'Applicable estimate based on your active Udyam registration and business activity.'
        : 'Not enabled — requires active Udyam registration in manufacturing or services.',
    },
    {
      id: 'msmed-18',
      category: 'msmed',
      categoryLabel: 'MSMED Act, 2006',
      citation: 'Section 18',
      title: 'Reference to MSEFC (MSME Samadhaan)',
      summary:
        'Allows eligible suppliers to file a delayed-payment reference with the Micro and Small Enterprises Facilitation Council for statutory conciliation and time-bound arbitration (90-day target).',
      applicable: eligibility.interestRight,
      applicabilityNote: eligibility.interestRight
        ? 'Available statutory forum for Micro/Small enterprises (verify your Udyam date covers invoice dates).'
        : 'Not enabled for current settings; use general civil recovery remedies below.',
    },
    {
      id: 'it-43bh',
      category: 'tax',
      categoryLabel: 'Income Tax Act, 1961',
      citation: 'Section 43B(h)',
      title: 'Buyer tax deduction timing rule',
      summary:
        'Disallows buyer income-tax deduction on overdue sums payable to registered Micro & Small suppliers in the year incurred unless paid within the Section 15 deadline (deductible in year of actual payment).',
      applicable: eligibility.taxLever,
      applicabilityNote: eligibility.taxLever
        ? 'Applicable estimate for Micro/Small manufacturing & service suppliers.'
        : 'Not enabled — applies strictly to Udyam-registered Micro and Small (not Medium or Trading) suppliers.',
    },
    {
      id: 'contract-37-73',
      category: 'civil',
      categoryLabel: 'Civil & Commercial Law',
      citation: 'Indian Contract Act, 1872 (Sec. 37 & 73)',
      title: 'Contractual duty to pay & damages for breach',
      summary:
        'Binds buyers to perform their promise to pay for delivered, accepted goods/services and entitles the supplier to claim compensation for loss caused by breach.',
      applicable: true,
      applicabilityNote: 'Applies to all B2B commercial transactions regardless of Udyam status.',
    },
    {
      id: 'cpc-37',
      category: 'civil',
      categoryLabel: 'Civil & Commercial Law',
      citation: 'CPC, 1908 (Order XXXVII) & Commercial Courts Act (Sec. 12A)',
      title: 'Summary suit & pre-institution mediation',
      summary:
        'Provides a faster summary suit procedure for recovery of liquidated debts based on written invoices/agreements, alongside pre-institution mediation where applicable.',
      applicable: true,
      applicabilityNote: 'General civil recovery pathway via a qualified advocate.',
    },
    {
      id: 'limitation-act',
      category: 'civil',
      categoryLabel: 'Civil & Commercial Law',
      citation: 'Limitation Act, 1963',
      title: 'Statutory limitation period (generally 3 years)',
      summary:
        'Civil recovery claims must generally be instituted within 3 years from the date the debt becomes due (or from the last written acknowledgement/part-payment).',
      applicable: true,
      applicabilityNote: 'Important deadline — preserve written acknowledgements and part-payment records.',
    },
  ];
}

export function buildNoticeReference(buyerName: string, today: string): string {
  const code = buyerName
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase()
    .slice(0, 4)
    .padEnd(3, 'X');
  const compactDate = today.replace(/-/g, '');
  return `CF-LN-${compactDate}-${code}`;
}

/**
 * Generates a formal, dignified, legally responsible Legal Demand Notice draft
 * in English, Hindi, or Marathi using ONLY real engine facts and strictly gated
 * by `eligibility.interestRight` and `eligibility.taxLever`.
 */
export function generateLegalNoticeText(
  buyer: BuyerSummary,
  eligibility: Pick<EligibilityResult, 'interestRight' | 'taxLever'>,
  bankRate: number,
  options: LegalNoticeDraftOptions,
): { noticeRef: string; responseDeadlineDate: string; subject: string; body: string } {
  const activeUnpaid = buyer.unpaidInvoices.filter((i) => !i.disputed);
  const principal = round2(activeUnpaid.reduce((s, i) => s + i.dueInfo.outstanding, 0));
  const interest = eligibility.interestRight ? buyer.totalInterest : 0;
  const totalDemand = round2(principal + interest);
  const noticeRef = buildNoticeReference(buyer.buyerName, options.today);
  const responseDeadlineDate = addDays(options.today, options.cureDays);
  const supplierName = options.supplierName.trim() || '[Your Business Name]';
  const supplierAddr = options.supplierAddress?.trim() || '[Your Registered Business Address]';
  const buyerAddr = options.buyerAddress?.trim() || '[Buyer Registered Office Address]';
  const signatory = options.signatoryName?.trim() || 'Authorized Signatory';
  const udyamLine = options.udyamNumber?.trim()
    ? `Udyam Registration No.: ${options.udyamNumber.trim()}`
    : '';

  const reminderSummaryEn =
    options.priorReminderDates.length > 0
      ? `Prior follow-up reminders were recorded on: ${options.priorReminderDates
          .slice(0, 5)
          .map((d) => formatHumanDate(d))
          .join(', ')}, to which no satisfactory payment/response has been received.`
      : 'Despite the lapse of the payment due date, payment has not been received.';

  const invoiceLinesEn = activeUnpaid
    .map(
      (inv, idx) =>
        `${idx + 1}. Invoice ${inv.invoiceNo} | Date: ${formatHumanDate(inv.invoiceDate)} | Due: ${formatHumanDate(inv.dueInfo.dueDate)} (${inv.dueInfo.daysLate} days late) | Unpaid: ${formatINR(inv.dueInfo.outstanding)}${
          eligibility.interestRight && inv.interestInfo.interest > 0
            ? ` | Est. Interest: ${formatINR(inv.interestInfo.interest, 2)}`
            : ''
        }`,
    )
    .join('\n');

  if (options.language === 'hi') {
    const msmedHi = eligibility.interestRight
      ? `\n• सूक्ष्म, लघु एवं मध्यम उद्यम विकास (MSMED) अधिनियम, 2006 की धारा 15, 16, 17 एवं 18 के अंतर्गत विलंबित भुगतान पर RBI बैंक दर (${bankRate}%) के 3 गुना (${(bankRate * 3).toFixed(2)}% वार्षिक) मासिक चक्रवृद्धि ब्याज (अनुमानित ${formatINR(interest, 2)}) तथा MSEFC (समाधान) संदर्भ का अधिकार लागू हो सकता है।`
      : '';
    const taxHi =
      eligibility.taxLever && buyer.taxAtRisk > 0
        ? `\n• आयकर अधिनियम, 1961 की धारा 43B(h) के अंतर्गत 31 मार्च के पश्चात लंबित पात्र बकाया पर कर-कटौती समय-सीमा का प्रभाव (अनुमानित ${formatINR(buyer.taxAtRisk)}) पड़ सकता है।`
        : '';
    const constHi = options.includeConstitutionalBasis
      ? `\n• संवैधानिक संदर्भ: भारत के संविधान के अनुच्छेद 19(1)(g) (व्यापार का अधिकार), अनुच्छेद 21 (आजीविका का अधिकार), तथा अनुच्छेद 300A (विधि के बिना अर्जित संपत्ति से वंचित न किए जाने का सिद्धांत) के अनुरूप संसद द्वारा अधिनियमित उपरोक्त वैधानिक उपायों के अंतर्गत यह मांग प्रस्तुत है।`
      : '';

    const subject = `विधिक मांग नोटिस (Legal Demand Notice) – संदर्भ ${noticeRef} – बकाया ${formatINR(totalDemand, interest > 0 ? 2 : 0)}`;
    const body = `विधिक मांग नोटिस (पंजीकृत डाक / ईमेल / व्हाट्सएप द्वारा — समीक्षा हेतु मसौदा)
संदर्भ संख्या: ${noticeRef}
दिनांक: ${formatHumanDate(options.today, true)}

प्रति,
${buyer.buyerName}
${buyerAddr}

प्रेषक,
${supplierName}
${supplierAddr}
${udyamLine ? `${udyamLine}\n` : ''}
विषय: ${buyer.maxDaysLate} दिनों से अधिक लंबित इनवॉइस राशि ${formatINR(totalDemand, interest > 0 ? 2 : 0)} के भुगतान हेतु औपचारिक मांग नोटिस।

महोदय/महोदया,

1. हमारे अभिलेखों के अनुसार आपको प्रदत्त माल/सेवाओं के विरुद्ध निम्नलिखित अविवादित इनवॉइस की राशि देय तिथि के ${buyer.maxDaysLate} दिन बाद भी अप्रदत्त है:

${invoiceLinesEn}

कुल अविवादित मूलधन: ${formatINR(principal)}${
      interest > 0
        ? `\nअनुमानित चक्रवृद्धि ब्याज: ${formatINR(interest, 2)}\nकुल मांग राशि (मूलधन + अनुमानित ब्याज): ${formatINR(totalDemand, 2)}`
        : ''
    }

2. पूर्व स्मरण एवं उत्तर का अभाव: ${
      options.priorReminderDates.length > 0
        ? `दिनांक ${options.priorReminderDates
            .slice(0, 5)
            .map((d) => formatHumanDate(d))
            .join(', ')} को स्मरणपत्र दर्ज किए गए थे, परंतु अभी तक कोई संतोषजनक भुगतान प्राप्त नहीं हुआ है।`
        : 'देय तिथि बीत जाने के पश्चात भी भुगतान प्राप्त नहीं हुआ है।'
    }

3. विधिक आधार:${msmedHi}${taxHi}
• भारतीय संविदा अधिनियम, 1872 (धारा 37 एवं 73) तथा सिविल प्रक्रिया संहिता, 1908 (आदेश XXXVII) के अंतर्गत संविदात्मक बकाया की वसूली।${constHi}

4. अंतिम मांग: अतः आपसे अनुरोध है कि इस नोटिस की तिथि से ${options.cureDays} दिनों के भीतर (अर्थात् ${formatHumanDate(responseDeadlineDate, true)} तक) संपूर्ण बकाया राशि का भुगतान करें या लिखित भुगतान योजना प्रस्तुत करें। निर्धारित अवधि में उत्तर या भुगतान न मिलने की स्थिति में हम ${
      eligibility.interestRight
        ? 'MSME सुविधा परिषद (MSEFC / समाधान) अथवा '
        : ''
    }सक्षम न्यायालय के समक्ष विधिक कार्यवाही आरंभ करने हेतु स्वतंत्र होंगे।

भवदीय,
${signatory}
${supplierName}

[अस्वीकरण: यह मसौदा उपयोगकर्ता द्वारा प्रदत्त अभिलेखों पर आधारित है। औपचारिक विधिक नोटिस भेजने से पूर्व किसी योग्य अधिवक्ता से समीक्षा अवश्य कराएं।]`;

    return { noticeRef, responseDeadlineDate, subject, body };
  }

  if (options.language === 'mr') {
    const msmedMr = eligibility.interestRight
      ? `\n• सूक्ष्म, लघु व मध्यम उद्योग विकास (MSMED) कायदा, 2006 कलम 15, 16, 17 व 18 अंतर्गत थकीत रकमेवर RBI बँक दराच्या (${bankRate}%) तिप्पट (${(bankRate * 3).toFixed(2)}% वार्षिक) मासिक चक्रवाढ व्याज (अंदाजे ${formatINR(interest, 2)}) व MSEFC (समाधान) तक्रारीचा पर्याय लागू होऊ शकतो.`
      : '';
    const taxMr =
      eligibility.taxLever && buyer.taxAtRisk > 0
        ? `\n• आयकर कायदा, 1961 कलम 43B(h) अंतर्गत 31 मार्चपूर्वी थकबाकी न भरल्यास संभाव्य कर-वजावट परिणाम (अंदाजे ${formatINR(buyer.taxAtRisk)}) लागू होऊ शकतो.`
        : '';
    const constMr = options.includeConstitutionalBasis
      ? `\n• घटनात्मक संदर्भ: भारतीय संविधानातील अनुच्छेद 19(1)(g) (व्यवसायाचा अधिकार), अनुच्छेद 21 (उपजीविकेचा अधिकार), आणि अनुच्छेद 300A (कायद्याच्या अधिकाराशिवाय अर्जित मालमत्तेपासून वंचित न करणे) यांच्या सुसंगत वैधानिक तरतुदींनुसार ही मागणी करण्यात येत आहे.`
      : '';

    const subject = `कायदेशीर मागणी नोटीस (Legal Demand Notice) – संदर्भ ${noticeRef} – थकबाकी ${formatINR(totalDemand, interest > 0 ? 2 : 0)}`;
    const body = `कायदेशीर मागणी नोटीस (नोंदणीकृत टपाल / ईमेल / व्हॉट्सॲपद्वारे — पुनरावलोकनासाठी मसुदा)
संदर्भ क्र.: ${noticeRef}
दिनांक: ${formatHumanDate(options.today, true)}

प्रति,
${buyer.buyerName}
${buyerAddr}

प्रेषक,
${supplierName}
${supplierAddr}
${udyamLine ? `${udyamLine}\n` : ''}
विषय: ${buyer.maxDaysLate} दिवसांपेक्षा जास्त काळ थकीत असलेल्या ${formatINR(totalDemand, interest > 0 ? 2 : 0)} रकमेसाठी औपचारिक मागणी नोटीस.

महोदय/महोदया,

1. आमच्या नोंदीनुसार आपल्याला पुरवलेल्या माल/सेवांसाठी खालील अविवादित इनव्हॉइसची रक्कम देय तारखेनंतर ${buyer.maxDaysLate} दिवस उलटूनही प्रलंबित आहे:

${invoiceLinesEn}

एकूण अविवादित मुद्दल: ${formatINR(principal)}${
      interest > 0
        ? `\nअंदाजे चक्रवाढ व्याज: ${formatINR(interest, 2)}\nएकूण मागणी रक्कम (मुद्दल + अंदाजे व्याज): ${formatINR(totalDemand, 2)}`
        : ''
    }

2. मागील पाठपुरावा व प्रतिसादाचा अभाव: ${
      options.priorReminderDates.length > 0
        ? `दिनांक ${options.priorReminderDates
            .slice(0, 5)
            .map((d) => formatHumanDate(d))
            .join(', ')} रोजी स्मरणपत्रे नोंदवली गेली आहेत, परंतु अद्याप समाधानकारक प्रतिसाद किंवा पेमेंट मिळालेले नाही.`
        : 'देय तारीख उलटूनही पेमेंट प्राप्त झालेले नाही.'
    }

3. कायदेशीर आधार:${msmedMr}${taxMr}
• भारतीय करार कायदा, 1872 (कलम 37 व 73) आणि दिवाणी प्रक्रिया संहिता, 1908 (आदेश XXXVII) अंतर्गत थकीत देयकाची वसुली.${constMr}

4. अंतिम मागणी: कृपया या नोटिशीच्या तारखेपासून ${options.cureDays} दिवसांच्या आत (म्हणजेच ${formatHumanDate(responseDeadlineDate, true)} पर्यंत) संपूर्ण थकीत रक्कम अदा करावी किंवा लेखी परतफेड वेळापत्रक कळवावे. अन्यथा आम्ही ${
      eligibility.interestRight
        ? 'MSME सुविधा परिषद (MSEFC / समाधान) किंवा '
        : ''
    }सक्षम न्यायालयात पुढील कायदेशीर कार्यवाही करण्यास बाध्य होऊ.

आपला विश्वासू,
${signatory}
${supplierName}

[अस्वीकरण: हा मसुदा वापरकर्त्याने दिलेल्या नोंदींवर आधारित आहे. औपचारिक कायदेशीर नोटीस पाठवण्यापूर्वी पात्र वकिलांचा सल्ला व पडताळणी घ्यावी.]`;

    return { noticeRef, responseDeadlineDate, subject, body };
  }

  // English formal Legal Demand Notice
  const msmedBlock = eligibility.interestRight
    ? `\n- Micro, Small and Medium Enterprises Development (MSMED) Act, 2006 (Sections 15, 16, 17 & 18): Statutory payment mandate (15 days without written agreement / max 45 days with written agreement), liability for compound interest with monthly rests at 3× RBI Bank Rate (${bankRate}% × 3 = ${(bankRate * 3).toFixed(2)}% p.a., estimated at ${formatINR(interest, 2)}), and right to seek conciliation/arbitration before the MSEFC (MSME Samadhaan).`
    : '';
  const taxBlock =
    eligibility.taxLever && buyer.taxAtRisk > 0
      ? `\n- Income Tax Act, 1961 (Section 43B(h)): Potential buyer tax-deduction timing impact on overdue dues to eligible Micro/Small suppliers crossing 31 March (estimated reference figure: ${formatINR(buyer.taxAtRisk)}; buyer should verify with its tax advisor).`
      : '';
  const constBlock = options.includeConstitutionalBasis
    ? `\n- Constitutional Context (Constitution of India): This statutory demand is issued in furtherance of lawful rights enacted by Parliament consistent with Article 19(1)(g) (freedom to carry on trade and business), Article 21 (right to livelihood of enterprise and employees), Article 300A (protection of lawfully earned property against deprivation save by authority of law), and Articles 38 & 39A (economic and timely access to justice).`
    : '';

  const subject = `LEGAL DEMAND NOTICE (${noticeRef}) – Overdue Payment of ${formatINR(totalDemand, interest > 0 ? 2 : 0)} (${buyer.maxDaysLate} days overdue)`;
  const body = `WITHOUT PREJUDICE — FORMAL LEGAL DEMAND NOTICE (DRAFT FOR REVIEW)
Mode: Registered Post AD / Speed Post / Email / WhatsApp
Notice Ref. No.: ${noticeRef}
Date: ${formatHumanDate(options.today, true)}

TO,
${buyer.buyerName}
${buyerAddr}

FROM,
${supplierName}
${supplierAddr}
${udyamLine ? `${udyamLine}\n` : ''}
SUBJECT: Final Demand Notice for unpaid undisputed invoice(s) totaling ${formatINR(totalDemand, interest > 0 ? 2 : 0)}, overdue by ${buyer.maxDaysLate} days.

Dear Sir / Madam,

1. FACTUAL BACKGROUND & UNPAID DUES
We delivered goods/services to you in accordance with agreed commercial terms, and the following undisputed invoice(s) remain unpaid for more than ${LEGAL_NOTICE_MIN_DAYS_LATE} days past their due date(s):

${invoiceLinesEn}

Total Undisputed Principal: ${formatINR(principal)}${
    interest > 0
      ? `\nEstimated Statutory Interest (as of ${formatHumanDate(options.today)}): ${formatINR(interest, 2)}\nTotal Amount Demanded (Principal + Est. Interest): ${formatINR(totalDemand, 2)}`
      : ''
  }

2. PRIOR FOLLOW-UP & NON-RESPONSE
${reminderSummaryEn}

3. APPLICABLE STATUTORY & LEGAL BASIS${msmedBlock}${taxBlock}
- Indian Contract Act, 1872 (Sections 37 & 73): Contractual obligation to discharge payment for accepted goods/services and compensation for breach/delay.
- Code of Civil Procedure, 1908 (Order XXXVII) & Commercial Courts Act, 2015: Civil recovery remedy for liquidated commercial debts.${constBlock}

4. FORMAL DEMAND & CURE PERIOD
You are hereby requested to remit the full overdue sum of ${formatINR(totalDemand, interest > 0 ? 2 : 0)} (or submit a mutually acceptable written settlement schedule) within ${options.cureDays} days from the date of this notice, i.e., on or before ${formatHumanDate(responseDeadlineDate, true)}.

Failing receipt of payment or a satisfactory written response within the aforesaid ${options.cureDays}-day period, we shall be constrained to initiate appropriate legal remedies without further notice, including ${
    eligibility.interestRight
      ? 'filing a reference before the Micro and Small Enterprises Facilitation Council (MSEFC / MSME Samadhaan) under Section 18 of the MSMED Act, 2006 and/or '
      : ''
  }instituting recovery proceedings before a competent court of law at your sole risk as to costs and consequences.

If payment has already been released, kindly share the UTR/remittance proof so we may reconcile our accounts and withdraw this notice.

Yours faithfully,

${signatory}
For ${supplierName}

[DISCLAIMER: Prepared by CredFlow from user-supplied invoice records for review and preparation only. This does not constitute formal legal advice. Please have a qualified advocate verify all figures, statutory eligibility, and limitation timelines before formal dispatch.]`;

  return { noticeRef, responseDeadlineDate, subject, body };
}
