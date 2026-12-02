/**
 * Countries MatrixPOS sells in, and what each one means for a business: its tax rates, currency, time zone and
 * the wording tax authorities expect. A business picks its country once; everything else follows from it.
 * Pure (no server imports), so the till uses it too.
 */

export type VatCode = "STANDARD" | "REDUCED" | "ZERO" | "EXEMPT";
export type CountryCode = "GB" | "SA" | "AE" | "BH" | "OM" | "QA" | "KW";
export type CurrencyCode = "GBP" | "SAR" | "AED" | "BHD" | "OMR" | "QAR" | "KWD" | "USD" | "EUR";

export interface Currency {
  code: CurrencyCode;
  /** Digits after the decimal point. Money is stored as integers in this many minor units (pence, halalas, fils...). */
  decimals: number;
  /** Printed before the amount in English. */
  symbol: string;
  /** Printed after the amount in Arabic. */
  symbolAr: string;
  name: string;
}

export const CURRENCIES: Record<CurrencyCode, Currency> = {
  GBP: { code: "GBP", decimals: 2, symbol: "£", symbolAr: "جنيه", name: "Pound sterling" },
  SAR: { code: "SAR", decimals: 2, symbol: "SAR ", symbolAr: "ر.س", name: "Saudi riyal" },
  AED: { code: "AED", decimals: 2, symbol: "AED ", symbolAr: "د.إ", name: "UAE dirham" },
  BHD: { code: "BHD", decimals: 3, symbol: "BHD ", symbolAr: "د.ب", name: "Bahraini dinar" },
  OMR: { code: "OMR", decimals: 3, symbol: "OMR ", symbolAr: "ر.ع", name: "Omani rial" },
  QAR: { code: "QAR", decimals: 2, symbol: "QAR ", symbolAr: "ر.ق", name: "Qatari riyal" },
  KWD: { code: "KWD", decimals: 3, symbol: "KWD ", symbolAr: "د.ك", name: "Kuwaiti dinar" },
  USD: { code: "USD", decimals: 2, symbol: "$", symbolAr: "دولار", name: "US dollar" },
  EUR: { code: "EUR", decimals: 2, symbol: "€", symbolAr: "يورو", name: "Euro" },
};

export function currency(code: string | null | undefined): Currency {
  return CURRENCIES[(code ?? "GBP").toUpperCase() as CurrencyCode] ?? CURRENCIES.GBP;
}

export interface Country {
  code: CountryCode;
  name: string;
  nameAr: string;
  /** Businesses can sign up in this country. The others are defined so their rules are ready when we launch there. */
  launched: boolean;
  currency: CurrencyCode;
  timeZone: string;
  /** Whether the country has VAT at all (Qatar and Kuwait don't yet). */
  hasVat: boolean;
  /** Rate in basis points for each VAT code the country uses (2000 = 20%). Codes it doesn't use are missing. */
  rates: Partial<Record<VatCode, number>>;
  /** What the business's tax number is called on receipts and invoices. */
  taxIdLabel: string;
  taxIdLabelAr: string;
  /** Example shown as a placeholder, and the pattern a valid number matches. */
  taxIdExample: string;
  taxIdPattern: RegExp;
  /** Receipt and invoice wording. */
  receiptTitle: string;
  receiptTitleAr: string;
  /** Receipts and invoices are printed in English and Arabic. */
  bilingual: boolean;
  /** Saudi ZATCA e-invoicing (Fatoora): QR code on every receipt, and Phase 2 signing and reporting. */
  zatca: boolean;
  /** The tax authority, for help text. */
  authority: string;
  dateLocale: string;
}

export const COUNTRIES: Record<CountryCode, Country> = {
  GB: {
    code: "GB", name: "United Kingdom", nameAr: "المملكة المتحدة", launched: true, currency: "GBP", timeZone: "Europe/London",
    hasVat: true, rates: { STANDARD: 2000, REDUCED: 500, ZERO: 0, EXEMPT: 0 },
    taxIdLabel: "VAT number", taxIdLabelAr: "رقم ضريبة القيمة المضافة", taxIdExample: "GB123456789", taxIdPattern: /^(GB)?(\d{9}|\d{12})$/,
    receiptTitle: "VAT receipt", receiptTitleAr: "إيصال ضريبي", bilingual: false, zatca: false, authority: "HMRC", dateLocale: "en-GB",
  },
  SA: {
    code: "SA", name: "Saudi Arabia", nameAr: "المملكة العربية السعودية", launched: true, currency: "SAR", timeZone: "Asia/Riyadh",
    hasVat: true, rates: { STANDARD: 1500, ZERO: 0, EXEMPT: 0 },
    taxIdLabel: "VAT registration number", taxIdLabelAr: "الرقم الضريبي", taxIdExample: "300000000000003", taxIdPattern: /^3\d{13}3$/,
    receiptTitle: "Simplified tax invoice", receiptTitleAr: "فاتورة ضريبية مبسطة", bilingual: true, zatca: true, authority: "ZATCA", dateLocale: "en-GB",
  },
  AE: {
    code: "AE", name: "United Arab Emirates", nameAr: "الإمارات العربية المتحدة", launched: true, currency: "AED", timeZone: "Asia/Dubai",
    hasVat: true, rates: { STANDARD: 500, ZERO: 0, EXEMPT: 0 },
    taxIdLabel: "TRN", taxIdLabelAr: "رقم التسجيل الضريبي", taxIdExample: "100000000000003", taxIdPattern: /^1\d{14}$/,
    receiptTitle: "Tax invoice", receiptTitleAr: "فاتورة ضريبية", bilingual: true, zatca: false, authority: "Federal Tax Authority", dateLocale: "en-GB",
  },
  BH: {
    code: "BH", name: "Bahrain", nameAr: "البحرين", launched: false, currency: "BHD", timeZone: "Asia/Bahrain",
    hasVat: true, rates: { STANDARD: 1000, ZERO: 0, EXEMPT: 0 },
    taxIdLabel: "VAT account number", taxIdLabelAr: "رقم حساب ضريبة القيمة المضافة", taxIdExample: "200000000000002", taxIdPattern: /^\d{15}$/,
    receiptTitle: "Tax invoice", receiptTitleAr: "فاتورة ضريبية", bilingual: true, zatca: false, authority: "National Bureau for Revenue", dateLocale: "en-GB",
  },
  OM: {
    code: "OM", name: "Oman", nameAr: "عُمان", launched: false, currency: "OMR", timeZone: "Asia/Muscat",
    hasVat: true, rates: { STANDARD: 500, ZERO: 0, EXEMPT: 0 },
    taxIdLabel: "VATIN", taxIdLabelAr: "الرقم الضريبي", taxIdExample: "OM1100000000", taxIdPattern: /^OM\d{10}$/,
    receiptTitle: "Tax invoice", receiptTitleAr: "فاتورة ضريبية", bilingual: true, zatca: false, authority: "Tax Authority", dateLocale: "en-GB",
  },
  QA: {
    code: "QA", name: "Qatar", nameAr: "قطر", launched: false, currency: "QAR", timeZone: "Asia/Qatar",
    hasVat: false, rates: { EXEMPT: 0 },
    taxIdLabel: "Tax ID", taxIdLabelAr: "الرقم الضريبي", taxIdExample: "", taxIdPattern: /^.*$/,
    receiptTitle: "Receipt", receiptTitleAr: "إيصال", bilingual: true, zatca: false, authority: "General Tax Authority", dateLocale: "en-GB",
  },
  KW: {
    code: "KW", name: "Kuwait", nameAr: "الكويت", launched: false, currency: "KWD", timeZone: "Asia/Kuwait",
    hasVat: false, rates: { EXEMPT: 0 },
    taxIdLabel: "Tax ID", taxIdLabelAr: "الرقم الضريبي", taxIdExample: "", taxIdPattern: /^.*$/,
    receiptTitle: "Receipt", receiptTitleAr: "إيصال", bilingual: true, zatca: false, authority: "Ministry of Finance", dateLocale: "en-GB",
  },
};

export const LAUNCHED_COUNTRIES = Object.values(COUNTRIES).filter((c) => c.launched);

export function country(code: string | null | undefined): Country {
  return COUNTRIES[(code ?? "GB").toUpperCase() as CountryCode] ?? COUNTRIES.GB;
}

/** The VAT codes a business in this country can put on a product. */
export function vatCodesFor(c: Country): VatCode[] {
  return (["STANDARD", "REDUCED", "ZERO", "EXEMPT"] as VatCode[]).filter((v) => v in c.rates);
}

/** Rate table for pricing. A code the country doesn't use falls back to its standard rate, so a stray product is never undertaxed. */
export function vatRatesFor(c: Country): Record<VatCode, number> {
  const std = c.rates.STANDARD ?? 0;
  return { STANDARD: std, REDUCED: c.rates.REDUCED ?? std, ZERO: c.rates.ZERO ?? 0, EXEMPT: 0 };
}

export function vatLabel(code: VatCode, rates: Record<VatCode, number>): string {
  if (code === "EXEMPT") return "Exempt";
  const pct = `${rates[code] / 100}%`;
  return code === "STANDARD" ? `Standard ${pct}` : code === "REDUCED" ? `Reduced ${pct}` : `Zero ${pct}`;
}

export function vatLabelAr(code: VatCode, rates: Record<VatCode, number>): string {
  if (code === "EXEMPT") return "معفى";
  const pct = `${rates[code] / 100}%`;
  return code === "STANDARD" ? `أساسي ${pct}` : code === "REDUCED" ? `مخفض ${pct}` : `صفري ${pct}`;
}

/** Everything about a business's money that formatting and pricing need. Small enough to send to the till. */
export interface Region {
  country: CountryCode;
  currency: CurrencyCode;
  decimals: number;
  timeZone: string;
  rates: Record<VatCode, number>;
}

export function regionFor(countryCode: string | null | undefined, currencyCode?: string | null): Region {
  const c = country(countryCode);
  const cur = currency(currencyCode ?? c.currency);
  return { country: c.code, currency: cur.code, decimals: cur.decimals, timeZone: c.timeZone, rates: vatRatesFor(c) };
}

export const UK: Region = regionFor("GB");

/** Format integer minor units, e.g. 123456 → "£1,234.56", "SAR 1,234.56", "BHD 1,234.560". */
export function formatMoney(minor: number, code: string = "GBP"): string {
  const cur = currency(code);
  const sign = minor < 0 ? "-" : "";
  const abs = Math.abs(Math.round(minor));
  const unit = 10 ** cur.decimals;
  const whole = Math.floor(abs / unit).toLocaleString("en-GB");
  const frac = cur.decimals ? `.${String(abs % unit).padStart(cur.decimals, "0")}` : "";
  return `${sign}${cur.symbol}${whole}${frac}`;
}

/** Arabic receipt form, e.g. "1,234.56 ر.س". Western digits, as ZATCA and most GCC receipts use. */
export function formatMoneyAr(minor: number, code: string = "SAR"): string {
  const cur = currency(code);
  const sign = minor < 0 ? "-" : "";
  const abs = Math.abs(Math.round(minor));
  const unit = 10 ** cur.decimals;
  const frac = cur.decimals ? `.${String(abs % unit).padStart(cur.decimals, "0")}` : "";
  return `${sign}${Math.floor(abs / unit).toLocaleString("en-GB")}${frac} ${cur.symbolAr}`;
}

/** Plain decimal string with no symbol, e.g. 1500 SAR halalas → "15.00". For CSV, XML and QR codes. */
export function toDecimal(minor: number, code: string = "GBP"): string {
  const d = currency(code).decimals;
  const sign = minor < 0 ? "-" : "";
  const abs = Math.abs(Math.round(minor));
  const unit = 10 ** d;
  return `${sign}${Math.floor(abs / unit)}${d ? "." + String(abs % unit).padStart(d, "0") : ""}`;
}

/** Parse "1.99", "£1.99", "SAR 12.5", "1.250" into minor units of the currency. Returns null if invalid. */
export function parseMoney(input: string, code: string = "GBP"): number | null {
  const cur = currency(code);
  let s = input.trim().replace(/[,\s£$€]/g, "").replace(new RegExp(`^${cur.code}`, "i"), "").replace(cur.symbolAr, "");
  if (!s) return null;
  if (cur.code === "GBP" && /^-?\d+p$/i.test(s)) return parseInt(s, 10);
  if (!new RegExp(`^-?\\d+(\\.\\d{1,${cur.decimals}})?$`).test(s)) return null;
  const negative = s.startsWith("-");
  s = s.replace("-", "");
  const [whole, frac = ""] = s.split(".");
  const minor = parseInt(whole, 10) * 10 ** cur.decimals + parseInt(frac.padEnd(cur.decimals, "0") || "0", 10);
  return negative ? -minor : minor;
}

/** Short currency label for form fields: "£", "SAR", "AED". */
export const currencyLabel = (code: string) => currency(code).symbol.trim();

/** Minor units as a plain input value with the currency's decimals: 150 → "1.50", 1500 BHD fils → "1.500". */
export const toInput = (minor: number | null | undefined, code: string) => (minor == null ? "" : toDecimal(minor, code));
