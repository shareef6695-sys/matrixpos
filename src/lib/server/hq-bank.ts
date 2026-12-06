import "server-only";
import { createHash } from "node:crypto";
import { db } from "./db";
import { addDays, londonDate, londonDayStart } from "@/lib/dates";
import { isMt940, parseMt940, parseStatement, parseStatementRows, type ColumnMap, type ParsedStatement } from "@/lib/hq/bank-csv";
import { readXlsx } from "@/lib/xlsx";
import type { OpenDoc } from "@/lib/hq/bank-match";
import type { StatementLine } from "@/lib/hq/bank-csv";
import { baseCurrency } from "@/lib/hq/base";

/**
 * A fingerprint for a statement line, so importing the same statement twice (or two overlapping ones) adds each
 * line once. Identical lines on the same day (two £5 coffees) are told apart by how many times they appear in the file.
 */
export function importKeys(accountId: string, lines: StatementLine[]) {
  const seen = new Map<string, number>();
  return lines.map((l) => {
    const base = `${accountId}|${l.date}|${l.amountMinor}|${l.description.toLowerCase().replace(/\s+/g, " ")}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return createHash("sha256").update(`${base}|${n}`).digest("hex");
  });
}

/** Entries already in the books for this bank account with the same amount, within 10 days, not yet matched. */
export async function matchSuggestions(txn: { id: string; accountId: string; date: Date; amountMinor: number }) {
  const day = 86_400_000;
  const lines = await db.hqJournalLine.findMany({
    where: {
      accountId: txn.accountId, foreignMinor: txn.amountMinor,
      journal: { date: { gte: new Date(txn.date.getTime() - 10 * day), lte: new Date(txn.date.getTime() + 10 * day) }, bankTxn: null },
    },
    include: { journal: true },
    take: 10,
  });
  return lines
    .map((l) => ({ journalId: l.journalId, date: l.journal.date, reference: l.journal.reference, memo: l.journal.memo, source: l.journal.source }))
    .sort((a, b) => Math.abs(a.date.getTime() - txn.date.getTime()) - Math.abs(b.date.getTime() - txn.date.getTime()));
}

/** Open invoices and bills a statement line might be paying, by amount, for the "receive" and "pay" choices. */
export async function openDocumentsFor(amountMinor: number, currency: string) {
  if (amountMinor > 0) {
    return {
      invoices: await db.hqInvoice.findMany({
        where: { status: { in: ["SENT", "PARTIAL"] }, ...(currency === baseCurrency() ? {} : { currency }) },
        orderBy: { dueDate: "asc" }, take: 200, select: { id: true, number: true, billToName: true, currency: true, totalMinor: true, paidMinor: true },
      }),
      bills: [],
    };
  }
  return {
    invoices: [],
    bills: await db.hqBill.findMany({
      where: { status: { in: ["OPEN", "PARTIAL"] }, ...(currency === baseCurrency() ? {} : { currency }) },
      orderBy: { dueDate: "asc" }, take: 200, select: { id: true, payee: true, reference: true, currency: true, totalMinor: true, paidMinor: true },
    }),
  };
}

export const statementDate = (ymd: string) => londonDayStart(ymd);

// ---------------- Reading statement files ----------------


/** An uploaded statement: Excel (.xlsx), MT940 (.sta, .mt940, .txt) or CSV, in English or Arabic. */
export async function readStatementFile(file: File, currency: string, map: ColumnMap): Promise<(ParsedStatement & { fileFormat: string }) | { error: string; headers?: string[] }> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    let rows: string[][];
    try { rows = readXlsx(bytes); } catch { return { error: "The Excel file couldn't be read. Save it as .xlsx (Excel Workbook) or CSV and try again." }; }
    const r = parseStatementRows(rows, currency, map);
    return "error" in r ? r : { ...r, fileFormat: "XLSX" };
  }
  if (/\.xls$/i.test(file.name) || (bytes[0] === 0xd0 && bytes[1] === 0xcf)) return { error: "That's an old Excel file (.xls). Open it in Excel, save it as .xlsx (Excel Workbook) and upload that." };
  let text = new TextDecoder("utf-8").decode(bytes);
  // Some Saudi bank exports are in Windows Arabic rather than UTF-8.
  if (text.includes("�")) { try { text = new TextDecoder("windows-1256").decode(bytes); } catch { /* keep UTF-8 */ } }
  if (isMt940(text)) {
    const r = parseMt940(text, currency);
    return "error" in r ? r : { ...r, fileFormat: "MT940" };
  }
  const r = parseStatement(text, currency, map);
  return "error" in r ? r : { ...r, fileFormat: "CSV" };
}

// ---------------- What a line could be ----------------

/** Entries on a bank account in the books not yet ticked off against the statement, between two days. */
export async function unmatchedEntries(accountId: string, from: Date, to: Date) {
  const lines = await db.hqJournalLine.findMany({
    where: { accountId, journal: { date: { gte: from, lte: to }, bankTxn: null } },
    select: { journalId: true, foreignMinor: true, journal: { select: { date: true } } },
  });
  return lines.map((l) => ({ id: l.journalId, date: londonDate(l.journal.date), amountMinor: l.foreignMinor ?? 0 }));
}

/** Unpaid invoices (money in) or bills (money out), shaped for matching. */
export async function openDocs(direction: "IN" | "OUT"): Promise<OpenDoc[]> {
  if (direction === "IN") {
    const rows = await db.hqInvoice.findMany({ where: { status: { in: ["SENT", "PARTIAL"] } }, select: { id: true, number: true, billToName: true, currency: true, totalMinor: true, paidMinor: true, client: { select: { name: true, nameAr: true } } }, take: 1000 });
    return rows.map((r) => ({ id: r.id, refs: [r.number], name: r.client.name || r.billToName || "", leftMinor: r.totalMinor - r.paidMinor, currency: r.currency }));
  }
  const rows = await db.hqBill.findMany({ where: { status: { in: ["OPEN", "PARTIAL"] }, OR: [{ matchStatus: null }, { matchStatus: { notIn: ["HELD", "APPROVAL"] } }] }, select: { id: true, number: true, reference: true, payee: true, currency: true, totalMinor: true, paidMinor: true }, take: 1000 });
  return rows.map((r) => ({ id: r.id, refs: [r.number, r.reference], name: r.payee ?? "", leftMinor: r.totalMinor - r.paidMinor, currency: r.currency }));
}

// ---------------- Reconciliation ----------------

/**
 * The figures for reconciling a bank account on the latest statement balance: the balance, statement lines up to then
 * not yet in the books, entries in the books up to then not yet on a statement (since the first statement line), and
 * the books' balance on that day.
 */
export async function reconciliationFor(accountId: string) {
  const st = await db.hqBankStatement.findFirst({ where: { accountId, closingDate: { not: null }, closingMinor: { not: null } }, orderBy: [{ closingDate: "desc" }, { createdAt: "desc" }] });
  if (!st) return null;
  const end = londonDayStart(addDays(londonDate(st.closingDate!), 1));
  const first = await db.hqBankTxn.findFirst({ where: { accountId }, orderBy: { date: "asc" }, select: { date: true } });
  const [notInBooks, notOnStatement, books] = await Promise.all([
    db.hqBankTxn.aggregate({ where: { accountId, status: "UNMATCHED", date: { lt: end } }, _sum: { amountMinor: true }, _count: true }),
    db.hqJournalLine.aggregate({ where: { accountId, journal: { date: { lt: end, ...(first ? { gte: first.date } : {}) }, bankTxn: null } }, _sum: { foreignMinor: true }, _count: true }),
    db.hqJournalLine.aggregate({ where: { accountId, journal: { date: { lt: end } } }, _sum: { foreignMinor: true } }),
  ]);
  return {
    statement: st, statementMinor: st.closingMinor!,
    notInBooksMinor: notInBooks._sum.amountMinor ?? 0, notInBooksCount: notInBooks._count,
    notOnStatementMinor: notOnStatement._sum.foreignMinor ?? 0, notOnStatementCount: notOnStatement._count,
    booksMinor: books._sum.foreignMinor ?? 0,
  };
}

/** Entries in the books not on any statement yet, up to a day: cheques not cleared, payments typed in twice... */
export function entriesNotOnStatement(accountId: string, from: Date | null, end: Date) {
  return db.hqJournalLine.findMany({
    where: { accountId, journal: { date: { lt: end, ...(from ? { gte: from } : {}) }, bankTxn: null } },
    include: { journal: { select: { id: true, date: true, memo: true, reference: true, source: true } } },
    orderBy: { journal: { date: "desc" } }, take: 100,
  });
}
