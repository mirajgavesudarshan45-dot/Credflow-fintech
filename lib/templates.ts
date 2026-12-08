import { formatHumanDate, formatINR } from './engine/dateUtils.ts';
import type { DraftChannel, DraftLanguage, ReminderStage } from './engine/types.ts';

export interface DraftFacts {
  buyerName: string;
  invoiceNos: string[];
  outstanding: number;
  daysLate: number;
  dueDate: string;
  interest: number;
  taxAtRisk: number;
  interestRight: boolean;
  taxLever: boolean;
}

type TemplateFn = (facts: DraftFacts) => string;

function invList(facts: DraftFacts): string {
  return facts.invoiceNos.join(', ');
}

function invLabelEn(facts: DraftFacts): string {
  return facts.invoiceNos.length === 1 ? `invoice ${invList(facts)}` : `invoices ${invList(facts)}`;
}

function amountText(val: number): string {
  return formatINR(val, val % 1 === 0 ? 0 : 2);
}

/**
 * Complete 30-template matrix: 5 stages (0–4) × 3 languages (en, hi, mr) × 2 channels (email, whatsapp).
 * Every template strictly respects `interestRight` and `taxLever` so no unsupported legal
 * claims are ever generated.
 */
export const REMINDER_TEMPLATES: Record<
  ReminderStage,
  Record<DraftLanguage, Record<DraftChannel, TemplateFn>>
> = {
  // ---------------------------------------------------------------------------
  // STAGE 0 — Friendly reminder (due within 3 days / upcoming)
  // ---------------------------------------------------------------------------
  0: {
    en: {
      whatsapp: (f) =>
        `Namaste ${f.buyerName} team,\n\nHope you are doing well. Just a quick friendly reminder that ${invLabelEn(f)} for ${amountText(f.outstanding)} is due on ${formatHumanDate(f.dueDate)}.\n\nPlease let us know if you need a copy of the invoice or any supporting documents. Thank you for your continued business.`,
      email: (f) =>
        `Subject: Friendly reminder: Upcoming payment due on ${formatHumanDate(f.dueDate)}\n\nDear ${f.buyerName} Team,\n\nI hope this message finds you well. This is a gentle reminder that ${invLabelEn(f)} with a balance of ${amountText(f.outstanding)} is scheduled for payment on ${formatHumanDate(f.dueDate)}.\n\nPlease let us know if you need any documents from our side to process the payment smoothly. We appreciate your partnership.\n\nWarm regards,\nAccounts Team`,
    },
    hi: {
      whatsapp: (f) =>
        `नमस्ते ${f.buyerName} टीम,\n\nआशा है आप सकुशल होंगे। यह एक विनम्र स्मरण है कि इनवॉइस ${invList(f)} की राशि ${amountText(f.outstanding)} का भुगतान ${formatHumanDate(f.dueDate)} को देय है।\n\nयदि किसी दस्तावेज़ की आवश्यकता हो तो कृपया बताएं। आपके सहयोग के लिए धन्यवाद।`,
      email: (f) =>
        `विषय: विनम्र स्मरण – भुगतान देय तिथि ${formatHumanDate(f.dueDate)}\n\nप्रिय ${f.buyerName} टीम,\n\nआशा है आप अच्छे होंगे। यह सूचना देने के लिए है कि इनवॉइस ${invList(f)} की बकाया राशि ${amountText(f.outstanding)} की देय तिथि ${formatHumanDate(f.dueDate)} है।\n\nभुगतान प्रक्रिया के लिए यदि किसी प्रति या दस्तावेज़ की ज़रूरत हो तो कृपया हमें सूचित करें। आपके निरंतर विश्वास के लिए धन्यवाद।\n\nसादर,\nलेखा विभाग`,
    },
    mr: {
      whatsapp: (f) =>
        `नमस्कार ${f.buyerName} टीम,\n\nआपण सर्व ठीक असाल अशी आशा आहे. इनव्हॉइस ${invList(f)} ची रक्कम ${amountText(f.outstanding)} देय तारीख ${formatHumanDate(f.dueDate)} रोजी आहे, याची ही एक सौम्य आठवण आहे.\n\nकाही कागदपत्रे लागल्यास कृपया कळवा. आपल्या सहकार्याबद्दल धन्यवाद.`,
      email: (f) =>
        `विषय: सौम्य आठवण – देय तारीख ${formatHumanDate(f.dueDate)}\n\nप्रिय ${f.buyerName} टीम,\n\nआशा आहे आपण कुशल असाल. इनव्हॉइस ${invList(f)} ची ${amountText(f.outstanding)} ही रक्कम ${formatHumanDate(f.dueDate)} रोजी देय होत असल्याची नम्र आठवण करून देत आहोत.\n\nपेमेंट प्रक्रियेसाठी कोणतीही प्रत किंवा माहिती हवी असल्यास कृपया कळवावे. आपल्या सहकार्याबद्दल आभारी आहोत.\n\nआपला नम्र,\nलेखा विभाग`,
    },
  },

  // ---------------------------------------------------------------------------
  // STAGE 1 — Polite reminder (1–7 days late)
  // ---------------------------------------------------------------------------
  1: {
    en: {
      whatsapp: (f) =>
        `Namaste ${f.buyerName} team,\n\nFollowing up politely on ${invLabelEn(f)} for ${amountText(f.outstanding)}, which was due on ${formatHumanDate(f.dueDate)} (${f.daysLate} days ago).\n\nCould you please share the expected payment date? If already transferred, kindly ignore this message and share the UTR. Thank you.`,
      email: (f) =>
        `Subject: Polite follow-up: ${invLabelEn(f)} (${amountText(f.outstanding)})\n\nDear ${f.buyerName} Team,\n\nWe are following up regarding ${invLabelEn(f)} for ${amountText(f.outstanding)}, which fell due on ${formatHumanDate(f.dueDate)} and is currently ${f.daysLate} days past due.\n\nCould you please confirm when the payment is scheduled? If it has already been released, kindly share the payment reference so we can update our records.\n\nWarm regards,\nAccounts Team`,
    },
    hi: {
      whatsapp: (f) =>
        `नमस्ते ${f.buyerName} टीम,\n\nइनवॉइस ${invList(f)} की बकाया राशि ${amountText(f.outstanding)} के बारे में विनम्र फॉलो-अप, जिसकी देय तिथि ${formatHumanDate(f.dueDate)} थी (${f.daysLate} दिन पहले)।\n\nकृपया संभावित भुगतान तिथि साझा करें। यदि भुगतान हो चुका है तो कृपया UTR नंबर भेजें। धन्यवाद।`,
      email: (f) =>
        `विषय: भुगतान हेतु विनम्र फॉलो-अप – इनवॉइस ${invList(f)}\n\nप्रिय ${f.buyerName} टीम,\n\nइनवॉइस ${invList(f)} की राशि ${amountText(f.outstanding)} की देय तिथि ${formatHumanDate(f.dueDate)} थी, जो अब ${f.daysLate} दिन विलंबित है।\n\nकृपया भुगतान की संभावित तिथि की पुष्टि करें। यदि राशि पहले ही भेजी जा चुकी है, तो कृपया संदर्भ संख्या साझा करें ताकि हम अपने खाते अपडेट कर सकें।\n\nसादर,\nलेखा विभाग`,
    },
    mr: {
      whatsapp: (f) =>
        `नमस्कार ${f.buyerName} टीम,\n\nइनव्हॉइस ${invList(f)} ची रक्कम ${amountText(f.outstanding)} (${formatHumanDate(f.dueDate)} रोजी देय, ${f.daysLate} दिवस उशीर) याबाबत नम्र आठवण.\n\nकृपया पेमेंटची अपेक्षित तारीख कळवाल का? रक्कम पाठवली असल्यास कृपया UTR क्रमांक शेअर करा. धन्यवाद.`,
      email: (f) =>
        `विषय: पेमेंटबाबत नम्र आठवण – इनव्हॉइस ${invList(f)}\n\nप्रिय ${f.buyerName} टीम,\n\nइनव्हॉइस ${invList(f)} ची ${amountText(f.outstanding)} ही रक्कम ${formatHumanDate(f.dueDate)} रोजी देय होती आणि सध्या ${f.daysLate} दिवस प्रलंबित आहे.\n\nकृपया पेमेंट केव्हा अपेक्षित आहे ते कळवावे. पेमेंट आधीच केले असल्यास कृपया संदर्भ क्रमांक पाठवावा.\n\nआपला नम्र,\nलेखा विभाग`,
    },
  },

  // ---------------------------------------------------------------------------
  // STAGE 2 — Firm reminder (8–30 days late)
  // Mentions statutory due date & interest ONLY when interestRight is true.
  // ---------------------------------------------------------------------------
  2: {
    en: {
      whatsapp: (f) => {
        const interestNote =
          f.interestRight && f.interest > 0
            ? ` Please note that under the MSMED Act, estimated delayed-payment interest currently stands at ${amountText(f.interest)} on this overdue balance.`
            : '';
        return `Namaste ${f.buyerName} team,\n\nWe need your support in clearing ${invLabelEn(f)} for ${amountText(f.outstanding)}, overdue by ${f.daysLate} days since ${formatHumanDate(f.dueDate)}.${interestNote}\n\nTimely release helps us meet our monthly operational and supplier commitments. Kindly confirm a payment date this week.`;
      },
      email: (f) => {
        const interestPara =
          f.interestRight && f.interest > 0
            ? `\nPlease note that based on the applicable statutory due date of ${formatHumanDate(f.dueDate)}, estimated compound interest under the MSMED Act is currently approximately ${amountText(f.interest)}. We would much prefer to settle the principal smoothly without any further accrual.\n`
            : '';
        return `Subject: Payment overdue (${f.daysLate} days): ${invLabelEn(f)} – ${amountText(f.outstanding)}\n\nDear ${f.buyerName} Team,\n\nThis is a reminder that ${invLabelEn(f)} for ${amountText(f.outstanding)} remains unpaid ${f.daysLate} days past its due date of ${formatHumanDate(f.dueDate)}.${interestPara}\nWe request you to prioritize this clearance and confirm the exact remittance date within the next two working days.\n\nThank you for your prompt attention.\n\nRegards,\nAccounts Team`;
      },
    },
    hi: {
      whatsapp: (f) => {
        const interestNote =
          f.interestRight && f.interest > 0
            ? ` कृपया ध्यान दें कि MSMED अधिनियम के अंतर्गत इस विलंबित राशि पर अनुमानित ब्याज लगभग ${amountText(f.interest)} बनता है।`
            : '';
        return `नमस्ते ${f.buyerName} टीम,\n\nइनवॉइस ${invList(f)} की बकाया राशि ${amountText(f.outstanding)} (${formatHumanDate(f.dueDate)} से ${f.daysLate} दिन विलंबित) के शीघ्र भुगतान हेतु अनुरोध है।${interestNote}\n\nकृपया इस सप्ताह भुगतान की निश्चित तिथि बताएं। आपके सहयोग के लिए धन्यवाद।`;
      },
      email: (f) => {
        const interestPara =
          f.interestRight && f.interest > 0
            ? `\nकृपया ध्यान दें कि ${formatHumanDate(f.dueDate)} की वैधानिक देय तिथि के अनुसार MSMED अधिनियम के तहत अनुमानित ब्याज लगभग ${amountText(f.interest)} है। हम बिना अतिरिक्त विलंब के मूल राशि का सुचारु निपटान चाहते हैं।\n`
            : '';
        return `विषय: लंबित भुगतान (${f.daysLate} दिन विलंब) – इनवॉइस ${invList(f)}\n\nप्रिय ${f.buyerName} टीम,\n\nइनवॉइस ${invList(f)} की राशि ${amountText(f.outstanding)} देय तिथि ${formatHumanDate(f.dueDate)} के ${f.daysLate} दिन बाद भी लंबित है।${interestPara}\nअनुरोध है कि इस भुगतान को प्राथमिकता दें और आगामी दो कार्य दिवसों में भुगतान की निश्चित तिथि की पुष्टि करें।\n\nसादर,\nलेखा विभाग`;
      },
    },
    mr: {
      whatsapp: (f) => {
        const interestNote =
          f.interestRight && f.interest > 0
            ? ` कृपया नोंद घ्या की MSMED कायद्यानुसार या थकीत रकमेवर अंदाजे व्याज ${amountText(f.interest)} इतके होते.`
            : '';
        return `नमस्कार ${f.buyerName} टीम,\n\nइनव्हॉइस ${invList(f)} ची रक्कम ${amountText(f.outstanding)} (${formatHumanDate(f.dueDate)} पासून ${f.daysLate} दिवस थकीत) लवकरात लवकर अदा करण्याची विनंती आहे.${interestNote}\n\nकृपया या आठवड्यातील निश्चित पेमेंट तारीख कळवावी. धन्यवाद.`;
      },
      email: (f) => {
        const interestPara =
          f.interestRight && f.interest > 0
            ? `\nकृपया नोंद घ्या की ${formatHumanDate(f.dueDate)} या देय तारखेनुसार MSMED कायद्यांतर्गत अंदाजे व्याज सध्या ${amountText(f.interest)} इतके आहे. अतिरिक्त वाढ होण्यापूर्वी मूळ रक्कम सुरळीतपणे जमा व्हावी अशी आमची अपेक्षा आहे.\n`
            : '';
        return `विषय: थकीत पेमेंट स्मरणपत्र (${f.daysLate} दिवस उशीर) – इनव्हॉइस ${invList(f)}\n\nप्रिय ${f.buyerName} टीम,\n\nइनव्हॉइस ${invList(f)} ची ${amountText(f.outstanding)} ही रक्कम ${formatHumanDate(f.dueDate)} च्या देय तारखेनंतर ${f.daysLate} दिवस प्रलंबित आहे.${interestPara}\nकृपया या पेमेंटला प्राधान्य देऊन पुढील दोन कामकाजाच्या दिवसांत निश्चित तारीख कळवावी.\n\nआपला नम्र,\nलेखा विभाग`;
      },
    },
  },

  // ---------------------------------------------------------------------------
  // STAGE 3 — Tax reminder / Senior escalation (>30d late or 43B(h) window)
  // Mentions Section 43B(h) ONLY when taxLever is true; interest ONLY when interestRight is true.
  // ---------------------------------------------------------------------------
  3: {
    en: {
      whatsapp: (f) => {
        const taxNote =
          f.taxLever && f.taxAtRisk > 0
            ? ` Also, as a registered Micro/Small supplier, settling before 31 March helps avoid potential Section 43B(h) tax-deduction deferral (estimated impact around ${amountText(f.taxAtRisk)}).`
            : '';
        const intNote =
          f.interestRight && f.interest > 0
            ? ` Estimated delayed-payment interest is ${amountText(f.interest)}.`
            : '';
        return `Namaste ${f.buyerName} team,\n\nChecking in urgently on ${invLabelEn(f)} for ${amountText(f.outstanding)}, now ${f.daysLate} days past due (${formatHumanDate(f.dueDate)}).${intNote}${taxNote}\n\nWe value our long-term relationship and would appreciate a quick call today to finalize a payment date.`;
      },
      email: (f) => {
        const taxPara =
          f.taxLever && f.taxAtRisk > 0
            ? `\nFor your accounts team's planning, settling eligible overdue Micro/Small supplier dues in time may help avoid potential income-tax deduction timing impacts under Section 43B(h) (estimated at approximately ${amountText(f.taxAtRisk)}; please confirm with your tax advisor).\n`
            : '';
        const intPara =
          f.interestRight && f.interest > 0
            ? ` Estimated MSMED delayed-payment interest as of today is approximately ${amountText(f.interest)}.`
            : '';
        return `Subject: Urgent payment closure request: ${invLabelEn(f)} (${amountText(f.outstanding)})\n\nDear ${f.buyerName} Team,\n\nDespite earlier follow-ups, ${invLabelEn(f)} for ${amountText(f.outstanding)} remains pending ${f.daysLate} days past the due date of ${formatHumanDate(f.dueDate)}.${intPara}${taxPara}\nWe greatly value our relationship with your organization. Could we schedule a brief call this week or receive a firm payment commitment date to close this smoothly?\n\nRegards,\nAccounts & Management`;
      },
    },
    hi: {
      whatsapp: (f) => {
        const taxNote =
          f.taxLever && f.taxAtRisk > 0
            ? ` साथ ही, 31 मार्च से पहले भुगतान करने से आयकर अधिनियम की धारा 43B(h) के संभावित कर-कटौती प्रभाव (अनुमानित ${amountText(f.taxAtRisk)}) से बचने में मदद मिल सकती है।`
            : '';
        const intNote =
          f.interestRight && f.interest > 0
            ? ` अनुमानित विलंब ब्याज ${amountText(f.interest)} है।`
            : '';
        return `नमस्ते ${f.buyerName} टीम,\n\nइनवॉइस ${invList(f)} की राशि ${amountText(f.outstanding)} अब ${formatHumanDate(f.dueDate)} से ${f.daysLate} दिन विलंबित है।${intNote}${taxNote}\n\nहम अपने व्यावसायिक संबंध को महत्व देते हैं। कृपया आज एक संक्षिप्त कॉल पर भुगतान तिथि तय करें।`;
      },
      email: (f) => {
        const taxPara =
          f.taxLever && f.taxAtRisk > 0
            ? `\nआपकी लेखा टीम की सुविधा के लिए: पात्र सूक्ष्म/लघु आपूर्तिकर्ता बकाया का समय पर निपटान करने से धारा 43B(h) के अंतर्गत संभावित कर-कटौती विलंब (अनुमानित ${amountText(f.taxAtRisk)}, कृपया अपने कर सलाहकार से पुष्टि करें) से बचा जा सकता है।\n`
            : '';
        const intPara =
          f.interestRight && f.interest > 0
            ? ` आज तक का अनुमानित MSMED ब्याज लगभग ${amountText(f.interest)} है।`
            : '';
        return `विषय: आवश्यक भुगतान निपटान अनुरोध – इनवॉइस ${invList(f)}\n\nप्रिय ${f.buyerName} टीम,\n\nपिछले स्मरणपत्रों के बावजूद इनवॉइस ${invList(f)} की बकाया राशि ${amountText(f.outstanding)} देय तिथि ${formatHumanDate(f.dueDate)} के ${f.daysLate} दिन बाद भी लंबित है।${intPara}${taxPara}\nहम आपके साथ अपने दीर्घकालिक संबंध का सम्मान करते हैं। कृपया इस मामले के सुचारु समाधान हेतु निश्चित भुगतान तिथि साझा करें या संक्षिप्त बातचीत के लिए समय दें।\n\nसादर,\nप्रबंधन एवं लेखा विभाग`;
      },
    },
    mr: {
      whatsapp: (f) => {
        const taxNote =
          f.taxLever && f.taxAtRisk > 0
            ? ` तसेच, 31 मार्चपूर्वी पेमेंट केल्यास कलम 43B(h) अंतर्गत संभाव्य कर-वजावट परिणामापासून (अंदाजे ${amountText(f.taxAtRisk)}) बचाव होण्यास मदत होऊ शकते.`
            : '';
        const intNote =
          f.interestRight && f.interest > 0
            ? ` अंदाजे व्याज ${amountText(f.interest)} आहे.`
            : '';
        return `नमस्कार ${f.buyerName} टीम,\n\nइनव्हॉइस ${invList(f)} ची रक्कम ${amountText(f.outstanding)} आता ${formatHumanDate(f.dueDate)} पासून ${f.daysLate} दिवस थकीत आहे.${intNote}${taxNote}\n\nआपल्या व्यावसायिक संबंधांना आम्ही महत्त्व देतो. कृपया आज एका छोट्या कॉलवर पेमेंटची तारीख निश्चित करावी.`;
      },
      email: (f) => {
        const taxPara =
          f.taxLever && f.taxAtRisk > 0
            ? `\nआपल्या लेखा विभागाच्या माहितीसाठी: पात्र सूक्ष्म/लघु पुरवठादाराची थकीत रक्कम वेळेत अदा केल्यास आयकर कलम 43B(h) अंतर्गत संभाव्य कर-वजावट परिणाम (अंदाजे ${amountText(f.taxAtRisk)}; कृपया आपल्या कर सल्लागाराशी खात्री करावी) टाळता येऊ शकतो.\n`
            : '';
        const intPara =
          f.interestRight && f.interest > 0
            ? ` आजपर्यंतचे अंदाजे MSMED व्याज ${amountText(f.interest)} आहे.`
            : '';
        return `विषय: तातडीची पेमेंट विनंती – इनव्हॉइस ${invList(f)}\n\nप्रिय ${f.buyerName} टीम,\n\nमागील पाठपुराव्यानंतरही इनव्हॉइस ${invList(f)} ची ${amountText(f.outstanding)} ही रक्कम ${formatHumanDate(f.dueDate)} नंतर ${f.daysLate} दिवस प्रलंबित आहे.${intPara}${taxPara}\nआपल्यासोबतच्या दीर्घकालीन संबंधांचा आम्हाला आदर आहे. कृपया हे प्रकरण सौहार्दपूर्णपणे निकाली काढण्यासाठी निश्चित पेमेंट तारीख कळवावी.\n\nआपला नम्र,\nव्यवस्थापन व लेखा विभाग`;
      },
    },
  },

  // ---------------------------------------------------------------------------
  // STAGE 4 — Legal step / Final pre-escalation notice (>60d or High risk >45d)
  // Avoids legal entitlement wording when interestRight is false.
  // ---------------------------------------------------------------------------
  4: {
    en: {
      whatsapp: (f) => {
        const legalNote = f.interestRight
          ? ` (plus estimated delayed-payment interest of ${amountText(f.interest)}). Before we prepare our records for formal dispute resolution under the MSMED framework, we want to give you an opportunity to settle amicably.`
          : `. Before escalating this internally for formal recovery review, we would prefer to resolve this amicably with you.`;
        return `Namaste ${f.buyerName} team,\n\nFinal pre-escalation reminder regarding ${invLabelEn(f)} for ${amountText(f.outstanding)}, overdue by ${f.daysLate} days since ${formatHumanDate(f.dueDate)}${legalNote}\n\nPlease confirm a payment schedule within 7 days.`;
      },
      email: (f) => {
        const legalBlock = f.interestRight
          ? `\nEstimated MSMED compound interest on the overdue principal currently stands at approximately ${amountText(f.interest)}.${
              f.taxLever && f.taxAtRisk > 0
                ? ` In addition, overdue dues may carry Section 43B(h) tax-deduction implications (estimated around ${amountText(f.taxAtRisk)}).`
                : ''
            }\n\nWe strongly prefer an amicable commercial settlement rather than escalating this matter to formal conciliation under the MSMED Facilitation Council (Samadhaan).\n`
          : `\nWe strongly prefer an amicable commercial settlement before escalating this overdue balance for formal recovery review.\n`;
        return `Subject: Final notice prior to escalation: ${invLabelEn(f)} (${amountText(f.outstanding)})\n\nDear ${f.buyerName} Team,\n\nThis is a formal reminder that ${invLabelEn(f)} totaling ${amountText(f.outstanding)} has remained unpaid for ${f.daysLate} days past the due date of ${formatHumanDate(f.dueDate)}.${legalBlock}\nWe request confirmation of full payment or an agreed repayment schedule within 7 days of this message.\n\nSincerely,\nManagement`;
      },
    },
    hi: {
      whatsapp: (f) => {
        const legalNote = f.interestRight
          ? ` (तथा अनुमानित ब्याज ${amountText(f.interest)})। औपचारिक MSMED समाधान प्रक्रिया के लिए दस्तावेज़ तैयार करने से पहले हम आपसी सहमति से निपटान चाहते हैं।`
          : `। औपचारिक समीक्षा से पहले हम इसे आपसी सहमति से सुलझाना चाहते हैं।`;
        return `नमस्ते ${f.buyerName} टीम,\n\nइनवॉइस ${invList(f)} की बकाया राशि ${amountText(f.outstanding)} (${formatHumanDate(f.dueDate)} से ${f.daysLate} दिन विलंबित) हेतु अंतिम स्मरणपत्र${legalNote}\n\nकृपया 7 दिनों के भीतर भुगतान योजना की पुष्टि करें।`;
      },
      email: (f) => {
        const legalBlock = f.interestRight
          ? `\nविलंबित मूल राशि पर अनुमानित MSMED ब्याज लगभग ${amountText(f.interest)} है।${
              f.taxLever && f.taxAtRisk > 0
                ? ` साथ ही धारा 43B(h) के अंतर्गत संभावित कर प्रभाव लगभग ${amountText(f.taxAtRisk)} अनुमानित है।`
                : ''
            }\n\nऔपचारिक MSMED सुलह प्रक्रिया (समाधान) में जाने से पहले हम सौहार्दपूर्ण व्यावसायिक निपटान को प्राथमिकता देते हैं।\n`
          : `\nऔपचारिक वसूली समीक्षा से पहले हम सौहार्दपूर्ण व्यावसायिक निपटान को प्राथमिकता देते हैं।\n`;
        return `विषय: अंतिम स्मरणपत्र – इनवॉइस ${invList(f)} (${amountText(f.outstanding)})\n\nप्रिय ${f.buyerName} टीम,\n\nयह औपचारिक सूचना है कि इनवॉइस ${invList(f)} की कुल राशि ${amountText(f.outstanding)} देय तिथि ${formatHumanDate(f.dueDate)} के ${f.daysLate} दिन बाद भी अप्रदत्त है।${legalBlock}\nकृपया 7 दिनों के भीतर पूर्ण भुगतान या स्वीकृत भुगतान योजना की पुष्टि करें।\n\nभवदीय,\nप्रबंधन`;
      },
    },
    mr: {
      whatsapp: (f) => {
        const legalNote = f.interestRight
          ? ` (अधिक अंदाजे व्याज ${amountText(f.interest)}). औपचारिक MSMED समेट प्रक्रियेपूर्वी (समाधान) हे प्रकरण परस्पर सहमतीने निकाली काढण्याची आमची इच्छा आहे.`
          : `. औपचारिक पुनरावलोकनापूर्वी हे प्रकरण परस्पर सहमतीने निकाली काढण्याची आमची इच्छा आहे.`;
        return `नमस्कार ${f.buyerName} टीम,\n\nइनव्हॉइस ${invList(f)} ची रक्कम ${amountText(f.outstanding)} (${formatHumanDate(f.dueDate)} पासून ${f.daysLate} दिवस थकीत) याबाबत अंतिम स्मरणपत्र${legalNote}\n\nकृपया 7 दिवसांत पेमेंट वेळापत्रकाची खात्री द्यावी.`;
      },
      email: (f) => {
        const legalBlock = f.interestRight
          ? `\nथकीत मूळ रकमेवर अंदाजे MSMED व्याज सध्या ${amountText(f.interest)} इतके आहे.${
              f.taxLever && f.taxAtRisk > 0
                ? ` तसेच कलम 43B(h) अंतर्गत संभाव्य कर परिणाम अंदाजे ${amountText(f.taxAtRisk)} इतका असू शकतो.`
                : ''
            }\n\nऔपचारिक MSMED समाधान प्रक्रियेकडे जाण्यापूर्वी सौहार्दपूर्ण तडजोड करण्यास आमचे प्राधान्य आहे.\n`
          : `\nऔपचारिक वसुली प्रक्रियेकडे जाण्यापूर्वी सौहार्दपूर्ण तडजोड करण्यास आमचे प्राधान्य आहे.\n`;
        return `विषय: अंतिम स्मरणपत्र – इनव्हॉइस ${invList(f)} (${amountText(f.outstanding)})\n\nप्रिय ${f.buyerName} टीम,\n\nइनव्हॉइस ${invList(f)} ची एकूण ${amountText(f.outstanding)} ही रक्कम ${formatHumanDate(f.dueDate)} नंतर ${f.daysLate} दिवस प्रलंबित असल्याची औपचारिक नोंद देत आहोत.${legalBlock}\nकृपया 7 दिवसांत संपूर्ण पेमेंट किंवा मान्य परतफेड वेळापत्रकाची पुष्टि करावी.\n\nआपला विश्वासू,\nव्यवस्थापन`;
      },
    },
  },
};

export function renderLocalTemplate(
  stage: ReminderStage,
  language: DraftLanguage,
  channel: DraftChannel,
  facts: DraftFacts,
): string {
  const fn = REMINDER_TEMPLATES[stage][language][channel];
  return fn(facts);
}
