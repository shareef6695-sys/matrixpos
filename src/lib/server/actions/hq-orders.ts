"use server";
// Sales orders, delivery notes, goods received and stock adjustments.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/server/db";
import { quoteOutcome } from "@/lib/server/hq-crm";
import { salesFromQuote } from "@/lib/server/hq-chain";
import { orderFitsQuote } from "@/lib/hq/sales-chain";
import { draftInvoiceNumber } from "@/lib/server/hq-numbers";
import { creditBlock } from "@/lib/server/hq-credit";
import { requireHq, hqAudit, publicToken, rateFor, documentRate } from "@/lib/server/hq";
import { billTo } from "@/lib/server/hq-docs";
import { HqLockedError } from "@/lib/server/hq-books";
import { readDocument, str, opt, ymd } from "@/lib/server/hq-doc-form";
import {
  StockError, adjustStock, cancelDelivery, cancelReceipt, lineState, nextStockNumber, pickWarehouse, postDelivery, postReceipt, refreshOrder, stockAt,
} from "@/lib/server/hq-stock";
import { deliverable, fromMilli, invoiceable, milli, parseSerials, serialProblem, needsDelivery } from "@/lib/hq/stock";
import { documentTotals, lineTotals, parseMoney } from "@/lib/hq/money";
import { baseCurrency } from "@/lib/hq/base";
import { londonDate, londonDayStart, addDays } from "@/lib/dates";
import type { FormState } from "./auth";

/** Runs a change to stock or the books; a locked period or a stock problem comes back as a message. */
async function guarded<T>(f: () => Promise<T>): Promise<T | { problem: string }> {
  try {
    return await f();
  } catch (e) {
    if (e instanceof HqLockedError || e instanceof StockError) return { problem: e.message };
    throw e;
  }
}
const failed = (r: unknown): r is { problem: string } => !!r && typeof r === "object" && "problem" in r;
const back = (path: string, error: string): never => redirect(`${path}?error=${encodeURIComponent(error)}`);
const today = () => londonDayStart(londonDate());
const qtyOk = (q: number) => Number.isFinite(q) && q > 0 && q <= 1_000_000 && Math.abs(q * 1000 - Math.round(q * 1000)) < 1e-6;

const ORDER_LINES = { lines: { orderBy: { position: "asc" as const }, include: { item: { select: { trackStock: true, kind: true } } } } };

// ---------------- Sales orders ----------------

export async function saveOrder(_: FormState, f: FormData): Promise<FormState> {
  const h = await requireHq("orders.edit");
  const id = opt(f, "id", 40);
  const d = await readDocument(f, "order");
  if ("error" in d) return { error: d.error };
  const data = {
    clientId: d.client.id, title: d.title, orderDate: d.issueDate, deliveryDate: d.end, currency: d.currency, perGbp: d.rate,
    ...d.totals, notes: d.notes, terms: d.terms, clientRef: opt(f, "clientRef", 80), deliveryAddress: opt(f, "deliveryAddress", 500),
  };
  const lines = d.lines.map(({ itemId, position, description, quantity, unitMinor, discountPct, taxPct, amountMinor }) => ({ itemId, position, description, quantity, unitMinor, discountPct, taxPct, amountMinor }));
  let orderId = id;
  if (id) {
    const o = await db.hqSalesOrder.findUnique({ where: { id }, include: { lines: true, quote: { include: { lines: true } }, _count: { select: { deliveries: true, invoices: true } } } });
    if (!o) return { error: "Order not found" };
    if (o.status !== "DRAFT" && o.status !== "CONFIRMED") return { error: "Only a draft or confirmed order can be changed" };
    if (o._count.deliveries || o._count.invoices) return { error: "This order has delivery notes or invoices, so its lines can't be changed. Close it and start a new order for the rest." };
    // An order from a quote keeps to what the client accepted: the same client and currency, quoted lines at quoted prices, no more than quoted.
    if (o.quote) {
      if (d.client.id !== o.quote.clientId) return { error: `This order is for quote ${o.quote.number}, so its client can't change` };
      if (d.currency !== o.quote.currency) return { error: `Quote ${o.quote.number} is in ${o.quote.currency}, so the order must be too` };
      const wrong = orderFitsQuote(o.quote, lines);
      if (wrong) return { error: wrong };
    }
    await db.$transaction([
      db.hqLine.deleteMany({ where: { salesOrderId: id } }),
      db.hqSalesOrder.update({ where: { id }, data: { ...data, lines: { create: lines } } }),
    ]);
    await hqAudit(h, "order.update", { orderId: id, total: d.totals.totalMinor, currency: d.currency });
  } else {
    if (await salesFromQuote()) return { error: "Sales orders come from an accepted quote: open the quote and choose Turn into sales order. (An owner can switch this off under Sales orders.)" };
    const o = await db.hqSalesOrder.create({ data: { ...data, number: await nextStockNumber("MPS", d.issueDate), createdById: h.userId, lines: { create: lines } } });
    orderId = o.id;
    await hqAudit(h, "order.create", { orderId, total: d.totals.totalMinor, currency: d.currency });
  }
  revalidatePath("/platform/orders");
  redirect(`/platform/orders/${orderId}`);
}

export async function orderAction(f: FormData) {
  const h = await requireHq("orders.edit");
  const id = str(f, "id", 40);
  const op = str(f, "op", 20);
  const path = `/platform/orders/${id}`;
  const o = await db.hqSalesOrder.findUnique({ where: { id }, include: { ...ORDER_LINES, deliveries: { where: { status: { not: "CANCELLED" } }, select: { id: true, status: true } }, invoices: { where: { status: { not: "VOID" } }, select: { id: true } } } });
  if (!o) return;
  if (op === "confirm" && o.status === "DRAFT") {
    if (!o.lines.length) back(path, "Add at least one line first");
    const block = await creditBlock("order", id);
    if (block) back(path, block);
    await db.$transaction(async (tx) => {
      await tx.hqSalesOrder.update({ where: { id }, data: { status: "CONFIRMED", confirmedAt: new Date() } });
      await refreshOrder(tx, id);
    });
  } else if (op === "unconfirm" && o.status === "CONFIRMED") {
    if (o.deliveries.length || o.invoices.length) back(path, "This order has delivery notes or invoices. Cancel or delete them first.");
    await db.hqSalesOrder.update({ where: { id }, data: { status: "DRAFT", confirmedAt: null } });
  } else if (op === "cancel" && o.status !== "CANCELLED" && o.status !== "CLOSED") {
    if (o.deliveries.length || o.invoices.length) back(path, "This order has delivery notes or invoices. Cancel the delivery notes and void or delete the invoices first, or close the order instead.");
    await db.$transaction([
      db.hqSalesOrder.update({ where: { id }, data: { status: "CANCELLED" } }),
      db.hqQuote.updateMany({ where: { id: o.quoteId ?? "", status: "ORDERED" }, data: { status: "ACCEPTED" } }),
    ]);
  } else if (op === "close" && ["CONFIRMED", "PARTLY_DELIVERED", "DELIVERED"].includes(o.status)) {
    // Closed by hand: nothing more will be delivered or invoiced on it (the client no longer wants the rest).
    if (o.deliveries.some((d) => d.status === "DRAFT")) back(path, "Deliver or delete the draft delivery notes first");
    await db.hqSalesOrder.update({ where: { id }, data: { status: "CLOSED", closedAt: new Date() } });
  } else if (op === "reopen" && o.status === "CLOSED") {
    await db.$transaction(async (tx) => { await refreshOrder(tx, id); });
  } else if (op === "delete" && (o.status === "DRAFT" || o.status === "CANCELLED")) {
    // Cancelled delivery notes and void invoices stay on record, and so does their order.
    if (await db.hqDeliveryNote.count({ where: { salesOrderId: id } }) || await db.hqInvoice.count({ where: { salesOrderId: id } }))
      back(path, "This order has delivery notes or invoices on record, so it can't be deleted. Cancel it instead.");
    await db.$transaction([
      db.hqQuote.updateMany({ where: { id: o.quoteId ?? "", status: "ORDERED" }, data: { status: "ACCEPTED" } }),
      db.hqSalesOrder.delete({ where: { id } }),
    ]);
    await hqAudit(h, "order.delete", { orderId: id, number: o.number });
    redirect("/platform/orders");
  } else return;
  await hqAudit(h, `order.${op}`, { orderId: id });
  revalidatePath(path);
}

/** Whether sales follow the accepted quote (quote → sales order → delivery note → invoice). Owner only. */
export async function saveSalesRules(_: FormState, f: FormData): Promise<FormState> {
  const h = await requireHq("orders.edit");
  if (h.role !== "OWNER") return { error: "Only the owner can change this" };
  const salesFromQuote = f.get("salesFromQuote") === "on";
  await db.hqSettings.upsert({ where: { id: "hq" }, create: { id: "hq", salesFromQuote }, update: { salesFromQuote } });
  await hqAudit(h, "sales.rules", { salesFromQuote });
  revalidatePath("/platform/orders");
  return { ok: salesFromQuote ? "Sales follow the accepted quote" : "Orders and invoices can be made without a quote" };
}

/** An accepted quote (or, with the quote rule off, a sent one) becomes a draft sales order with the same lines. */
export async function quoteToOrder(f: FormData) {
  const h = await requireHq("orders.edit");
  const q = await db.hqQuote.findUnique({ where: { id: str(f, "id", 40) }, include: { lines: { orderBy: { position: "asc" } }, client: true, salesOrder: true, invoice: true } });
  if (!q) return;
  if (q.salesOrder) redirect(`/platform/orders/${q.salesOrder.id}`);
  if (q.invoice) back(`/platform/quotes/${q.id}`, "This quote has already been invoiced");
  if (q.status !== "ACCEPTED" && (q.status !== "SENT" || await salesFromQuote()))
    back(`/platform/quotes/${q.id}`, q.status === "SENT" ? "Mark the quote as accepted first: an order is made from the quote the client accepted" : "Only an accepted quote can become an order");
  const date = today();
  const rate = (await rateFor(q.currency, date)) ?? Number(q.perGbp);
  const address = [q.client.addressLine1, q.client.addressLine2, q.client.district, q.client.town, q.client.postcode].filter(Boolean).join(", ") || null;
  const o = await db.$transaction(async (tx) => {
    const created = await tx.hqSalesOrder.create({
      data: {
        number: await nextStockNumber("MPS", date, tx), clientId: q.clientId, quoteId: q.id, title: q.title, orderDate: date, currency: q.currency, perGbp: rate,
        subtotalMinor: q.subtotalMinor, discountMinor: q.discountMinor, taxMinor: q.taxMinor, totalMinor: q.totalMinor, notes: q.notes, terms: q.terms,
        deliveryAddress: address, createdById: h.userId,
        lines: { create: q.lines.map(({ itemId, position, description, quantity, unitMinor, discountPct, taxPct, amountMinor }) => ({ itemId, position, description, quantity, unitMinor, discountPct, taxPct, amountMinor })) },
      },
    });
    await tx.hqQuote.update({ where: { id: q.id }, data: { status: "ORDERED", respondedAt: q.respondedAt ?? new Date() } });
    return created;
  });
  await hqAudit(h, "order.fromQuote", { quoteId: q.id, orderId: o.id });
  await quoteOutcome(q.id, "won", h);
  redirect(`/platform/orders/${o.id}`);
}

/**
 * A draft invoice for what the order is ready to bill: goods that have been delivered and everything else on it,
 * less anything already invoiced. Its lines remember the order line they bill.
 */
export async function orderToInvoice(f: FormData) {
  const h = await requireHq("invoices.edit");
  const id = str(f, "id", 40);
  const path = `/platform/orders/${id}`;
  const o = await db.hqSalesOrder.findUnique({ where: { id }, include: { ...ORDER_LINES, client: { include: { contacts: true } } } });
  if (!o) return;
  if (!["CONFIRMED", "PARTLY_DELIVERED", "DELIVERED"].includes(o.status)) back(path, "Confirm the order first");
  const drafts = await db.hqInvoice.count({ where: { salesOrderId: id, status: "DRAFT" } });
  if (drafts) back(path, "There's already a draft invoice for this order. Send or delete it first.");
  const lines = o.lines.map((l) => ({ l, q: invoiceable(lineState(l)) })).filter((x) => x.q > 0).map(({ l, q }, position) => {
    const quantity = fromMilli(q);
    const t = lineTotals({ description: l.description, quantity, unitMinor: l.unitMinor, discountPct: Number(l.discountPct), taxPct: Number(l.taxPct) });
    return { itemId: l.itemId, orderLineId: l.id, position, description: l.description, quantity, unitMinor: l.unitMinor, discountPct: Number(l.discountPct), taxPct: Number(l.taxPct), amountMinor: t.amountMinor };
  });
  if (!lines.length) back(path, o.lines.some((l) => needsDelivery(l.item)) ? "Nothing to invoice yet: deliver the goods first" : "Everything on this order has been invoiced");
  const date = today();
  const rate = (await rateFor(o.currency, date)) ?? Number(o.perGbp);
  const totals = documentTotals(lines);
  const inv = await db.$transaction(async (tx) => {
    const created = await tx.hqInvoice.create({
      data: {
        number: await draftInvoiceNumber(tx), clientId: o.clientId, salesOrderId: o.id, title: o.title, issueDate: date,
        dueDate: londonDayStart(addDays(londonDate(date), o.client.paymentDays)), currency: o.currency, perGbp: rate, ...totals,
        // The client's order, the quote, our order and the delivery notes are printed as references on the invoice.
        notes: o.notes, terms: o.terms,
        publicToken: publicToken(), createdById: h.userId, ...billTo(o.client), lines: { create: lines },
      },
    });
    for (const l of lines) {
      const ol = o.lines.find((x) => x.id === l.orderLineId)!;
      await tx.hqLine.update({ where: { id: ol.id }, data: { invoicedQty: fromMilli(milli(ol.invoicedQty) + milli(l.quantity)) } });
    }
    // The delivery notes it bills: those delivered and not yet on an invoice.
    await tx.hqDeliveryNote.updateMany({ where: { salesOrderId: o.id, status: "DELIVERED", invoiceId: null }, data: { invoiceId: created.id } });
    await refreshOrder(tx, o.id);
    return created;
  });
  await hqAudit(h, "invoice.fromOrder", { orderId: o.id, invoiceId: inv.id, quoteId: o.quoteId });
  redirect(`/platform/invoices/${inv.id}`);
}

// ---------------- Delivery notes ----------------

const deliveryLines = z.array(z.object({ orderLineId: z.string().max(40), quantity: z.union([z.string(), z.number()]), serials: z.array(z.string().max(60)).max(1000).optional() })).max(100);

/** A draft delivery note for some or all of what's left to deliver. Stock moves when it's marked as delivered. */
export async function saveDelivery(_: FormState, f: FormData): Promise<FormState> {
  const h = await requireHq("orders.edit");
  const o = await db.hqSalesOrder.findUnique({ where: { id: str(f, "orderId", 40) }, include: { lines: { orderBy: { position: "asc" }, include: { item: true } } } });
  if (!o) return { error: "Order not found" };
  if (!["CONFIRMED", "PARTLY_DELIVERED"].includes(o.status)) return { error: "Only a confirmed order with goods left to deliver can have a delivery note" };
  let raw: unknown;
  try { raw = JSON.parse(String(f.get("lines") ?? "[]")); } catch { return { error: "The lines couldn't be read. Please try again." }; }
  const p = deliveryLines.safeParse(raw);
  if (!p.success) return { error: "The lines couldn't be read. Please try again." };
  const date = ymd(str(f, "date")) ?? today();
  const place = await pickWarehouse(opt(f, "warehouseId", 40));
  if ("error" in place) return { error: place.error };
  const here = await stockAt(place.id);
  // Goods already on another draft delivery note count as on their way.
  const drafts = await db.hqDeliveryLine.findMany({ where: { delivery: { salesOrderId: o.id, status: "DRAFT" } }, select: { orderLineId: true, quantity: true, serials: true } });
  const lines = [];
  for (const r of p.data) {
    const ol = o.lines.find((l) => l.id === r.orderLineId);
    if (!ol) return { error: "A line is no longer on the order. Reload the page." };
    const quantity = Number(String(r.quantity).replace(/,/g, "") || 0);
    if (!quantity) continue;
    const name = ol.description.split("\n")[0].slice(0, 80);
    if (!qtyOk(quantity)) return { error: `${name}: the quantity must be more than 0, with up to 3 decimals` };
    const onDrafts = drafts.filter((d) => d.orderLineId === ol.id).reduce((n, d) => n + milli(d.quantity), 0);
    const left = deliverable(lineState(ol)) - onDrafts;
    if (milli(quantity) > left) return { error: `${name}: only ${fromMilli(Math.max(0, left))} left to deliver${onDrafts ? " (the rest is on a draft delivery note)" : ""}` };
    const s = parseSerials((r.serials ?? []).join("\n"));
    if ("error" in s) return { error: s.error };
    const problem = serialProblem(name, !!ol.item?.serialized && ol.item.trackStock, milli(quantity), s.serials);
    if (problem) return { error: problem };
    const taken = new Set(drafts.flatMap((d) => d.serials.map((x) => x.toUpperCase())));
    const twice = s.serials.find((x) => taken.has(x.toUpperCase()));
    if (twice) return { error: `Serial number ${twice} is already on a draft delivery note` };
    if (ol.item?.trackStock && milli(quantity) > (here.get(ol.item.id) ?? 0)) return { error: `${name}: only ${fromMilli(here.get(ol.item.id) ?? 0)} in stock there` };
    lines.push({ orderLineId: ol.id, itemId: ol.itemId, position: lines.length, description: ol.description, quantity, serials: s.serials });
  }
  if (!lines.length) return { error: "Enter how many of at least one item are going out" };
  const d = await db.hqDeliveryNote.create({
    data: {
      number: await nextStockNumber("MPD", date), salesOrderId: o.id, date, deliverTo: opt(f, "deliverTo", 500) ?? o.deliveryAddress,
      carrier: opt(f, "carrier", 120), notes: opt(f, "notes", 2000), createdById: h.userId, warehouseId: place.id, lines: { create: lines },
    },
  });
  await hqAudit(h, "delivery.create", { deliveryId: d.id, orderId: o.id });
  revalidatePath(`/platform/orders/${o.id}`);
  redirect(`/platform/deliveries/${d.id}`);
}

export async function deliveryAction(f: FormData) {
  const h = await requireHq("orders.edit");
  const id = str(f, "id", 40);
  const op = str(f, "op", 20);
  const path = `/platform/deliveries/${id}`;
  const d = await db.hqDeliveryNote.findUnique({ where: { id } });
  if (!d) return;
  if (op === "deliver" && d.status === "DRAFT") {
    const date = ymd(str(f, "date")) ?? d.date;
    const r = await guarded(() => db.$transaction(async (tx) => {
      await tx.hqDeliveryNote.update({ where: { id }, data: { status: "DELIVERED", deliveredAt: new Date(), date, receivedBy: opt(f, "receivedBy", 120) } });
      await postDelivery(tx, id, h.userId);
    }, { timeout: 30_000 }));
    if (failed(r)) back(path, r.problem);
  } else if (op === "cancel" && d.status === "DELIVERED") {
    const r = await guarded(() => db.$transaction((tx) => cancelDelivery(tx, id, h.userId), { timeout: 30_000 }));
    if (failed(r)) back(path, r.problem);
  } else if (op === "delete" && d.status === "DRAFT") {
    await db.hqDeliveryNote.delete({ where: { id } });
    await hqAudit(h, "delivery.delete", { deliveryId: id, number: d.number });
    redirect(`/platform/orders/${d.salesOrderId}`);
  } else return;
  await hqAudit(h, `delivery.${op}`, { deliveryId: id });
  revalidatePath(path);
  revalidatePath(`/platform/orders/${d.salesOrderId}`);
}

// ---------------- Goods received and adjustments ----------------

const receiptLines = z.array(z.object({ itemId: z.string().max(40), quantity: z.union([z.string(), z.number()]), unitCost: z.union([z.string(), z.number()]), serials: z.string().max(70_000).optional() })).max(100);

export async function saveReceipt(_: FormState, f: FormData): Promise<FormState> {
  const h = await requireHq("stock.edit");
  const kind = str(f, "kind", 10) === "OPENING" ? "OPENING" : "PURCHASE";
  const supplierId = opt(f, "supplierId", 40);
  const supplier = supplierId ? await db.hqSupplier.findUnique({ where: { id: supplierId } }) : null;
  if (supplierId && !supplier) return { error: "Choose a supplier from the list" };
  const date = ymd(str(f, "date"));
  if (!date) return { error: "Choose the date the goods arrived" };
  const currency = kind === "OPENING" ? baseCurrency() : str(f, "currency", 3).toUpperCase() || supplier?.currency || baseCurrency();
  const rate = await documentRate(currency, str(f, "perGbp", 30), date);
  if (typeof rate === "string") return { error: rate };
  let raw: unknown;
  try { raw = JSON.parse(String(f.get("lines") ?? "[]")); } catch { return { error: "The lines couldn't be read. Please try again." }; }
  const p = receiptLines.safeParse(raw);
  if (!p.success) return { error: "The lines couldn't be read. Please try again." };
  const items = new Map((await db.hqItem.findMany({ where: { id: { in: p.data.map((l) => l.itemId) } } })).map((i) => [i.id, i]));
  const lines: { itemId: string; position: number; quantity: number; unitCostMinor: number; serials: string[] }[] = [];
  for (const r of p.data) {
    if (!r.itemId) continue;
    const it = items.get(r.itemId);
    if (!it) return { error: "Choose each item from the list" };
    if (!it.trackStock) return { error: `${it.name} isn't a stock item. Switch on "Keep stock" for it in the catalogue first.` };
    const quantity = Number(String(r.quantity).replace(/,/g, ""));
    if (!qtyOk(quantity)) return { error: `${it.name}: the quantity must be more than 0, with up to 3 decimals` };
    const unit = parseMoney(String(r.unitCost), currency);
    if (unit === null || unit < 0 || unit > 1e11) return { error: `${it.name}: enter the cost of one unit` };
    const s = parseSerials(r.serials);
    if ("error" in s) return { error: s.error };
    const problem = serialProblem(it.name, it.serialized, milli(quantity), s.serials);
    if (problem) return { error: problem };
    lines.push({ itemId: it.id, position: lines.length, quantity, unitCostMinor: unit, serials: s.serials });
  }
  if (!lines.length) return { error: "Add at least one item" };
  const place = await pickWarehouse(opt(f, "warehouseId", 40));
  if ("error" in place) return { error: place.error };
  const total = lines.reduce((n, l) => n + Math.round(l.quantity * l.unitCostMinor), 0);
  const number = await nextStockNumber("MPR", date);
  const r = await guarded(() => db.$transaction(async (tx) => {
    const rec = await tx.hqReceipt.create({
      data: { number, kind, supplierId: supplier?.id ?? null, reference: opt(f, "reference", 80), date, currency, perGbp: rate, totalMinor: total, notes: opt(f, "notes", 2000), createdById: h.userId, warehouseId: place.id, lines: { create: lines } },
    });
    await postReceipt(tx, rec.id, h.userId);
    return rec;
  }, { timeout: 30_000 }));
  if (failed(r)) return { error: r.problem };
  await hqAudit(h, "receipt.create", { receiptId: r.id, total, currency });
  revalidatePath("/platform/stock");
  redirect(`/platform/stock/receipts/${r.id}`);
}

export async function receiptAction(f: FormData) {
  const h = await requireHq("stock.edit");
  const id = str(f, "id", 40);
  const path = `/platform/stock/receipts/${id}`;
  const rec = await db.hqReceipt.findUnique({ where: { id } });
  if (!rec || str(f, "op", 20) !== "cancel" || rec.status !== "RECEIVED") return;
  const r = await guarded(() => db.$transaction((tx) => cancelReceipt(tx, id, h.userId), { timeout: 30_000 }));
  if (failed(r)) back(path, r.problem);
  await hqAudit(h, "receipt.cancel", { receiptId: id });
  revalidatePath(path);
  revalidatePath("/platform/stock");
}

/** A stock count (set the quantity) or a write-off / found stock (a change), for one item. */
export async function saveAdjustment(_: FormState, f: FormData): Promise<FormState> {
  const h = await requireHq("stock.edit");
  const item = await db.hqItem.findUnique({ where: { id: str(f, "itemId", 40) } });
  if (!item?.trackStock) return { error: "Choose a stock item" };
  const reason = str(f, "reason", 200);
  if (!reason) return { error: "Say why, e.g. stock count, damaged, found" };
  const date = ymd(str(f, "date")) ?? today();
  const mode = str(f, "mode", 10);
  const place = await pickWarehouse(opt(f, "warehouseId", 40));
  if ("error" in place) return { error: place.error };
  const there = (await stockAt(place.id, [item.id])).get(item.id) ?? 0;
  const typed = Number(str(f, "quantity", 30).replace(/,/g, ""));
  if (!Number.isFinite(typed) || Math.abs(typed) > 1_000_000 || Math.abs(typed * 1000 - Math.round(typed * 1000)) > 1e-6) return { error: "Enter a quantity with up to 3 decimals" };
  const change = mode === "count" ? milli(typed) - there : milli(typed);
  if (mode === "count" && typed < 0) return { error: "A count can't be below 0" };
  if (!change) return { error: mode === "count" ? `There are already ${fromMilli(there)} there` : "Enter how many to add (or take off, with a minus)" };
  const s = parseSerials(str(f, "serials", 70_000));
  if ("error" in s) return { error: s.error };
  const problem = serialProblem(item.name, item.serialized, Math.abs(change), s.serials);
  if (problem) return { error: item.serialized ? `${problem}. ${change > 0 ? "List the serial numbers found" : "List the serial numbers going"}.` : problem };
  const cost = str(f, "unitCost") ? parseMoney(str(f, "unitCost"), baseCurrency()) : null;
  if (str(f, "unitCost") && (cost === null || cost < 0)) return { error: "Enter the cost of one unit as a number" };
  const r = await guarded(() => db.$transaction((tx) => adjustStock(tx, { itemId: item.id, date, qtyMilli: change, unitCost: cost ?? undefined, reason, serials: s.serials, userId: h.userId, warehouseId: place.id }), { timeout: 30_000 }));
  if (failed(r)) return { error: r.problem };
  await hqAudit(h, "stock.adjust", { itemId: item.id, change: fromMilli(change), reason });
  revalidatePath(`/platform/stock/${item.id}`);
  revalidatePath("/platform/stock");
  return { ok: `${change > 0 ? "Added" : "Took off"} ${fromMilli(Math.abs(change))}. Now ${fromMilli(there + change)} there, ${fromMilli(milli(item.onHand) + change)} in all.` };
}
