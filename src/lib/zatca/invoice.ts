/**
 * ZATCA Phase 2 invoice XML (UBL 2.1 with the KSA extensions), and its hash.
 *
 * Amounts are integer halalas. Shop prices include VAT, so each line's net and VAT are worked out from its
 * VAT-inclusive amount; the VAT per category is then the taxable amount times the rate, rounded, as ZATCA's
 * validation rules require. If those roundings leave the total a halala away from what the customer actually
 * paid, the difference goes in PayableRoundingAmount, so the payable amount always matches the receipt.
 *
 * The XML is written in one fixed layout that is already in canonical form (no self-closing tags, sorted
 * attributes and namespaces, escaped text), so the invoice hash is the SHA-256 of the document with the
 * UBLExtensions, cac:Signature and QR elements cut out and everything else, whitespace included, left as is.
 * That is what ZATCA's own SDK does (an XSL transform followed by C14N 1.1).
 */
import { createHash } from "node:crypto";

export type ZatcaProfile = "STANDARD" | "SIMPLIFIED";
export type ZatcaDocKind = "INVOICE" | "CREDIT_NOTE" | "DEBIT_NOTE";
export type ZatcaVatCategory = "S" | "Z" | "E" | "O";

export interface ZatcaAddress {
  street: string;
  building: string; // 4 digits
  district: string;
  city: string;
  postalCode: string; // 5 digits
  additional?: string | null;
  country?: string;
}

export interface ZatcaInvoiceInput {
  profile: ZatcaProfile;
  kind: ZatcaDocKind;
  /** Invoice number shown to the customer (the receipt number). */
  number: string;
  uuid: string;
  issuedAt: Date;
  /** Invoice counter value and previous invoice hash, from this till's chain. */
  icv: number;
  pih: string;
  seller: { name: string; vatNumber: string; crn: string; address: ZatcaAddress };
  /** Standard (B2B) invoices need the buyer; simplified ones can leave it out. */
  buyer?: { name: string; vatNumber?: string | null; address?: ZatcaAddress | null; id?: { scheme: string; value: string } | null } | null;
  /** Credit and debit notes: the invoice they adjust and why. */
  billingReference?: string | null;
  reason?: string | null;
  /** UN/ECE 4461: 10 cash, 30 credit, 42 bank transfer, 48 card, 1 not defined. */
  paymentMeans: string;
  lines: ZatcaLine[];
  /** What the customer paid (or is paid back), VAT included, in halalas, positive. */
  totalHalalas: number;
  /**
   * The invoice's currency when it isn't SAR (all amounts above are then in its minor units), and how many riyals
   * one unit of it is worth: the VAT total is also given in SAR, as ZATCA requires. Two-decimal currencies only.
   */
  currency?: string;
  sarRate?: number;
}

export interface ZatcaLine {
  name: string;
  /** Units, or kg for weighed goods. Positive. */
  quantity: number;
  unit: "PCE" | "KGM";
  /** VAT-inclusive amount for the whole line after discounts, in halalas, positive. */
  grossHalalas: number;
  category: ZatcaVatCategory;
  /** Basis points, 1500 = 15%. */
  rateBp: number;
  /**
   * The line's amount before VAT, when prices are VAT-exclusive (HQ invoices). The VAT is then worked out on it,
   * and grossHalalas is ignored.
   */
  netHalalas?: number;
  /** Why a zero-rated or exempt line carries no VAT (VATEX-SA code and text). Required for those two categories. */
  exemption?: [string, string];
}

/** PIH of a till's first invoice: base64 of the SHA-256 of "0", as ZATCA specifies. */
export const FIRST_PIH = "NWZlY2ViNjZmZmM4NmYzOGQ5NTI3ODZjNmQ2OTZjNzljMmRiYzIzOWRkNGU5MWI0NjcyOWQ3M2EyN2ZiNTdlOQ==";

/**
 * Reasons that go without saying (ZATCA code list VATEX-SA). Zero-rated and exempt lines have none: the real reason
 * depends on what was sold, so it must come with the line. Without one ZATCA rejects the invoice, which is better
 * than declaring a wrong reason.
 */
const EXEMPTION: Partial<Record<ZatcaVatCategory, [string, string]>> = {
  O: ["VATEX-SA-OOS", "Not subject to VAT"],
};

const TYPE_CODE: Record<ZatcaDocKind, string> = { INVOICE: "388", CREDIT_NOTE: "381", DEBIT_NOTE: "383" };

// ---------- A tiny XML writer ----------

type Attrs = [string, string][];
interface El { name: string; attrs?: Attrs; text?: string; children?: (El | null | false | undefined)[]; omit?: boolean; raw?: string }

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\r/g, "&#xD;");
const escAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;").replace(/\t/g, "&#x9;").replace(/\n/g, "&#xA;").replace(/\r/g, "&#xD;");

const el = (name: string, a?: Attrs | string | (El | null | false | undefined)[], b?: string | (El | null | false | undefined)[]): El => {
  if (typeof a === "string") return { name, text: a };
  if (Array.isArray(a) && (a.length === 0 || Array.isArray(a[0]))) return typeof b === "string" ? { name, attrs: a as Attrs, text: b } : { name, attrs: a as Attrs, children: b ?? [] };
  return { name, children: a as El[] };
};

/** Writes an element with 4-space indentation. With `pure`, elements marked omit leave only their indentation. */
function write(e: El, depth: number, pure: boolean): string {
  const pad = "    ".repeat(depth);
  if (pure && e.omit) return "";
  if (e.raw != null) return e.raw;
  const attrs = (e.attrs ?? []).map(([k, v]) => ` ${k}="${escAttr(v)}"`).join("");
  if (e.text != null) return `<${e.name}${attrs}>${esc(e.text)}</${e.name}>`;
  const kids = (e.children ?? []).filter(Boolean) as El[];
  if (!kids.length) return `<${e.name}${attrs}></${e.name}>`;
  return `<${e.name}${attrs}>${kids.map((k) => `\n${pad}    ${write(k, depth + 1, pure)}`).join("")}\n${pad}</${e.name}>`;
}

// ---------- Amounts ----------

const money = (h: number) => {
  const sign = h < 0 ? "-" : "";
  const a = Math.abs(h);
  return `${sign}${Math.floor(a / 100)}.${String(a % 100).padStart(2, "0")}`;
};
const pct = (bp: number) => (bp / 100).toFixed(2);
const qty = (q: number, unit: "PCE" | "KGM") => (unit === "KGM" ? q.toFixed(3) : String(q));
const vatOfNet = (net: number, bp: number) => Math.round((net * bp) / 10000);

export interface ZatcaTotals {
  lines: { net: number; vat: number }[];
  categories: { category: ZatcaVatCategory; rateBp: number; taxable: number; vat: number; exemption?: [string, string] }[];
  lineExtension: number;
  vat: number;
  taxInclusive: number;
  rounding: number;
  payable: number;
}

export function zatcaTotals(inv: Pick<ZatcaInvoiceInput, "lines" | "totalHalalas">): ZatcaTotals {
  const lines = inv.lines.map((l) => {
    const net = l.netHalalas ?? l.grossHalalas - Math.round((l.grossHalalas * l.rateBp) / (10000 + l.rateBp));
    return { net, vat: vatOfNet(net, l.rateBp) };
  });
  const cats = new Map<string, ZatcaTotals["categories"][number]>();
  inv.lines.forEach((l, i) => {
    // One breakdown per category and rate (ZATCA's BR-Z-08, BR-E-08 and BR-O-08 add up every line of the category).
    // If lines give different reasons, the first one given goes on the breakdown.
    const key = `${l.category}:${l.rateBp}`;
    const c = cats.get(key) ?? { category: l.category, rateBp: l.rateBp, taxable: 0, vat: 0, ...(l.exemption ? { exemption: l.exemption } : {}) };
    if (l.exemption && !c.exemption) c.exemption = l.exemption;
    c.taxable += lines[i].net;
    cats.set(key, c);
  });
  const categories = [...cats.values()].map((c) => ({ ...c, vat: vatOfNet(c.taxable, c.rateBp) }));
  const lineExtension = lines.reduce((a, l) => a + l.net, 0);
  const vat = categories.reduce((a, c) => a + c.vat, 0);
  const taxInclusive = lineExtension + vat;
  return { lines, categories, lineExtension, vat, taxInclusive, rounding: inv.totalHalalas - taxInclusive, payable: inv.totalHalalas };
}

// ---------- The document ----------

const NS: Attrs = [
  ["xmlns", "urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"],
  ["xmlns:cac", "urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"],
  ["xmlns:cbc", "urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2"],
  ["xmlns:ext", "urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2"],
];


function address(a: ZatcaAddress): El {
  return el("cac:PostalAddress", [
    el("cbc:StreetName", a.street),
    a.additional ? el("cbc:AdditionalStreetName", a.additional) : null,
    el("cbc:BuildingNumber", a.building),
    el("cbc:CitySubdivisionName", a.district),
    el("cbc:CityName", a.city),
    el("cbc:PostalZone", a.postalCode),
    el("cac:Country", [el("cbc:IdentificationCode", a.country ?? "SA")]),
  ]);
}

const taxScheme = () => el("cac:TaxScheme", [el("cbc:ID", "VAT")]);

/**
 * Issue date and time as written in the invoice and its QR code: Saudi local time (UTC+3 all year) with no zone.
 * ZATCA reads a time without a zone as local time, so UTC here would be three hours out, and would put sales made
 * between midnight and 3 am on the day before.
 */
export function issueParts(d: Date) {
  const iso = new Date(d.getTime() + 3 * 3_600_000).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 19) };
}

export interface ZatcaDocument {
  /** Builds the full XML with the given signature extension and QR. */
  render: (ublExtensions: string, qr: string) => string;
  /** The canonical bytes the invoice hash covers. */
  pure: string;
  hash: string;
  totals: ZatcaTotals;
}

export function buildInvoice(inv: ZatcaInvoiceInput): ZatcaDocument {
  const t = zatcaTotals(inv);
  const currency = inv.currency ?? "SAR";
  const amountIn = (cur: string) => (name: string, h: number) => el(name, [["currencyID", cur]], money(h));
  const amount = amountIn(currency);
  // The second tax total is always in riyals.
  const vatSar = currency === "SAR" ? t.vat : Math.round(t.vat * (inv.sarRate ?? 1));
  const { date, time } = issueParts(inv.issuedAt);
  const subtype = inv.profile === "STANDARD" ? "0100000" : "0200000";
  const note = inv.kind !== "INVOICE";

  const doc = (ubl: string, qr: string): El => ({
    name: "Invoice", attrs: NS, children: [
      { name: "ext:UBLExtensions", raw: ubl, omit: true },
      el("cbc:ProfileID", "reporting:1.0"),
      el("cbc:ID", inv.number),
      el("cbc:UUID", inv.uuid),
      el("cbc:IssueDate", date),
      el("cbc:IssueTime", time),
      el("cbc:InvoiceTypeCode", [["name", subtype]], TYPE_CODE[inv.kind]),
      el("cbc:DocumentCurrencyCode", currency),
      el("cbc:TaxCurrencyCode", "SAR"),
      note && el("cac:BillingReference", [el("cac:InvoiceDocumentReference", [el("cbc:ID", inv.billingReference ?? "")])]),
      el("cac:AdditionalDocumentReference", [el("cbc:ID", "ICV"), el("cbc:UUID", String(inv.icv))]),
      el("cac:AdditionalDocumentReference", [el("cbc:ID", "PIH"), el("cac:Attachment", [el("cbc:EmbeddedDocumentBinaryObject", [["mimeCode", "text/plain"]], inv.pih)])]),
      { ...el("cac:AdditionalDocumentReference", [el("cbc:ID", "QR"), el("cac:Attachment", [el("cbc:EmbeddedDocumentBinaryObject", [["mimeCode", "text/plain"]], qr)])]), omit: true },
      { ...el("cac:Signature", [el("cbc:ID", "urn:oasis:names:specification:ubl:signature:Invoice"), el("cbc:SignatureMethod", "urn:oasis:names:specification:ubl:dsig:enveloped:xades")]), omit: true },
      el("cac:AccountingSupplierParty", [el("cac:Party", [
        el("cac:PartyIdentification", [el("cbc:ID", [["schemeID", "CRN"]], inv.seller.crn)]),
        address(inv.seller.address),
        el("cac:PartyTaxScheme", [el("cbc:CompanyID", inv.seller.vatNumber), taxScheme()]),
        el("cac:PartyLegalEntity", [el("cbc:RegistrationName", inv.seller.name)]),
      ])]),
      el("cac:AccountingCustomerParty", inv.buyer ? [el("cac:Party", [
        inv.buyer.id ? el("cac:PartyIdentification", [el("cbc:ID", [["schemeID", inv.buyer.id.scheme]], inv.buyer.id.value)]) : null,
        inv.buyer.address ? address(inv.buyer.address) : null,
        inv.buyer.vatNumber ? el("cac:PartyTaxScheme", [el("cbc:CompanyID", inv.buyer.vatNumber), taxScheme()]) : null,
        el("cac:PartyLegalEntity", [el("cbc:RegistrationName", inv.buyer.name)]),
      ])] : []),
      el("cac:Delivery", [el("cbc:ActualDeliveryDate", date)]),
      el("cac:PaymentMeans", [el("cbc:PaymentMeansCode", inv.paymentMeans), note ? el("cbc:InstructionNote", inv.reason || "Refund") : null]),
      el("cac:TaxTotal", [
        amount("cbc:TaxAmount", t.vat),
        ...t.categories.map((c) => el("cac:TaxSubtotal", [
          amount("cbc:TaxableAmount", c.taxable),
          amount("cbc:TaxAmount", c.vat),
          el("cac:TaxCategory", [
            el("cbc:ID", [["schemeAgencyID", "6"], ["schemeID", "UN/ECE 5305"]], c.category),
            el("cbc:Percent", pct(c.rateBp)),
            (c.exemption ?? EXEMPTION[c.category]) ? el("cbc:TaxExemptionReasonCode", (c.exemption ?? EXEMPTION[c.category])![0]) : null,
            (c.exemption ?? EXEMPTION[c.category]) ? el("cbc:TaxExemptionReason", (c.exemption ?? EXEMPTION[c.category])![1]) : null,
            el("cac:TaxScheme", [el("cbc:ID", [["schemeAgencyID", "6"], ["schemeID", "UN/ECE 5153"]], "VAT")]),
          ]),
        ])),
      ]),
      el("cac:TaxTotal", [amountIn("SAR")("cbc:TaxAmount", vatSar)]),
      el("cac:LegalMonetaryTotal", [
        amount("cbc:LineExtensionAmount", t.lineExtension),
        amount("cbc:TaxExclusiveAmount", t.lineExtension),
        amount("cbc:TaxInclusiveAmount", t.taxInclusive),
        amount("cbc:AllowanceTotalAmount", 0),
        amount("cbc:PrepaidAmount", 0),
        t.rounding ? amount("cbc:PayableRoundingAmount", t.rounding) : null,
        amount("cbc:PayableAmount", t.payable),
      ]),
      ...inv.lines.map((l, i) => el("cac:InvoiceLine", [
        el("cbc:ID", String(i + 1)),
        el("cbc:InvoicedQuantity", [["unitCode", l.unit]], qty(l.quantity, l.unit)),
        amount("cbc:LineExtensionAmount", t.lines[i].net),
        el("cac:TaxTotal", [amount("cbc:TaxAmount", t.lines[i].vat), amount("cbc:RoundingAmount", t.lines[i].net + t.lines[i].vat)]),
        el("cac:Item", [el("cbc:Name", l.name), el("cac:ClassifiedTaxCategory", [el("cbc:ID", l.category), el("cbc:Percent", pct(l.rateBp)), taxScheme()])]),
        // The price is the line's net amount for its whole quantity, so quantity x price / base quantity is exact.
        el("cac:Price", [amount("cbc:PriceAmount", t.lines[i].net), el("cbc:BaseQuantity", [["unitCode", l.unit]], qty(l.quantity, l.unit))]),
      ])),
    ],
  });

  const pure = write(doc("", ""), 0, true);
  const hash = createHash("sha256").update(pure, "utf8").digest("base64");
  return {
    render: (ubl, qr) => `<?xml version="1.0" encoding="UTF-8"?>\n${write(doc(ubl, qr), 0, false)}\n`,
    pure, hash, totals: t,
  };
}
