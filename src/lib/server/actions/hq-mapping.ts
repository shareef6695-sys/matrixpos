"use server";
// Accounts → Account mapping: company defaults, item groups and fixed asset classes.
import { revalidatePath } from "next/cache";
import { db } from "@/lib/server/db";
import { requireHq, hqAudit } from "@/lib/server/hq";
import { ensureHqChart } from "@/lib/server/hq-books";
import { readAccountField } from "@/lib/server/hq-mapping";
import { str, opt } from "@/lib/server/hq-doc-form";
import { MAPPING_ROWS, fitsKey } from "@/lib/hq/mapping";
import type { FormState } from "./auth";

const PAGE = "/platform/accounts/mapping";

/** Saves the company default account for every automatic posting. */
export async function saveMapping(_: FormState, f: FormData): Promise<FormState> {
  const h = await requireHq("accounts.edit");
  await ensureHqChart();
  const accounts = await db.hqAccount.findMany({ select: { id: true, code: true, name: true, type: true, isBank: true, systemKey: true } });
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const builtIn = new Map(accounts.filter((a) => a.systemKey).map((a) => [a.systemKey!, a.id]));
  const set: { key: string; accountId: string }[] = [], clear: string[] = [];
  for (const row of MAPPING_ROWS) {
    if (!f.has(`map_${row.key}`)) continue;
    const id = str(f, `map_${row.key}`, 40);
    // Blank, or the account built into the chart for it: no entry needed.
    if (!id || id === (builtIn.get(row.key) ?? builtIn.get(row.fallback ?? ""))) { clear.push(row.key); continue; }
    const a = byId.get(id);
    if (!a || !fitsKey(row.key, a)) return { error: `${row.label}: choose ${row.bank ? "a bank account" : `an account of type ${row.types.map((t) => t.toLowerCase()).join(" or ")}`} from the list` };
    set.push({ key: row.key, accountId: id });
  }
  await db.$transaction(async (tx) => {
    if (clear.length) await tx.hqAccountMap.deleteMany({ where: { key: { in: clear } } });
    for (const m of set) await tx.hqAccountMap.upsert({ where: { key: m.key }, update: { accountId: m.accountId }, create: m });
  });
  await hqAudit(h, "mapping.update", { changed: set.length });
  revalidatePath(PAGE);
  return { ok: "Account mapping saved. New postings use it from now on." };
}

/** Adds or changes an item group and the accounts its items post to. */
export async function saveItemGroup(_: FormState, f: FormData): Promise<FormState> {
  const h = await requireHq("accounts.edit");
  const id = opt(f, "id", 40);
  const name = str(f, "name", 80);
  if (!name) return { error: "Give the group a name" };
  const clash = await db.hqItemGroup.findFirst({ where: { name: { equals: name, mode: "insensitive" }, ...(id ? { NOT: { id } } : {}) } });
  if (clash) return { error: `There's already a group called ${clash.name}` };
  const data: Record<string, string | null> = { name, nameAr: opt(f, "nameAr", 80) };
  for (const [field, kind, label] of [["incomeAccountId", "income", "sales"], ["purchaseAccountId", "purchase", "purchases"], ["stockAccountId", "stock", "inventory"], ["cogsAccountId", "cogs", "cost of goods sold"]] as const) {
    const r = await readAccountField(f, field, kind, label);
    if ("error" in r) return { error: r.error };
    data[field] = r.id ?? null;
  }
  if (id) {
    const was = await db.hqItemGroup.findUnique({ where: { id } });
    if (!was) return { error: "Group not found" };
    if (was.stockAccountId !== data.stockAccountId && (await db.hqItem.count({ where: { groupId: id, stockAccountId: null, onHand: { not: 0 } } })))
      return { error: "Items in this group have stock on hand, held in its inventory account. Bring it to 0 or post a journal to move the value before changing the account." };
  }
  if (id) await db.hqItemGroup.update({ where: { id }, data });
  else await db.hqItemGroup.create({ data: data as { name: string } });
  await hqAudit(h, id ? "itemgroup.update" : "itemgroup.create", { name });
  revalidatePath(PAGE);
  revalidatePath("/platform/catalogue");
  return { ok: id ? "Group saved" : "Group added. Choose it on each item under Items and services." };
}

export async function deleteItemGroup(f: FormData) {
  const h = await requireHq("accounts.edit");
  const id = str(f, "id", 40);
  const g = await db.hqItemGroup.findUnique({ where: { id } });
  if (!g) return;
  await db.hqItemGroup.delete({ where: { id } }); // its items keep their own accounts and fall back to the defaults
  await hqAudit(h, "itemgroup.delete", { name: g.name });
  revalidatePath(PAGE);
}

/** Adds or changes a fixed asset class. */
export async function saveAssetClass(_: FormState, f: FormData): Promise<FormState> {
  const h = await requireHq("accounts.edit");
  const id = opt(f, "id", 40);
  const name = str(f, "name", 80);
  if (!name) return { error: "Give the class a name" };
  const clash = await db.hqAssetClass.findFirst({ where: { name: { equals: name, mode: "insensitive" }, ...(id ? { NOT: { id } } : {}) } });
  if (clash) return { error: `There's already a class called ${clash.name}` };
  const cost = await readAccountField(f, "costAccountId", "fixedAsset", "the cost");
  const dep = await readAccountField(f, "depAccountId", "fixedAsset", "accumulated depreciation");
  const exp = await readAccountField(f, "expenseAccountId", "depreciation", "the depreciation charge");
  const disp = await readAccountField(f, "disposalAccountId", "disposal", "profit or loss on disposal");
  for (const r of [cost, dep, exp, disp]) if ("error" in r) return { error: r.error };
  const costId = "id" in cost ? cost.id : null, depId = "id" in dep ? dep.id : null;
  if (!costId) return { error: "Choose the account the assets' cost goes to" };
  if (!depId) return { error: "Choose the accumulated depreciation account" };
  if (costId === depId) return { error: "The cost and accumulated depreciation accounts must be different" };
  const lifeText = str(f, "lifeMonths", 4);
  const lifeMonths = lifeText ? Number(lifeText) : null;
  if (lifeMonths !== null && (!Number.isInteger(lifeMonths) || lifeMonths < 1 || lifeMonths > 600)) return { error: "Enter the useful life in whole months" };
  const data = {
    name, costAccountId: costId, depAccountId: depId, lifeMonths,
    expenseAccountId: "id" in exp ? exp.id ?? null : null, disposalAccountId: "id" in disp ? disp.id ?? null : null,
  };
  if (id) await db.hqAssetClass.update({ where: { id }, data });
  else await db.hqAssetClass.create({ data });
  await hqAudit(h, id ? "assetclass.update" : "assetclass.create", { name });
  revalidatePath(PAGE);
  revalidatePath("/platform/accounts/assets");
  return { ok: id ? "Class saved" : "Class added" };
}

export async function deleteAssetClass(f: FormData) {
  const h = await requireHq("accounts.edit");
  const id = str(f, "id", 40);
  const c = await db.hqAssetClass.findUnique({ where: { id } });
  if (!c) return;
  await db.hqAssetClass.delete({ where: { id } }); // its assets keep their accounts; the charge goes to the default
  await hqAudit(h, "assetclass.delete", { name: c.name });
  revalidatePath(PAGE);
}
