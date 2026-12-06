/**
 * Turns Horizon HQ's own documents (invoices, credit notes, MatrixPOS subscription invoices) into ZATCA Phase 2
 * e-invoices. Pure and unit tested; signing and sending are in src/lib/server/hq-zatca.ts.
 *
 * - Standard (B2B) when the client is a company or has a VAT number: ZATCA clears it before the client gets it,
 *   and the buyer's name and address go in it. Simplified (B2C) otherwise: reported within 24 hours.
 * - HQ prices are before VAT, so each line's net is given and ZATCA's VAT is worked out on it.
 * - Lines with VAT are standard rated (S). Without VAT: zero-rated exports (Z) for clients abroad, otherwise
 *   not subject to VAT (O).
 */
import type { ZatcaAddress, ZatcaDocKind, ZatcaInvoiceInput, ZatcaLine, ZatcaProfile } from "@/lib/zatca/invoice";
import { isSaudi, salesVatCode } from "./saudi-vat";

export interface HqZatcaClient {
  name: string;
  nameAr?: string | null;
  isCompany?: boolean;
  vatNumber?: string | null;
  /** Commercial registration number: identifies a Saudi business buyer that has no VAT number. */
  companyNo?: string | null;
  country?: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  buildingNo?: string | null;
  district?: string | null;
  town?: string | null;
  postcode?: string | null;
}

export interface HqZatcaLine {
  description: string; quantity: number; amountMinor: number; taxPct: number; goods?: boolean;
  /** The catalogue item's VATEX code: why the line carries no VAT (zero-rated, exempt or not subject to VAT). */
  vatCode?: string | null;
}

let regionCodes: Map<string, string> | null = null;
/** "Saudi Arabia" → "SA", "United Arab Emirates" → "AE", "UK" → "GB". Null if it can't be told. */
export function countryCode(country: string | null | undefined): string | null {
  const c = (country ?? "").trim();
  if (!c) return null;
  if (isSaudi(c)) return "SA";
  if (/^[A-Za-z]{2}$/.test(c)) return c.toUpperCase() === "UK" ? "GB" : c.toUpperCase();
  const lc = c.toLowerCase().replace(/[^a-z]/g, "");
  if (["uk", "england", "scotland", "wales", "greatbritain"].includes(lc)) return "GB";
  if (["uae", "emirates"].includes(lc)) return "AE";
  if (!regionCodes) {
    regionCodes = new Map();
    try {
      const names = new Intl.DisplayNames(["en"], { type: "region" });
      for (let a = 65; a <= 90; a++) for (let b = 65; b <= 90; b++) {
        const code = String.fromCharCode(a, b);
        const name = names.of(code);
        const key = name?.toLowerCase().replace(/[^a-z]/g, "");
        if (name && name !== code && key && !regionCodes.has(key)) regionCodes.set(key, code);
      }
    } catch { /* no region names in this runtime */ }
  }
  return regionCodes.get(lc) ?? null;
}

export const isStandard = (c: HqZatcaClient) => !!(c.isCompany || c.vatNumber?.trim());

/** What a standard (B2B) invoice is missing about the client, for ZATCA to clear it. */
export function buyerProblems(c: HqZatcaClient): string[] {
  if (!isStandard(c)) return [];
  const p: string[] = [];
  const code = countryCode(c.country);
  if (!code) p.push("the client's country");
  if (!c.addressLine1?.trim()) p.push("the client's street");
  if (!c.town?.trim()) p.push("the client's city");
  if (code === "SA") {
    if (!/^\d{4}$/.test(c.buildingNo ?? "")) p.push("the client's 4-digit building number");
    if (!c.district?.trim()) p.push("the client's district");
    if (!/^\d{5}$/.test(c.postcode ?? "")) p.push("the client's 5-digit postal code");
    if (c.vatNumber && !/^3\d{13}3$/.test(c.vatNumber.trim())) p.push("a valid 15-digit Saudi VAT number (or none)");
    if (!c.vatNumber?.trim() && !c.companyNo?.trim()) p.push("the client's VAT number or CR number");
  }
  return p;
}

function buyerAddress(c: HqZatcaClient): ZatcaAddress | null {
  const country = countryCode(c.country);
  if (!country || !c.addressLine1) return null;
  return {
    street: c.addressLine1, additional: c.addressLine2 ?? null, building: c.buildingNo ?? "", district: c.district ?? "",
    city: c.town ?? "", postalCode: c.postcode ?? "", country,
  };
}

/**
 * A line's ZATCA category: S with VAT; the item's own VATEX code (zero-rated, exempt or out of scope) when it has
 * one; otherwise Z (export) for a client abroad and O (not subject to VAT) for a Saudi client.
 */
export function lineCategory(l: HqZatcaLine, clientCountry: string | null | undefined): Pick<ZatcaLine, "category" | "rateBp" | "exemption"> {
  if (l.taxPct > 0) return { category: "S", rateBp: Math.round(l.taxPct * 100) };
  const coded = salesVatCode(l.vatCode);
  if (coded) return { category: coded.category, rateBp: 0, exemption: [coded.code, coded.text] };
  const code = countryCode(clientCountry);
  if (code && code !== "SA") return { category: "Z", rateBp: 0, exemption: l.goods ? ["VATEX-SA-32", "Export of goods"] : ["VATEX-SA-33", "Export of services"] };
  return { category: "O", rateBp: 0, exemption: ["VATEX-SA-OOS", "Not subject to VAT"] };
}

export interface HqZatcaDocInput {
  kind: ZatcaDocKind;
  number: string;
  uuid: string;
  issuedAt: Date;
  icv: number;
  pih: string;
  seller: ZatcaInvoiceInput["seller"];
  client: HqZatcaClient;
  currency: string;
  /** Riyals per unit of the currency (1 for SAR). */
  sarRate: number;
  lines: HqZatcaLine[];
  totalMinor: number;
  billingReference?: string | null;
  reason?: string | null;
  /** UN/ECE 4461 payment means: 30 credit transfer by default (invoices are paid later). */
  paymentMeans?: string;
  /** Forces the profile (subscription invoices without a full buyer address go as simplified). */
  profile?: ZatcaProfile;
}

export function hqZatcaInput(d: HqZatcaDocInput): ZatcaInvoiceInput {
  const profile: ZatcaProfile = d.profile ?? (isStandard(d.client) ? "STANDARD" : "SIMPLIFIED");
  const lines: ZatcaLine[] = d.lines.filter((l) => l.amountMinor !== 0).map((l) => ({
    name: l.description.split("\n")[0].slice(0, 1000) || "Item",
    quantity: l.quantity > 0 ? l.quantity : 1,
    unit: "PCE",
    grossHalalas: 0,
    netHalalas: Math.abs(l.amountMinor),
    ...lineCategory(l, d.client.country),
  }));
  return {
    profile, kind: d.kind, number: d.number, uuid: d.uuid, issuedAt: d.issuedAt, icv: d.icv, pih: d.pih, seller: d.seller,
    buyer: profile === "STANDARD" || d.client.name
      ? {
        name: d.client.nameAr || d.client.name, vatNumber: d.client.vatNumber?.trim() || null, address: profile === "STANDARD" ? buyerAddress(d.client) : null,
        // Without a VAT number, ZATCA wants another buyer ID (BR-KSA-81): the Saudi CR number, or for a client abroad
        // its own company number.
        id: !d.client.vatNumber?.trim() && d.client.companyNo?.trim()
          ? { scheme: countryCode(d.client.country) === "SA" || !countryCode(d.client.country) ? "CRN" : "OTH", value: d.client.companyNo.trim() }
          : null,
      }
      : null,
    billingReference: d.kind === "INVOICE" ? null : d.billingReference ?? null,
    reason: d.kind === "INVOICE" ? null : d.reason || "Adjustment to the invoice",
    paymentMeans: d.paymentMeans ?? "30",
    lines,
    totalHalalas: Math.abs(d.totalMinor),
    ...(d.currency !== "SAR" ? { currency: d.currency, sarRate: d.sarRate } : {}),
  };
}
