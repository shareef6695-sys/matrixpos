import { COUNTRIES, type CountryCode } from "./region";

/**
 * Who sells MatrixPOS on this site. The UK site: Matrix Infotech Ltd. (the defaults below). The Riyadh (GCC) site:
 * the Saudi company set in its environment (INVOICE_COMPANY_NAME, SELLER_COUNTRY="SA", INVOICE_COMPANY_NUMBER for
 * the CR number, INVOICE_VAT_NUMBER...), so Gulf shops are invoiced in Saudi Arabia, with Saudi VAT.
 */
const UK_COMPANY = "Matrix Infotech Ltd.";
const UK_ADDRESS = "Fifth Floor|167-169 Great Portland Street|London|W1W 5PF";
const UK_COMPANY_NUMBER = "15056659";
const env = (k: string) => process.env[k]?.trim() || "";

/** The seller's country: SELLER_COUNTRY, or Saudi Arabia on the GCC site, otherwise the UK. */
export function sellerCountry(): CountryCode {
  const c = env("SELLER_COUNTRY").toUpperCase();
  if (c in COUNTRIES) return c as CountryCode;
  return env("MATRIXPOS_REGION").toUpperCase() === "GCC" ? "SA" : "GB";
}

const ukSeller = () => sellerCountry() === "GB";

/** How the seller's registration is described: "Registered in England and Wales, company no. X" or "CR no. X". */
export function registrationLine(number: string, country: CountryCode = sellerCountry()) {
  if (!number) return "";
  if (country === "GB") return `Registered in England and Wales, company no. ${number}`;
  if (country === "SA") return `Commercial registration (CR) no. ${number}`;
  return `Trade licence no. ${number}`;
}

/**
 * The registration line printed on invoices, quotes and other documents. UK companies must show their company
 * number on them; a Saudi CR number is left off the printout (it stays in the ZATCA e-invoice XML).
 */
export function printedRegistration(number: string, country: CountryCode = sellerCountry()) {
  return country === "GB" ? registrationLine(number, country) : "";
}

/** The name of the platform owner's back office (/platform): HQ_NAME, e.g. "Horizon HQ" on the GCC site. */
export const hqName = () => env("HQ_NAME") || "Matrix HQ";

// Legal details shown on the privacy, terms and data processing pages.
export const LEGAL = {
  get company() { return env("INVOICE_COMPANY_NAME") || UK_COMPANY; },
  /** Arabic name, for bilingual Saudi tax invoices. */
  get companyAr() { return env("INVOICE_COMPANY_NAME_AR"); },
  product: "MatrixPOS",
  /** Registered office, shown on the legal pages. */
  get address() { return (env("INVOICE_ADDRESS") || UK_ADDRESS).split(/\s*\|\s*|\n/).filter(Boolean).join(", "); },
  get companyNumber() { return env("INVOICE_COMPANY_NUMBER") || (ukSeller() ? UK_COMPANY_NUMBER : ""); },
  get registration() { return registrationLine(this.companyNumber); },
  /** Bump when the terms, privacy policy or DPA change: owners are asked to accept again. */
  version: "2026-11-27",
  updated: "27 November 2026",
};

/** Contact address for privacy and legal questions. */
export const legalEmail = () =>
  process.env.LEGAL_CONTACT_EMAIL || process.env.BILLING_CONTACT_EMAIL || (process.env.PLATFORM_ADMIN_EMAILS ?? "").split(/[,;\s]+/).filter(Boolean)[0] || "";

/** Details printed on MatrixPOS's invoices to shops. Set these in the environment. */
export const seller = () => ({
  name: LEGAL.company,
  nameAr: LEGAL.companyAr,
  country: sellerCountry(),
  address: (env("INVOICE_ADDRESS") || UK_ADDRESS).split(/\s*\|\s*|\n/).filter(Boolean),
  companyNumber: LEGAL.companyNumber,
  vatNumber: process.env.INVOICE_VAT_NUMBER || "",
  email: legalEmail(),
  bank: (process.env.INVOICE_BANK_DETAILS ?? "").split(/\s*\|\s*|\n/).filter(Boolean),
  paymentDays: Number(process.env.INVOICE_PAYMENT_DAYS || 14),
  /** Off until the seller is VAT registered: then set CHARGE_VAT=true and INVOICE_VAT_NUMBER. */
  chargeVat: (process.env.CHARGE_VAT ?? "false").toLowerCase() === "true",
});

/**
 * VAT on MatrixPOS subscriptions, in basis points: the seller's standard rate (UK 20%, Saudi 15%) when it charges
 * VAT and the business is in the seller's own country. Businesses in other countries buy a cross-border service:
 * no VAT is added, and they account for any local VAT themselves under the reverse charge. 0 when not charged.
 */
export function subscriptionVatBps(customerCountry: string): number {
  const s = seller();
  if (!s.chargeVat || customerCountry !== s.country) return 0;
  return COUNTRIES[s.country].rates.STANDARD ?? 0;
}

export const vatApplies = (customerCountry: string) => subscriptionVatBps(customerCountry) > 0;
