/**
 * Turns a till sale or refund into a ZATCA simplified invoice or credit note, and the reasons (VATEX-SA codes) a
 * shop's products can carry no VAT. Pure and unit tested; signing and sending are in src/lib/server/zatca.ts.
 */
import { SALES_VAT_CODES, salesVatCode, type SalesVatCode } from "@/lib/hq/saudi-vat";
import type { ZatcaInvoiceInput, ZatcaLine, ZatcaVatCategory } from "./invoice";

const CATEGORY: Record<string, ZatcaVatCategory> = { STANDARD: "S", REDUCED: "S", ZERO: "Z", EXEMPT: "E" };
const MEANS: Record<string, string> = { CASH: "10", CARD_MANUAL: "48", STRIPE_TERMINAL: "48", SUMUP: "48", DOJO: "48" };

/** ZATCA rejects these without the buyer's national ID (rule BR-KSA-49), which the till doesn't ask for. */
const NEEDS_BUYER_ID = ["VATEX-SA-EDU", "VATEX-SA-HEA"];

/** The reasons to choose from for a product's VAT code: none unless it's zero-rated or exempt. */
export const vatReasonsFor = (vatCode: string): SalesVatCode[] =>
  vatCode === "ZERO" || vatCode === "EXEMPT" ? SALES_VAT_CODES.filter((c) => c.category === CATEGORY[vatCode] && !NEEDS_BUYER_ID.includes(c.code)) : [];

/** The reason if it fits the VAT code (in any letter case), otherwise null. */
export const validVatReason = (vatCode: string, reason: string | null | undefined): string | null => {
  const code = reason?.trim().toUpperCase();
  return vatReasonsFor(vatCode).find((c) => c.code === code)?.code ?? null;
};

/** A sale as the server has checked it, ready to become an e-invoice. */
export interface SaleForInvoice {
  id: string;
  receiptNo: string;
  kind: "SALE" | "REFUND";
  createdAt: Date;
  totalPence: number;
  lines: { name: string; quantity: number; unit: "EACH" | "PER_KG"; netPence: number; vatCode: string; vatRate: number; vatReason?: string | null }[];
  payments: { method: string; amountPence: number }[];
  originalReceiptNo?: string | null;
}

export function saleInvoiceInput(sale: SaleForInvoice, chain: Pick<ZatcaInvoiceInput, "uuid" | "icv" | "pih" | "seller">): ZatcaInvoiceInput {
  const lines: ZatcaLine[] = sale.lines.map((l) => {
    const reason = salesVatCode(validVatReason(l.vatCode, l.vatReason));
    return {
      name: l.name,
      quantity: l.unit === "PER_KG" ? Math.abs(l.quantity) / 1000 : Math.abs(l.quantity),
      unit: l.unit === "PER_KG" ? "KGM" : "PCE",
      grossHalalas: Math.abs(l.netPence),
      category: CATEGORY[l.vatCode] ?? "S",
      rateBp: l.vatCode === "EXEMPT" ? 0 : l.vatRate,
      ...(reason ? { exemption: [reason.code, reason.text] as [string, string] } : {}),
    };
  });
  const main = [...sale.payments].sort((a, b) => Math.abs(b.amountPence) - Math.abs(a.amountPence))[0];
  const refund = sale.kind === "REFUND";
  return {
    ...chain, profile: "SIMPLIFIED", kind: refund ? "CREDIT_NOTE" : "INVOICE", number: sale.receiptNo, issuedAt: sale.createdAt, buyer: null,
    billingReference: refund ? sale.originalReceiptNo ?? null : null, reason: refund ? "Goods returned by the customer" : null,
    paymentMeans: MEANS[main?.method ?? ""] ?? "1", lines, totalHalalas: Math.abs(sale.totalPence),
  };
}
