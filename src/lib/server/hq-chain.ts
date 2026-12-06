import "server-only";
import { db } from "./db";
import { hqSettings } from "./hq-vat";

/** Sales follow the accepted quote (quote → sales order → delivery note → invoice). On unless an owner turns it off. */
export async function salesFromQuote() {
  return (await hqSettings())?.salesFromQuote ?? true;
}

export interface ChainDoc { id: string; number: string; status: string; date: Date }
export interface SalesChain { quote: ChainDoc | null; order: (ChainDoc & { clientRef: string | null }) | null; deliveries: ChainDoc[]; invoices: ChainDoc[] }

/**
 * Every document in a sale, from any one of them: the quote, its sales order, the order's delivery notes and invoices.
 * An invoice made straight from a quote (before sales followed the chain) shows with its quote.
 */
export async function salesChain(from: { quoteId?: string | null; orderId?: string | null }): Promise<SalesChain> {
  let quoteId = from.quoteId ?? null;
  let orderId = from.orderId ?? null;
  if (!orderId && quoteId) orderId = (await db.hqSalesOrder.findUnique({ where: { quoteId }, select: { id: true } }))?.id ?? null;
  const o = orderId ? await db.hqSalesOrder.findUnique({
    where: { id: orderId },
    select: {
      id: true, number: true, status: true, orderDate: true, clientRef: true, quoteId: true,
      deliveries: { orderBy: { createdAt: "asc" }, select: { id: true, number: true, status: true, date: true } },
      invoices: { orderBy: { createdAt: "asc" }, select: { id: true, number: true, status: true, issueDate: true } },
    },
  }) : null;
  quoteId = quoteId ?? o?.quoteId ?? null;
  const q = quoteId ? await db.hqQuote.findUnique({ where: { id: quoteId }, select: { id: true, number: true, status: true, issueDate: true, invoice: { select: { id: true, number: true, status: true, issueDate: true } } } }) : null;
  const invoices = (o?.invoices ?? []).map((i) => ({ id: i.id, number: i.number, status: i.status, date: i.issueDate }));
  if (q?.invoice) invoices.unshift({ id: q.invoice.id, number: q.invoice.number, status: q.invoice.status, date: q.invoice.issueDate });
  return {
    quote: q ? { id: q.id, number: q.number, status: q.status, date: q.issueDate } : null,
    order: o ? { id: o.id, number: o.number, status: o.status, date: o.orderDate, clientRef: o.clientRef } : null,
    deliveries: (o?.deliveries ?? []).map((d) => ({ id: d.id, number: d.number, status: d.status, date: d.date })),
    invoices,
  };
}

/** The references printed on an invoice: the client's order, the quote, our order and the delivery notes it bills. */
export async function invoiceRefs(inv: { id: string; quoteId: string | null; salesOrderId: string | null }): Promise<[string, string][]> {
  const refs: [string, string][] = [];
  const o = inv.salesOrderId ? await db.hqSalesOrder.findUnique({ where: { id: inv.salesOrderId }, select: { number: true, clientRef: true, quote: { select: { number: true } } } }) : null;
  const quote = o?.quote?.number ?? (inv.quoteId ? (await db.hqQuote.findUnique({ where: { id: inv.quoteId }, select: { number: true } }))?.number : null);
  if (o?.clientRef) refs.push(["Your order", o.clientRef]);
  if (quote) refs.push(["Quote", quote]);
  if (o) refs.push(["Our order", o.number]);
  const notes = await db.hqDeliveryNote.findMany({ where: { invoiceId: inv.id }, orderBy: { createdAt: "asc" }, select: { number: true } });
  if (notes.length) refs.push([notes.length === 1 ? "Delivery note" : "Delivery notes", notes.map((n) => n.number).join(", ")]);
  return refs;
}
