"use server";
import { revalidatePath } from "next/cache";
import { billPayBlock } from "@/lib/hq/purchasing";
import { purchasingRules } from "@/lib/server/hq-purchasing";
import { redirect } from "next/navigation";
import type { HqAccount, HqBankTxn, HqBill, HqInvoice } from "@prisma/client";
import { db } from "@/lib/server/db";
import { requireHq, hqAudit, documentRate } from "@/lib/server/hq";
import { settleInvoice } from "@/lib/server/hq-docs";
import { HqLockedError, postBillPayment, postHq, postPayment, unpostHq } from "@/lib/server/hq-books";
import { importKeys, openDocs, readStatementFile, statementDate, unmatchedEntries } from "@/lib/server/hq-bank";
import { settleBill } from "@/lib/server/hq-bills";
import { bankLineJournal } from "@/lib/hq/books";
import { ruleFor, suggestDoc, uniqueEntry, type Direction } from "@/lib/hq/bank-match";
import type { ColumnMap } from "@/lib/hq/bank-csv";
import { minorDigits, parseMoney } from "@/lib/hq/money";
import { addDays, londonDate, londonDayStart } from "@/lib/dates";
import { toBase, baseCurrency } from "@/lib/hq/base";
import type { FormState } from "./auth";

const str = (f: FormData, k: string, max = 500) => String(f.get(k) ?? "").trim().slice(0, max);
const back = (path: string, msg?: string | null): never => redirect(msg ? `${path}?error=${encodeURIComponent(msg)}` : path);
const bankPath = (t: { accountId: string }) => `/platform/bank/${t.accountId}`;

/** Runs a change that touches the books; a locked period comes back as its message. */
async function locked(f: () => Promise<unknown>): Promise<string | null> {
  try {
    await f();
    return null;
  } catch (e) {
    if (e instanceof HqLockedError) return e.message;
    throw e;
  }
}

type Txn = HqBankTxn & { account: HqAccount };

// ---------------- The postings behind each way of reconciling a line ----------------

/** Puts a statement line straight to an account (bank fees, a subscription, interest, a transfer). */
async function postLineTo(t: Txn, other: HqAccount, description: string, userId: string, typedRate = "", matchedBy = "USER"): Promise<string | null> {
  if (other.id === t.accountId) return "Choose another account";
  if (other.isBank && other.currency !== t.account.currency) return "A transfer between bank accounts in different currencies needs a manual journal";
  const rate = t.account.currency === baseCurrency() ? 1 : await documentRate(t.account.currency, typedRate, t.date);
  if (typeof rate === "string") return rate;
  const gbp = toBase(t.amountMinor, t.account.currency, rate);
  const lines = bankLineJournal({ gbpPence: gbp, foreignMinor: t.amountMinor, bank: { id: t.accountId }, other: { id: other.id }, description });
  if (other.isBank) lines[1] = { ...lines[1], foreignMinor: -t.amountMinor };
  return locked(() => db.$transaction(async (tx) => {
    const j = await postHq(tx, { date: t.date, source: "BANK", sourceId: t.id, reference: t.reference, memo: description, userId, lines });
    if (j) await tx.hqBankTxn.update({ where: { id: t.id }, data: { status: "MATCHED", journalId: j.id, matchedBy } });
  }));
}

/** The amount against a document in its own currency, from a bank line in the account's currency. */
async function docAmount(t: Txn, currency: string, left: number): Promise<{ amount: number; gbp: number; rate: number } | string> {
  const rate = await documentRate(currency, "", t.date);
  if (typeof rate === "string") return rate;
  const line = Math.abs(t.amountMinor);
  let full: number, fullBase: number;
  if (t.account.currency === currency) { full = line; fullBase = toBase(line, currency, rate); }
  else if (t.account.currency === baseCurrency()) { fullBase = line; full = Math.round((line / 10 ** minorDigits(baseCurrency())) * rate * 10 ** minorDigits(currency)); }
  else return `This account is in ${t.account.currency} and the document is in ${currency}`;
  const amount = Math.min(full, left);
  if (amount <= 0) return "Nothing is left to pay on it";
  // Only part of the line pays the document: the base amount shrinks in proportion.
  return { amount, gbp: amount === full ? fullBase : Math.round((fullBase * amount) / full), rate };
}

/** Money in is a client paying an invoice: records the payment and matches it. */
async function receiveInto(t: Txn, i: HqInvoice, userId: string, matchedBy = "USER"): Promise<string | null> {
  if (i.status !== "SENT" && i.status !== "PARTIAL") return "Choose an unpaid invoice";
  const a = await docAmount(t, i.currency, i.totalMinor - i.paidMinor);
  if (typeof a === "string") return a;
  return locked(() => db.$transaction(async (tx) => {
    const p = await tx.hqPayment.create({ data: { invoiceId: i.id, date: t.date, amountMinor: a.amount, perGbp: a.rate, gbpPence: a.gbp, method: "BANK", bankAccountId: t.accountId, reference: (t.reference ?? t.description).slice(0, 120), userId } });
    await settleInvoice(tx, i.id);
    await postPayment(tx, p.id, userId);
    const j = await tx.hqJournal.findUniqueOrThrow({ where: { source_sourceId: { source: "PAYMENT", sourceId: p.id } } });
    await tx.hqBankTxn.update({ where: { id: t.id }, data: { status: "MATCHED", journalId: j.id, matchedBy } });
  }));
}

/** Money out is paying a supplier's bill: records the payment and matches it. */
async function payBill(t: Txn, bill: HqBill, who: { userId: string; owner: boolean }, matchedBy = "USER"): Promise<string | null> {
  const userId = who.userId;
  if (bill.status !== "OPEN" && bill.status !== "PARTIAL") return "Choose an unpaid bill";
  const block = billPayBlock(bill, who, (await purchasingRules()).billTwoPeople);
  if (block) return block;
  const a = await docAmount(t, bill.currency, bill.totalMinor - bill.paidMinor);
  if (typeof a === "string") return a;
  return locked(() => db.$transaction(async (tx) => {
    const p = await tx.hqBillPayment.create({ data: { billId: bill.id, date: t.date, amountMinor: a.amount, perGbp: a.rate, gbpPence: a.gbp, bankAccountId: t.accountId, reference: (t.reference ?? t.description).slice(0, 120), userId } });
    await postBillPayment(tx, p.id, userId);
    await settleBill(tx, bill.id);
    const j = await tx.hqJournal.findUniqueOrThrow({ where: { source_sourceId: { source: "BILL_PAYMENT", sourceId: p.id } } });
    await tx.hqBankTxn.update({ where: { id: t.id }, data: { status: "MATCHED", journalId: j.id, matchedBy } });
  }));
}

// ---------------- Auto-match ----------------

/**
 * Reconciles what it safely can on a bank account: lines that are clearly an entry already in the books, then lines
 * a bank rule covers. With `payments`, also lines that clearly pay one invoice or bill (its number in the text and
 * exactly what's left to pay, or the client's or supplier's name and that exact amount).
 */
async function autoMatch(accountId: string, who: { userId: string; owner: boolean }, payments: boolean, onlyIds?: string[]) {
  const userId = who.userId;
  const txns = await db.hqBankTxn.findMany({ where: { accountId, status: "UNMATCHED", ...(onlyIds ? { id: { in: onlyIds } } : {}) }, include: { account: true }, orderBy: { date: "asc" }, take: 2000 });
  const out = { entries: 0, rules: 0, payments: 0 };
  if (!txns.length) return out;
  const from = londonDayStart(addDays(londonDate(txns[0].date), -7));
  const to = londonDayStart(addDays(londonDate(txns[txns.length - 1].date), 8));
  const entries = await unmatchedEntries(accountId, from, to);
  const taken = new Set<string>();
  const rest: Txn[] = [];
  for (const t of txns) {
    const id = uniqueEntry({ date: londonDate(t.date), amountMinor: t.amountMinor }, entries, taken);
    if (!id) { rest.push(t); continue; }
    taken.add(id);
    const { count } = await db.hqBankTxn.updateMany({ where: { id: t.id, status: "UNMATCHED" }, data: { status: "MATCHED", journalId: id, matchedBy: "AUTO" } }).catch(() => ({ count: 0 }));
    if (count) out.entries++;
  }
  const rules = await db.hqBankRule.findMany({ where: { active: true }, include: { targetAccount: true } });
  const left: Txn[] = [];
  for (const t of rest) {
    const rule = ruleFor(rules.map((r) => ({ ...r, direction: r.direction as Direction })), t);
    if (!rule || rule.targetAccount.archived) { left.push(t); continue; }
    const msg = await postLineTo(t, rule.targetAccount, rule.description || t.description, userId, "", "RULE");
    if (msg) { left.push(t); continue; }
    out.rules++;
    await db.hqBankRule.update({ where: { id: rule.id }, data: { timesUsed: { increment: 1 }, lastUsedAt: new Date() } });
  }
  if (!payments || !left.length) return out;
  const [invoices, bills] = await Promise.all([openDocs("IN"), openDocs("OUT")]);
  for (const t of left) {
    const docs = t.amountMinor > 0 ? invoices : bills;
    const s = suggestDoc(t, docs, t.account.currency);
    if (!s?.confident) continue;
    const msg = t.amountMinor > 0
      ? await receiveInto(t, await db.hqInvoice.findUniqueOrThrow({ where: { id: s.id } }), userId, "SUGGESTED")
      : await payBill(t, await db.hqBill.findUniqueOrThrow({ where: { id: s.id } }), who, "SUGGESTED");
    if (msg) continue;
    out.payments++;
    const d = docs.find((x) => x.id === s.id);
    if (d) d.leftMinor -= Math.abs(t.amountMinor); // so a second line can't pay the same document twice
  }
  return out;
}

const said = (r: { entries: number; rules: number; payments: number }) =>
  [r.entries && `${r.entries} matched to entries already in the books`, r.rules && `${r.rules} by your bank rules`, r.payments && `${r.payments} as invoice or bill payments`].filter(Boolean).join(", ");

// ---------------- Actions ----------------

export async function importStatement(_: FormState, f: FormData): Promise<FormState> {
  const h = await requireHq("accounts.edit");
  const account = await db.hqAccount.findFirst({ where: { id: str(f, "accountId", 40), isBank: true } });
  if (!account) return { error: "Bank account not found" };
  const file = f.get("file");
  if (!(file instanceof File) || !file.size) return { error: "Choose the statement file you downloaded from your bank" };
  if (file.size > 4_000_000) return { error: "That file is over 4 MB. Download a shorter date range." };
  const order = str(f, "dateOrder", 3);
  const map: ColumnMap = {
    date: str(f, "colDate", 80) || undefined, description: str(f, "colDescription", 80) || undefined, amount: str(f, "colAmount", 80) || undefined,
    moneyIn: str(f, "colIn", 80) || undefined, moneyOut: str(f, "colOut", 80) || undefined, balance: str(f, "colBalance", 80) || undefined,
    dateOrder: order === "MDY" || order === "YMD" ? order : "DMY",
  };
  const parsed = await readStatementFile(file, account.currency, map);
  if ("error" in parsed) return { error: parsed.headers?.length ? `${parsed.error} Columns in the file: ${parsed.headers.join(", ")}.` : parsed.error };
  const keys = importKeys(account.id, parsed.lines);
  const dates = parsed.lines.map((l) => l.date).sort();
  const statement = await db.hqBankStatement.create({
    data: {
      accountId: account.id, fileName: file.name.slice(0, 200), format: parsed.fileFormat, fromDate: statementDate(dates[0]), toDate: statementDate(dates[dates.length - 1]),
      closingDate: parsed.closing ? statementDate(parsed.closing.date) : null, closingMinor: parsed.closing?.balanceMinor ?? null, lineCount: parsed.lines.length, userId: h.userId,
    },
  });
  const before = new Set((await db.hqBankTxn.findMany({ where: { importKey: { in: keys } }, select: { importKey: true } })).map((x) => x.importKey));
  const res = await db.hqBankTxn.createMany({
    data: parsed.lines.map((l, i) => ({ accountId: account.id, date: statementDate(l.date), description: l.description, amountMinor: l.amountMinor, reference: l.reference ?? null, balanceMinor: l.balanceMinor ?? null, importKey: keys[i], statementId: statement.id })),
    skipDuplicates: true,
  });
  const newIds = (await db.hqBankTxn.findMany({ where: { statementId: statement.id, importKey: { notIn: [...before] } }, select: { id: true } })).map((x) => x.id);
  const auto = await autoMatch(account.id, { userId: h.userId, owner: h.role === "OWNER" }, false, newIds);
  const matched = auto.entries + auto.rules;
  await db.hqBankStatement.update({ where: { id: statement.id }, data: { added: res.count, autoMatched: matched } });
  const dupes = parsed.lines.length - res.count;
  await hqAudit(h, "bank.import", { accountId: account.id, added: res.count, duplicates: dupes, format: parsed.fileFormat, autoMatched: matched });
  revalidatePath(`/platform/bank/${account.id}`);
  revalidatePath("/platform/bank");
  return {
    ok: [`${res.count} line${res.count === 1 ? "" : "s"} added`, dupes && `${dupes} already imported`, parsed.skipped && `${parsed.skipped} skipped (no date or amount)`, matched && `${said(auto)}`, parsed.closing && `statement balance ${parsed.closing.date}`].filter(Boolean).join(", "),
  };
}

/** The auto-match button: entries, rules and (if ticked) clear invoice and bill payments. */
export async function runAutoMatch(f: FormData) {
  const h = await requireHq("accounts.edit");
  const account = await db.hqAccount.findFirst({ where: { id: str(f, "accountId", 40), isBank: true } });
  if (!account) return;
  const payments = f.get("payments") === "on" && h.can("payments.edit");
  const r = await autoMatch(account.id, { userId: h.userId, owner: h.role === "OWNER" }, payments);
  await hqAudit(h, "bank.automatch", { accountId: account.id, ...r });
  revalidatePath(bankPath({ accountId: account.id }));
  redirect(`${bankPath({ accountId: account.id })}?done=${encodeURIComponent(said(r) || "Nothing more could be matched automatically")}`);
}

/** The balance the bank shows on a day, typed in when the statement file didn't have one. */
export async function saveStatementBalance(_: FormState, f: FormData): Promise<FormState> {
  const h = await requireHq("accounts.edit");
  const account = await db.hqAccount.findFirst({ where: { id: str(f, "accountId", 40), isBank: true } });
  if (!account) return { error: "Bank account not found" };
  const day = str(f, "date", 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return { error: "Choose the statement date" };
  const amount = parseMoney(str(f, "balance", 30), account.currency);
  if (amount === null) return { error: "Enter the balance as a number (minus if overdrawn)" };
  await db.hqBankStatement.create({ data: { accountId: account.id, format: "MANUAL", closingDate: statementDate(day), closingMinor: amount, userId: h.userId } });
  await hqAudit(h, "bank.balance", { accountId: account.id });
  revalidatePath(bankPath({ accountId: account.id }));
  return { ok: "Saved" };
}

async function txnFor(f: FormData) {
  const t = await db.hqBankTxn.findUnique({ where: { id: str(f, "txnId", 40) }, include: { account: true } });
  return t && t.status === "UNMATCHED" ? t : null;
}

/** Ticks a statement line off against an entry already in the books. */
export async function matchTxn(f: FormData) {
  const h = await requireHq("accounts.edit");
  const t = await txnFor(f);
  if (!t) return;
  const j = await db.hqJournal.findUnique({ where: { id: str(f, "journalId", 40) }, include: { lines: true, bankTxn: true } });
  if (!j || j.bankTxn || !j.lines.some((l) => l.accountId === t.accountId && l.foreignMinor === t.amountMinor)) back(bankPath(t), "That entry doesn't match this line");
  await db.hqBankTxn.update({ where: { id: t.id }, data: { status: "MATCHED", journalId: j!.id, matchedBy: "USER" } });
  await hqAudit(h, "bank.match", { txnId: t.id });
  revalidatePath(bankPath(t));
}

/** Puts a statement line to an account, and optionally remembers it as a rule for next time. */
export async function createFromTxn(f: FormData) {
  const h = await requireHq("accounts.edit");
  const t = await txnFor(f);
  if (!t) return;
  const other = await db.hqAccount.findFirst({ where: { id: str(f, "accountId", 40), archived: false, NOT: { id: t.accountId } } });
  if (!other) back(bankPath(t), "Choose what this line was for");
  const description = str(f, "description", 200) || t.description;
  const msg = await postLineTo(t, other!, description, h.userId, str(f, "perGbp", 30));
  if (msg) back(bankPath(t), msg);
  const contains = str(f, "ruleText", 80);
  if (f.get("remember") === "on" && contains.length >= 3) {
    await db.hqBankRule.create({ data: { contains, direction: t.amountMinor > 0 ? "IN" : "OUT", targetAccountId: other!.id, description: str(f, "description", 200) === t.description ? null : description, createdById: h.userId } });
    await hqAudit(h, "bank.rule.create", { contains });
  }
  await hqAudit(h, "bank.create", { txnId: t.id });
  revalidatePath(bankPath(t));
}

export async function receiveTxn(f: FormData) {
  const h = await requireHq("payments.edit");
  const t = await txnFor(f);
  if (!t || t.amountMinor <= 0) return;
  const inv = await db.hqInvoice.findUnique({ where: { id: str(f, "invoiceId", 40) } });
  const msg = inv ? await receiveInto(t, inv, h.userId) : "Choose an unpaid invoice";
  if (msg) back(bankPath(t), msg);
  await hqAudit(h, "bank.receive", { txnId: t.id, invoiceId: inv!.id });
  revalidatePath(bankPath(t));
}

export async function payFromTxn(f: FormData) {
  const h = await requireHq("accounts.edit");
  const t = await txnFor(f);
  if (!t || t.amountMinor >= 0) return;
  const b = await db.hqBill.findUnique({ where: { id: str(f, "billId", 40) } });
  const msg = b ? await payBill(t, b, { userId: h.userId, owner: h.role === "OWNER" }) : "Choose an unpaid bill";
  if (msg) back(bankPath(t), msg);
  await hqAudit(h, "bank.pay", { txnId: t.id, billId: b!.id });
  revalidatePath(bankPath(t));
}

export async function ignoreTxn(f: FormData) {
  const h = await requireHq("accounts.edit");
  const t = await db.hqBankTxn.findUnique({ where: { id: str(f, "txnId", 40) } });
  if (!t) return;
  const undo = t.status === "IGNORED";
  if (t.status === "MATCHED") return;
  await db.hqBankTxn.update({ where: { id: t.id }, data: { status: undo ? "UNMATCHED" : "IGNORED" } });
  await hqAudit(h, undo ? "bank.unignore" : "bank.ignore", { txnId: t.id });
  revalidatePath(bankPath(t));
}

/**
 * Un-ticks a matched line. If the entry was made from the line itself, that entry is removed too. A payment recorded
 * from the line stays (undo it on the invoice or bill).
 */
export async function unmatchTxn(f: FormData) {
  const h = await requireHq("accounts.edit");
  const t = await db.hqBankTxn.findUnique({ where: { id: str(f, "txnId", 40) }, include: { journal: true } });
  if (!t || t.status !== "MATCHED") return;
  const msg = await locked(() => db.$transaction(async (tx) => {
    if (t.journal?.source === "BANK") await unpostHq(tx, "BANK", t.id);
    await tx.hqBankTxn.update({ where: { id: t.id }, data: { status: "UNMATCHED", journalId: null, matchedBy: null } });
  }));
  if (msg) back(bankPath(t), msg);
  await hqAudit(h, "bank.unmatch", { txnId: t.id });
  revalidatePath(bankPath(t));
}

// ---------------- Rules ----------------

export async function saveBankRule(_: FormState, f: FormData): Promise<FormState> {
  const h = await requireHq("accounts.edit");
  const contains = str(f, "contains", 80);
  if (contains.length < 3) return { error: "Enter at least 3 letters the line's text contains, e.g. STC or GOSI" };
  const direction = str(f, "direction", 3);
  if (!["IN", "OUT", "ANY"].includes(direction)) return { error: "Choose money in, money out or either" };
  const target = await db.hqAccount.findFirst({ where: { id: str(f, "targetAccountId", 40), archived: false } });
  if (!target) return { error: "Choose the account it goes to" };
  const bankId = str(f, "bankAccountId", 40) || null;
  if (bankId && !(await db.hqAccount.findFirst({ where: { id: bankId, isBank: true } }))) return { error: "Choose a bank account" };
  if (bankId === target.id) return { error: "A rule can't post a bank account to itself" };
  await db.hqBankRule.create({ data: { contains, direction, targetAccountId: target.id, bankAccountId: bankId, description: str(f, "description", 200) || null, createdById: h.userId } });
  await hqAudit(h, "bank.rule.create", { contains });
  revalidatePath("/platform/bank/rules");
  return { ok: "Rule added. It applies to new statement lines and when you press Auto-match." };
}

export async function bankRuleAction(f: FormData) {
  const h = await requireHq("accounts.edit");
  const r = await db.hqBankRule.findUnique({ where: { id: str(f, "id", 40) } });
  if (!r) return;
  const op = str(f, "op", 10);
  if (op === "delete") await db.hqBankRule.delete({ where: { id: r.id } });
  else if (op === "toggle") await db.hqBankRule.update({ where: { id: r.id }, data: { active: !r.active } });
  else return;
  await hqAudit(h, `bank.rule.${op}`, { ruleId: r.id });
  revalidatePath("/platform/bank/rules");
}
