import "server-only";
// Account mapping, server side: the accounts each item, client, supplier and warehouse posts to, and the company
// defaults from Accounts → Account mapping. See src/lib/hq/mapping.ts for the order things are looked up in.
import type { Prisma, PrismaClient } from "@prisma/client";
import { db } from "./db";
import { incomeKeyFor, type HqKey, type HqLineDraft } from "@/lib/hq/books";
import { FIELD_FITS, effectiveKeys, itemAccountsFor, resolveKeys, type AccountField } from "@/lib/hq/mapping";

type Tx = Prisma.TransactionClient | PrismaClient;
type Acct = HqLineDraft["account"];

/** The account id every key posts to right now (company defaults). */
export async function hqKeyAccounts(tx: Tx = db) {
  const [accounts, mapped] = await Promise.all([
    tx.hqAccount.findMany({ select: { id: true, systemKey: true } }),
    tx.hqAccountMap.findMany({ select: { key: true, accountId: true } }),
  ]);
  return resolveKeys(accounts, mapped);
}

/** The account a key posts to (e.g. BANK, GRNI), or null if the books have none. */
export async function accountForKey(tx: Tx, key: HqKey) {
  const id = (await hqKeyAccounts(tx)).get(key);
  return id ? tx.hqAccount.findUnique({ where: { id } }) : null;
}

/** Which key each account stands for in reports. */
export async function hqEffectiveKeys(tx: Tx = db) {
  const accounts = await tx.hqAccount.findMany({ select: { id: true, systemKey: true } });
  return effectiveKeys(accounts, await hqKeyAccounts(tx));
}

const exists = async (tx: Tx, ids: (string | null | undefined)[]) => {
  const want = [...new Set(ids.filter((x): x is string => !!x))];
  if (!want.length) return () => false;
  const have = new Set((await tx.hqAccount.findMany({ where: { id: { in: want } }, select: { id: true } })).map((a) => a.id));
  return (id: string) => have.has(id);
};

const ITEM_SELECT = {
  id: true, kind: true, sku: true, incomeAccountId: true, purchaseAccountId: true, stockAccountId: true, cogsAccountId: true,
  group: { select: { incomeAccountId: true, purchaseAccountId: true, stockAccountId: true, cogsAccountId: true } },
} as const;

/**
 * The income, purchase, inventory and cost of sales accounts for each item. A warehouse with its own inventory
 * account, or a supplier with a default cost account, is taken into account when given.
 */
export async function itemAccounts(tx: Tx, itemIds: (string | null | undefined)[], o: { warehouseId?: string | null; supplierId?: string | null } = {}) {
  const ids = [...new Set(itemIds.filter((x): x is string => !!x))];
  const [items, wh, sup] = await Promise.all([
    ids.length ? tx.hqItem.findMany({ where: { id: { in: ids } }, select: ITEM_SELECT }) : [],
    o.warehouseId ? tx.hqWarehouse.findUnique({ where: { id: o.warehouseId }, select: { stockAccountId: true } }) : null,
    o.supplierId ? tx.hqSupplier.findUnique({ where: { id: o.supplierId }, select: { expenseAccountId: true } }) : null,
  ]);
  const ok = await exists(tx, [
    ...items.flatMap((i) => [i.incomeAccountId, i.purchaseAccountId, i.stockAccountId, i.cogsAccountId, i.group?.incomeAccountId, i.group?.purchaseAccountId, i.group?.stockAccountId, i.group?.cogsAccountId]),
    wh?.stockAccountId, sup?.expenseAccountId,
  ]);
  const byId = new Map(items.map((i) => [i.id, i]));
  return (itemId: string | null | undefined) => {
    const it = itemId ? byId.get(itemId) : undefined;
    return itemAccountsFor(it, { incomeKey: incomeKeyFor(it?.kind, it?.sku), warehouseStockId: wh?.stockAccountId, supplierExpenseId: sup?.expenseAccountId, exists: ok });
  };
}

/** A client's receivable account, or trade debtors. */
export async function clientReceivable(tx: Tx, clientId: string | null | undefined): Promise<Acct> {
  const c = clientId ? await tx.hqClient.findUnique({ where: { id: clientId }, select: { receivableAccountId: true } }) : null;
  const ok = await exists(tx, [c?.receivableAccountId]);
  return c?.receivableAccountId && ok(c.receivableAccountId) ? { id: c.receivableAccountId } : { key: "DEBTORS" };
}

/** A supplier's payable account, or trade creditors. */
export async function supplierPayable(tx: Tx, supplierId: string | null | undefined): Promise<Acct> {
  const s = supplierId ? await tx.hqSupplier.findUnique({ where: { id: supplierId }, select: { payableAccountId: true } }) : null;
  const ok = await exists(tx, [s?.payableAccountId]);
  return s?.payableAccountId && ok(s.payableAccountId) ? { id: s.payableAccountId } : { key: "CREDITORS" };
}

/**
 * The receivable or payable account a posted invoice or bill used (its "Invoice" line), so money against it clears
 * the same account even if the client's or supplier's account has been changed since.
 */
export async function controlOf(tx: Tx, source: "INVOICE" | "BILL", sourceId: string): Promise<Acct | undefined> {
  const j = await tx.hqJournal.findUnique({ where: { source_sourceId: { source, sourceId } }, select: { lines: { where: { description: "Invoice" }, select: { accountId: true } } } });
  const id = j?.lines[0]?.accountId;
  return id ? { id } : undefined;
}

/** The inventory account stock at a place is held in, for an item. */
export async function stockAccountAt(tx: Tx, itemId: string, warehouseId: string | null | undefined): Promise<Acct> {
  return (await itemAccounts(tx, [itemId], { warehouseId }))(itemId).stock;
}

/** The VAT accounts in use (as mapped): VAT on sales, on purchases, and owed on filed returns. */
export async function vatAccountsNow(tx: Tx = db) {
  const keys = await hqKeyAccounts(tx);
  const ids = ["VAT_OUTPUT", "VAT_INPUT", "VAT_CONTROL"].map((k) => keys.get(k)).filter((x): x is string => !!x);
  return tx.hqAccount.findMany({ where: { id: { in: ids } }, orderBy: { code: "asc" } });
}

/**
 * Every account clients' debts or suppliers' bills are kept in: trade debtors or creditors as mapped, plus any
 * account a client or supplier has of its own. For the "clients owe you" and "you owe suppliers" figures.
 */
export async function controlAccountIds(tx: Tx = db) {
  const [keys, clients, suppliers] = await Promise.all([
    hqKeyAccounts(tx),
    tx.hqClient.findMany({ where: { receivableAccountId: { not: null } }, select: { receivableAccountId: true }, distinct: ["receivableAccountId"] }),
    tx.hqSupplier.findMany({ where: { payableAccountId: { not: null } }, select: { payableAccountId: true }, distinct: ["payableAccountId"] }),
  ]);
  const set = (first: string | undefined, rest: (string | null)[]) => new Set([first, ...rest].filter((x): x is string => !!x));
  return { receivable: set(keys.get("DEBTORS"), clients.map((c) => c.receivableAccountId)), payable: set(keys.get("CREDITORS"), suppliers.map((s) => s.payableAccountId)) };
}

/**
 * Reads an account chosen on a form for an override (blank = use the default) and checks it is the right kind.
 * Returns undefined when the field isn't on the form, so a save by someone without Accounts access leaves it alone.
 */
export async function readAccountField(f: FormData, field: string, kind: AccountField, label: string): Promise<{ id: string | null | undefined } | { error: string }> {
  if (!f.has(field)) return { id: undefined };
  const id = String(f.get(field) ?? "").trim().slice(0, 40);
  if (!id) return { id: null };
  const a = await db.hqAccount.findUnique({ where: { id }, select: { id: true, type: true, isBank: true } });
  if (!a || !FIELD_FITS[kind](a)) return { error: `Choose a suitable account for ${label}` };
  return { id: a.id };
}

/** Accounts for the override pickers, with what each company default is right now. */
export async function mappingPickerData() {
  const { ensureHqChart } = await import("./hq-books");
  await ensureHqChart();
  const [all, keys] = await Promise.all([
    db.hqAccount.findMany({ where: { archived: false }, orderBy: { code: "asc" }, select: { id: true, code: true, name: true, type: true, isBank: true } }),
    hqKeyAccounts(),
  ]);
  const label = (id?: string) => { const a = all.find((x) => x.id === id); return a ? `${a.code} ${a.name}` : "not set"; };
  return { all, defaultOf: (key: string) => label(keys.get(key)), label };
}

/** The group and accounts from an item form. Fields not on the form are left out (so they stay as they were). */
export async function readItemAccounts(f: FormData) {
  const out: { groupId?: string | null; incomeAccountId?: string | null; purchaseAccountId?: string | null; stockAccountId?: string | null; cogsAccountId?: string | null } = {};
  if (f.has("groupId")) {
    const g = String(f.get("groupId") ?? "").slice(0, 40);
    if (g && !(await db.hqItemGroup.findUnique({ where: { id: g } }))) return { error: "Choose an item group from the list" };
    out.groupId = g || null;
  }
  for (const [field, kind, label] of [["incomeAccountId", "income", "sales"], ["purchaseAccountId", "purchase", "purchases"], ["stockAccountId", "stock", "inventory"], ["cogsAccountId", "cogs", "cost of goods sold"]] as const) {
    const r = await readAccountField(f, field, kind, label);
    if ("error" in r) return { error: r.error };
    if (r.id !== undefined) out[field] = r.id;
  }
  return out;
}

/** The account pickers on a client or supplier form, for people who can edit the books (null for everyone else). */
export async function partyBooks(can: boolean) {
  if (!can) return null;
  const pick = await mappingPickerData();
  return { accounts: pick.all, debtors: pick.defaultOf("DEBTORS"), creditors: pick.defaultOf("CREDITORS"), purchases: pick.defaultOf("PURCHASES") };
}

/**
 * Accounts a journal typed by hand can't touch (except the owner, with a reason): each one is the total of a list
 * kept elsewhere (clients' and suppliers' balances, stock on hand, goods received not billed, VAT), so a hand entry
 * would make the books disagree with that list, the aged debtors and creditors, the stock page or the VAT return.
 * Returns each such account id with what keeps it.
 */
export async function journalProtectedAccounts(tx: Tx = db): Promise<Map<string, string>> {
  const [keys, control, items, groups, places] = await Promise.all([
    hqKeyAccounts(tx),
    controlAccountIds(tx),
    tx.hqItem.findMany({ where: { stockAccountId: { not: null } }, select: { stockAccountId: true }, distinct: ["stockAccountId"] }),
    tx.hqItemGroup.findMany({ where: { stockAccountId: { not: null } }, select: { stockAccountId: true }, distinct: ["stockAccountId"] }),
    tx.hqWarehouse.findMany({ where: { stockAccountId: { not: null } }, select: { stockAccountId: true }, distinct: ["stockAccountId"] }),
  ]);
  const out = new Map<string, string>();
  const add = (id: string | null | undefined, why: string) => { if (id && !out.has(id)) out.set(id, why); };
  for (const id of control.receivable) add(id, "clients' balances (invoices and payments)");
  for (const id of control.payable) add(id, "suppliers' balances (bills and payments)");
  add(keys.get("STOCK"), "stock on hand (goods received, deliveries and stock counts)");
  for (const r of [...items, ...groups, ...places]) add(r.stockAccountId, "stock on hand (goods received, deliveries and stock counts)");
  add(keys.get("GRNI"), "goods received and the supplier bills that match them");
  add(keys.get("VAT_OUTPUT"), "the VAT on invoices and credit notes");
  add(keys.get("VAT_INPUT"), "the VAT on bills and expense claims");
  add(keys.get("VAT_CONTROL"), "filed VAT returns");
  return out;
}
