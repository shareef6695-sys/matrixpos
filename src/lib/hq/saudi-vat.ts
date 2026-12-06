/**
 * Horizon HQ's Saudi VAT return, laid out like ZATCA's form (boxes 1 to 16), worked out from the documents of the
 * period. Pure and unit tested. Amounts are SAR halalas; credit notes and voided invoices count as negatives.
 *
 * Sales: 1 standard rated (15%), 2 private healthcare / education / first home to citizens (not used here, nil),
 * 3 zero-rated domestic, 4 exports (customers outside Saudi Arabia), 5 exempt, 6 total.
 * Purchases: 7 standard rated domestic, 8 imports with VAT paid at customs, 9 imports under the reverse charge
 * (services bought from abroad), 10 zero-rated, 11 exempt, 12 total.
 * 13 VAT due for the period, 14 corrections from earlier periods (under SAR 5,000), 15 credit brought forward,
 * 16 net VAT due (negative: to reclaim or carry forward).
 *
 * The reverse charge: VAT on services bought from abroad is both owed and reclaimed, so it adds to box 13 on both
 * sides and normally nets to nil.
 *
 * Monthly returns once taxable sales pass SAR 40 million a year, otherwise quarterly (calendar quarters). Each is
 * due by the last day of the month after the period ends.
 */

export type SaSalesBox = 1 | 2 | 3 | 4 | 5;
export type SaPurchaseBox = 7 | 8 | 9 | 10 | 11;
export type BillVatTreatment = "STANDARD" | "REVERSE_CHARGE" | "IMPORT" | "ZERO" | "EXEMPT" | "OUT_OF_SCOPE";

export const BILL_VAT_TREATMENTS: { value: BillVatTreatment; label: string }[] = [
  { value: "STANDARD", label: "Saudi supplier (VAT as on the bill)" },
  { value: "REVERSE_CHARGE", label: "Service bought from abroad (reverse charge 15%)" },
  { value: "IMPORT", label: "Imported goods, VAT paid at customs" },
  { value: "ZERO", label: "Zero-rated purchase" },
  { value: "EXEMPT", label: "Exempt purchase" },
  { value: "OUT_OF_SCOPE", label: "Not on the VAT return (wages, government fees, rent of homes)" },
];
/** Treatments where the supplier's bill has no VAT on its lines (the reverse charge is worked out separately). */
export const NO_LINE_VAT: readonly string[] = ["REVERSE_CHARGE", "ZERO", "EXEMPT", "OUT_OF_SCOPE"];
export const linesCarryVat = (treatment: string | null | undefined) => !NO_LINE_VAT.includes(treatment ?? "STANDARD");
export const isBillVatTreatment = (v: string): v is BillVatTreatment => BILL_VAT_TREATMENTS.some((t) => t.value === v);

/** The standard Saudi VAT rate, in percent. */
export const SA_VAT_RATE = 15;

export interface SaVatEntry {
  side: "SALE" | "PURCHASE";
  box: SaSalesBox | SaPurchaseBox;
  /** Signed: credit notes and voids are negative. */
  net: number;
  vat: number;
}

/**
 * Why a sale carries no VAT, as ZATCA's VATEX codes: each is zero-rated (Z), exempt (E) or not subject to VAT (O),
 * and lands in its own box of the VAT return. Set on catalogue items; ZATCA e-invoices carry the code and text.
 */
export const SALES_VAT_CODES = [
  { code: "VATEX-SA-32", category: "Z", box: 4, label: "Zero-rated: export of goods", text: "Export of goods" },
  { code: "VATEX-SA-33", category: "Z", box: 4, label: "Zero-rated: export of services", text: "Export of services" },
  { code: "VATEX-SA-34-1", category: "Z", box: 3, label: "Zero-rated: international transport of goods", text: "The international transport of Goods" },
  { code: "VATEX-SA-34-2", category: "Z", box: 3, label: "Zero-rated: international transport of passengers", text: "International transport of passengers" },
  { code: "VATEX-SA-34-3", category: "Z", box: 3, label: "Zero-rated: services tied to international transport", text: "Services directly connected and incidental to a Supply of international passenger transport" },
  { code: "VATEX-SA-34-4", category: "Z", box: 3, label: "Zero-rated: supply of a qualifying means of transport", text: "Supply of a qualifying means of transport" },
  { code: "VATEX-SA-34-5", category: "Z", box: 3, label: "Zero-rated: services relating to goods or passenger transport", text: "Any services relating to Goods or passenger transportation, as defined in article twenty five of these Regulations" },
  { code: "VATEX-SA-35", category: "Z", box: 3, label: "Zero-rated: medicines and medical equipment", text: "Medicines and medical equipment" },
  { code: "VATEX-SA-36", category: "Z", box: 3, label: "Zero-rated: qualifying metals", text: "Qualifying metals" },
  { code: "VATEX-SA-EDU", category: "Z", box: 2, label: "Zero-rated: private education to citizens", text: "Private education to citizen" },
  { code: "VATEX-SA-HEA", category: "Z", box: 2, label: "Zero-rated: private healthcare to citizens", text: "Private healthcare to citizen" },
  { code: "VATEX-SA-MLTRY", category: "Z", box: 3, label: "Zero-rated: qualified military goods", text: "Supply of qualified military goods" },
  { code: "VATEX-SA-29", category: "E", box: 5, label: "Exempt: financial services", text: "Financial services mentioned in Article 29 of the VAT Regulations" },
  { code: "VATEX-SA-29-7", category: "E", box: 5, label: "Exempt: life insurance", text: "Life insurance services mentioned in Article 29 of the VAT Regulations" },
  { code: "VATEX-SA-30", category: "E", box: 5, label: "Exempt: real estate", text: "Real estate transactions mentioned in Article 30 of the VAT Regulations" },
  { code: "VATEX-SA-OOS", category: "O", box: null, label: "Not subject to VAT (out of scope)", text: "Not subject to VAT" },
] as const satisfies readonly { code: string; category: "Z" | "E" | "O"; box: SaSalesBox | null; label: string; text: string }[];
export type SalesVatCode = (typeof SALES_VAT_CODES)[number];
export const salesVatCode = (code: string | null | undefined): SalesVatCode | null => SALES_VAT_CODES.find((c) => c.code === code) ?? null;

/**
 * Which sales box a line goes in, or null when it stays off the return (out of scope). VAT charged → 1. With a
 * VATEX code, that code's box. Otherwise no VAT → 3 for a Saudi customer, 4 for one abroad.
 */
export function salesBox(taxPct: number, customerCountry: string | null | undefined, vatCode?: string | null): SaSalesBox | null {
  if (taxPct > 0) return 1;
  const c = salesVatCode(vatCode);
  if (c) return c.box;
  return isSaudi(customerCountry) ? 3 : 4;
}

/** Which purchases box a bill goes in, or null when it stays off the return. Lines with no VAT on a "STANDARD" bill stay off too. */
export function purchaseBox(treatment: string, taxPct: number): SaPurchaseBox | null {
  switch (treatment) {
    case "REVERSE_CHARGE": return 9;
    case "IMPORT": return 8;
    case "ZERO": return 10;
    case "EXEMPT": return 11;
    case "OUT_OF_SCOPE": return null;
    default: return taxPct > 0 ? 7 : null;
  }
}

/** VAT self-assessed on a reverse-charge purchase. */
export const reverseChargeVat = (net: number) => Math.round((net * SA_VAT_RATE) / 100);

/** True for "SA", "KSA", "Saudi Arabia" (and the Arabic name), however typed. */
export function isSaudi(country: string | null | undefined): boolean {
  const c = (country ?? "").trim().toLowerCase().replace(/[^a-z؀-ۿ]/g, "");
  return c === "sa" || c === "ksa" || c === "sau" || c.includes("saudi") || c.includes("السعودية");
}

export interface SaBox { amount: number; vat: number }
export interface SaudiVatReturn {
  sales: Record<SaSalesBox, SaBox>;
  totalSales: SaBox; // box 6
  purchases: Record<SaPurchaseBox, SaBox>;
  totalPurchases: SaBox; // box 12
  /** Output VAT on reverse-charge purchases (owed as well as reclaimed). */
  reverseChargeDue: number;
  vatDue: number; // box 13
  corrections: number; // box 14
  carriedForward: number; // box 15
  net: number; // box 16
}

const zero = (): SaBox => ({ amount: 0, vat: 0 });

/** The return from the period's entries. Box 14 is limited to ±SAR 5,000; box 15 can't be negative. */
export function saudiVatReturn(entries: SaVatEntry[], opts: { corrections?: number; carriedForward?: number } = {}): SaudiVatReturn {
  const sales = { 1: zero(), 2: zero(), 3: zero(), 4: zero(), 5: zero() } as Record<SaSalesBox, SaBox>;
  const purchases = { 7: zero(), 8: zero(), 9: zero(), 10: zero(), 11: zero() } as Record<SaPurchaseBox, SaBox>;
  for (const e of entries) {
    const box = e.side === "SALE" ? sales[e.box as SaSalesBox] : purchases[e.box as SaPurchaseBox];
    if (!box) continue;
    box.amount += e.net;
    box.vat += e.vat;
  }
  const sum = (bs: SaBox[]) => bs.reduce((a, b) => ({ amount: a.amount + b.amount, vat: a.vat + b.vat }), zero());
  const totalSales = sum(Object.values(sales));
  const totalPurchases = sum(Object.values(purchases));
  const reverseChargeDue = purchases[9].vat;
  const vatDue = totalSales.vat + reverseChargeDue - totalPurchases.vat;
  const corrections = Math.max(-500_000, Math.min(500_000, Math.round(opts.corrections ?? 0)));
  const carriedForward = Math.max(0, Math.round(opts.carriedForward ?? 0));
  return { sales, totalSales, purchases, totalPurchases, reverseChargeDue, vatDue, corrections, carriedForward, net: vatDue + corrections - carriedForward };
}

const monthEnd = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); // m is 1-12
const ymd = (y: number, m: number) => `${y}-${String(m).padStart(2, "0")}-01`;

/**
 * Saudi VAT periods from the registration date to today: calendar months or calendar quarters. The first starts
 * on the registration date. Each is due on the last day of the following month.
 */
export function saudiVatPeriods(registeredFrom: string, months: 1 | 3, today: string) {
  const out: { start: string; end: string; due: string }[] = [];
  let y = Number(registeredFrom.slice(0, 4));
  let m = Number(registeredFrom.slice(5, 7));
  if (months === 3) m = Math.floor((m - 1) / 3) * 3 + 1;
  let start = registeredFrom;
  while (start <= today && out.length < 400) {
    let ey = y, em = m + months - 1;
    if (em > 12) { em -= 12; ey++; }
    const end = monthEnd(ey, em);
    let dy = ey, dm = em + 1;
    if (dm > 12) { dm = 1; dy++; }
    out.push({ start, end, due: monthEnd(dy, dm) });
    m += months;
    if (m > 12) { m -= 12; y++; }
    start = ymd(y, m);
  }
  return out;
}

/** The compulsory VAT registration threshold in Saudi Arabia: SAR 375,000 of taxable supplies in 12 months. */
export const SA_VAT_THRESHOLD = 37_500_000;

// ---------------- Zakat ----------------

/**
 * A Zakat estimate for a Saudi-owned establishment. The Zakat base is roughly what the business is funded with
 * (capital, retained earnings, the year's profit, the owner's account and long-term provisions) less what is tied up
 * in fixed assets, and never less than the year's adjusted profit. 2.5% for a Hijri year; a Gregorian year is
 * longer, so the rate is scaled by its days over 354. An estimate only: ZATCA's rules add and deduct many items.
 */
export function zakatEstimate(p: { equity: number; longTermLiabilities: number; fixedAssets: number; profit: number; days?: number }) {
  const base = Math.max(0, p.equity + p.longTermLiabilities - p.fixedAssets);
  const zakatBase = Math.max(base, p.profit, 0);
  const rate = 0.025 * ((p.days ?? 365) / 354);
  return { base: zakatBase, rate, zakat: Math.round(zakatBase * rate) };
}

/** Zakat return and payment: 120 days after the year end. */
export function zakatDeadline(yearEnd: string) {
  return new Date(Date.parse(`${yearEnd}T00:00:00Z`) + 120 * 86_400_000).toISOString().slice(0, 10);
}
