"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/server/db";
import { requireAdmin } from "@/lib/server/auth";
import { audit } from "@/lib/server/till";
import { ensureChart, post, postBill, postBillPayment, catchUpSales } from "@/lib/server/accounting";
import { splitVat } from "@/lib/accounting/ledger";
import { SHOP_MAPPING_ROWS, shopFitsKey } from "@/lib/accounting/mapping";
import type { VatCode } from "@/lib/pos/vat";
import { orgFormat } from "@/lib/server/region";
import type { FormState } from "./auth";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const ukDate = (v: string) => (v ? new Date(`${v}T12:00:00Z`) : new Date());

async function ownAccount(orgId: string, id: string, opts: { bank?: boolean } = {}) {
  if (!id) return null;
  return db.ledgerAccount.findFirst({ where: { id, organizationId: orgId, archived: false, ...(opts.bank ? { isBank: true } : {}) } });
}

/** Supplier bill or expense. Amount can be entered including or excluding VAT. Optionally paid straight away. */
export async function saveBill(_: FormState, f: FormData): Promise<FormState> {
  const s = await requireAdmin();
  const fm = await orgFormat(s.orgId);
  await ensureChart(s.orgId);
  const account = await ownAccount(s.orgId, str(f, "accountId"));
  if (!account) return { error: "Choose what it was for" };
  const amount = fm.parse(str(f, "amount"));
  if (amount == null || amount <= 0) return { error: "Enter the amount" };
  const vatCode = (["STANDARD", "REDUCED", "ZERO", "EXEMPT"].includes(str(f, "vatCode")) ? str(f, "vatCode") : "STANDARD") as VatCode;
  const rate = fm.region.rates[vatCode];
  let netPence: number, vatPence: number;
  if (str(f, "amountIncludes") === "net") { netPence = amount; vatPence = Math.round((amount * rate) / 10000); }
  else ({ netPence, vatPence } = splitVat(amount, rate));
  if (str(f, "vatOverride")) {
    const v = fm.parse(str(f, "vatOverride"));
    if (v == null || v < 0 || (str(f, "amountIncludes") !== "net" && v > amount)) return { error: "VAT amount is not valid" };
    if (str(f, "amountIncludes") === "net") vatPence = v; else { netPence = amount - v; vatPence = v; }
  }
  const grossPence = netPence + vatPence;
  const supplier = str(f, "supplierId") ? await db.supplier.findFirst({ where: { id: str(f, "supplierId"), organizationId: s.orgId } }) : null;
  const payee = str(f, "payee") || supplier?.name;
  if (!payee) return { error: "Enter who it's from" };
  const po = str(f, "purchaseOrderId") ? await db.purchaseOrder.findFirst({ where: { id: str(f, "purchaseOrderId"), organizationId: s.orgId }, select: { id: true } }) : null;
  const paidFrom = str(f, "paidFromId") ? await ownAccount(s.orgId, str(f, "paidFromId"), { bank: true }) : null;
  const date = ukDate(str(f, "date"));

  await db.$transaction(async (tx) => {
    const bill = await tx.bill.create({
      data: {
        organizationId: s.orgId, supplierId: supplier?.id ?? null, payee, date, dueDate: str(f, "dueDate") ? ukDate(str(f, "dueDate")) : null,
        reference: str(f, "reference") || null, accountId: account.id, vatCode, netPence, vatPence, grossPence,
        purchaseOrderId: po?.id ?? null, notes: str(f, "notes") || null,
        ...(paidFrom ? { paidAt: date, paidFromId: paidFrom.id } : {}),
      },
    });
    await postBill(tx, s.orgId, bill, s.userId);
    if (paidFrom) await postBillPayment(tx, s.orgId, bill, paidFrom.id, date, s.userId);
  });
  revalidatePath("/admin/accounts");
  return { ok: `Saved ${payee} for ${fm.money(grossPence)}${paidFrom ? `, paid from ${paidFrom.name}` : ", awaiting payment"}.` };
}

export async function payBill(f: FormData) {
  const s = await requireAdmin();
  const bill = await db.bill.findFirst({ where: { id: str(f, "id"), organizationId: s.orgId, paidAt: null } });
  const from = await ownAccount(s.orgId, str(f, "paidFromId"), { bank: true });
  if (!bill || !from) return;
  const date = ukDate(str(f, "date"));
  await db.$transaction(async (tx) => {
    await tx.bill.update({ where: { id: bill.id }, data: { paidAt: date, paidFromId: from.id } });
    await postBillPayment(tx, s.orgId, bill, from.id, date, s.userId);
  });
  revalidatePath("/admin/accounts");
}

/**
 * Money moves: banking till cash, card settlements reaching the bank, owner putting money in or taking drawings,
 * card fees. Every one is a simple two-line journal from one account to another.
 */
export async function moveMoney(_: FormState, f: FormData): Promise<FormState> {
  const s = await requireAdmin();
  const fm = await orgFormat(s.orgId);
  const from = await ownAccount(s.orgId, str(f, "fromId"));
  const to = await ownAccount(s.orgId, str(f, "toId"));
  const amount = fm.parse(str(f, "amount"));
  if (!from || !to || from.id === to.id) return { error: "Choose two different accounts" };
  if (amount == null || amount <= 0) return { error: "Enter the amount" };
  const memo = str(f, "memo") || `${from.name} to ${to.name}`;
  await post(db, s.orgId, {
    date: ukDate(str(f, "date")), source: "TRANSFER", memo, userId: s.userId, reference: str(f, "reference") || null,
    lines: [
      { accountId: to.id, debit: amount, credit: 0, description: memo },
      { accountId: from.id, debit: 0, credit: amount, description: memo },
    ],
  });
  revalidatePath("/admin/accounts");
  return { ok: `Recorded ${fm.money(amount)}: ${memo}` };
}

/** Manual journal for opening balances and corrections. Lines come as acct_N / dr_N / cr_N fields. */
export async function manualJournal(_: FormState, f: FormData): Promise<FormState> {
  const s = await requireAdmin("OWNER");
  const fm = await orgFormat(s.orgId);
  const lines = [];
  for (let i = 0; i < 12; i++) {
    const acct = str(f, `acct_${i}`);
    if (!acct) continue;
    const debit = fm.parse(str(f, `dr_${i}`) || "0") ?? NaN;
    const credit = fm.parse(str(f, `cr_${i}`) || "0") ?? NaN;
    if (Number.isNaN(debit) || Number.isNaN(credit) || debit < 0 || credit < 0) return { error: `Line ${i + 1}: amounts must be positive numbers` };
    if (!debit && !credit) continue;
    if (!(await ownAccount(s.orgId, acct))) return { error: `Line ${i + 1}: unknown account` };
    lines.push({ accountId: acct, debit, credit, description: str(f, `desc_${i}`) || undefined });
  }
  if (lines.length < 2) return { error: "A journal needs at least two lines" };
  const d = lines.reduce((a, l) => a + l.debit, 0), c = lines.reduce((a, l) => a + l.credit, 0);
  if (d !== c) return { error: `Debits (${fm.money(d)}) must equal credits (${fm.money(c)})` };
  await post(db, s.orgId, { date: ukDate(str(f, "date")), source: "MANUAL", memo: str(f, "memo") || "Manual journal", reference: str(f, "reference") || null, userId: s.userId, lines });
  await audit(s.orgId, s.userId, "journal.manual", { total: d });
  revalidatePath("/admin/accounts");
  return { ok: "Journal posted" };
}

export async function saveLedgerAccount(f: FormData) {
  const s = await requireAdmin("OWNER");
  await ensureChart(s.orgId);
  const id = str(f, "id");
  const name = str(f, "name");
  if (!name) return;
  if (id) {
    await db.ledgerAccount.updateMany({ where: { id, organizationId: s.orgId }, data: { name, archived: f.get("archived") === "on" } });
  } else {
    const code = str(f, "code").replace(/\D/g, "").slice(0, 6);
    const type = str(f, "type") as "ASSET" | "LIABILITY" | "EQUITY" | "INCOME" | "EXPENSE";
    if (!code || !["ASSET", "LIABILITY", "EQUITY", "INCOME", "EXPENSE"].includes(type)) return;
    await db.ledgerAccount.create({ data: { organizationId: s.orgId, code, name, type, isBank: type === "ASSET" && f.get("isBank") === "on" } }).catch(() => {});
  }
  revalidatePath("/admin/accounts/chart");
}

export async function postMissingSales() {
  const s = await requireAdmin();
  await catchUpSales(s.orgId);
  revalidatePath("/admin/accounts");
}

// ---------------- Account mapping ----------------

/**
 * The business's default account for each automatic posting (sales, VAT, stock, till cash...). Moves the key to
 * the chosen account. Only the owner can change it; postings from now on use it.
 */
export async function saveShopMapping(_: FormState, f: FormData): Promise<FormState> {
  const s = await requireAdmin("OWNER");
  await ensureChart(s.orgId);
  const accounts = await db.ledgerAccount.findMany({ where: { organizationId: s.orgId } });
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const holder = new Map(accounts.filter((a) => a.systemKey).map((a) => [a.systemKey!, a]));
  const moves: { key: string; from?: string; to: string }[] = [];
  for (const row of SHOP_MAPPING_ROWS) {
    const id = str(f, `map_${row.key}`);
    if (!id || id === holder.get(row.key)?.id) continue;
    const a = byId.get(id);
    if (!a || a.archived || !shopFitsKey(row.key, a)) return { error: `${row.label}: choose a suitable account from the list` };
    moves.push({ key: row.key, from: holder.get(row.key)?.id, to: id });
  }
  // An account carries one key: the one it's getting must be free, or moving away in this same save.
  const leaving = new Set(moves.map((m) => m.from));
  const taken = new Set<string>();
  for (const m of moves) {
    const t = byId.get(m.to)!;
    if ((t.systemKey && !leaving.has(t.id)) || taken.has(m.to)) return { error: `${t.code} ${t.name} is already used for another posting. Pick a different account, or add one under Chart of accounts.` };
    taken.add(m.to);
  }
  if (!moves.length) return { ok: "Nothing changed" };
  await db.$transaction(async (tx) => {
    for (const m of moves) if (m.from) await tx.ledgerAccount.update({ where: { id: m.from }, data: { systemKey: null } });
    for (const m of moves) await tx.ledgerAccount.update({ where: { id: m.to }, data: { systemKey: m.key, archived: false } });
  });
  await audit(s.orgId, s.userId, "accounts.mapping", { moved: moves.map((m) => m.key).join(",") });
  revalidatePath("/admin/accounts", "layout");
  return { ok: "Account mapping saved. New postings use it from now on." };
}

/** Sales and cost of sales accounts per category, all saved at once. */
export async function saveCategoryAccounts(_: FormState, f: FormData): Promise<FormState> {
  const s = await requireAdmin();
  const [cats, accounts] = await Promise.all([
    db.category.findMany({ where: { organizationId: s.orgId }, select: { id: true } }),
    db.ledgerAccount.findMany({ where: { organizationId: s.orgId, archived: false }, select: { id: true, type: true } }),
  ]);
  const type = new Map(accounts.map((a) => [a.id, a.type]));
  const pick = (k: string, want: string) => { const id = str(f, k); return !id ? null : type.get(id) === want ? id : undefined; };
  const updates: { id: string; salesAccountId: string | null; costAccountId: string | null }[] = [];
  for (const c of cats) {
    if (!f.has(`sales_${c.id}`)) continue;
    const sales = pick(`sales_${c.id}`, "INCOME"), cost = pick(`cost_${c.id}`, "EXPENSE");
    if (sales === undefined || cost === undefined) return { error: "Choose an income account for sales and an expense account for cost of sales" };
    updates.push({ id: c.id, salesAccountId: sales, costAccountId: cost });
  }
  await db.$transaction(updates.map((u) => db.category.update({ where: { id: u.id }, data: { salesAccountId: u.salesAccountId, costAccountId: u.costAccountId } })));
  revalidatePath("/admin/accounts/mapping");
  return { ok: "Category accounts saved" };
}

/** The account each supplier's bills usually go to. */
export async function saveSupplierAccounts(_: FormState, f: FormData): Promise<FormState> {
  const s = await requireAdmin();
  const [sups, accounts] = await Promise.all([
    db.supplier.findMany({ where: { organizationId: s.orgId }, select: { id: true } }),
    db.ledgerAccount.findMany({ where: { organizationId: s.orgId, archived: false, isBank: false }, select: { id: true, type: true } }),
  ]);
  const ok = new Set(accounts.filter((a) => a.type === "EXPENSE" || a.type === "ASSET").map((a) => a.id));
  const updates: { id: string; billAccountId: string | null }[] = [];
  for (const x of sups) {
    if (!f.has(`bill_${x.id}`)) continue;
    const id = str(f, `bill_${x.id}`);
    if (id && !ok.has(id)) return { error: "Choose an expense or stock account for each supplier" };
    updates.push({ id: x.id, billAccountId: id || null });
  }
  await db.$transaction(updates.map((u) => db.supplier.update({ where: { id: u.id }, data: { billAccountId: u.billAccountId } })));
  revalidatePath("/admin/accounts/mapping");
  return { ok: "Supplier accounts saved" };
}
