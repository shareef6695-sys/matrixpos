// Document number ranges: how each kind of HQ document is numbered. Pure, so it can be unit tested;
// handing out numbers is in src/lib/server/hq-numbers.ts.

export const DOC_KINDS = [
  "QUOTE", "SALES_ORDER", "DELIVERY", "INVOICE", "CREDIT_NOTE",
  "PURCHASE_REQUEST", "PURCHASE_ORDER", "GOODS_RECEIVED", "TRANSFER", "BILL",
  "EXPENSE_CLAIM", "PAYSLIP", "EMPLOYEE", "ASSET",
] as const;
export type DocKind = (typeof DOC_KINDS)[number];

export type YearFormat = "YYYY" | "YY" | "NONE";
export type ResetRule = "YEARLY" | "MONTHLY" | "NEVER";

export interface NumberSeries {
  prefix: string;
  separator: string; // "-", "/" or ""
  yearFormat: YearFormat;
  withMonth: boolean;
  digits: number;
  reset: ResetRule;
}

export const DOC_LABEL: Record<DocKind, string> = {
  QUOTE: "Quotes",
  SALES_ORDER: "Sales orders",
  DELIVERY: "Delivery notes",
  INVOICE: "Invoices",
  CREDIT_NOTE: "Credit notes",
  PURCHASE_REQUEST: "Purchase requests",
  PURCHASE_ORDER: "Purchase orders",
  GOODS_RECEIVED: "Goods received",
  TRANSFER: "Stock transfers",
  BILL: "Bills and expenses",
  EXPENSE_CLAIM: "Expense claims",
  PAYSLIP: "Payslips",
  EMPLOYEE: "Staff numbers",
  ASSET: "Fixed assets",
};

/**
 * Tax documents. Their numbers must run in order with no gaps (ZATCA and HMRC both expect it), so:
 * a number is only given out in the same transaction that issues the document, an issued one can't be deleted,
 * and the next number can't be moved once a number has been used in the current period.
 */
export const GAP_FREE: readonly DocKind[] = ["INVOICE", "CREDIT_NOTE"];
export const isGapFree = (k: DocKind) => GAP_FREE.includes(k);

const yearly = (prefix: string, digits = 5): NumberSeries => ({ prefix, separator: "-", yearFormat: "YYYY", withMonth: false, digits, reset: "YEARLY" });

/** What a kind uses until it's changed under Setup → Number ranges. Staff and asset numbers carry on as before. */
export const DEFAULT_SERIES: Record<DocKind, NumberSeries> = {
  QUOTE: yearly("QT"),
  SALES_ORDER: yearly("SO"),
  DELIVERY: yearly("DN"),
  INVOICE: yearly("INV"),
  CREDIT_NOTE: yearly("CN"),
  PURCHASE_REQUEST: yearly("PR"),
  PURCHASE_ORDER: yearly("PO"),
  GOODS_RECEIVED: yearly("GRN"),
  TRANSFER: yearly("TR"),
  BILL: yearly("BILL"),
  EXPENSE_CLAIM: yearly("EXP"),
  PAYSLIP: yearly("PS"),
  EMPLOYEE: { prefix: "E", separator: "", yearFormat: "NONE", withMonth: false, digits: 4, reset: "NEVER" },
  ASSET: { prefix: "FA", separator: "-", yearFormat: "NONE", withMonth: false, digits: 4, reset: "NEVER" },
};

export const isDocKind = (s: string): s is DocKind => (DOC_KINDS as readonly string[]).includes(s);

/** The year and month of a date in the HQ's time zone: { y: "2026", m: "12" }. */
export function yearMonth(at: Date, tz: string) {
  const parts = new Intl.DateTimeFormat("en-GB", { year: "numeric", month: "2-digit", timeZone: tz }).formatToParts(at);
  return { y: parts.find((p) => p.type === "year")!.value, m: parts.find((p) => p.type === "month")!.value };
}

/** The counter a date's number comes from: "2026" when it restarts yearly, "2026-12" monthly, "" never. */
export function periodKey(s: Pick<NumberSeries, "reset">, ym: { y: string; m: string }) {
  return s.reset === "YEARLY" ? ym.y : s.reset === "MONTHLY" ? `${ym.y}-${ym.m}` : "";
}

/** INV-2026-00042, INV/2612/0042, E0042... */
export function formatNumber(s: NumberSeries, n: number, ym: { y: string; m: string }) {
  const date = s.yearFormat === "NONE" ? "" : (s.yearFormat === "YYYY" ? ym.y : ym.y.slice(2)) + (s.withMonth ? ym.m : "");
  const seq = String(n).padStart(s.digits, "0");
  return [s.prefix, date, seq].filter(Boolean).join(s.separator);
}

/** A reason the settings can't be saved, or null. */
export function seriesProblem(s: NumberSeries): string | null {
  if (!/^[A-Za-z0-9]{0,10}$/.test(s.prefix)) return "The prefix can only have letters and digits, up to 10";
  if (!["-", "/", ""].includes(s.separator)) return "Choose a separator";
  if (!["YYYY", "YY", "NONE"].includes(s.yearFormat)) return "Choose how the year shows";
  if (!["YEARLY", "MONTHLY", "NEVER"].includes(s.reset)) return "Choose when the numbers restart";
  if (!Number.isInteger(s.digits) || s.digits < 1 || s.digits > 10) return "Digits must be between 1 and 10";
  if (s.withMonth && s.yearFormat === "NONE") return "Show the year as well as the month";
  // Restarting the count needs the date in the number, or the same number would come round again.
  if (s.reset === "YEARLY" && s.yearFormat === "NONE") return "Numbers that restart every year need the year in them";
  if (s.reset === "MONTHLY" && !s.withMonth) return "Numbers that restart every month need the month in them";
  return null;
}

/**
 * A reason the next number can't be set to `wanted`, or null. `current` is what the counter would give next and
 * `issued` how many numbers it has given out this period. Once any have been, no kind can go back below the last
 * one used, and tax documents can't skip ahead either, as that would leave a gap. Before then, any start is fine.
 */
export function nextNumberProblem(kind: DocKind, current: number, issued: number, wanted: number): string | null {
  if (!Number.isInteger(wanted) || wanted < 1 || wanted > 2_000_000_000) return "The next number must be a whole number from 1";
  if (wanted === current || issued === 0) return null;
  if (wanted < current) return `The next number can't go below ${current}: numbers up to ${current - 1} are already used`;
  if (isGapFree(kind)) return `${DOC_LABEL[kind]} must run with no gaps, so the next number stays at ${current} once one has been issued this period`;
  return null;
}
