// Reads bank statements: CSV or Excel exports from UK banks (Barclays, HSBC, Lloyds, NatWest, Monzo, Starling, Revolut,
// Wise, Tide...) and Saudi banks (Al Rajhi, SNB, Riyad Bank, SAB, Alinma, Banque Saudi Fransi...), in English or
// Arabic, plus SWIFT MT940 files. Pure, so it can be unit tested.
import { parseMoney } from "./money";

export interface StatementLine { date: string; description: string; amountMinor: number; reference?: string; balanceMinor?: number }
export interface ParsedStatement { lines: StatementLine[]; skipped: number; closing?: { date: string; balanceMinor: number }; format: "CSV" | "MT940"; account?: string }

/** Which columns hold what, by header name (as in the file) or 1-based column number, when the file isn't recognised. */
export interface ColumnMap { date?: string; description?: string; amount?: string; moneyIn?: string; moneyOut?: string; balance?: string; dateOrder?: "DMY" | "MDY" | "YMD" }

/** Arabic-Indic and Persian digits to 0-9, and the Arabic decimal and thousands marks to . and , */
export function normalizeDigits(s: string): string {
  return s
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
    .replace(/٫/g, ".").replace(/٬/g, ",").replace(/[‎‏؜]/g, "");
}

/** Splits CSV text into rows, handling quoted fields with commas and line breaks. Semicolon and tab files work too. */
export function csvRows(text: string, delimiter?: string): string[][] {
  const s = text.replace(/^﻿/, "");
  const sep = delimiter ?? guessDelimiter(s);
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}

function guessDelimiter(s: string): string {
  const head = s.split(/\r?\n/).slice(0, 15).join("\n").replace(/"[^"]*"/g, "");
  const count = (ch: string) => head.split(ch).length - 1;
  const [comma, semi, tab] = [count(","), count(";"), count("\t")];
  return tab > comma && tab > semi ? "\t" : semi > comma ? ";" : ",";
}

/**
 * "28/11/2026", "28-11-2026", "2026-11-28", "28 Nov 2026", "28/11/26" or an Excel day number to "2026-11-28".
 * Day first unless told otherwise.
 */
export function parseStatementDate(v: string, order: "DMY" | "MDY" | "YMD" = "DMY"): string | null {
  const t = normalizeDigits(String(v ?? "")).trim().replace(/[T\s]+\d{1,2}:\d{2}(:\d{2})?.*$/, "");
  if (/^\d{5}(\.\d+)?$/.test(t)) {
    // Excel stores dates as days since 30 Dec 1899.
    const n = Math.floor(Number(t));
    if (n > 36_500 && n < 73_000) return new Date(Date.UTC(1899, 11, 30) + n * 86_400_000).toISOString().slice(0, 10);
  }
  let m = t.match(/^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})$/);
  if (m) return ymd(+m[1], +m[2], +m[3]);
  m = t.match(/^(\d{8})$/);
  if (m) return ymd(+t.slice(0, 4), +t.slice(4, 6), +t.slice(6, 8));
  m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
  if (m) {
    const y = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    return order === "MDY" ? ymd(y, +m[1], +m[2]) : ymd(y, +m[2], +m[1]);
  }
  m = t.match(/^(\d{1,2})[\s-]([A-Za-z]{3})[A-Za-z]*[\s-,]+(\d{2}|\d{4})$/);
  if (m) {
    const mon = MONTHS.indexOf(m[2].toLowerCase());
    if (mon >= 0) return ymd(m[3].length === 2 ? 2000 + +m[3] : +m[3], mon + 1, +m[1]);
  }
  m = t.match(/^([A-Za-z]{3})[A-Za-z]*\s+(\d{1,2}),?\s+(\d{4})$/);
  if (m) {
    const mon = MONTHS.indexOf(m[1].toLowerCase());
    if (mon >= 0) return ymd(+m[3], mon + 1, +m[2]);
  }
  return null;
}
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
function ymd(y: number, mo: number, d: number) {
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
}

/** An amount cell: "1,234.50", "(12.50)", "12.50 DR", "12.50-", "SAR 1,234.50", "1٬234٫50 ر.س". Blank is 0. */
export function statementAmount(v: string | undefined, currency: string): number | null {
  let raw = normalizeDigits(String(v ?? "")).trim();
  let sign = 1;
  raw = raw.replace(/\s*(ر\.?\s?س\.?|SAR|GBP|AED|USD|EUR|£|\$)\s*/gi, " ").trim();
  if (/^\(.*\)$/.test(raw)) { raw = raw.slice(1, -1); sign = -1; } // (12.50) means money out
  const suffix = raw.match(/\s*(CR|DR|C|D)$/i);
  if (suffix && /\d/.test(raw.slice(0, -suffix[0].length))) { raw = raw.slice(0, -suffix[0].length); if (/^D/i.test(suffix[1])) sign = -1; }
  if (/^[\d.,\s]+-$/.test(raw)) { raw = raw.slice(0, -1); sign = -sign; } // 12.50- (trailing minus)
  raw = raw.trim();
  if (!raw || raw === "-") return 0;
  // A comma decimal (12,50 or 1.234,50), as some banks and Excel set to Arabic or European use. 1,234 stays a thousand.
  if (/^-?[\d.]*\d,\d{1,2}$/.test(raw)) raw = raw.replace(/\./g, "").replace(",", ".");
  const n = parseMoney(raw, currency);
  return n === null ? null : sign * n;
}

const find = (head: string[], ...names: RegExp[]) => {
  for (const n of names) {
    const i = head.findIndex((h) => n.test(h));
    if (i >= 0) return i;
  }
  return -1;
};

const DATE_HEAD = /date|تاريخ/i;

/** A column picked by the person: a header name as in the file, or a column number from 1. */
function pick(head: string[], v: string | undefined): number {
  if (!v?.trim()) return -1;
  const t = v.trim().toLowerCase();
  if (/^\d+$/.test(t)) return Number(t) - 1;
  return head.findIndex((h) => h === t);
}

/**
 * Finds the date, description and amount columns from the header row (English or Arabic). Works with one signed
 * "Amount" column, or separate "Paid in" / "Paid out" (also "Money in/out", "Credit/Debit", دائن / مدين) columns, and
 * reads a running balance when there is one. Returns an error message (with the headers it found) if the file can't
 * be understood, so nothing half-imported is saved.
 */
export function parseStatementRows(input: string[][], currency: string, map: ColumnMap = {}): ParsedStatement | { error: string; headers?: string[] } {
  const rows = input.map((r) => r.map((c) => String(c ?? "")));
  if (rows.length < 2) return { error: "The file is empty or isn't a statement" };
  if (rows.length > 5001) return { error: "Import at most 5,000 lines at a time" };
  const mapped = !!(map.date || map.amount || map.moneyIn);
  const hi = rows.findIndex((r) => r.some((c) => (mapped ? c.trim().toLowerCase() === map.date?.trim().toLowerCase() : DATE_HEAD.test(c))));
  const headerAt = hi >= 0 && hi <= 15 ? hi : mapped && /^\d+$/.test(map.date ?? "") ? 0 : -1;
  if (headerAt < 0) return { error: "Couldn't find a header row with a Date column. Choose the columns below and upload again.", headers: rows[0].map((h) => h.trim()).filter(Boolean) };
  const head = rows[headerAt].map((h) => normalizeDigits(h).trim().toLowerCase().replace(/\s+/g, " "));
  const di = mapped ? pick(head, map.date) : find(head, /^(transaction |posting |value |booking )?date$/, /^(تاريخ العملية|تاريخ الحركة|التاريخ)$/, DATE_HEAD);
  const desc = mapped && map.description
    ? [pick(head, map.description)]
    : [
      find(head, /description|details|narrative|narration|particulars|merchant|payee|^name$|memo|البيان|الوصف|التفاصيل|تفاصيل|الشرح|بيان/),
      find(head, /reference|^ref|المرجع|رقم المرجع|مرجع/),
      find(head, /^type$|transaction type|نوع العملية|نوع الحركة/),
    ].filter((i) => i >= 0);
  const refI = find(head, /reference|^ref|المرجع|مرجع/);
  const ai = mapped ? pick(head, map.amount) : find(head, /^amount( \(?[a-z]{3}\)?)?$/, /^المبلغ$/, /^amount/, /^value$/, /المبلغ/);
  const inI = mapped ? pick(head, map.moneyIn) : find(head, /paid in|money in|credit|^in$|deposit|دائن|إيداع|ايداع|الإيداعات/);
  const outI = mapped ? pick(head, map.moneyOut) : find(head, /paid out|money out|debit|^out$|withdraw|مدين|سحب|المسحوبات/);
  const bi = mapped ? pick(head, map.balance) : find(head, /^(running |available |ledger )?balance/, /الرصيد|رصيد/);
  if (di < 0 || (ai < 0 && (inI < 0 || outI < 0))) {
    return { error: "Couldn't find the Date and Amount (or Money in / Money out) columns. Choose them below and upload again.", headers: rows[headerAt].map((h) => h.trim()).filter(Boolean) };
  }
  const lines: StatementLine[] = [];
  let skipped = 0;
  for (const r of rows.slice(headerAt + 1)) {
    const date = parseStatementDate(r[di] ?? "", map.dateOrder);
    let amount: number | null;
    if (ai >= 0) amount = statementAmount(r[ai], currency);
    else {
      const a = statementAmount(r[inI], currency), b = statementAmount(r[outI], currency);
      amount = a === null || b === null ? null : Math.abs(a) - Math.abs(b);
    }
    const description = desc.map((i) => (r[i] ?? "").trim()).filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(" · ").slice(0, 300);
    if (!date || amount === null || amount === 0) { skipped++; continue; }
    const balance = bi >= 0 && (r[bi] ?? "").trim() ? statementAmount(r[bi], currency) : null;
    const reference = refI >= 0 ? (r[refI] ?? "").trim().slice(0, 120) || undefined : undefined;
    lines.push({ date, description: description || "(no description)", amountMinor: amount, ...(reference ? { reference } : {}), ...(balance !== null ? { balanceMinor: balance } : {}) });
  }
  if (!lines.length) return { error: "No lines with a date and an amount were found" };
  return { lines, skipped, closing: closingFrom(lines), format: "CSV" };
}

/** The balance after the last line of the statement, from a running balance column, whichever way the file is sorted. */
function closingFrom(lines: StatementLine[]) {
  const withBal = lines.filter((l) => l.balanceMinor !== undefined);
  if (!withBal.length) return undefined;
  const ascending = lines[0].date <= lines[lines.length - 1].date;
  const last = ascending ? withBal[withBal.length - 1] : withBal[0];
  return { date: last.date, balanceMinor: last.balanceMinor! };
}

export function parseStatement(text: string, currency: string, map?: ColumnMap) {
  return parseStatementRows(csvRows(text), currency, map);
}

// ---------------- SWIFT MT940 ----------------

export const isMt940 = (text: string) => /(^|\n):20:/.test(text) && /(^|\n):61:/.test(text);

const mtDate = (yymmdd: string) => ymd(2000 + +yymmdd.slice(0, 2), +yymmdd.slice(2, 4), +yymmdd.slice(4, 6));
const mtAmount = (v: string, currency: string) => parseMoney(v.replace(",", "."), currency);

/**
 * Reads an MT940 statement: each :61: line (date, credit or debit, amount, references) with the :86: text after it as
 * the description, and the closing balance from :62F: (or :62M:). Several statements in one file are read in turn.
 */
export function parseMt940(text: string, currency: string): ParsedStatement | { error: string } {
  const src = text.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  // Tags start a line with :NN: or :NNa:. Everything up to the next tag belongs to it.
  const fields: { tag: string; value: string }[] = [];
  for (const raw of src.split("\n")) {
    const m = raw.match(/^:(\d{2}[A-Z]?):(.*)$/);
    if (m) fields.push({ tag: m[1], value: m[2] });
    else if (fields.length && raw.trim() && !/^-}?$/.test(raw.trim()) && !/^\{/.test(raw)) fields[fields.length - 1].value += `\n${raw}`;
  }
  const lines: StatementLine[] = [];
  let skipped = 0, closing: ParsedStatement["closing"], account: string | undefined;
  for (let i = 0; i < fields.length; i++) {
    const { tag, value } = fields[i];
    if (tag === "25") account = value.trim();
    if (tag === "62F" || tag === "62M") {
      const m = value.trim().match(/^([CD])(\d{6})([A-Z]{3})([\d,]+)/);
      const date = m ? mtDate(m[2]) : null;
      const amt = m ? mtAmount(m[4], currency) : null;
      if (m && date && amt !== null) closing = { date, balanceMinor: m[1] === "D" ? -amt : amt };
    }
    if (tag !== "61") continue;
    const first = value.split("\n")[0].trim();
    const m = first.match(/^(\d{6})(\d{4})?(RC|RD|C|D)([A-Z])?([\d,]+)([A-Z]\w{3})?(.*)$/);
    const date = m ? mtDate(m[1]) : null;
    const amt = m ? mtAmount(m[5], currency) : null;
    if (!m || !date || amt === null || amt === 0) { skipped++; continue; }
    // RC/RD are reversals: a reversed credit takes money out, a reversed debit puts it back.
    const out = m[3] === "D" || m[3] === "RC";
    const refs = (m[7] ?? "").split("//");
    const reference = refs[0]?.trim() && refs[0].trim() !== "NONREF" ? refs[0].trim() : refs[1]?.trim() || undefined;
    const supplementary = value.split("\n").slice(1).join(" ").trim();
    const info = fields[i + 1]?.tag === "86" ? fields[i + 1].value : "";
    const description = cleanMt86(info) || supplementary || reference || "(no description)";
    lines.push({ date, description: description.slice(0, 300), amountMinor: out ? -amt : amt, ...(reference ? { reference: reference.slice(0, 120) } : {}) });
  }
  if (!lines.length) return { error: "No transactions (:61: lines) were found in the MT940 file" };
  return { lines, skipped, closing, format: "MT940", account };
}

/** :86: text, with structured ?20 ?21 sub-fields (German style) or /REMI/ codes joined into plain words. */
function cleanMt86(v: string): string {
  const flat = v.replace(/\n/g, "");
  if (/\?\d{2}/.test(flat)) return flat.split(/\?\d{2}/).map((s) => s.trim()).filter(Boolean).slice(1).join(" ").trim() || flat;
  return flat.replace(/\/(REMI|NAME|ORDP|BENM|EREF|PURP|ID|CDTRREFTP|CD|IREF)\//g, " ").replace(/\s+/g, " ").trim();
}
