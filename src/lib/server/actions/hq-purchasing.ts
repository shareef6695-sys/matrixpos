"use server";
// Purchasing: requests, the owner's approval, purchase orders, receiving against them and the 3-way match on the bill.
import { accountForKey, itemAccounts } from "@/lib/server/hq-mapping";
import { nextDocNumber } from "@/lib/server/hq-numbers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/server/db";
import { requireHq, hqAudit, documentRate, rateFor, type HqSession } from "@/lib/server/hq";
import { chargesVatOn } from "@/lib/server/hq-vat";
import { HqLockedError, ensureHqChart, postBill } from "@/lib/server/hq-books";
import { StockError, pickWarehouse, postReceipt } from "@/lib/server/hq-stock";
import { nextPurchaseNumber, postPriceVariance, purchasingRules, refreshPo } from "@/lib/server/hq-purchasing";
import { nextStockNumber } from "@/lib/server/hq-stock";
import { str, opt, ymd } from "@/lib/server/hq-doc-form";
import { grniToClear, matchLine, needsApproval, parsePurchaseLines, stateOf, toBill, toReceive } from "@/lib/hq/purchasing";
import { fromMilli, milli, parseSerials, serialProblem } from "@/lib/hq/stock";
import { formatMoney, lineTotals, parseMoney } from "@/lib/hq/money";
import { baseCurrency, isSaudiHq, toBase } from "@/lib/hq/base";
import { isBillVatTreatment, linesCarryVat } from "@/lib/hq/saudi-vat";
import { allocate } from "@/lib/pos/money";
import { londonDate, londonDayStart, addDays } from "@/lib/dates";
import type { FormState } from "./auth";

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
const isOwner = (h: HqSession) => h.role === "OWNER";

/** The lines and money shared by requests and orders, checked on the server. */
async function readPurchase(f: FormData, currency: string, date: Date, vatTreatment = "STANDARD") {
  const rate = await documentRate(currency, str(f, "perGbp", 30), date);
  if (typeof rate === "string") return { error: rate };
  const parsed = parsePurchaseLines(String(f.get("lines") ?? "[]"), currency, (await chargesVatOn(date)) && linesCarryVat(vatTreatment));
  if ("error" in parsed) return { error: parsed.error };
  const items = new Map((await db.hqItem.findMany({ where: { id: { in: parsed.lines.map((l) => l.itemId).filter((x): x is string => !!x) } } })).map((i) => [i.id, i]));
  const accounts = new Set((await db.hqAccount.findMany({ where: { id: { in: parsed.lines.map((l) => l.accountId).filter((x): x is string => !!x) }, isBank: false, archived: false }, select: { id: true } })).map((a) => a.id));
  // A line left without a cost account takes the item's purchase account (Account mapping).
  const costOf = await itemAccounts(db, parsed.lines.map((l) => l.itemId), { supplierId: opt(f, "supplierId", 40) });
  for (const l of parsed.lines) {
    if (l.itemId && !items.has(l.itemId)) return { error: "Choose each item from the catalogue list" };
    const stock = l.itemId && items.get(l.itemId)!.trackStock;
    if (stock) { l.accountId = null; continue; } // goes into stock, then the bill clears goods received not billed
    if (!l.accountId) {
      const a = costOf(l.itemId).purchase;
      l.accountId = "id" in a ? a.id : (await accountForKey(db, a.key))?.id ?? null;
      if (l.accountId) continue;
    }
    if (!l.accountId || !accounts.has(l.accountId)) return { error: `${l.description.split("\n")[0].slice(0, 60)}: choose what the cost is for` };
  }
  return { rate, ...parsed, baseMinor: toBase(parsed.totalMinor, currency, rate) };
}

// ---------------- Purchase requests ----------------

export async function saveRequest(_: FormState, f: FormData): Promise<FormState> {
  const h = await requireHq("purchasing.request");
  const id = opt(f, "id", 40);
  const title = str(f, "title", 200);
  if (!title) return { error: "Say what's needed, e.g. \"CCTV kit for the Al Malqa site\"" };
  const supplierId = opt(f, "supplierId", 40);
  if (supplierId && !(await db.hqSupplier.findUnique({ where: { id: supplierId } }))) return { error: "Choose a supplier from the list" };
  const currency = str(f, "currency", 3).toUpperCase() || baseCurrency();
  const p = await readPurchase(f, currency, today());
  if ("error" in p) return { error: p.error };
  const data = {
    title, reason: opt(f, "reason", 2000), supplierId, neededBy: ymd(str(f, "neededBy")), currency, perGbp: p.rate,
    netMinor: p.netMinor, taxMinor: p.taxMinor, totalMinor: p.totalMinor, baseMinor: p.baseMinor,
  };
  const lines = p.lines.map(({ itemId, accountId, position, description, quantity, unitMinor, taxPct, netMinor, taxMinor }) => ({ itemId, accountId, position, description, quantity, unitMinor, taxPct, netMinor, taxMinor }));
  let requestId = id;
  if (id) {
    const r = await db.hqPurchaseRequest.findUnique({ where: { id } });
    if (!r) return { error: "Request not found" };
    if (r.status !== "DRAFT" && r.status !== "REJECTED") return { error: "Only a draft or rejected request can be changed" };
    if (r.requestedById !== h.userId && !h.can("purchasing.edit")) return { error: "Only the person who asked can change this request" };
    await db.$transaction([
      db.hqPurchaseLine.deleteMany({ where: { requestId: id } }),
      db.hqPurchaseRequest.update({ where: { id }, data: { ...data, status: "DRAFT", lines: { create: lines } } }),
    ]);
  } else {
    requestId = (await db.hqPurchaseRequest.create({ data: { ...data, number: await nextPurchaseNumber("MPPR"), requestedById: h.userId, lines: { create: lines } } })).id;
  }
  await hqAudit(h, id ? "purchaseRequest.update" : "purchaseRequest.create", { requestId: requestId!, total: p.totalMinor, currency });
  revalidatePath("/platform/purchasing/requests");
  revalidatePath("/platform/approvals");
  redirect(`/platform/purchasing/requests/${requestId}`);
}

export async function requestAction(f: FormData) {
  const h = await requireHq("purchasing.request");
  const id = str(f, "id", 40);
  const op = str(f, "op", 20);
  const path = `/platform/purchasing/requests/${id}`;
  const r = await db.hqPurchaseRequest.findUnique({ where: { id }, include: { order: { select: { id: true } } } });
  if (!r) return;
  const mine = r.requestedById === h.userId || h.can("purchasing.edit");
  const note = opt(f, "note", 1000);
  if (op === "submit" && (r.status === "DRAFT" || r.status === "REJECTED") && mine) {
    const { limit } = await purchasingRules();
    // Within the limit it needs nobody's say-so; over it, the owner decides (and the owner's own request is approved).
    const ok = !needsApproval(r.baseMinor, limit) || isOwner(h);
    await db.hqPurchaseRequest.update({
      where: { id },
      data: ok
        ? { status: "APPROVED", submittedAt: new Date(), decidedAt: new Date(), decidedById: isOwner(h) ? h.userId : null, decisionNote: isOwner(h) ? null : "Within the approval limit" }
        : { status: "SUBMITTED", submittedAt: new Date(), decidedAt: null, decidedById: null, decisionNote: null },
    });
  } else if ((op === "approve" || op === "reject") && r.status === "SUBMITTED") {
    if (!isOwner(h)) back(path, "Only the owner can approve purchases over the limit");
    if (op === "reject" && !note) back(path, "Say why it's rejected, so they can change it");
    await db.hqPurchaseRequest.update({ where: { id }, data: { status: op === "approve" ? "APPROVED" : "REJECTED", decidedById: h.userId, decidedAt: new Date(), decisionNote: note } });
  } else if (op === "cancel" && !["ORDERED", "CANCELLED"].includes(r.status) && mine) {
    await db.hqPurchaseRequest.update({ where: { id }, data: { status: "CANCELLED" } });
  } else if (op === "delete" && r.status === "DRAFT" && mine) {
    await db.hqPurchaseRequest.delete({ where: { id } });
    await hqAudit(h, "purchaseRequest.delete", { requestId: id, number: r.number });
    redirect("/platform/purchasing/requests");
  } else return;
  await hqAudit(h, `purchaseRequest.${op}`, { requestId: id });
  revalidatePath(path);
  revalidatePath("/platform/purchasing/requests");
  revalidatePath("/platform/approvals");
}

// ---------------- Purchase orders ----------------

export async function savePo(_: FormState, f: FormData): Promise<FormState> {
  const h = await requireHq("purchasing.edit");
  const id = opt(f, "id", 40);
  const supplier = await db.hqSupplier.findUnique({ where: { id: str(f, "supplierId", 40) } });
  if (!supplier) return { error: "Choose the supplier" };
  const orderDate = ymd(str(f, "orderDate")) ?? today();
  const expectedDate = ymd(str(f, "expectedDate"));
  if (expectedDate && expectedDate < orderDate) return { error: "The expected date can't be before the order date" };
  const currency = str(f, "currency", 3).toUpperCase() || supplier.currency;
  const vatTreatment = isSaudiHq() && isBillVatTreatment(str(f, "vatTreatment", 20)) ? str(f, "vatTreatment", 20) : "STANDARD";
  const p = await readPurchase(f, currency, orderDate, vatTreatment);
  if ("error" in p) return { error: p.error };
  const requestId = opt(f, "requestId", 40);
  if (requestId) {
    const r = await db.hqPurchaseRequest.findUnique({ where: { id: requestId }, include: { order: true } });
    if (!r || r.status !== "APPROVED" || (r.order && r.order.id !== id)) return { error: "That request isn't approved, or already has an order" };
  }
  const data = {
    supplierId: supplier.id, orderDate, expectedDate, deliverTo: opt(f, "deliverTo", 500), vatTreatment, currency, perGbp: p.rate,
    netMinor: p.netMinor, taxMinor: p.taxMinor, totalMinor: p.totalMinor, baseMinor: p.baseMinor, notes: opt(f, "notes", 2000), terms: opt(f, "terms", 2000),
  };
  const lines = p.lines.map(({ itemId, accountId, position, description, quantity, unitMinor, taxPct, netMinor, taxMinor }) => ({ itemId, accountId, position, description, quantity, unitMinor, taxPct, netMinor, taxMinor }));
  let poId = id;
  if (id) {
    const po = await db.hqPurchaseOrder.findUnique({ where: { id } });
    if (!po) return { error: "Order not found" };
    if (po.status !== "DRAFT") return { error: "Only a draft order can be changed. Cancel it and raise a new one." };
    await db.$transaction([
      db.hqPurchaseLine.deleteMany({ where: { orderId: id } }),
      db.hqPurchaseOrder.update({ where: { id }, data: { ...data, lines: { create: lines } } }),
    ]);
  } else {
    poId = await db.$transaction(async (tx) => {
      const po = await tx.hqPurchaseOrder.create({ data: { ...data, requestId, number: await nextPurchaseNumber("MPPO", orderDate, tx), createdById: h.userId, lines: { create: lines } } });
      if (requestId) await tx.hqPurchaseRequest.update({ where: { id: requestId }, data: { status: "ORDERED" } });
      return po.id;
    });
  }
  await hqAudit(h, id ? "po.update" : "po.create", { poId: poId!, total: p.totalMinor, currency });
  revalidatePath("/platform/purchasing/orders");
  revalidatePath("/platform/approvals");
  redirect(`/platform/purchasing/orders/${poId}`);
}

export async function poAction(f: FormData) {
  const h = await requireHq("purchasing.edit");
  const id = str(f, "id", 40);
  const op = str(f, "op", 20);
  const path = `/platform/purchasing/orders/${id}`;
  const po = await db.hqPurchaseOrder.findUnique({
    where: { id },
    include: { request: true, receipts: { where: { status: "RECEIVED" }, select: { id: true } }, bills: { where: { status: { not: "VOID" } }, select: { id: true } } },
  });
  if (!po) return;
  const live = po.receipts.length + po.bills.length;
  if (op === "submit" && po.status === "DRAFT") {
    const { limit } = await purchasingRules();
    // Approved already if it's within the limit, within what the owner approved on its request, or raised by the owner.
    const covered = po.request?.status === "ORDERED" && po.request.decidedById && po.baseMinor <= po.request.baseMinor;
    const ok = !needsApproval(po.baseMinor, limit) || !!covered || isOwner(h);
    await db.hqPurchaseOrder.update({ where: { id }, data: ok ? { status: "APPROVED", approvedAt: new Date(), approvedById: isOwner(h) ? h.userId : po.request?.decidedById ?? null } : { status: "AWAITING_APPROVAL" } });
  } else if ((op === "approve" || op === "reject") && po.status === "AWAITING_APPROVAL") {
    if (!isOwner(h)) back(path, "Only the owner can approve orders over the limit");
    await db.hqPurchaseOrder.update({ where: { id }, data: op === "approve" ? { status: "APPROVED", approvedAt: new Date(), approvedById: h.userId } : { status: "DRAFT" } });
  } else if (op === "sent" && po.status === "APPROVED") {
    await db.hqPurchaseOrder.update({ where: { id }, data: { status: "SENT", sentAt: new Date() } });
  } else if (op === "cancel" && !["CLOSED", "CANCELLED"].includes(po.status)) {
    if (live) back(path, "Goods have been received or billed on this order. Close it instead.");
    await db.$transaction([
      db.hqPurchaseOrder.update({ where: { id }, data: { status: "CANCELLED" } }),
      db.hqPurchaseRequest.updateMany({ where: { id: po.requestId ?? "", status: "ORDERED" }, data: { status: "APPROVED" } }),
    ]);
  } else if (op === "close" && ["APPROVED", "SENT", "PARTLY_RECEIVED", "RECEIVED"].includes(po.status)) {
    await db.hqPurchaseOrder.update({ where: { id }, data: { status: "CLOSED", closedAt: new Date() } });
  } else if (op === "reopen" && po.status === "CLOSED") {
    await db.$transaction(async (tx) => { await refreshPo(tx, id); });
  } else if (op === "delete" && po.status === "DRAFT") {
    await db.$transaction([
      db.hqPurchaseRequest.updateMany({ where: { id: po.requestId ?? "", status: "ORDERED" }, data: { status: "APPROVED" } }),
      db.hqPurchaseOrder.delete({ where: { id } }),
    ]);
    await hqAudit(h, "po.delete", { poId: id, number: po.number });
    redirect("/platform/purchasing/orders");
  } else return;
  await hqAudit(h, `po.${op}`, { poId: id });
  revalidatePath(path);
  revalidatePath("/platform/purchasing/orders");
  revalidatePath("/platform/approvals");
}

const receiveLines = z.array(z.object({ poLineId: z.string().max(40), quantity: z.union([z.string(), z.number()]), serials: z.string().max(70_000).optional() })).max(100);

/** Goods (or a service) received against the order. Stock goes in at the order's price. */
export async function receivePo(_: FormState, f: FormData): Promise<FormState> {
  const h = await requireHq("purchasing.edit");
  const po = await db.hqPurchaseOrder.findUnique({ where: { id: str(f, "poId", 40) }, include: { lines: { orderBy: { position: "asc" } } } });
  if (!po) return { error: "Order not found" };
  if (!["APPROVED", "SENT", "PARTLY_RECEIVED"].includes(po.status)) return { error: "Only an approved order with goods still to come can be received" };
  const date = ymd(str(f, "date")) ?? today();
  let raw: unknown;
  try { raw = JSON.parse(String(f.get("lines") ?? "[]")); } catch { return { error: "The lines couldn't be read. Please try again." }; }
  const p = receiveLines.safeParse(raw);
  if (!p.success) return { error: "The lines couldn't be read. Please try again." };
  const items = new Map((await db.hqItem.findMany({ where: { id: { in: po.lines.map((l) => l.itemId).filter((x): x is string => !!x) } } })).map((i) => [i.id, i]));
  const lines: { itemId: string | null; description: string; position: number; quantity: number; unitCostMinor: number; serials: string[]; poLineId: string }[] = [];
  for (const r of p.data) {
    const pl = po.lines.find((l) => l.id === r.poLineId);
    if (!pl) return { error: "A line is no longer on the order. Reload the page." };
    const quantity = Number(String(r.quantity).replace(/,/g, "") || 0);
    if (!quantity) continue;
    const name = pl.description.split("\n")[0].slice(0, 80);
    if (!Number.isFinite(quantity) || quantity < 0 || Math.abs(quantity * 1000 - Math.round(quantity * 1000)) > 1e-6) return { error: `${name}: enter the quantity received` };
    // More than ordered is refused: raise the order first, so the extra is approved too.
    if (milli(quantity) > toReceive(stateOf(pl))) return { error: `${name}: only ${fromMilli(toReceive(stateOf(pl)))} still to come on the order` };
    const it = pl.itemId ? items.get(pl.itemId) : undefined;
    const s = parseSerials(r.serials);
    if ("error" in s) return { error: s.error };
    if (it?.trackStock) {
      const problem = serialProblem(name, it.serialized, milli(quantity), s.serials);
      if (problem) return { error: problem };
    } else if (s.serials.length) return { error: `${name} isn't a stock item, so it has no serial numbers` };
    lines.push({ itemId: pl.itemId, description: pl.description, position: lines.length, quantity, unitCostMinor: pl.unitMinor, serials: s.serials, poLineId: pl.id });
  }
  if (!lines.length) return { error: "Enter how many of at least one line came in" };
  const place = await pickWarehouse(opt(f, "warehouseId", 40));
  if ("error" in place) return { error: place.error };
  const rate = (await rateFor(po.currency, date)) ?? Number(po.perGbp);
  const number = await nextStockNumber("MPR", date);
  const total = lines.reduce((n, l) => n + Math.round(l.quantity * l.unitCostMinor), 0);
  const r = await guarded(() => db.$transaction(async (tx) => {
    const rec = await tx.hqReceipt.create({
      data: { number, kind: "PURCHASE", supplierId: po.supplierId, purchaseOrderId: po.id, reference: opt(f, "reference", 80), date, currency: po.currency, perGbp: rate, totalMinor: total, notes: opt(f, "notes", 2000), createdById: h.userId, warehouseId: place.id, lines: { create: lines } },
    });
    await postReceipt(tx, rec.id, h.userId);
    await refreshPo(tx, po.id);
    return rec;
  }, { timeout: 30_000 }));
  if (failed(r)) return { error: r.problem };
  await hqAudit(h, "po.receive", { poId: po.id, receiptId: r.id });
  revalidatePath(`/platform/purchasing/orders/${po.id}`);
  redirect(`/platform/purchasing/orders/${po.id}`);
}

const billLines = z.array(z.object({ poLineId: z.string().max(40), quantity: z.union([z.string(), z.number()]), unit: z.union([z.string(), z.number()]) })).max(100);

/**
 * The supplier's bill, matched to the order. Each line is checked against what was ordered and received: anything
 * billed beyond what came in, or above the order's price, puts the bill on hold until the owner releases it.
 * Stock lines clear goods received not billed at what the goods were booked at; any difference goes to purchase
 * price differences.
 */
export async function billPo(_: FormState, f: FormData): Promise<FormState> {
  const h = await requireHq("accounts.edit");
  if (!h.can("purchasing.edit")) return { error: "You need purchasing access to match bills to orders" };
  const po = await db.hqPurchaseOrder.findUnique({ where: { id: str(f, "poId", 40) }, include: { supplier: true, lines: { orderBy: { position: "asc" } } } });
  if (!po) return { error: "Order not found" };
  if (["DRAFT", "AWAITING_APPROVAL", "CANCELLED"].includes(po.status)) return { error: "This order isn't approved" };
  const reference = str(f, "reference", 80);
  if (!reference) return { error: "Enter the supplier's invoice number" };
  const date = ymd(str(f, "date"));
  if (!date) return { error: "Choose the date on the bill" };
  const dueDate = ymd(str(f, "dueDate")) ?? londonDayStart(addDays(londonDate(date), 30));
  if (dueDate < date) return { error: "The due date can't be before the bill date" };
  const rate = await documentRate(po.currency, str(f, "perGbp", 30), date);
  if (typeof rate === "string") return { error: rate };
  let raw: unknown;
  try { raw = JSON.parse(String(f.get("lines") ?? "[]")); } catch { return { error: "The lines couldn't be read. Please try again." }; }
  const p = billLines.safeParse(raw);
  if (!p.success) return { error: "The lines couldn't be read. Please try again." };
  await ensureHqChart();
  // Stock lines clear goods received not billed; other lines go to the order line's account, else the item's
  // purchase account (item, group, supplier, company default under Account mapping).
  const grni = await accountForKey(db, "GRNI");
  const costOf = await itemAccounts(db, po.lines.map((l) => l.itemId), { supplierId: po.supplierId });
  const costId = async (itemId: string | null) => {
    const a = costOf(itemId).purchase;
    return "id" in a ? a.id : (await accountForKey(db, a.key))?.id;
  };
  const items = new Map((await db.hqItem.findMany({ where: { id: { in: po.lines.map((l) => l.itemId).filter((x): x is string => !!x) } } })).map((i) => [i.id, i]));
  const { tolerancePct } = await purchasingRules();
  const vatOn = await chargesVatOn(date);
  const problems: string[] = [];
  const rows: { pl: (typeof po.lines)[number]; qty: number; unit: number; net: number; tax: number; stock: boolean }[] = [];
  for (const r of p.data) {
    const pl = po.lines.find((l) => l.id === r.poLineId);
    if (!pl) return { error: "A line is no longer on the order. Reload the page." };
    const qty = Number(String(r.quantity).replace(/,/g, "") || 0);
    if (!qty) continue;
    const name = pl.description.split("\n")[0].slice(0, 80);
    if (!Number.isFinite(qty) || qty < 0 || qty > 1_000_000 || Math.abs(qty * 1000 - Math.round(qty * 1000)) > 1e-6) return { error: `${name}: enter the quantity billed` };
    const unit = parseMoney(String(r.unit), po.currency);
    if (unit === null || unit < 0 || unit > 1e11) return { error: `${name}: enter the price billed` };
    const taxPct = vatOn && linesCarryVat(po.vatTreatment) ? Number(pl.taxPct) : 0;
    const t = lineTotals({ description: name, quantity: qty, unitMinor: unit, discountPct: 0, taxPct });
    problems.push(...matchLine({ name, line: stateOf(pl), billQty: milli(qty), poUnit: pl.unitMinor, billUnit: unit, tolerancePct }));
    rows.push({ pl, qty, unit, net: t.amountMinor, tax: t.taxMinor, stock: !!(pl.itemId && items.get(pl.itemId)?.trackStock) });
  }
  if (!rows.length) return { error: "Enter what the bill charges for at least one line" };
  if (rows.some((r) => r.stock) && !grni) return { error: "The books are missing the goods received account. Open Accounts once and try again." };
  const netMinor = rows.reduce((n, r) => n + r.net, 0), taxMinor = rows.reduce((n, r) => n + r.tax, 0);
  // Each line's share of the bill in the books' currency, the way the bill's journal splits it.
  const netBase = allocate(toBase(netMinor, po.currency, rate), rows.map((r) => r.net));
  let variance = 0;
  const costIds = new Map<string, string | undefined>();
  for (const r of rows) if (!r.stock && !r.pl.accountId) costIds.set(r.pl.id, await costId(r.pl.itemId));
  if ([...costIds.values()].some((x) => !x)) return { error: "The books are missing the purchases account. Check Accounts → Account mapping." };
  const lines = rows.map((r, i) => {
    const cleared = r.stock ? grniToClear({ received: milli(r.pl.receivedQty), billed: milli(r.pl.billedQty), receivedBase: r.pl.receivedBase, billedBase: r.pl.billedBase }, milli(r.qty)) : 0;
    if (r.stock) variance += netBase[i] - cleared;
    return {
      position: i, description: r.pl.description, accountId: r.stock ? grni!.id : r.pl.accountId ?? costIds.get(r.pl.id)!, netMinor: r.net, taxPct: vatOn && linesCarryVat(po.vatTreatment) ? Number(r.pl.taxPct) : 0, taxMinor: r.tax,
      poLineId: r.pl.id, quantity: r.qty, unitMinor: r.unit, grniBase: r.stock ? cleared : null,
    };
  });
  const held = problems.length > 0;
  const res = await guarded(() => db.$transaction(async (tx) => {
    const bill = await tx.hqBill.create({
      data: {
        number: await nextDocNumber("BILL", date, tx), supplierId: po.supplierId, payee: po.supplier.name, reference, isExpense: false, vatTreatment: po.vatTreatment, date, dueDate, currency: po.currency, perGbp: rate,
        netMinor, taxMinor, totalMinor: netMinor + taxMinor, notes: opt(f, "notes", 2000), createdById: h.userId,
        purchaseOrderId: po.id, matchStatus: held ? "HELD" : "MATCHED", matchNotes: held ? problems.join("\n").slice(0, 2000) : null,
        lines: { create: lines },
      },
    });
    await postBill(tx, bill.id, h.userId);
    await postPriceVariance(tx, bill.id, variance, h.userId);
    for (const l of lines) {
      const pl = await tx.hqPurchaseLine.findUniqueOrThrow({ where: { id: l.poLineId } });
      await tx.hqPurchaseLine.update({ where: { id: pl.id }, data: { billedQty: fromMilli(milli(pl.billedQty) + milli(l.quantity)), billedBase: pl.billedBase + (l.grniBase ?? 0) } });
    }
    await refreshPo(tx, po.id);
    return bill;
  }, { timeout: 30_000 }));
  if (failed(res)) return { error: res.problem };
  await hqAudit(h, "po.bill", { poId: po.id, billId: res.id, held });
  revalidatePath(`/platform/purchasing/orders/${po.id}`);
  redirect(`/platform/bills/${res.id}`);
}

/** The owner lets a held bill be paid, having checked the difference with the supplier. */
export async function releaseBill(f: FormData) {
  const h = await requireHq("accounts.view");
  const id = str(f, "id", 40);
  const b = await db.hqBill.findUnique({ where: { id } });
  if (!b || (b.matchStatus !== "HELD" && b.matchStatus !== "APPROVAL")) return;
  if (!isOwner(h)) back(`/platform/bills/${id}`, b.matchStatus === "APPROVAL" ? "Only the owner can approve a bill over the approval limit" : "Only the owner can release a bill that doesn't match its order");
  await db.hqBill.update({ where: { id }, data: { matchStatus: "RELEASED", releasedById: h.userId, releasedAt: new Date() } });
  await hqAudit(h, b.matchStatus === "APPROVAL" ? "bill.approve" : "bill.release", { billId: id, bill: b.number ?? b.reference ?? "", total: formatMoney(b.totalMinor, b.currency) });
  revalidatePath(`/platform/bills/${id}`);
  revalidatePath("/platform/approvals");
}

/** The approval limit and price tolerance. Owner only. */
export async function savePurchasingRules(_: FormState, f: FormData): Promise<FormState> {
  const h = await requireHq("purchasing.view");
  if (!isOwner(h)) return { error: "Only the owner can change the approval limit" };
  const limit = str(f, "limit") ? parseMoney(str(f, "limit"), baseCurrency()) : null;
  if (str(f, "limit") && (limit === null || limit < 0)) return { error: "Enter the limit as an amount" };
  const tol = str(f, "tolerance") ? Number(str(f, "tolerance", 10)) : null;
  if (tol !== null && (!Number.isFinite(tol) || tol < 0 || tol > 50)) return { error: "The price tolerance must be 0 to 50%" };
  const billTwoPeople = f.get("billTwoPeople") === "on";
  await db.hqSettings.upsert({ where: { id: "hq" }, create: { id: "hq", approvalLimitMinor: limit, priceTolerancePct: tol, billTwoPeople }, update: { approvalLimitMinor: limit, priceTolerancePct: tol, billTwoPeople } });
  await hqAudit(h, "purchasing.rules", { limit, tolerance: tol, billTwoPeople });
  revalidatePath("/platform/purchasing/requests");
  revalidatePath("/platform/approvals");
  return { ok: "Saved" };
}
