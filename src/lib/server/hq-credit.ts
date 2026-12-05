import "server-only";
import { db } from "./db";
import { creditCheck, uninvoicedValue, type CreditPosition, type CreditVerdict } from "@/lib/hq/credit";
import { fmtBase, toBase } from "@/lib/hq/base";

const OPEN_ORDER = ["CONFIRMED", "PARTLY_DELIVERED", "DELIVERED"] as const;

/** What a client owes and has on order now, in the books' currency, leaving out one order or invoice if asked. */
export async function creditPosition(clientId: string, leaveOut: { orderId?: string; invoiceId?: string } = {}): Promise<CreditPosition> {
  const [client, invoices, orders] = await Promise.all([
    db.hqClient.findUnique({ where: { id: clientId }, select: { creditLimitMinor: true, onStop: true } }),
    db.hqInvoice.findMany({ where: { clientId, status: { in: ["SENT", "PARTIAL"] }, ...(leaveOut.invoiceId ? { id: { not: leaveOut.invoiceId } } : {}) }, select: { totalMinor: true, paidMinor: true, currency: true, perGbp: true } }),
    db.hqSalesOrder.findMany({
      where: { clientId, status: { in: [...OPEN_ORDER] }, ...(leaveOut.orderId ? { id: { not: leaveOut.orderId } } : {}) },
      select: { currency: true, perGbp: true, lines: { select: { quantity: true, invoicedQty: true, amountMinor: true, taxPct: true } } },
    }),
  ]);
  const owed = invoices.reduce((n, i) => n + toBase(i.totalMinor - i.paidMinor, i.currency, Number(i.perGbp)), 0);
  const onOrder = orders.reduce((n, o) => n + toBase(o.lines.reduce((m, l) => m + uninvoicedValue({ quantity: Number(l.quantity), invoicedQty: Number(l.invoicedQty), amountMinor: l.amountMinor, taxPct: Number(l.taxPct) }), 0), o.currency, Number(o.perGbp)), 0);
  return { limit: client?.creditLimitMinor ?? null, onStop: client?.onStop ?? false, owed, onOrder };
}

/** Credit positions for many clients at once (for reports), keyed by client: three queries in all. */
export async function creditPositions(clientIds: string[]) {
  const [clients, invoices, orders] = await Promise.all([
    db.hqClient.findMany({ where: { id: { in: clientIds } }, select: { id: true, creditLimitMinor: true, onStop: true } }),
    db.hqInvoice.findMany({ where: { clientId: { in: clientIds }, status: { in: ["SENT", "PARTIAL"] } }, select: { clientId: true, totalMinor: true, paidMinor: true, currency: true, perGbp: true } }),
    db.hqSalesOrder.findMany({ where: { clientId: { in: clientIds }, status: { in: [...OPEN_ORDER] } }, select: { clientId: true, currency: true, perGbp: true, lines: { select: { quantity: true, invoicedQty: true, amountMinor: true, taxPct: true } } } }),
  ]);
  const out = new Map<string, CreditPosition>(clients.map((c) => [c.id, { limit: c.creditLimitMinor, onStop: c.onStop, owed: 0, onOrder: 0 }]));
  for (const i of invoices) { const p = out.get(i.clientId); if (p) p.owed += toBase(i.totalMinor - i.paidMinor, i.currency, Number(i.perGbp)); }
  for (const o of orders) {
    const p = out.get(o.clientId);
    if (p) p.onOrder += toBase(o.lines.reduce((m, l) => m + uninvoicedValue({ quantity: Number(l.quantity), invoicedQty: Number(l.invoicedQty), amountMinor: l.amountMinor, taxPct: Number(l.taxPct) }), 0), o.currency, Number(o.perGbp));
  }
  return out;
}

export type DocCredit = { verdict: CreditVerdict; position: CreditPosition; amount: number; approved: boolean };

/**
 * Whether a draft order (being confirmed) or a draft invoice (being sent) may go ahead on credit.
 * An invoice raised from a sales order was checked when the order was confirmed, so it passes.
 */
export async function docCredit(kind: "order" | "invoice", id: string): Promise<DocCredit | null> {
  const doc = kind === "order"
    ? await db.hqSalesOrder.findUnique({ where: { id }, select: { clientId: true, totalMinor: true, currency: true, perGbp: true, creditOkAt: true, status: true } })
    : await db.hqInvoice.findUnique({ where: { id }, select: { clientId: true, totalMinor: true, currency: true, perGbp: true, creditOkAt: true, status: true, salesOrderId: true } });
  if (!doc || doc.status !== "DRAFT") return null;
  if ("salesOrderId" in doc && doc.salesOrderId) return null;
  const position = await creditPosition(doc.clientId, kind === "order" ? { orderId: id } : { invoiceId: id });
  const amount = toBase(doc.totalMinor, doc.currency, Number(doc.perGbp));
  return { verdict: creditCheck(position, amount, fmtBase), position, amount, approved: !!doc.creditOkAt };
}

/** The message that stops a draft going out, or null when it may. */
export async function creditBlock(kind: "order" | "invoice", id: string): Promise<string | null> {
  const c = await docCredit(kind, id);
  if (!c || c.approved || c.verdict.ok) return null;
  return c.verdict.message;
}
