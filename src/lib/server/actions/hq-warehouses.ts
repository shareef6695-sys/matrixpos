"use server";
import { readAccountField } from "@/lib/server/hq-mapping";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/server/db";
import { requireHq, hqAudit } from "@/lib/server/hq";
import { HqLockedError } from "@/lib/server/hq-books";
import { StockError, cancelTransfer, nextTransferNumber, receiveTransfer, sendTransfer, stockAt } from "@/lib/server/hq-stock";
import { milli, parseSerials, serialProblem } from "@/lib/hq/stock";
import { transferProblem } from "@/lib/hq/warehouses";
import { londonDate, londonDayStart } from "@/lib/dates";
import type { FormState } from "./auth";

const str = (f: FormData, k: string, max = 500) => String(f.get(k) ?? "").trim().slice(0, max);
const opt = (f: FormData, k: string, max = 500) => str(f, k, max) || null;
const back = (path: string, error: string): never => redirect(`${path}?error=${encodeURIComponent(error)}`);

async function guarded<T>(f: () => Promise<T>): Promise<T | { problem: string }> {
  try {
    return await f();
  } catch (e) {
    if (e instanceof StockError || e instanceof HqLockedError) return { problem: e.message };
    throw e;
  }
}
const failed = (r: unknown): r is { problem: string } => !!r && typeof r === "object" && "problem" in r;

// ---------------- Places ----------------

const KINDS = ["WAREHOUSE", "BRANCH", "VAN"] as const;

export async function saveWarehouse(_: FormState, f: FormData): Promise<FormState> {
  const h = await requireHq("stock.edit");
  const id = opt(f, "id", 40);
  const name = str(f, "name", 80);
  if (!name) return { error: "Enter a name, e.g. Jeddah branch or Van 2" };
  const code = str(f, "code", 12).toUpperCase().replace(/\s+/g, "-");
  if (!/^[A-Z0-9-]{2,12}$/.test(code)) return { error: "Give it a short code of 2 to 12 letters or digits, e.g. JED or VAN2" };
  if (code === "TRANSIT") return { error: "TRANSIT is kept for goods on their way. Choose another code." };
  const kind = z.enum(KINDS).safeParse(str(f, "kind") || "WAREHOUSE");
  if (!kind.success) return { error: "Choose warehouse, branch or van" };
  const other = await db.hqWarehouse.findUnique({ where: { code } });
  if (other && other.id !== id) return { error: "Another place already uses that code" };
  const active = id ? f.get("active") === "on" : true;
  const isDefault = f.get("isDefault") === "on";
  // Account mapping: an inventory account of its own (people with Accounts access only).
  const acct = h.can("accounts.edit") ? await readAccountField(f, "stockAccountId", "stock", "the inventory account") : { id: undefined };
  if ("error" in acct) return { error: acct.error };
  const data = { name, code, kind: kind.data, address: opt(f, "address", 300), keeperId: opt(f, "keeperId", 40), active, isDefault: isDefault && active, ...(acct.id !== undefined ? { stockAccountId: acct.id } : {}) };
  if (id) {
    const w = await db.hqWarehouse.findUnique({ where: { id } });
    if (!w || w.kind === "TRANSIT") return { error: "Place not found" };
    if (acct.id !== undefined && acct.id !== w.stockAccountId && (await db.hqItemStock.count({ where: { warehouseId: id, onHand: { not: 0 } } })))
      return { error: "There's stock here, held in its inventory account. Move it out with a transfer (or post a journal) before changing the account." };
    if (!active) {
      const held = await db.hqItemStock.count({ where: { warehouseId: id, onHand: { not: 0 } } });
      if (held) return { error: "There's still stock there. Move it out with a transfer before switching the place off." };
      if (w.isDefault) return { error: "Make another place the default first" };
    }
    if (w.isDefault && !isDefault) return { error: "One place has to be the default. Tick another place's default box instead." };
    await db.$transaction(async (tx) => {
      if (data.isDefault) await tx.hqWarehouse.updateMany({ where: { id: { not: id } }, data: { isDefault: false } });
      await tx.hqWarehouse.update({ where: { id }, data });
    });
    await hqAudit(h, "warehouse.update", { warehouseId: id });
  } else {
    const w = await db.$transaction(async (tx) => {
      if (data.isDefault) await tx.hqWarehouse.updateMany({ data: { isDefault: false } });
      return tx.hqWarehouse.create({ data });
    });
    await hqAudit(h, "warehouse.create", { warehouseId: w.id });
  }
  revalidatePath("/platform/stock/warehouses");
  revalidatePath("/platform/stock");
  return { ok: id ? "Saved" : `${name} added` };
}

/** What a place should keep of an item (for vans and branches); blank clears it. */
export async function savePlaceReorder(f: FormData) {
  const h = await requireHq("stock.edit");
  const itemId = str(f, "itemId", 40), warehouseId = str(f, "warehouseId", 40);
  const text = str(f, "reorderLevel", 20).replace(/,/g, "");
  const level = text ? Number(text) : null;
  if (level !== null && (!Number.isFinite(level) || level < 0 || level > 1_000_000)) return;
  const item = await db.hqItem.findUnique({ where: { id: itemId } });
  const w = await db.hqWarehouse.findUnique({ where: { id: warehouseId } });
  if (!item?.trackStock || !w || w.kind === "TRANSIT") return;
  await db.hqItemStock.upsert({ where: { itemId_warehouseId: { itemId, warehouseId } }, update: { reorderLevel: level }, create: { itemId, warehouseId, reorderLevel: level } });
  await hqAudit(h, "stock.placeReorder", { itemId, warehouseId });
  revalidatePath(`/platform/stock/${itemId}`);
}

// ---------------- Transfers ----------------

const lineSchema = z.array(z.object({ itemId: z.string().max(40), quantity: z.union([z.string(), z.number()]), serials: z.string().max(70_000).optional() })).max(200);

export async function saveTransfer(_: FormState, f: FormData): Promise<FormState> {
  const h = await requireHq("stock.edit");
  const fromId = str(f, "fromId", 40), toId = str(f, "toId", 40);
  const places = await db.hqWarehouse.findMany({ where: { id: { in: [fromId, toId] }, active: true, kind: { not: "TRANSIT" } } });
  if (fromId === toId) return { error: "Choose two different places" };
  if (places.length !== 2) return { error: "Choose where the goods are coming from and going to" };
  let raw: unknown;
  try { raw = JSON.parse(String(f.get("lines") ?? "[]")); } catch { return { error: "The lines couldn't be read. Please try again." }; }
  const p = lineSchema.safeParse(raw);
  if (!p.success) return { error: "The lines couldn't be read. Please try again." };
  const rows = p.data.filter((r) => r.itemId);
  const items = new Map((await db.hqItem.findMany({ where: { id: { in: rows.map((r) => r.itemId) } } })).map((i) => [i.id, i]));
  const there = await stockAt(fromId, [...items.keys()]);
  const lines: { itemId: string; position: number; quantity: number; serials: string[] }[] = [];
  for (const r of rows) {
    const it = items.get(r.itemId);
    if (!it) return { error: "Choose each item from the list" };
    const quantity = Number(String(r.quantity).replace(/,/g, ""));
    const s = parseSerials(r.serials);
    if ("error" in s) return { error: s.error };
    lines.push({ itemId: it.id, position: lines.length, quantity, serials: s.serials });
  }
  const problem = transferProblem(lines.map((l) => {
    const it = items.get(l.itemId)!;
    return { name: it.name, itemId: l.itemId, trackStock: it.trackStock, qtyMilli: milli(l.quantity), available: there.get(l.itemId) ?? 0, serialProblem: serialProblem(it.name, it.serialized, milli(l.quantity), l.serials) };
  }));
  if (problem) return { error: problem };
  const date = /^\d{4}-\d{2}-\d{2}$/.test(str(f, "date")) ? londonDayStart(str(f, "date")) : londonDayStart(londonDate());
  const sendNow = f.get("sendNow") === "on";
  const r = await guarded(() => db.$transaction(async (tx) => {
    const t = await tx.hqTransfer.create({ data: { number: await nextTransferNumber(date, tx), fromId, toId, date, notes: opt(f, "notes", 2000), createdById: h.userId, lines: { create: lines } } });
    if (sendNow) await sendTransfer(tx, t.id, h.userId);
    return t;
  }, { timeout: 30_000 }));
  if (failed(r)) return { error: r.problem };
  await hqAudit(h, "transfer.create", { transferId: r.id, sent: sendNow });
  revalidatePath("/platform/stock/transfers");
  revalidatePath("/platform/stock");
  redirect(`/platform/stock/transfers/${r.id}`);
}

export async function transferAction(f: FormData) {
  const h = await requireHq("stock.edit");
  const id = str(f, "id", 40);
  const op = str(f, "op", 20);
  const path = `/platform/stock/transfers/${id}`;
  const t = await db.hqTransfer.findUnique({ where: { id } });
  if (!t) return;
  if (op === "delete") {
    if (t.status !== "DRAFT") back(path, "Only a draft can be deleted");
    await db.hqTransfer.delete({ where: { id } });
    await hqAudit(h, "transfer.delete", { transferId: id, number: t.number });
    redirect("/platform/stock/transfers");
  }
  const run = op === "send" ? sendTransfer : op === "receive" ? receiveTransfer : op === "cancel" ? cancelTransfer : null;
  if (!run) return;
  const r = await guarded(() => db.$transaction((tx) => run(tx, id, h.userId), { timeout: 30_000 }));
  if (failed(r)) back(path, r.problem);
  await hqAudit(h, `transfer.${op}`, { transferId: id });
  revalidatePath(path);
  revalidatePath("/platform/stock/transfers");
  revalidatePath("/platform/stock");
}

