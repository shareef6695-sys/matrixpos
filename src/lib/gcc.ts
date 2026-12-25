// Copy for the Saudi Arabia and UAE pages, in English and Arabic. Each market gets /<market> and /<market>/ar.
// Keep claims to what the app does today: see the README and docs before adding a new one.
import type { BillingCurrency } from "./plans";
import type { Lang } from "./i18n";

export type Market = "GB" | "SA" | "AE";
export type GccMarket = Exclude<Market, "GB">;

/** Sales contact for the GCC pages: the team in Saudi Arabia and our local partner. */
export const GCC_CONTACT = {
  phone: "+966 50 654 3599",
  phoneHref: "tel:+966506543599",
  whatsapp: "https://wa.me/966506543599",
  partnerEmail: "sales@horizon-sa.net",
};

export interface MarketCopy {
  /** <title>, up to 60 characters before " | MatrixPOS". */
  title: string;
  /** Meta description, up to about 160 characters. */
  description: string;
  h1: string;
  intro: string;
  cta: string;
  secondaryCta: string;
  priceNote: string;
  featuresH2: string;
  features: [string, string][];
  pricingH2: string;
  pricingSub: string;
  pricingNote: string;
  stepsH2: string;
  steps: string[];
  contactH2: string;
  contactText: string;
  contactPhone: string;
  contactWhatsapp: string;
  contactEmail: string;
  faqH2: string;
  faqs: [string, string][];
  closingH2: string;
  footerNote: string;
}

export interface MarketInfo {
  code: GccMarket;
  /** URL path of the English page. The Arabic page is this plus /ar. */
  path: string;
  country: "SA" | "AE";
  currency: BillingCurrency;
  name: Record<Lang, string>;
  copy: Record<Lang, MarketCopy>;
}

const dataEn =
  "On secure servers in the United Kingdom, backed up every night. Hosting in Riyadh is being prepared for businesses that need their data kept in the region.";
const dataAr =
  "على خوادم آمنة في المملكة المتحدة مع نسخ احتياطي كل ليلة. ونعمل على تجهيز الاستضافة في الرياض للمنشآت التي تحتاج إلى حفظ بياناتها داخل المنطقة.";

export const MARKETS: Record<GccMarket, MarketInfo> = {
  SA: {
    code: "SA",
    path: "/sa",
    country: "SA",
    currency: "SAR",
    name: { en: "Saudi Arabia", ar: "السعودية" },
    copy: {
      en: {
        title: "POS System for Saudi Arabia with ZATCA E-Invoicing",
        description:
          "Cloud POS for supermarkets and shops in Saudi Arabia: 15% VAT, ZATCA e-invoicing Phase 1 and 2, Arabic receipts. From SAR 59/month, free trial.",
        h1: "The POS system for supermarkets and shops in Saudi Arabia",
        intro:
          "MatrixPOS is a cloud point of sale that runs on the tablet, laptop or PC you already have. 15% VAT, ZATCA e-invoicing and bilingual Arabic and English receipts are built in, for baqalas, mini markets, supermarkets and retail shops across the Kingdom.",
        cta: "Start your free trial",
        secondaryCta: "See pricing",
        priceNote: "From SAR 59 a month. 14-day free trial, no card needed.",
        featuresH2: "Everything a Saudi shop needs",
        features: [
          ["ZATCA e-invoicing, Phase 1 and Phase 2", "Every sale is a simplified tax invoice with the ZATCA QR code. Register each till with ZATCA through the Fatoora portal, and its invoices are signed, stamped and reported automatically."],
          ["15% VAT done for you", "Standard, zero-rated and exempt goods, your VAT registration number checked and printed on every receipt, and refunds issued as credit notes."],
          ["ZATCA VAT return", "Every sale, refund and supplier bill posts to your accounts, and the VAT return is ready box by box (Business plan and above)."],
          ["Arabic and English", "Run the till and back office in Arabic or English, with bilingual receipts and Arabic product names."],
          ["Fast till", "Any USB or Bluetooth barcode scanner, quick keys for loose items, goods weighed and priced per kg, and scale labels."],
          ["Offers that just work", "Buy one get one free, bundles and percentage discounts, applied automatically at the till."],
          ["Keep your card machine", "Take mada, Visa and Mastercard on your bank's terminal and record each card payment at the till. MatrixPOS never takes a share of your takings."],
          ["Handles internet drops", "In Phase 1, the till keeps selling and printing receipts, then syncs every sale when it's back. Tills registered for Phase 2 need a connection, because each receipt is signed as it's issued."],
          ["Branches and stock", "One catalogue for every branch, stock per branch, transfers, suppliers, purchase orders and reports by branch."],
        ],
        pricingH2: "Simple pricing in Saudi riyals",
        pricingSub: "One flat price per business, not per till. No contracts, no setup fees and no share of your card takings.",
        pricingNote: "Pay in Saudi riyals, US dollars or pounds sterling. Yearly plans are paid up front and include 2 months free.",
        stepsH2: "Start selling today",
        steps: ["Create your business in 2 minutes and choose Saudi Arabia.", "Add your products, or import them from a spreadsheet.", "Register your tills with ZATCA and start selling on the devices you already have."],
        contactH2: "Talk to our team in Saudi Arabia",
        contactText: "Want a demo, help moving your products in, or help registering your tills with ZATCA? Call or WhatsApp our team, or email our local partner.",
        contactPhone: "Call",
        contactWhatsapp: "WhatsApp",
        contactEmail: "Email our local partner",
        faqH2: "Questions",
        faqs: [
          ["Does MatrixPOS support ZATCA e-invoicing?", "Yes, both phases. Every receipt is a simplified tax invoice with the ZATCA QR code (Phase 1). For Phase 2, you register each till with ZATCA using a code from the Fatoora portal, and from then on every invoice and credit note is signed, stamped and reported to ZATCA automatically."],
          ["Do I need a card to start?", "No. Every plan is free for 14 days and we don't ask for card details. Pick a plan when you're happy."],
          ["Do I need to buy special hardware?", "No. Use the tablet, laptop or PC you already have, with any USB or Bluetooth barcode scanner and receipt printer."],
          ["Can my staff use it in Arabic?", "Yes. Each device can switch between Arabic and English, and receipts are printed in both."],
          ["What currency do I pay in?", "Saudi riyals by default. You can also choose to pay in US dollars or pounds sterling."],
          ["Where is my data kept?", dataEn],
        ],
        closingH2: "Ready to try MatrixPOS?",
        footerNote: "Data hosted securely in the United Kingdom",
      },
      ar: {
        title: "نظام نقاط بيع في السعودية مع الفوترة الإلكترونية",
        description:
          "نظام نقاط بيع سحابي للسوبرماركت والبقالات والمحلات في السعودية: ضريبة 15%، الفوترة الإلكترونية بمرحلتيها الأولى والثانية، وإيصالات بالعربية. من 59 ريالاً شهرياً.",
        h1: "نظام نقاط البيع للسوبرماركت والمحلات في المملكة العربية السعودية",
        intro:
          "MatrixPOS نظام نقاط بيع سحابي يعمل على الجهاز اللوحي أو الحاسوب الذي لديك. ضريبة القيمة المضافة 15%، والفوترة الإلكترونية لهيئة الزكاة والضريبة والجمارك، والإيصالات بالعربية والإنجليزية، كلها مدمجة فيه. مصمم للبقالات والميني ماركت والسوبرماركت ومحلات التجزئة في جميع أنحاء المملكة.",
        cta: "ابدأ تجربتك المجانية",
        secondaryCta: "اطّلع على الأسعار",
        priceNote: "من 59 ريالاً شهرياً. تجربة مجانية لمدة 14 يوماً دون الحاجة إلى بطاقة.",
        featuresH2: "كل ما يحتاجه متجرك في السعودية",
        features: [
          ["الفوترة الإلكترونية: المرحلة الأولى والثانية", "كل عملية بيع فاتورة ضريبية مبسطة تحمل رمز QR الخاص بهيئة الزكاة والضريبة والجمارك. سجّل كل نقطة بيع لدى الهيئة عبر بوابة فاتورة، وستُوقَّع فواتيرها وتُختم وتُرسل إلى الهيئة تلقائياً."],
          ["ضريبة 15% دون عناء", "سلع خاضعة للنسبة الأساسية أو صفرية أو معفاة، والتحقق من رقمك الضريبي وطباعته على كل إيصال، وإصدار المرتجعات كإشعارات دائنة."],
          ["الإقرار الضريبي", "تُسجَّل كل عملية بيع ومرتجع وفاتورة مورد في حساباتك، ويكون الإقرار الضريبي جاهزاً بنداً بنداً (في خطة الأعمال وما فوقها)."],
          ["بالعربية والإنجليزية", "استخدم نقطة البيع ولوحة الإدارة بالعربية أو الإنجليزية، مع إيصالات ثنائية اللغة وأسماء منتجات بالعربية."],
          ["نقطة بيع سريعة", "أي قارئ باركود عبر USB أو بلوتوث، وأزرار سريعة للأصناف السائبة، والبيع بالوزن بسعر الكيلو، وملصقات الموازين."],
          ["عروض تعمل تلقائياً", "اشترِ واحداً واحصل على الثاني مجاناً، والباقات، والخصومات بالنسبة المئوية، تُطبَّق تلقائياً عند الدفع."],
          ["احتفظ بجهاز الدفع لديك", "اقبل مدى وفيزا وماستركارد على جهاز البنك لديك وسجّل كل دفعة بالبطاقة في نقطة البيع. لا يأخذ MatrixPOS أي نسبة من مبيعاتك."],
          ["عند انقطاع الإنترنت", "في المرحلة الأولى تستمر نقطة البيع في البيع وطباعة الإيصالات، ثم تُزامن كل المبيعات عند عودة الاتصال. أما نقاط البيع المسجلة في المرحلة الثانية فتحتاج إلى اتصال، لأن كل إيصال يُوقَّع عند إصداره."],
          ["الفروع والمخزون", "كتالوج واحد لكل الفروع، ومخزون لكل فرع، وتحويلات، وموردون، وأوامر شراء، وتقارير لكل فرع."],
        ],
        pricingH2: "أسعار بسيطة بالريال السعودي",
        pricingSub: "سعر ثابت واحد للمنشأة وليس لكل نقطة بيع. بلا عقود، وبلا رسوم تأسيس، وبلا نسبة من مدفوعات البطاقات.",
        pricingNote: "ادفع بالريال السعودي أو الدولار الأمريكي أو الجنيه الإسترليني. الخطط السنوية تُدفع مقدماً وتشمل شهرين مجاناً.",
        stepsH2: "ابدأ البيع اليوم",
        steps: ["أنشئ منشأتك في دقيقتين واختر المملكة العربية السعودية.", "أضف منتجاتك أو استوردها من جدول بيانات.", "سجّل نقاط البيع لدى هيئة الزكاة والضريبة والجمارك وابدأ البيع على أجهزتك الحالية."],
        contactH2: "تحدث مع فريقنا في السعودية",
        contactText: "هل تريد عرضاً توضيحياً، أو مساعدة في نقل منتجاتك، أو في تسجيل نقاط البيع لدى الهيئة؟ اتصل بفريقنا أو راسله عبر واتساب، أو راسل شريكنا المحلي بالبريد الإلكتروني.",
        contactPhone: "اتصل",
        contactWhatsapp: "واتساب",
        contactEmail: "راسل شريكنا المحلي",
        faqH2: "الأسئلة الشائعة",
        faqs: [
          ["هل يدعم MatrixPOS الفوترة الإلكترونية؟", "نعم، بمرحلتيها. كل إيصال فاتورة ضريبية مبسطة تحمل رمز QR (المرحلة الأولى). وفي المرحلة الثانية تسجّل كل نقطة بيع لدى الهيئة برمز من بوابة فاتورة، وبعدها تُوقَّع كل فاتورة وإشعار دائن وتُختم وتُرسل إلى الهيئة تلقائياً."],
          ["هل أحتاج إلى بطاقة للبدء؟", "لا. كل الخطط مجانية لمدة 14 يوماً ولا نطلب بيانات بطاقة. اختر خطتك عندما تكون راضياً."],
          ["هل أحتاج إلى أجهزة خاصة؟", "لا. استخدم الجهاز اللوحي أو الحاسوب الذي لديك، مع أي قارئ باركود وطابعة إيصالات عبر USB أو بلوتوث."],
          ["هل يستطيع موظفيّ استخدامه بالعربية؟", "نعم. يمكن تبديل كل جهاز بين العربية والإنجليزية، وتُطبع الإيصالات باللغتين."],
          ["بأي عملة أدفع؟", "بالريال السعودي افتراضياً، ويمكنك أيضاً اختيار الدفع بالدولار الأمريكي أو الجنيه الإسترليني."],
          ["أين تُحفظ بياناتي؟", dataAr],
        ],
        closingH2: "جاهز لتجربة MatrixPOS؟",
        footerNote: "البيانات مستضافة بأمان في المملكة المتحدة",
      },
    },
  },
  AE: {
    code: "AE",
    path: "/ae",
    country: "AE",
    currency: "AED",
    name: { en: "UAE", ar: "الإمارات" },
    copy: {
      en: {
        title: "POS System for UAE Supermarkets and Shops, VAT Ready",
        description:
          "Cloud POS for supermarkets and shops in the UAE: 5% VAT, tax invoices with your TRN, the FTA VAT201 return and Arabic receipts. From AED 59/month, free trial.",
        h1: "The POS system for supermarkets and shops in the UAE",
        intro:
          "MatrixPOS is a cloud point of sale that runs on the tablet, laptop or PC you already have. 5% VAT, tax invoices with your TRN and bilingual Arabic and English receipts are built in, for groceries, mini marts, supermarkets and retail shops in every emirate.",
        cta: "Start your free trial",
        secondaryCta: "See pricing",
        priceNote: "From AED 59 a month. 14-day free trial, no card needed.",
        featuresH2: "Everything a UAE shop needs",
        features: [
          ["5% VAT done for you", "Standard, zero-rated and exempt goods, with your TRN checked and printed on every receipt."],
          ["Tax invoices in Arabic and English", "Receipts and invoices are printed as tax invoices in both languages, and refunds are issued as credit notes."],
          ["VAT201 return", "Every sale, refund and supplier bill posts to your accounts, and the FTA VAT201 is ready with sales split by emirate (Business plan and above)."],
          ["Arabic and English", "Run the till and back office in Arabic or English, with Arabic product names."],
          ["Fast till", "Any USB or Bluetooth barcode scanner, quick keys for loose items, goods weighed and priced per kg, and scale labels."],
          ["Offers that just work", "Buy one get one free, bundles and percentage discounts, applied automatically at the till."],
          ["Keep your card machine", "Take Visa and Mastercard on your bank's terminal and record each card payment at the till. MatrixPOS never takes a share of your takings."],
          ["Works offline", "If the internet drops, the till keeps selling and printing receipts, then syncs every sale when it's back."],
          ["Branches and stock", "One catalogue for every branch, stock per branch, transfers, suppliers, purchase orders and reports by branch and emirate."],
        ],
        pricingH2: "Simple pricing in UAE dirhams",
        pricingSub: "One flat price per business, not per till. No contracts, no setup fees and no share of your card takings.",
        pricingNote: "Pay in UAE dirhams, US dollars or pounds sterling. Yearly plans are paid up front and include 2 months free.",
        stepsH2: "Start selling today",
        steps: ["Create your business in 2 minutes and choose the United Arab Emirates.", "Add your products, or import them from a spreadsheet.", "Add your TRN and start selling on the devices you already have."],
        contactH2: "Talk to our GCC team",
        contactText: "Want a demo or help moving your products in? Call or WhatsApp our team, or email our local partner.",
        contactPhone: "Call",
        contactWhatsapp: "WhatsApp",
        contactEmail: "Email our local partner",
        faqH2: "Questions",
        faqs: [
          ["Does MatrixPOS handle UAE VAT?", "Yes. It charges 5%, zero-rated and exempt VAT, prints your TRN on tax invoices in Arabic and English, and prepares the FTA VAT201 return from your sales and bills."],
          ["Do I need a card to start?", "No. Every plan is free for 14 days and we don't ask for card details. Pick a plan when you're happy."],
          ["Do I need to buy special hardware?", "No. Use the tablet, laptop or PC you already have, with any USB or Bluetooth barcode scanner and receipt printer."],
          ["Can my staff use it in Arabic?", "Yes. Each device can switch between Arabic and English, and receipts are printed in both."],
          ["What currency do I pay in?", "UAE dirhams by default. You can also choose to pay in US dollars or pounds sterling."],
          ["Where is my data kept?", dataEn],
        ],
        closingH2: "Ready to try MatrixPOS?",
        footerNote: "Data hosted securely in the United Kingdom",
      },
      ar: {
        title: "نظام نقاط بيع للسوبرماركت والمحلات في الإمارات",
        description:
          "نظام نقاط بيع سحابي للسوبرماركت والمحلات في الإمارات: ضريبة 5%، فواتير ضريبية برقم التسجيل الضريبي، والإقرار الضريبي VAT201، وإيصالات بالعربية. من 59 درهماً شهرياً.",
        h1: "نظام نقاط البيع للسوبرماركت والمحلات في الإمارات",
        intro:
          "MatrixPOS نظام نقاط بيع سحابي يعمل على الجهاز اللوحي أو الحاسوب الذي لديك. ضريبة القيمة المضافة 5%، والفواتير الضريبية برقم التسجيل الضريبي، والإيصالات بالعربية والإنجليزية، كلها مدمجة فيه. مصمم للبقالات والميني ماركت والسوبرماركت ومحلات التجزئة في كل الإمارات.",
        cta: "ابدأ تجربتك المجانية",
        secondaryCta: "اطّلع على الأسعار",
        priceNote: "من 59 درهماً شهرياً. تجربة مجانية لمدة 14 يوماً دون الحاجة إلى بطاقة.",
        featuresH2: "كل ما يحتاجه متجرك في الإمارات",
        features: [
          ["ضريبة 5% دون عناء", "سلع خاضعة للنسبة الأساسية أو صفرية أو معفاة، مع التحقق من رقم التسجيل الضريبي وطباعته على كل إيصال."],
          ["فواتير ضريبية بالعربية والإنجليزية", "تُطبع الإيصالات والفواتير كفواتير ضريبية باللغتين، وتصدر المرتجعات كإشعارات دائنة."],
          ["الإقرار الضريبي VAT201", "تُسجَّل كل عملية بيع ومرتجع وفاتورة مورد في حساباتك، ويكون إقرار VAT201 للهيئة الاتحادية للضرائب جاهزاً مع توزيع المبيعات حسب الإمارة (في خطة الأعمال وما فوقها)."],
          ["بالعربية والإنجليزية", "استخدم نقطة البيع ولوحة الإدارة بالعربية أو الإنجليزية، مع أسماء منتجات بالعربية."],
          ["نقطة بيع سريعة", "أي قارئ باركود عبر USB أو بلوتوث، وأزرار سريعة للأصناف السائبة، والبيع بالوزن بسعر الكيلو، وملصقات الموازين."],
          ["عروض تعمل تلقائياً", "اشترِ واحداً واحصل على الثاني مجاناً، والباقات، والخصومات بالنسبة المئوية، تُطبَّق تلقائياً عند الدفع."],
          ["احتفظ بجهاز الدفع لديك", "اقبل فيزا وماستركارد على جهاز البنك لديك وسجّل كل دفعة بالبطاقة في نقطة البيع. لا يأخذ MatrixPOS أي نسبة من مبيعاتك."],
          ["يعمل دون إنترنت", "إذا انقطع الإنترنت تستمر نقطة البيع في البيع وطباعة الإيصالات، ثم تُزامن كل المبيعات عند عودة الاتصال."],
          ["الفروع والمخزون", "كتالوج واحد لكل الفروع، ومخزون لكل فرع، وتحويلات، وموردون، وأوامر شراء، وتقارير لكل فرع وإمارة."],
        ],
        pricingH2: "أسعار بسيطة بالدرهم الإماراتي",
        pricingSub: "سعر ثابت واحد للمنشأة وليس لكل نقطة بيع. بلا عقود، وبلا رسوم تأسيس، وبلا نسبة من مدفوعات البطاقات.",
        pricingNote: "ادفع بالدرهم الإماراتي أو الدولار الأمريكي أو الجنيه الإسترليني. الخطط السنوية تُدفع مقدماً وتشمل شهرين مجاناً.",
        stepsH2: "ابدأ البيع اليوم",
        steps: ["أنشئ منشأتك في دقيقتين واختر الإمارات العربية المتحدة.", "أضف منتجاتك أو استوردها من جدول بيانات.", "أضف رقم التسجيل الضريبي وابدأ البيع على أجهزتك الحالية."],
        contactH2: "تحدث مع فريقنا في الخليج",
        contactText: "هل تريد عرضاً توضيحياً أو مساعدة في نقل منتجاتك؟ اتصل بفريقنا أو راسله عبر واتساب، أو راسل شريكنا المحلي بالبريد الإلكتروني.",
        contactPhone: "اتصل",
        contactWhatsapp: "واتساب",
        contactEmail: "راسل شريكنا المحلي",
        faqH2: "الأسئلة الشائعة",
        faqs: [
          ["هل يدعم MatrixPOS ضريبة القيمة المضافة في الإمارات؟", "نعم. يحتسب الضريبة بنسبة 5% أو صفرية أو معفاة، ويطبع رقم التسجيل الضريبي على فواتير ضريبية بالعربية والإنجليزية، ويُعدّ إقرار VAT201 من مبيعاتك وفواتيرك."],
          ["هل أحتاج إلى بطاقة للبدء؟", "لا. كل الخطط مجانية لمدة 14 يوماً ولا نطلب بيانات بطاقة. اختر خطتك عندما تكون راضياً."],
          ["هل أحتاج إلى أجهزة خاصة؟", "لا. استخدم الجهاز اللوحي أو الحاسوب الذي لديك، مع أي قارئ باركود وطابعة إيصالات عبر USB أو بلوتوث."],
          ["هل يستطيع موظفيّ استخدامه بالعربية؟", "نعم. يمكن تبديل كل جهاز بين العربية والإنجليزية، وتُطبع الإيصالات باللغتين."],
          ["بأي عملة أدفع؟", "بالدرهم الإماراتي افتراضياً، ويمكنك أيضاً اختيار الدفع بالدولار الأمريكي أو الجنيه الإسترليني."],
          ["أين تُحفظ بياناتي؟", dataAr],
        ],
        closingH2: "جاهز لتجربة MatrixPOS؟",
        footerNote: "البيانات مستضافة بأمان في المملكة المتحدة",
      },
    },
  },
};

export const GCC_MARKETS = Object.values(MARKETS);

/** The page for a market in a language: "/", "/sa", "/sa/ar". The UK page is English only. */
export function marketPath(market: Market, lang: Lang = "en"): string {
  if (market === "GB") return "/";
  const p = MARKETS[market].path;
  return lang === "ar" ? `${p}/ar` : p;
}

/** hreflang alternates shared by the home page and every market page. */
export const MARKET_ALTERNATES: Record<string, string> = {
  "en-GB": "/",
  "en-SA": "/sa",
  "ar-SA": "/sa/ar",
  "en-AE": "/ae",
  "ar-AE": "/ae/ar",
  "x-default": "/",
};

/** Pages whose language comes from the URL, not the visitor's language cookie. */
export function pathLang(pathname: string, englishOnly: string[]): Lang | null {
  const p = pathname.replace(/\/$/, "") || "/";
  if (GCC_MARKETS.some((m) => p === `${m.path}/ar`)) return "ar";
  if (p === "/" || GCC_MARKETS.some((m) => p === m.path) || englishOnly.includes(p)) return "en";
  return null;
}
