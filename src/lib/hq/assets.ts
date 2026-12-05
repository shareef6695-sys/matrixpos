// Fixed assets and budgets (ERP phase 5): pure functions, unit tested. Money in the books' minor units.
import { allocate } from "@/lib/pos/money";
import type { HqLineDraft } from "./books";

/** Months from `from` to `to` (YYYY-MM), counting both: 2026-01 to 2026-03 is 3. 0 if `to` is before `from`. */
export function monthsThrough(from: string, to: string) {
  const n = (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7)) + 1;
  return Math.max(0, n);
}

/** The period `n` months after `p` (YYYY-MM). */
export function addMonths(p: string, n: number) {
  const t = Number(p.slice(0, 4)) * 12 + Number(p.slice(5, 7)) - 1 + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
}

export interface AssetForDep {
  costMinor: number; residualMinor: number; lifeMonths: number;
  inService: string; // YYYY-MM-DD
  disposedOn?: string | null;
  /** Depreciation charged so far: opening (before the register) plus every month posted. */
  chargedMinor: number;
}

export const depreciable = (a: Pick<AssetForDep, "costMinor" | "residualMinor">) => Math.max(0, a.costMinor - a.residualMinor);

/**
 * Straight-line depreciation for a month. It starts in the month the asset went into use, and spreads cost less
 * residual value evenly over its life. Each month brings the total charged up to where the schedule says it should
 * be by the month's end, so a month that was missed is caught up and the last month takes any rounding. Nothing is
 * charged in or after the month it was sold or scrapped.
 */
export function depreciationFor(a: AssetForDep, period: string) {
  if (a.disposedOn && a.disposedOn.slice(0, 7) <= period) return 0;
  const n = monthsThrough(a.inService.slice(0, 7), period);
  if (!n || a.lifeMonths <= 0) return 0;
  const total = depreciable(a);
  const target = Math.round((total * Math.min(n, a.lifeMonths)) / a.lifeMonths);
  return Math.max(0, Math.min(total - a.chargedMinor, target - a.chargedMinor));
}

/** The usual monthly charge. */
export const monthlyCharge = (a: Pick<AssetForDep, "costMinor" | "residualMinor" | "lifeMonths">) => (a.lifeMonths > 0 ? Math.round(depreciable(a) / a.lifeMonths) : 0);

/** Net book value: cost less depreciation charged. */
export const bookValue = (a: Pick<AssetForDep, "costMinor" | "chargedMinor">) => a.costMinor - a.chargedMinor;

/** When it will be fully depreciated (the last month of its life). */
export const lastMonth = (a: Pick<AssetForDep, "inService" | "lifeMonths">) => addMonths(a.inService.slice(0, 7), a.lifeMonths - 1);

const signed = (account: HqLineDraft["account"], amount: number, description?: string): HqLineDraft =>
  amount >= 0 ? { account, debit: amount, credit: 0, description } : { account, debit: 0, credit: -amount, description };
const nonZero = (lines: HqLineDraft[]) => lines.filter((l) => l.debit !== 0 || l.credit !== 0);

/**
 * A month's depreciation: Dr the depreciation charge (the asset class's account, or 6900 Depreciation) / Cr each
 * category's accumulated depreciation account.
 */
export function depreciationJournal(lines: { depAccountId: string; amountMinor: number; expenseAccountId?: string | null }[], period: string): HqLineDraft[] {
  const by = new Map<string, number>(), charge = new Map<string, number>();
  for (const l of lines) {
    by.set(l.depAccountId, (by.get(l.depAccountId) ?? 0) + l.amountMinor);
    const e = l.expenseAccountId ?? "";
    charge.set(e, (charge.get(e) ?? 0) + l.amountMinor);
  }
  return nonZero([
    ...[...charge].map(([id, amount]) => signed(id ? { id } : { key: "DEPRECIATION" }, amount, `Depreciation for ${period}`)),
    ...[...by].map(([id, amount]) => signed({ id }, -amount, "Accumulated depreciation")),
  ]);
}

/**
 * Selling or scrapping an asset: the proceeds come in (if any), its cost and the depreciation charged on it come
 * out, and the difference is the profit or loss (4920).
 */
export function disposalJournal(o: { costAccountId: string; depAccountId: string; costMinor: number; chargedMinor: number; proceedsMinor: number; bankId?: string | null; disposalAccountId?: string | null }): HqLineDraft[] {
  const gain = o.proceedsMinor - (o.costMinor - o.chargedMinor);
  return nonZero([
    ...(o.proceedsMinor && o.bankId ? [signed({ id: o.bankId }, o.proceedsMinor, "Sale proceeds")] : []),
    signed({ id: o.depAccountId }, o.chargedMinor, "Depreciation on the asset"),
    signed({ id: o.costAccountId }, -o.costMinor, "Asset cost"),
    signed(o.disposalAccountId ? { id: o.disposalAccountId } : { key: "ASSET_DISPOSAL" }, -gain, gain >= 0 ? "Profit on disposal" : "Loss on disposal"),
  ]);
}

/** The accumulated depreciation account that goes with a cost account: the next code, named "...depreciation". */
export function pairedDepAccount<T extends { code: string; name: string }>(cost: T, accounts: T[]): T | undefined {
  const next = String(Number(cost.code) + 1).padStart(cost.code.length, "0");
  return accounts.find((a) => a.code === next && /depreciation/i.test(a.name));
}

/** A useful life to suggest from the asset account's name. */
export function suggestedLife(accountName: string) {
  if (/computer|it |software|phone/i.test(accountName)) return 36;
  if (/vehicle|car|van/i.test(accountName)) return 60;
  if (/building|leasehold/i.test(accountName)) return 120;
  return 60;
}

// ---------------- Budgets ----------------

/** The 12 periods of a budget year. */
export const budgetPeriods = (start: string) => Array.from({ length: 12 }, (_, i) => addMonths(start, i));

/** A yearly amount spread over 12 months, adding up exactly. */
export const spread = (annualMinor: number) => allocate(annualMinor, Array(12).fill(1));

export interface BudgetRow { accountId: string; code: string; name: string; section: "INCOME" | "COS" | "OVERHEAD"; budget: number; actual: number }

/**
 * Budget against actual for a set of accounts. Variance is good-minus-bad: more income than budgeted, or less spent,
 * is positive.
 */
export function budgetVsActual(rows: BudgetRow[]) {
  const withVar = rows.map((r) => ({ ...r, variance: r.section === "INCOME" ? r.actual - r.budget : r.budget - r.actual, pct: r.budget ? Math.round(((r.actual - r.budget) / Math.abs(r.budget)) * 1000) / 10 : null }));
  const tot = (s: BudgetRow["section"]) => {
    const xs = withVar.filter((r) => r.section === s);
    return { budget: xs.reduce((n, r) => n + r.budget, 0), actual: xs.reduce((n, r) => n + r.actual, 0) };
  };
  const income = tot("INCOME"), cos = tot("COS"), overheads = tot("OVERHEAD");
  const gross = { budget: income.budget - cos.budget, actual: income.actual - cos.actual };
  const net = { budget: gross.budget - overheads.budget, actual: gross.actual - overheads.actual };
  return { rows: withVar, income, cos, overheads, gross, net };
}
