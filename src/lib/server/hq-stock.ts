import "server-only";
import { randomBytes } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import { db } from "./db";
import { postHq } from "./hq-books";
import { itemAccounts } from "./hq-mapping";
import { baseCurrency } from "@/lib/hq/base";
import { nextDocNumber } from "./hq-numbers";
import { toBaseMinor } from "@/lib/hq/money";
import {
  adjustmentJournal, averageCost, deliverable, deliveryJournal, fromMilli, invoiceable, milli, needsDelivery, orderStatus, receiptJournal, relocationJournal, stockValue,
  type OrderLineState, type OrderStatus, type StockPart,
} from "@/lib/hq/stock";

type Tx = Prisma.TransactionClient | PrismaClient;

/** Thrown when there isn't the stock, or a serial number doesn't check out. Its message is safe to show. */
export class StockError extends Error {}

/** Sales order (MPS), delivery note (MPD) and goods received (MPR) numbers, from Setup → Number ranges. */
export const nextStockNumber = (kind: "MPS" | "MPD" | "MPR", at = new Date(), tx: Tx = db) =>
  nextDocNumber(kind === "MPS" ? "SALES_ORDER" : kind === "MPD" ? "DELIVERY" : "GOODS_RECEIVED", at, tx);

// ---------------- Places ----------------

/** The warehouse stock goes to when no other place is chosen. Made on first use if an HQ has none. */
export async function defaultWarehouseId(tx: Tx = db): Promise<string> {
  const w = await tx.hqWarehouse.findFirst({ where: { active: true, kind: { not: "TRANSIT" } }, orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }], select: { id: true } });
  if (w) return w.id;
  const made = await tx.hqWarehouse.upsert({ where: { code: "MAIN" }, update: { active: true }, create: { code: "MAIN", name: "Main warehouse", kind: "WAREHOUSE", isDefault: true } });
  return made.id;
}

/** The "in transit" place that transfers pass through. */
export async function transitId(tx: Tx = db): Promise<string> {
  const w = await tx.hqWarehouse.findFirst({ where: { kind: "TRANSIT" }, select: { id: true } });
  if (w) return w.id;
  return (await tx.hqWarehouse.create({ data: { code: "TRANSIT", name: "In transit", kind: "TRANSIT" } })).id;
}

/** A place stock can be put or taken from: active, and not the in-transit place. */
export async function usableWarehouse(tx: Tx, id: string | null | undefined): Promise<string> {
  if (!id) return defaultWarehouseId(tx);
  const w = await tx.hqWarehouse.findUnique({ where: { id } });
  if (!w || !w.active || w.kind === "TRANSIT") throw new StockError("Choose a warehouse, branch or van");
  return w.id;
}

/** Places to pick from in forms: active, the default first. */
export const warehouseOptions = () =>
  db.hqWarehouse.findMany({ where: { active: true, kind: { not: "TRANSIT" } }, orderBy: [{ isDefault: "desc" }, { kind: "asc" }, { name: "asc" }], select: { id: true, code: true, name: true, kind: true, isDefault: true } });

/** Changes how many of an item are at a place, refusing to go below zero there. */
async function shiftPlace(tx: Tx, itemId: string, itemName: string, warehouseId: string, qtyMilli: number) {
  const row = await tx.hqItemStock.findUnique({ where: { itemId_warehouseId: { itemId, warehouseId } } });
  const had = milli(row?.onHand ?? 0);
  if (had + qtyMilli < 0) {
    const w = await tx.hqWarehouse.findUnique({ where: { id: warehouseId }, select: { name: true } });
    throw new StockError(`Only ${fromMilli(Math.max(0, had))} of ${itemName} at ${w?.name ?? "that place"}, so ${fromMilli(-qtyMilli)} can't go out from there`);
  }
  await tx.hqItemStock.upsert({ where: { itemId_warehouseId: { itemId, warehouseId } }, update: { onHand: fromMilli(had + qtyMilli) }, create: { itemId, warehouseId, onHand: fromMilli(had + qtyMilli) } });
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
  source: string; sourceId: string; reference?: string | null; reason?: string | null; serials?: string[]; userId?: string | null; warehouseId?: string | null;
}) {
  await lockItems(tx, [m.itemId]);
  const warehouseId = m.warehouseId ?? (await defaultWarehouseId(tx));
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
  await shiftPlace(tx, item.id, item.name, warehouseId, m.qtyMilli);
  await tx.hqItem.update({ where: { id: item.id }, data: { onHand: fromMilli(after), avgCostMinor: avg } });
  await tx.hqStockMove.create({
    data: {
      itemId: item.id, date: m.date, kind: m.kind, quantity: fromMilli(m.qtyMilli), unitCostMinor: unitCost, valueMinor: value, onHandAfter: fromMilli(after),
      source: m.source, sourceId: m.sourceId, reference: m.reference ?? null, reason: m.reason ?? null, serials: m.serials ?? [], userId: m.userId ?? null, warehouseId,
    },
  });
  return value;
}

/**
 * Moves stock from one place to another (including in and out of "in transit"). The item's total and average cost
 * don't change, so nothing goes in the books; each place gets a move line at the average cost.
 */
export async function relocateStock(tx: Tx, m: { itemId: string; fromId: string; toId: string; qtyMilli: number; date: Date; serials: string[]; sourceId: string; reference: string; userId?: string | null }) {
  await lockItems(tx, [m.itemId]);
  const item = await tx.hqItem.findUniqueOrThrow({ where: { id: m.itemId } });
  if (!item.trackStock) throw new StockError(`${item.name} isn't a stock item`);
  if (m.qtyMilli <= 0) throw new StockError(`Enter how many of ${item.name} to move`);
  await shiftPlace(tx, item.id, item.name, m.fromId, -m.qtyMilli);
  await shiftPlace(tx, item.id, item.name, m.toId, m.qtyMilli);
  const stored = await serialsRelocate(tx, item.id, m.serials, m.fromId, m.toId);
  const value = stockValue(m.qtyMilli, item.avgCostMinor);
  const base = { itemId: item.id, date: m.date, kind: "TRANSFER" as const, unitCostMinor: item.avgCostMinor, onHandAfter: item.onHand, source: "TRANSFER", sourceId: m.sourceId, reference: m.reference, serials: stored, userId: m.userId ?? null };
  await tx.hqStockMove.create({ data: { ...base, quantity: fromMilli(-m.qtyMilli), valueMinor: -value, warehouseId: m.fromId } });
  await tx.hqStockMove.create({ data: { ...base, quantity: fromMilli(m.qtyMilli), valueMinor: value, warehouseId: m.toId } });
  return stored;
}

/** Serial numbers moving between places: each must be in stock at the first. */
async function serialsRelocate(tx: Tx, itemId: string, serials: string[], fromId: string, toId: string) {
  if (!serials.length) return [];
  const here = await tx.hqSerial.findMany({ where: { itemId, status: "IN_STOCK", warehouseId: fromId } });
  const byKey = new Map(here.map((s) => [s.serial.toUpperCase(), s]));
  const out: string[] = [];
  for (const s of serials) {
    const had = byKey.get(s.toUpperCase());
    if (!had) throw new StockError(`Serial number ${s} isn't in stock there`);
    await tx.hqSerial.update({ where: { id: had.id }, data: { warehouseId: toId } });
    out.push(had.serial);
  }
  return out;
}

/** Serial numbers coming into the warehouse. One that went out before (a return) comes back into stock. */
export async function serialsIn(tx: Tx, itemId: string, serials: string[], receiptId: string | null, warehouseId?: string | null) {
  if (!serials.length) return;
  const place = warehouseId ?? (await defaultWarehouseId(tx));
  const all = await tx.hqSerial.findMany({ where: { itemId } });
  const byKey = new Map(all.map((s) => [s.serial.toUpperCase(), s]));
  for (const s of serials) {
    const had = byKey.get(s.toUpperCase());
    if (had?.status === "IN_STOCK") throw new StockError(`Serial number ${s} is already in stock`);
    if (had) await tx.hqSerial.update({ where: { id: had.id }, data: { status: "IN_STOCK", receiptId, deliveryId: null, clientId: null, warehouseId: place } });
    else await tx.hqSerial.create({ data: { itemId, serial: s, receiptId, warehouseId: place } });
  }
}

/** Serial numbers leaving the warehouse: each must be in stock. Returns them as stored. */
export async function serialsOut(tx: Tx, itemId: string, serials: string[], to: { status: "DELIVERED" | "WRITTEN_OFF"; deliveryId?: string; clientId?: string }, fromId?: string | null) {
  if (!serials.length) return [];
  const inStock = await tx.hqSerial.findMany({ where: { itemId, status: "IN_STOCK", ...(fromId ? { warehouseId: fromId } : {}) } });
  const byKey = new Map(inStock.map((s) => [s.serial.toUpperCase(), s]));
  const out: string[] = [];
  for (const s of serials) {
    const had = byKey.get(s.toUpperCase());
    if (!had) throw new StockError(`Serial number ${s} isn't in stock${fromId ? " there" : ""}`);
    await tx.hqSerial.update({ where: { id: had.id }, data: { status: to.status, deliveryId: to.deliveryId ?? null, clientId: to.clientId ?? null, warehouseId: null } });
    out.push(had.serial);
  }
  return out;
}

/** The serial numbers of an item that can go out now. */
export const serialsInStock = (itemId: string, tx: Tx = db, warehouseId?: string) =>
  tx.hqSerial.findMany({ where: { itemId, status: "IN_STOCK", ...(warehouseId ? { warehouseId } : {}) }, orderBy: { serial: "asc" }, select: { serial: true } }).then((r) => r.map((s) => s.serial));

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
  // Its delivery notes can be invoiced again.
  await tx.hqDeliveryNote.updateMany({ where: { invoiceId }, data: { invoiceId: null } });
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
  const place = await usableWarehouse(tx, r.warehouseId);
  if (!r.warehouseId) await tx.hqReceipt.update({ where: { id: r.id }, data: { warehouseId: place } });
  const accountsOf = await itemAccounts(tx, r.lines.map((l) => l.itemId), { warehouseId: place });
  const parts: StockPart[] = [];
  for (const l of r.lines) {
    let value = 0;
    if (l.itemId && l.item?.trackStock) {
      const unitBase = toBaseMinor(l.unitCostMinor, r.currency, perBase, baseCurrency());
      value = await moveStock(tx, {
        itemId: l.itemId, date: r.date, kind: r.kind === "OPENING" ? "OPENING" : "RECEIPT", qtyMilli: milli(l.quantity), unitCost: unitBase,
        source: "RECEIPT", sourceId: r.id, reference: r.number, serials: l.serials, userId, warehouseId: place,
      });
      await serialsIn(tx, l.itemId, l.serials, r.id, place);
      parts.push({ value, stock: accountsOf(l.itemId).stock });
    }
    if (l.poLineId) {
      const pl = await tx.hqPurchaseLine.findUniqueOrThrow({ where: { id: l.poLineId } });
      await tx.hqPurchaseLine.update({ where: { id: pl.id }, data: { receivedQty: fromMilli(milli(pl.receivedQty) + milli(l.quantity)), receivedBase: pl.receivedBase + value } });
    }
  }
  await postHq(tx, {
    date: r.date, source: "RECEIPT", sourceId: r.id, reference: r.number, userId,
    memo: r.kind === "OPENING" ? "Opening stock" : `Goods received${r.supplier ? ` from ${r.supplier.name}` : ""}${r.reference ? ` (${r.reference})` : ""}`,
    lines: receiptJournal(parts, r.kind),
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
      await serialsOut(tx, l.itemId, l.serials, { status: "WRITTEN_OFF" }, r.warehouseId);
      value = -(await moveStock(tx, { itemId: l.itemId, date: today, kind: "CANCEL", qtyMilli: -milli(l.quantity), unitCost: mv?.unitCostMinor, source: "RECEIPT", sourceId: r.id, reference: r.number, reason: "Goods received cancelled", serials: l.serials, userId, warehouseId: r.warehouseId }));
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
  const place = await usableWarehouse(tx, d.warehouseId);
  if (!d.warehouseId) await tx.hqDeliveryNote.update({ where: { id: d.id }, data: { warehouseId: place } });
  const accountsOf = await itemAccounts(tx, d.lines.map((l) => l.itemId), { warehouseId: place });
  const parts: StockPart[] = [];
  for (const l of d.lines) {
    const ol = await tx.hqLine.findUnique({ where: { id: l.orderLineId }, include: { item: { select: { trackStock: true, kind: true } } } });
    if (!ol || ol.salesOrderId !== d.salesOrderId) throw new StockError("A line on this delivery note is no longer on the order");
    const left = milli(ol.quantity) - milli(ol.deliveredQty);
    if (milli(l.quantity) > left) throw new StockError(`${l.description.split("\n")[0]}: only ${fromMilli(Math.max(0, left))} left to deliver on the order`);
    let unitCost = 0;
    if (l.item?.trackStock) {
      const stored = await serialsOut(tx, l.item.id, l.serials, { status: "DELIVERED", deliveryId: d.id, clientId: d.salesOrder.client.id }, place);
      if (stored.length) await tx.hqDeliveryLine.update({ where: { id: l.id }, data: { serials: stored } });
      const v = await moveStock(tx, { itemId: l.item.id, date: d.date, kind: "DELIVERY", qtyMilli: -milli(l.quantity), source: "DELIVERY", sourceId: d.id, reference: d.number, serials: stored, userId, warehouseId: place });
      parts.push({ value: -v, stock: accountsOf(l.item.id).stock, cogs: accountsOf(l.item.id).cogs });
      unitCost = milli(l.quantity) ? Math.round((-v * 1000) / milli(l.quantity)) : 0;
    }
    await tx.hqDeliveryLine.update({ where: { id: l.id }, data: { unitCostMinor: unitCost } });
    await tx.hqLine.update({ where: { id: ol.id }, data: { deliveredQty: fromMilli(milli(ol.deliveredQty) + milli(l.quantity)) } });
  }
  await postHq(tx, { date: d.date, source: "DELIVERY", sourceId: d.id, reference: d.number, memo: `Delivered to ${d.salesOrder.client.name}`, userId, lines: deliveryJournal(parts) });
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
      await moveStock(tx, { itemId: l.item.id, date: today, kind: "CANCEL", qtyMilli: milli(l.quantity), unitCost: l.unitCostMinor, source: "DELIVERY", sourceId: d.id, reference: d.number, reason: "Delivery cancelled", serials: l.serials, userId, warehouseId: d.warehouseId });
      await serialsIn(tx, l.item.id, l.serials, null, d.warehouseId);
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
export async function adjustStock(tx: Tx, a: { itemId: string; date: Date; qtyMilli: number; unitCost?: number; reason: string; serials: string[]; userId?: string | null; warehouseId?: string | null }) {
  const move = `adj_${randomBytes(9).toString("base64url")}`;
  const place = await usableWarehouse(tx, a.warehouseId);
  if (a.qtyMilli < 0) await serialsOut(tx, a.itemId, a.serials, { status: "WRITTEN_OFF" }, place);
  const value = await moveStock(tx, { itemId: a.itemId, date: a.date, kind: "ADJUST", qtyMilli: a.qtyMilli, unitCost: a.qtyMilli > 0 ? a.unitCost : undefined, source: "ADJUST", sourceId: move, reason: a.reason, serials: a.serials, userId: a.userId, warehouseId: place });
  if (a.qtyMilli > 0) await serialsIn(tx, a.itemId, a.serials, null, place);
  const item = await tx.hqItem.findUniqueOrThrow({ where: { id: a.itemId }, select: { name: true } });
  const stock = (await itemAccounts(tx, [a.itemId], { warehouseId: place }))(a.itemId).stock;
  await postHq(tx, { date: a.date, source: "STOCK_ADJ", sourceId: move, reference: item.name.slice(0, 60), memo: `Stock adjustment: ${item.name} (${a.reason})`, userId: a.userId, lines: adjustmentJournal([{ value, stock }]) });
}

// ---------------- Transfers ----------------

/** Transfer numbers (TR-2026-00001), from Setup → Number ranges. */
export const nextTransferNumber = (at = new Date(), tx: Tx = db) => nextDocNumber("TRANSFER", at, tx);

/**
 * Stock moved between two places: if they hold it in different inventory accounts (a branch with its own account),
 * the value moves between them in the books too. Nothing is posted when both use the same account.
 */
async function postRelocation(tx: Tx, o: { lines: { itemId: string; quantity: unknown }[]; fromId: string; toId: string; source: string; sourceId: string; reference: string; memo: string; userId?: string | null }) {
  const ids = o.lines.map((l) => l.itemId);
  const [fromOf, toOf, items] = await Promise.all([
    itemAccounts(tx, ids, { warehouseId: o.fromId }), itemAccounts(tx, ids, { warehouseId: o.toId }),
    tx.hqItem.findMany({ where: { id: { in: ids } }, select: { id: true, avgCostMinor: true } }),
  ]);
  const cost = new Map(items.map((i) => [i.id, i.avgCostMinor]));
  const lines = relocationJournal(o.lines.map((l) => ({ value: stockValue(milli(l.quantity), cost.get(l.itemId) ?? 0), from: fromOf(l.itemId).stock, to: toOf(l.itemId).stock })));
  await postHq(tx, { date: new Date(), source: o.source, sourceId: o.sourceId, reference: o.reference, memo: o.memo, userId: o.userId, lines });
}

/** Sends a draft transfer: its goods leave the first place and are in transit until received. */
export async function sendTransfer(tx: Tx, id: string, userId?: string | null) {
  const t = await tx.hqTransfer.findUniqueOrThrow({ where: { id }, include: { lines: { orderBy: { position: "asc" } } } });
  if (t.status !== "DRAFT") throw new StockError("Only a draft transfer can be sent");
  if (!t.lines.length) throw new StockError("Add what's being moved first");
  const transit = await transitId(tx);
  await usableWarehouse(tx, t.fromId);
  await usableWarehouse(tx, t.toId);
  for (const l of t.lines) {
    const stored = await relocateStock(tx, { itemId: l.itemId, fromId: t.fromId, toId: transit, qtyMilli: milli(l.quantity), date: new Date(), serials: l.serials, sourceId: t.id, reference: t.number, userId });
    if (stored.length) await tx.hqTransferLine.update({ where: { id: l.id }, data: { serials: stored } });
  }
  await postRelocation(tx, { lines: t.lines, fromId: t.fromId, toId: transit, source: "TRANSFER_OUT", sourceId: t.id, reference: t.number, memo: `Transfer ${t.number} sent`, userId });
  await tx.hqTransfer.update({ where: { id }, data: { status: "IN_TRANSIT", sentAt: new Date(), sentById: userId ?? null } });
}

/** Receives a transfer at its destination. */
export async function receiveTransfer(tx: Tx, id: string, userId?: string | null) {
  const t = await tx.hqTransfer.findUniqueOrThrow({ where: { id }, include: { lines: true } });
  if (t.status !== "IN_TRANSIT") throw new StockError("Only a transfer on its way can be received");
  const transit = await transitId(tx);
  for (const l of t.lines) await relocateStock(tx, { itemId: l.itemId, fromId: transit, toId: t.toId, qtyMilli: milli(l.quantity), date: new Date(), serials: l.serials, sourceId: t.id, reference: t.number, userId });
  await postRelocation(tx, { lines: t.lines, fromId: transit, toId: t.toId, source: "TRANSFER_IN", sourceId: t.id, reference: t.number, memo: `Transfer ${t.number} received`, userId });
  await tx.hqTransfer.update({ where: { id }, data: { status: "RECEIVED", receivedAt: new Date(), receivedById: userId ?? null } });
}

/** Cancels a transfer: a draft just stops; one on its way goes back where it came from. */
export async function cancelTransfer(tx: Tx, id: string, userId?: string | null) {
  const t = await tx.hqTransfer.findUniqueOrThrow({ where: { id }, include: { lines: true } });
  if (t.status === "RECEIVED" || t.status === "CANCELLED") throw new StockError("A received transfer can't be cancelled. Move the goods back with a new transfer.");
  if (t.status === "IN_TRANSIT") {
    const transit = await transitId(tx);
    for (const l of t.lines) await relocateStock(tx, { itemId: l.itemId, fromId: transit, toId: t.fromId, qtyMilli: milli(l.quantity), date: new Date(), serials: l.serials, sourceId: t.id, reference: t.number, userId });
    await postRelocation(tx, { lines: t.lines, fromId: transit, toId: t.fromId, source: "TRANSFER_BACK", sourceId: t.id, reference: t.number, memo: `Transfer ${t.number} cancelled`, userId });
  }
  await tx.hqTransfer.update({ where: { id }, data: { status: "CANCELLED", receivedAt: new Date(), receivedById: userId ?? null } });
}

/** The place chosen on a form, checked: a warehouse, branch or van, or the default when none was chosen. */
export async function pickWarehouse(id: string | null | undefined): Promise<{ id: string } | { error: string }> {
  try { return { id: await usableWarehouse(db, id || null) }; } catch (e) {
    if (e instanceof StockError) return { error: e.message };
    throw e;
  }
}

/** How many of each item are at one place, in thousandths. */
export async function stockAt(warehouseId: string, itemIds?: string[]) {
  const rows = await db.hqItemStock.findMany({ where: { warehouseId, ...(itemIds ? { itemId: { in: itemIds } } : {}) }, select: { itemId: true, onHand: true } });
  return new Map(rows.map((r) => [r.itemId, milli(r.onHand)]));
}
