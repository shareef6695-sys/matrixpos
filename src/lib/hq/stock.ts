// Stock, sales orders and delivery notes: the pure rules, unit tested. Quantities are worked in thousandths
// ("milli") so three-decimal quantities add up exactly; values are in the books' currency minor units.
import type { HqLineDraft } from "./books";

/** A quantity (number, string or Prisma Decimal) as whole thousandths. */
export const milli = (q: unknown) => Math.round(Number(q ?? 0) * 1000);
export const fromMilli = (m: number) => m / 1000;
/** A quantity for display: no trailing zeros. */
export const fmtQty = (q: unknown) => String(Math.round(Number(q ?? 0) * 1000) / 1000);

/** The weighted average cost of one unit after receiving more. Stock that had run out starts again at the new cost. */
export function averageCost(onHandMilli: number, avgCost: number, inMilli: number, unitCost: number) {
  if (inMilli <= 0) return avgCost;
  if (onHandMilli <= 0) return unitCost;
  return Math.round((onHandMilli * avgCost + inMilli * unitCost) / (onHandMilli + inMilli));
}

/** What a quantity is worth at a unit cost, rounded to the minor unit. */
export const stockValue = (qtyMilli: number, unitCost: number) => Math.round((qtyMilli * unitCost) / 1000);

/**
 * Serial numbers typed one per line (or separated by commas). Kept as typed apart from spaces at the ends, and
 * matched without regard to case.
 */
export function parseSerials(text: string | null | undefined): { serials: string[] } | { error: string } {
  const serials = String(text ?? "").split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean);
  if (serials.length > 1000) return { error: "Up to 1,000 serial numbers at a time" };
  const bad = serials.find((s) => s.length > 60 || !/^[\w./:#+-]+$/u.test(s));
  if (bad) return { error: `"${bad.slice(0, 60)}" isn't a serial number: use letters, digits, dashes, dots or slashes, up to 60 characters` };
  const seen = new Set<string>();
  for (const s of serials) {
    const k = s.toUpperCase();
    if (seen.has(k)) return { error: `Serial number ${s} is listed twice` };
    seen.add(k);
  }
  return { serials };
}

/** Checks a line's serial numbers against its quantity. Serialised items move in whole units, one serial each. */
export function serialProblem(name: string, serialized: boolean, qtyMilli: number, serials: string[]): string | null {
  if (!serialized) return serials.length ? `${name} doesn't have serial numbers. Leave them blank, or switch serial numbers on for it in the catalogue.` : null;
  if (qtyMilli % 1000) return `${name} has serial numbers, so the quantity must be a whole number`;
  if (serials.length !== qtyMilli / 1000) return `${name}: enter ${qtyMilli / 1000} serial number${qtyMilli === 1000 ? "" : "s"}, one for each unit (you entered ${serials.length})`;
  return null;
}

export interface OrderLineState { qty: number; delivered: number; invoiced: number; needsDelivery: boolean }

/** Does this line go out on a delivery note? Goods do; services, subscriptions and custom lines don't. */
export const needsDelivery = (item: { trackStock: boolean; kind: string } | null | undefined) => !!item && (item.trackStock || item.kind === "PRODUCT");

/** How much of an order line can go on a delivery note now (all in thousandths). */
export const deliverable = (l: OrderLineState) => (l.needsDelivery ? Math.max(0, l.qty - l.delivered) : 0);

/** How much of an order line can be invoiced now: goods once delivered, everything else straight away. */
export const invoiceable = (l: OrderLineState) => Math.max(0, (l.needsDelivery ? l.delivered : l.qty) - l.invoiced);

export type OrderStatus = "DRAFT" | "CONFIRMED" | "PARTLY_DELIVERED" | "DELIVERED" | "CLOSED" | "CANCELLED";

/** A confirmed order's status from its lines. Closed once everything is delivered and invoiced. */
export function orderStatus(current: OrderStatus, lines: OrderLineState[]): OrderStatus {
  if (current === "DRAFT" || current === "CANCELLED" || current === "CLOSED") return current;
  const goods = lines.filter((l) => l.needsDelivery);
  const allDelivered = goods.every((l) => l.delivered >= l.qty);
  const allInvoiced = lines.every((l) => l.invoiced >= l.qty);
  if (allDelivered && allInvoiced && lines.length) return "CLOSED";
  if (!goods.length || goods.every((l) => l.delivered === 0)) return "CONFIRMED";
  return allDelivered ? "DELIVERED" : "PARTLY_DELIVERED";
}

/** Free to sell: on hand less what confirmed orders still have to deliver. */
export const available = (onHandMilli: number, committedMilli: number) => onHandMilli - committedMilli;

/** At or under its reorder level (counting what's promised to orders). */
export const needsReorder = (availableMilli: number, reorderLevel: unknown) => reorderLevel != null && availableMilli <= milli(reorderLevel);

const line = (account: HqLineDraft["account"], amount: number, description?: string): HqLineDraft =>
  amount >= 0 ? { account, debit: amount, credit: 0, description } : { account, debit: 0, credit: -amount, description };
const nz = (ls: HqLineDraft[]) => ls.filter((l) => l.debit || l.credit);

type Acct = HqLineDraft["account"];
/** Stock value moved, item by item, with the accounts each item posts to (blank: the company defaults). */
export interface StockPart { value: number; stock?: Acct; cogs?: Acct }
const partsOf = (v: number | StockPart[]): StockPart[] => (typeof v === "number" ? [{ value: v }] : v);
const acctKey = (a: Acct) => ("id" in a ? `id:${a.id}` : `key:${a.key}`);
/** Adds up amounts per account, keeping the order each account first appeared in. */
function byAccount(xs: { account: Acct; amount: number }[]) {
  const m = new Map<string, { account: Acct; amount: number }>();
  for (const x of xs) {
    const k = acctKey(x.account);
    const was = m.get(k);
    if (was) was.amount += x.amount; else m.set(k, { ...x });
  }
  return [...m.values()];
}
const STOCK: Acct = { key: "STOCK" }, COGS: Acct = { key: "COGS" };

/**
 * Goods received. Bought: Dr stock / Cr goods received not billed, which the supplier's bill clears (a bill line on
 * that account). Opening stock: Dr stock / Cr retained earnings. Each item's stock goes to its own inventory account.
 */
export function receiptJournal(v: number | StockPart[], kind: "PURCHASE" | "OPENING"): HqLineDraft[] {
  const parts = partsOf(v), total = parts.reduce((n, p) => n + p.value, 0);
  return nz([
    ...byAccount(parts.map((p) => ({ account: p.stock ?? STOCK, amount: p.value }))).map((x) => line(x.account, x.amount, "Goods received")),
    line({ key: kind === "OPENING" ? "RETAINED" : "GRNI" }, -total, kind === "OPENING" ? "Opening stock" : "Received, not yet billed"),
  ]);
}

/** Goods delivered to a client: Dr cost of goods sold / Cr stock, at average cost, each item to its own accounts. */
export function deliveryJournal(v: number | StockPart[]): HqLineDraft[] {
  const parts = partsOf(v);
  return nz([
    ...byAccount(parts.map((p) => ({ account: p.cogs ?? COGS, amount: p.value }))).map((x) => line(x.account, x.amount, "Cost of goods delivered")),
    ...byAccount(parts.map((p) => ({ account: p.stock ?? STOCK, amount: p.value }))).map((x) => line(x.account, -x.amount, "Goods delivered")),
  ]);
}

/** A stock count or write-off: up debits stock, down credits it, against stock adjustments. */
export function adjustmentJournal(v: number | StockPart[]): HqLineDraft[] {
  const parts = partsOf(v), total = parts.reduce((n, p) => n + p.value, 0);
  return nz([
    ...byAccount(parts.map((p) => ({ account: p.stock ?? STOCK, amount: p.value }))).map((x) => line(x.account, x.amount, "Stock adjustment")),
    line({ key: "STOCK_ADJ" }, -total, "Stock adjustment"),
  ]);
}

/**
 * Stock moving between places held in different inventory accounts (a warehouse or branch with its own): Dr the
 * new place's account / Cr the old one's, at average cost. Places sharing an account need nothing.
 */
export function relocationJournal(parts: { value: number; from: Acct; to: Acct }[]): HqLineDraft[] {
  const moving = parts.filter((p) => acctKey(p.from) !== acctKey(p.to));
  return nz([
    ...byAccount(moving.map((p) => ({ account: p.to, amount: p.value }))).map((x) => line(x.account, x.amount, "Stock moved in")),
    ...byAccount(moving.map((p) => ({ account: p.from, amount: p.value }))).map((x) => line(x.account, -x.amount, "Stock moved out")),
  ]);
}
