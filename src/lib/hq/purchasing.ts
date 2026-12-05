// Purchasing: requests, approval, purchase orders and the 3-way match. Pure rules, unit tested.
import { z } from "zod";
import { lineTotals, parseMoney } from "./money";
import { milli } from "./stock";
import type { HqLineDraft } from "./books";

/** Over this (with VAT, in the books' minor units) a purchase needs the owner's approval: SAR 5,000 or £1,000. */
export const defaultApprovalLimit = (base: string) => (base === "SAR" ? 500_000 : 100_000);
export const approvalLimit = (base: string, setting: number | null | undefined) => setting ?? defaultApprovalLimit(base);
export const needsApproval = (baseTotal: number, limit: number) => baseTotal > limit;

/** How far above the order's price a bill may be before it's held. */
export const DEFAULT_PRICE_TOLERANCE = 0;

const raw = z.array(z.object({
  itemId: z.string().max(40).optional().nullable(),
  accountId: z.string().max(40).optional().nullable(),
  description: z.string().max(2000),
  quantity: z.union([z.string(), z.number()]),
  unit: z.union([z.string(), z.number()]),
  taxPct: z.union([z.string(), z.number()]).optional(),
})).max(100);

export interface PurchaseLineIn { itemId: string | null; accountId: string | null; position: number; description: string; quantity: number; unitMinor: number; taxPct: number; netMinor: number; taxMinor: number }

const num = (v: string | number | undefined) => (v === undefined || v === "" ? 0 : Number(String(v).replace(/,/g, "")));

/** Checks the lines of a purchase request or order and works every amount out on the server. */
export function parsePurchaseLines(json: string, currency: string, allowTax: boolean):
  { lines: PurchaseLineIn[]; netMinor: number; taxMinor: number; totalMinor: number } | { error: string } {
  let data: unknown;
  try { data = JSON.parse(json || "[]"); } catch { return { error: "The lines couldn't be read. Please try again." }; }
  const p = raw.safeParse(data);
  if (!p.success) return { error: "Up to 100 lines, each with a description, quantity and price" };
  const lines: PurchaseLineIn[] = [];
  for (const [i, l] of p.data.entries()) {
    const description = l.description.trim();
    if (!description && !l.itemId && !String(l.unit).trim()) continue;
    const n = i + 1;
    if (!description) return { error: `Line ${n}: add a description` };
    const quantity = num(l.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 1_000_000 || Math.abs(quantity * 1000 - Math.round(quantity * 1000)) > 1e-6)
      return { error: `Line ${n}: the quantity must be more than 0, with up to 3 decimals` };
    const unitMinor = parseMoney(String(l.unit), currency);
    if (unitMinor === null || unitMinor < 0 || unitMinor > 1e11) return { error: `Line ${n}: enter the price as a number` };
    const taxPct = allowTax ? num(l.taxPct) : 0;
    if (!Number.isFinite(taxPct) || taxPct < 0 || taxPct > 100) return { error: `Line ${n}: VAT must be 0 to 100%` };
    if (!l.itemId && !l.accountId) return { error: `Line ${n}: choose a catalogue item, or what the cost is for` };
    const t = lineTotals({ description, quantity: Math.round(quantity * 1000) / 1000, unitMinor, discountPct: 0, taxPct: Math.round(taxPct * 100) / 100 });
    if (t.grossMinor > 1e13) return { error: `Line ${n}: that amount is too large` };
    lines.push({ itemId: l.itemId || null, accountId: l.accountId || null, position: lines.length, description, quantity: Math.round(quantity * 1000) / 1000, unitMinor, taxPct: Math.round(taxPct * 100) / 100, netMinor: t.amountMinor, taxMinor: t.taxMinor });
  }
  if (!lines.length) return { error: "Add at least one line" };
  const netMinor = lines.reduce((n, l) => n + l.netMinor, 0), taxMinor = lines.reduce((n, l) => n + l.taxMinor, 0);
  return { lines, netMinor, taxMinor, totalMinor: netMinor + taxMinor };
}

export interface PoLineState { qty: number; received: number; billed: number }
export type PoStatus = "DRAFT" | "AWAITING_APPROVAL" | "APPROVED" | "SENT" | "PARTLY_RECEIVED" | "RECEIVED" | "CLOSED" | "CANCELLED";

/** A purchase order's status from what's been received and billed on it (thousandths). */
export function poStatus(current: PoStatus, lines: PoLineState[]): PoStatus {
  if (["DRAFT", "AWAITING_APPROVAL", "CANCELLED"].includes(current)) return current;
  const from = current === "CLOSED" ? "SENT" : current;
  const anyIn = lines.some((l) => l.received > 0);
  const allIn = lines.length > 0 && lines.every((l) => l.received >= l.qty);
  if (allIn && lines.every((l) => l.billed >= l.qty)) return "CLOSED";
  if (allIn) return "RECEIVED";
  if (anyIn) return "PARTLY_RECEIVED";
  return from === "APPROVED" ? "APPROVED" : "SENT";
}

/** What's still to come in on a line, and what has come in but isn't billed yet (thousandths). */
export const toReceive = (l: PoLineState) => Math.max(0, l.qty - l.received);
export const toBill = (l: PoLineState) => Math.max(0, l.received - l.billed);

/**
 * The 3-way match for one bill line: the quantity billed must have been received and not billed before, and the
 * price can't be more than the order's (plus any tolerance). Returns what's wrong, if anything.
 */
export function matchLine(m: { name: string; line: PoLineState; billQty: number; poUnit: number; billUnit: number; tolerancePct: number }): string[] {
  const out: string[] = [];
  const room = m.line.received - m.line.billed;
  if (m.billQty > room) out.push(`${m.name}: billed for ${m.billQty / 1000}, but only ${Math.max(0, room) / 1000} received and not yet billed`);
  const cap = Math.round(m.poUnit * (1 + m.tolerancePct / 100));
  if (m.billUnit > cap) out.push(`${m.name}: the price is ${m.poUnit ? `${(((m.billUnit - m.poUnit) / m.poUnit) * 100).toFixed(1)}% ` : ""}more than on the order`);
  return out;
}

/**
 * How much of a stock line's "goods received, not yet billed" a bill clears, in the books' currency: its share of
 * what came in and hasn't been billed. Billing the last of what came in clears all of it.
 */
export function grniToClear(l: { received: number; billed: number; receivedBase: number; billedBase: number }, billQty: number) {
  const open = l.received - l.billed, value = l.receivedBase - l.billedBase;
  if (open <= 0 || value <= 0) return 0;
  if (billQty >= open) return value;
  return Math.round((value * billQty) / open);
}

/** The difference between a stock line's bill and what its goods were booked at: Dr price differences / Cr goods received not billed (or the other way). */
export const priceVarianceJournal = (diffBase: number): HqLineDraft[] =>
  diffBase === 0 ? [] : diffBase > 0
    ? [{ account: { key: "PRICE_VAR" }, debit: diffBase, credit: 0, description: "Billed above what the goods were booked at" }, { account: { key: "GRNI" }, debit: 0, credit: diffBase }]
    : [{ account: { key: "GRNI" }, debit: -diffBase, credit: 0 }, { account: { key: "PRICE_VAR" }, debit: 0, credit: -diffBase, description: "Billed below what the goods were booked at" }];

export const stateOf = (l: { quantity: unknown; receivedQty: unknown; billedQty: unknown }): PoLineState =>
  ({ qty: milli(l.quantity), received: milli(l.receivedQty), billed: milli(l.billedQty) });

/** Bills waiting on the owner: HELD (doesn't match its order) or APPROVAL (entered without an order, over the limit). */
export const BILL_WAITING = ["HELD", "APPROVAL"] as const;
export const billWaiting = (matchStatus: string | null | undefined) => matchStatus === "HELD" || matchStatus === "APPROVAL";

/**
 * Why this person can't record paying this bill, or null if they can. A bill waiting on the owner can't be paid;
 * with "two people for bills" on, whoever entered a bill can't also record paying it, unless they are the owner.
 */
export function billPayBlock(
  b: { matchStatus: string | null; createdById: string | null; isExpense: boolean },
  who: { userId: string; owner: boolean },
  twoPeople: boolean,
): string | null {
  if (b.matchStatus === "HELD") return "This bill is on hold: it doesn't match its purchase order. The owner has to release it before it's paid.";
  if (b.matchStatus === "APPROVAL") return "This bill is over the approval limit. The owner has to approve it before it's paid.";
  if (twoPeople && !who.owner && !b.isExpense && b.createdById && b.createdById === who.userId)
    return "You entered this bill, so someone else has to record paying it (two people for bills).";
  return null;
}

/** Whether a bill entered without an order needs the owner: over the limit (in the books' currency, with VAT) and not by the owner. */
export const billNeedsApproval = (baseMinor: number, limit: number, owner: boolean) => !owner && baseMinor > limit;
