import "server-only";
// The dashboard's "at a glance" figures for those who can see the books (ERP phase 5).
import { db } from "./db";
import { hqBalances } from "./hq-books";
import { companyYear, tradingBalances } from "./hq-vat";
import { budgetPeriods } from "@/lib/hq/assets";
import { periodDates } from "@/lib/hq/hr";
import { addDays, londonDate, londonDayStart } from "@/lib/dates";

export async function glance(today = londonDate()) {
  const [balances, year, lastRun, budgets] = await Promise.all([
    hqBalances({ lt: londonDayStart(addDays(today, 1)) }),
    companyYear(today),
    db.hqPayRun.findFirst({ where: { status: { not: "DRAFT" } }, orderBy: { period: "desc" } }),
    db.hqBudget.findMany({ include: { lines: true } }),
  ]);
  const key = (k: string) => balances.find((b) => b.key === k)?.balance ?? 0;
  const cash = balances.filter((b) => b.isBank).reduce((n, b) => n + b.balance, 0);
  const fixedAssets = balances.filter((b) => b.type === "ASSET" && b.code < "1000").reduce((n, b) => n + b.balance, 0);
  // The budget for the year we're in (by its first month), year to date against the books.
  const now = today.slice(0, 7);
  const budget = budgets.find((b) => budgetPeriods(b.startPeriod).includes(now));
  let budgetYtd: { budget: number; actual: number; from: string; name: string; id: string } | null = null;
  if (budget) {
    const types = new Map((await db.hqAccount.findMany({ where: { type: { in: ["INCOME", "EXPENSE"] } }, select: { id: true, type: true } })).map((a) => [a.id, a.type]));
    const b = budget.lines.filter((l) => l.period <= now).reduce((n, l) => n + (types.get(l.accountId) === "INCOME" ? l.amountMinor : -l.amountMinor), 0);
    const t = await tradingBalances({ gte: londonDayStart(periodDates(budget.startPeriod).start), lt: londonDayStart(addDays(today, 1)) });
    const actual = t.filter((x) => x.type === "INCOME").reduce((n, x) => n + x.balance, 0) - t.filter((x) => x.type === "EXPENSE").reduce((n, x) => n + x.balance, 0);
    budgetYtd = { budget: b, actual, from: budget.startPeriod, name: budget.name, id: budget.id };
  }
  return {
    cash, owedToSuppliers: key("CREDITORS"), stock: key("STOCK"), fixedAssets, year,
    payroll: lastRun ? { period: lastRun.period, gross: lastRun.grossMinor, employer: lastRun.employerCostMinor, id: lastRun.id } : null,
    budgetYtd,
  };
}
