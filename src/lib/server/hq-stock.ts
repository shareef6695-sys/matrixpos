import "server-only";
import { randomBytes } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import { db } from "./db";
import { postHq } from "./hq-books";
import { baseCurrency, hqTz } from "@/lib/hq/base";
import { toBaseMinor } from "@/lib/hq/money";
import {
  adjustmentJournal, averageCost, deliverable, deliveryJournal, fromMilli, invoiceable, milli, needsDelivery, orderStatus, receiptJournal, stockValue,
  type OrderLineState, type OrderStatus,
} from "@/lib/hq/stock";

type Tx = Prisma.TransactionClient | PrismaClient;

/** Thrown when there isn't the stock, or a serial number doesn't check out. Its message is safe to show. */
export class StockError extends Error {}

const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const code = () => Array.from(randomBytes(5), (b) => ALPHABET[b % ALPHABET.length]).join("");
const year = (at: Date) => at.toLocaleDateString("en-GB", { year: "numeric", timeZone: hqTz() });

/** MPS (sales order), MPD (delivery note) and MPR (goods received) numbers, like the invoices' MPI-2026-K7Q3M. */
export async function nextStockNumber(kind: "MPS" | "MPD" | "MPR", at = new Date()) {
  for (;;) {
    const number = `${kind}-${year(at)}-${code()}`;
    const taken = kind === "MPS" ? await db.hqSalesOrder.findUnique({ where: { number } })
      : kind === "MPD" ? await db.hqDeliveryNote.findUnique({ where: { number } })
      : await db.hqReceipt.findUnique({ where: { number } });
    if (!taken) return number;
  }
}

/** Locks the items' rows until the transaction ends, so two people moving the same stock queue up. */
async function lockItems(tx: Tx, ids: string[]) {
  const unique = [...new Set(ids)].sort();
  if (unique.length) await tx.$queryRaw`SELECT id FROM "HqItem" WHERE id = ANY(${unique}) FOR UPDATE`;
}

/**
 * Moves stock in (+) or out (-) and keeps the item's quantity on hand and average cost. Goods in come at the cost
 * given; goods out go at the average cost, unless a cost is given (undoing a receipt takes it out at what it came in
 * at). Returns the value moved, in the books' currency (+ in, - out).
 */
export async function moveStock(tx: Tx, m: {
  itemId: string; date: Date; kind: "RECEIPT" | "OPENING" | "DELIVERY" | "ADJUST" | "CANCEL"; qtyMilli: number; unitCost?: number;
  source: string; sourceId: string; reference?: string | null; reason?: string | null; serials?: string[]; userId?: string | null;
}) {
  await lockItems(tx, [m.itemId]);
  const item = await tx.hqItem.findUniqueOrThrow({ where: { id: m.itemId } });
  if (!item.trackStock) throw new StockError(`${item.name} isn't a stock item. Switch on "Keep stock" for it in the catalogue first.`);
  const onHand = milli(item.onHand);
  let value: number, unitCost: number, avg: number;
  if (m.qtyMilli >= 0) {
    unitCost = m.unitCost ?? item.avgCostMinor;
    value = stockValue(m.qtyMilli, unitCost);
    avg = averageCost(onHand, item.avgCostMinor, m.qtyMilli, unitCost);
  } else {
    if (onHand + m.qtyMilli < 0) throw new StockError(`Only ${fromMilli(Math.max(0, onHand))} of ${item.name} in stock, so ${fromMilli(-m.qtyMilli)} can't go out`);
    unitCost = m.unitCost ?? item.avgCostMinor;
    value = -stockValue(-m.qtyMilli, unitCost);
    const left = onHand + m.qtyMilli;
    // Taking goods out at a cost other than the average moves the average for what's left.
    avg = left === 0 ? item.avgCostMinor : m.unitCost === undefined ? item.avgCostMinor : Math.max(0, Math.round((stockValue(onHand, item.avgCostMinor) + value) * 1000 / left));
  }
  const after = onHand + m.qtyMilli;
  await tx.hqItem.update({ where: { id: item.id }, data: { onHand: fromMilli(after), avgCostMinor: avg } });
  await tx.hqStockMove.create({
    data: {
      itemId: item.id, date: m.date, kind: m.kind, quantity: fromMilli(m.qtyMilli), unitCostMinor: unitCost, valueMinor: value, onHandAfter: fromMilli(after),
      source: m.source, sourceId: m.sourceId, reference: m.reference ?? null, reason: m.reason ?? null, serials: m.serials ?? [], userId: m.userId ?? null,
    },
  });
  return value;
}

/** Serial numbers coming into the warehouse. One that went out before (a return) comes back into stock. */
export async function serialsIn(tx: Tx, itemId: string, serials: string[], receiptId: string | null) {
  if (!serials.length) return;
  const all = await tx.hqSerial.findMany({ where: { itemId } });
  const byKey = new Map(all.map((s) => [s.serial.toUpperCase(), s]));
  for (const s of serials) {
    const had = byKey.get(s.toUpperCase());
    if (had?.status === "IN_STOCK") throw new StockError(`Serial number ${s} is already in stock`);
    if (had) await tx.hqSerial.update({ where: { id: had.id }, data: { status: "IN_STOCK", receiptId, deliveryId: null, clientId: null } });
    else await tx.hqSerial.create({ data: { itemId, serial: s, receiptId } });
  }
}

/** Serial numbers leaving the warehouse: each must be in stock. Returns them as stored. */
export async function serialsOut(tx: Tx, itemId: string, serials: string[], to: { status: "DELIVERED" | "WRITTEN_OFF"; deliveryId?: string; clientId?: string }) {
  if (!serials.length) return [];
  const inStock = await tx.hqSerial.findMany({ where: { itemId, status: "IN_STOCK" } });
  const byKey = new Map(inStock.map((s) => [s.serial.toUpperCase(), s]));
  const out: string[] = [];
  for (const s of serials) {
    const had = byKey.get(s.toUpperCase());
    if (!had) throw new StockError(`Serial number ${s} isn't in stock`);
    await tx.hqSerial.update({ where: { id: had.id }, data: { status: to.status, deliveryId: to.deliveryId ?? null, clientId: to.clientId ?? null } });
    out.push(had.serial);
  }
  return out;
}

/** The serial numbers of an item that can go out now. */
export const serialsInStock = (itemId: string, tx: Tx = db) =>
  tx.hqSerial.findMany({ where: { itemId, status: "IN_STOCK" }, orderBy: { serial: "asc" }, select: { serial: true } }).then((r) => r.map((s) => s.serial));

// ---------------- Sales orders ----------------

type OrderLine = { id: string; quantity: unknown; deliveredQty: unknown; invoicedQty: unknown; item: { trackStock: boolean; kind: string } | null };
export const lineState = (l: OrderLine): OrderLineState => ({ qty: milli(l.quantity), delivered: milli(l.deliveredQty), invoiced: milli(l.invoicedQty), needsDelivery: needsDelivery(l.item) });

/** Works an order's status out again from its lines, after a delivery or an invoice. */
export async function refreshOrder(tx: Tx, orderId: string) {
  const o = await tx.hqSalesOrder.findUnique({ where: { id: orderId }, include: { lines: { include: { item: { select: { trackStock: true, kind: true } } } } } });
  if (!o) return;
  // Nothing new goes on a closed order, so it is only refreshed when a delivery or invoice on it is undone: it opens again.
  const from: OrderStatus = o.status === "CLOSED" ? "CONFIRMED" : o.status;
  const status = orderStatus(from, o.lines.map(lineState));
  if (status !== o.status) await tx.hqSalesOrder.update({ where: { id: o.id }, data: { status, closedAt: status === "CLOSED" ? new Date() : null } });
}

export const orderDeliverable = (lines: OrderLine[]) => lines.map((l) => ({ id: l.id, qty: deliverable(lineState(l)) }));
export const orderInvoiceable = (lines: OrderLine[]) => lines.map((l) => ({ id: l.id, qty: invoiceable(lineState(l)) }));

/** What confirmed orders still have to deliver, per item, in thousandths. */
export async function committedStock(tx: Tx = db) {
  const lines = await tx.hqLine.findMany({
    where: { salesOrder: { status: { in: ["CONFIRMED", "PARTLY_DELIVERED"] } }, itemId: { not: null } },
    select: { itemId: true, quantity: true, deliveredQty: true },
  });
  const out = new Map<string, number>();
  for (const l of lines) out.set(l.itemId!, (out.get(l.itemId!) ?? 0) + Math.max(0, milli(l.quantity) - milli(l.deliveredQty)));
  return out;
}

/** An invoice raised from an order stops counting against it (deleted as a draft, or voided). */
export async function releaseInvoiceLines(tx: Tx, invoiceId: string) {
  const inv = await tx.hqInvoice.findUnique({ where: { id: invoiceId }, include: { lines: true } });
  if (!inv?.salesOrderId) return;
  for (const l of inv.lines.filter((x) => x.orderLineId)) {
    const ol = await tx.hqLine.findUnique({ where: { id: l.orderLineId! } });
    if (ol) await tx.hqLine.update({ where: { id: ol.id }, data: { invoicedQty: fromMilli(Math.max(0, milli(ol.invoicedQty) - milli(l.quantity))) } });
  }
  await refreshOrder(tx, inv.salesOrderId);
}

// ---------------- Posting to the books ----------------

/**
 * Goods received: stock in, serials in, and the journal. Lines against a purchase order also count as received on
 * it; a line that isn't a stock item (a service, a licence) is only counted there.
 */
export async function postReceipt(tx: Tx, id: string, userId?: string | null) {
  const r = await tx.hqReceipt.findUniqueOrThrow({ where: { id }, include: { lines: { orderBy: { position: "asc" }, include: { item: { select: { trackStock: true } } } }, supplier: { select: { name: true } } } });
  const perBase = Number(r.perGbp) || 1;
  let total = 0;
  for (const l of r.lines) {
    let value = 0;
    if (l.itemId && l.item?.trackStock) {
      const unitBase = toBaseMinor(l.unitCostMinor, r.currency, perBase, baseCurrency());
      value = await moveStock(tx, {
        itemId: l.itemId, date: r.date, kind: r.kind === "OPENING" ? "OPENING" : "RECEIPT", qtyMilli: milli(l.quantity), unitCost: unitBase,
        source: "RECEIPT", sourceId: r.id, reference: r.number, serials: l.serials, userId,
      });
      await serialsIn(tx, l.itemId, l.serials, r.id);
      total += value;
    }
    if (l.poLineId) {
      const pl = await tx.hqPurchaseLine.findUniqueOrThrow({ where: { id: l.poLineId } });
      await tx.hqPurchaseLine.update({ where: { id: pl.id }, data: { receivedQty: fromMilli(milli(pl.receivedQty) + milli(l.quantity)), receivedBase: pl.receivedBase + value } });
    }
  }
  await postHq(tx, {
    date: r.date, source: "RECEIPT", sourceId: r.id, reference: r.number, userId,
    memo: r.kind === "OPENING" ? "Opening stock" : `Goods received${r.supplier ? ` from ${r.supplier.name}` : ""}${r.reference ? ` (${r.reference})` : ""}`,
    lines: receiptJournal(total, r.kind),
  });
}

/**
 * Undoes goods received: each item goes back out at what it came in at, and its serials must still be in stock.
 * Against a purchase order, nothing already billed can be taken back off it.
 */
export async function cancelReceipt(tx: Tx, id: string, userId?: string | null) {
  const r = await tx.hqReceipt.findUniqueOrThrow({ where: { id }, include: { lines: { include: { item: { select: { trackStock: true } } } } } });
  const moves = await tx.hqStockMove.findMany({ where: { source: "RECEIPT", sourceId: id, kind: { not: "CANCEL" } } });
  const today = new Date();
  for (const l of r.lines) {
    let value = 0;
    if (l.itemId && l.item?.trackStock) {
      const mv = moves.find((m) => m.itemId === l.itemId && milli(m.quantity) === milli(l.quantity));
      await serialsOut(tx, l.itemId, l.serials, { status: "WRITTEN_OFF" });
      value = -(await moveStock(tx, { itemId: l.itemId, date: today, kind: "CANCEL", qtyMilli: -milli(l.quantity), unitCost: mv?.unitCostMinor, source: "RECEIPT", sourceId: r.id, reference: r.number, reason: "Goods received cancelled", serials: l.serials, userId }));
      // Serials that never really arrived aren't kept as written off.
      if (l.serials.length) await tx.hqSerial.deleteMany({ where: { itemId: l.itemId, receiptId: r.id, status: "WRITTEN_OFF", deliveryId: null } });
    }
    if (l.poLineId) {
      const pl = await tx.hqPurchaseLine.findUniqueOrThrow({ where: { id: l.poLineId } });
      const left = milli(pl.receivedQty) - milli(l.quantity);
      if (left < milli(pl.billedQty)) throw new StockError(`${pl.description.split("\n")[0]} has been billed, so it can't be taken off the order. Void the bill first.`);
      await tx.hqPurchaseLine.update({ where: { id: pl.id }, data: { receivedQty: fromMilli(left), receivedBase: Math.max(0, pl.receivedBase - value) } });
    }
  }
  const orig = await tx.hqJournal.findUnique({ where: { source_sourceId: { source: "RECEIPT", sourceId: id } }, include: { lines: true } });
  if (orig) await postHq(tx, {
    date: today, source: "RECEIPT_VOID", sourceId: id, reference: r.number, memo: `Goods received ${r.number} cancelled`, userId,
    lines: orig.lines.map((l) => ({ account: { id: l.accountId }, debit: l.creditPence, credit: l.debitPence, description: l.description ?? undefined })),
  });
  await tx.hqReceipt.update({ where: { id }, data: { status: "CANCELLED", cancelledAt: today } });
}

/** A delivery note goes out: stock out at average cost, serials delivered to the client, Dr cost of sales / Cr stock. */
export async function postDelivery(tx: Tx, id: string, userId?: string | null) {
  const d = await tx.hqDeliveryNote.findUniqueOrThrow({ where: { id }, include: { lines: { orderBy: { position: "asc" }, include: { item: true } }, salesOrder: { include: { client: { select: { id: true, name: true } } } } } });
  let total = 0;
  for (const l of d.lines) {
    const ol = await tx.hqLine.findUnique({ where: { id: l.orderLineId }, include: { item: { select: { trackStock: true, kind: true } } } });
    if (!ol || ol.salesOrderId !== d.salesOrderId) throw new StockError("A line on this delivery note is no longer on the order");
    const left = milli(ol.quantity) - milli(ol.deliveredQty);
    if (milli(l.quantity) > left) throw new StockError(`${l.description.split("\n")[0]}: only ${fromMilli(Math.max(0, left))} left to deliver on the order`);
    let unitCost = 0;
    if (l.item?.trackStock) {
      const stored = await serialsOut(tx, l.item.id, l.serials, { status: "DELIVERED", deliveryId: d.id, clientId: d.salesOrder.client.id });
      if (stored.length) await tx.hqDeliveryLine.update({ where: { id: l.id }, data: { serials: stored } });
      const v = await moveStock(tx, { itemId: l.item.id, date: d.date, kind: "DELIVERY", qtyMilli: -milli(l.quantity), source: "DELIVERY", sourceId: d.id, reference: d.number, serials: stored, userId });
      total += -v;
      unitCost = milli(l.quantity) ? Math.round((-v * 1000) / milli(l.quantity)) : 0;
    }
    await tx.hqDeliveryLine.update({ where: { id: l.id }, data: { unitCostMinor: unitCost } });
    await tx.hqLine.update({ where: { id: ol.id }, data: { deliveredQty: fromMilli(milli(ol.deliveredQty) + milli(l.quantity)) } });
  }
  await postHq(tx, { date: d.date, source: "DELIVERY", sourceId: d.id, reference: d.number, memo: `Delivered to ${d.salesOrder.client.name}`, userId, lines: deliveryJournal(total) });
  await refreshOrder(tx, d.salesOrderId);
}

/** Undoes a delivery: stock back in at what it went out at, serials back in stock, journal reversed today. */
export async function cancelDelivery(tx: Tx, id: string, userId?: string | null) {
  const d = await tx.hqDeliveryNote.findUniqueOrThrow({ where: { id }, include: { lines: { include: { item: true } } } });
  const today = new Date();
  for (const l of d.lines) {
    const ol = await tx.hqLine.findUnique({ where: { id: l.orderLineId }, include: { item: { select: { trackStock: true, kind: true } } } });
    if (ol) {
      const delivered = milli(ol.deliveredQty) - milli(l.quantity);
      if (needsDelivery(ol.item) && delivered < milli(ol.invoicedQty))
        throw new StockError(`${l.description.split("\n")[0]} has been invoiced, so its delivery can't be cancelled. Credit the invoice first.`);
      await tx.hqLine.update({ where: { id: ol.id }, data: { deliveredQty: fromMilli(Math.max(0, delivered)) } });
    }
    if (l.item?.trackStock) {
      await moveStock(tx, { itemId: l.item.id, date: today, kind: "CANCEL", qtyMilli: milli(l.quantity), unitCost: l.unitCostMinor, source: "DELIVERY", sourceId: d.id, reference: d.number, reason: "Delivery cancelled", serials: l.serials, userId });
      await serialsIn(tx, l.item.id, l.serials, null);
    }
  }
  const orig = await tx.hqJournal.findUnique({ where: { source_sourceId: { source: "DELIVERY", sourceId: id } }, include: { lines: true } });
  if (orig) await postHq(tx, {
    date: today, source: "DELIVERY_VOID", sourceId: id, reference: d.number, memo: `Delivery ${d.number} cancelled`, userId,
    lines: orig.lines.map((l) => ({ account: { id: l.accountId }, debit: l.creditPence, credit: l.debitPence, description: l.description ?? undefined })),
  });
  await tx.hqDeliveryNote.update({ where: { id }, data: { status: "CANCELLED", cancelledAt: today } });
  await refreshOrder(tx, d.salesOrderId);
}

/** A stock count or write-off: one item up or down, against stock adjustments. */
export async function adjustStock(tx: Tx, a: { itemId: string; date: Date; qtyMilli: number; unitCost?: number; reason: string; serials: string[]; userId?: string | null }) {
  const move = `adj_${randomBytes(9).toString("base64url")}`;
  if (a.qtyMilli < 0) await serialsOut(tx, a.itemId, a.serials, { status: "WRITTEN_OFF" });
  const value = await moveStock(tx, { itemId: a.itemId, date: a.date, kind: "ADJUST", qtyMilli: a.qtyMilli, unitCost: a.qtyMilli > 0 ? a.unitCost : undefined, source: "ADJUST", sourceId: move, reason: a.reason, serials: a.serials, userId: a.userId });
  if (a.qtyMilli > 0) await serialsIn(tx, a.itemId, a.serials, null);
  const item = await tx.hqItem.findUniqueOrThrow({ where: { id: a.itemId }, select: { name: true } });
  await postHq(tx, { date: a.date, source: "STOCK_ADJ", sourceId: move, reference: item.name.slice(0, 60), memo: `Stock adjustment: ${item.name} (${a.reason})`, userId: a.userId, lines: adjustmentJournal(value) });
}
