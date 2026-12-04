import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { deleteBudget } from "@/lib/server/actions/hq-assets";
import { tradingBalances } from "@/lib/server/hq-vat";
import { budgetPeriods, budgetVsActual, type BudgetRow } from "@/lib/hq/assets";
import { COST_OF_SALES_CODES } from "@/lib/hq/books";
import { periodDates } from "@/lib/hq/hr";
import { fmtBase } from "@/lib/hq/base";
import { addDays, londonDate, londonDayStart } from "@/lib/dates";

export const metadata = { title: "Budget against actual" };

export default async function Budget({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ from?: string; to?: string }> }) {
  const h = await requireHq("accounts.view");
  const { id } = await params;
  const sp = await searchParams;
  const b = await db.hqBudget.findUnique({ where: { id }, include: { lines: true } });
  if (!b) notFound();
  const periods = budgetPeriods(b.startPeriod);
  const now = londonDate().slice(0, 7);
  const from = periods.includes(sp.from ?? "") ? sp.from! : periods[0];
  const defaultTo = now < periods[0] ? periods[0] : now > periods[11] ? periods[11] : now;
  const to = periods.includes(sp.to ?? "") && sp.to! >= from ? sp.to! : defaultTo < from ? from : defaultTo;
  const inRange = (p: string) => p >= from && p <= to;
  const [accounts, balances] = await Promise.all([
    db.hqAccount.findMany({ where: { type: { in: ["INCOME", "EXPENSE"] } }, orderBy: { code: "asc" } }),
    tradingBalances({ gte: londonDayStart(periodDates(from).start), lt: londonDayStart(addDays(periodDates(to).end, 1)) }),
  ]);
  const budget = new Map<string, number>();
  for (const l of b.lines) if (inRange(l.period)) budget.set(l.accountId, (budget.get(l.accountId) ?? 0) + l.amountMinor);
  const rows: BudgetRow[] = accounts
    .map((a) => ({ accountId: a.id, code: a.code, name: a.name, section: (a.type === "INCOME" ? "INCOME" : COST_OF_SALES_CODES.has(a.code) ? "COS" : "OVERHEAD") as BudgetRow["section"], budget: budget.get(a.id) ?? 0, actual: balances.find((x) => x.id === a.id)?.balance ?? 0 }))
    .filter((r) => r.budget || r.actual);
  const r = budgetVsActual(rows);
  const V = ({ v }: { v: number }) => <span className={v < 0 ? "text-red-700" : v > 0 ? "text-emerald-700" : ""}>{fmtBase(v)}</span>;
  const section = (title: string, s: BudgetRow["section"], tot: { budget: number; actual: number }) => {
    const xs = r.rows.filter((x) => x.section === s);
    if (!xs.length) return null;
    const v = s === "INCOME" ? tot.actual - tot.budget : tot.budget - tot.actual;
    return (
      <>
        <tr><td colSpan={5} className="bg-slate-50 font-semibold">{title}</td></tr>
        {xs.map((x) => (
          <tr key={x.accountId}><td>{x.code} {x.name}</td><td className="text-end tabular-nums">{fmtBase(x.budget)}</td><td className="text-end tabular-nums">{fmtBase(x.actual)}</td>
            <td className="text-end tabular-nums"><V v={x.variance} /></td><td className="text-end tabular-nums text-slate-500">{x.pct == null ? "" : `${x.pct > 0 ? "+" : ""}${x.pct}%`}</td></tr>
        ))}
        <tr className="font-semibold"><td>Total {title.toLowerCase()}</td><td className="text-end tabular-nums">{fmtBase(tot.budget)}</td><td className="text-end tabular-nums">{fmtBase(tot.actual)}</td><td className="text-end tabular-nums"><V v={v} /></td><td /></tr>
      </>
    );
  };
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/platform/accounts/budgets" className="text-sm text-slate-500">← Budgets</Link>
          <h1 className="text-2xl font-bold tracking-tight">{b.name}: budget against actual</h1>
          <p className="text-sm text-slate-500">{periods[0]} to {periods[11]}. Variance in green is better than budget, in red worse.</p>
        </div>
        {h.can("accounts.edit") && (
          <div className="flex gap-2">
            <Link href={`/platform/accounts/budgets/${b.id}/edit`} className="btn-secondary">Change budget</Link>
            <form action={deleteBudget}><input type="hidden" name="id" value={b.id} /><button className="btn-secondary text-red-700">Delete</button></form>
          </div>
        )}
      </div>
      <form className="mb-4 flex flex-wrap items-end gap-2 print:hidden">
        <div><label className="label">From</label><select name="from" className="input" defaultValue={from}>{periods.map((p) => <option key={p}>{p}</option>)}</select></div>
        <div><label className="label">To</label><select name="to" className="input" defaultValue={to}>{periods.map((p) => <option key={p}>{p}</option>)}</select></div>
        <button className="btn-secondary">Show</button>
      </form>
      <div className="card overflow-x-auto p-0">
        <table className="table text-sm">
          <thead><tr><th>{from === to ? from : `${from} to ${to}`}</th><th className="text-end">Budget</th><th className="text-end">Actual</th><th className="text-end">Variance</th><th className="text-end">Against budget</th></tr></thead>
          <tbody>
            {section("Income", "INCOME", r.income)}
            {section("Cost of sales", "COS", r.cos)}
            {r.cos.budget || r.cos.actual ? <tr className="font-semibold"><td>Gross profit</td><td className="text-end tabular-nums">{fmtBase(r.gross.budget)}</td><td className="text-end tabular-nums">{fmtBase(r.gross.actual)}</td><td className="text-end tabular-nums"><V v={r.gross.actual - r.gross.budget} /></td><td /></tr> : null}
            {section("Overheads", "OVERHEAD", r.overheads)}
            <tr className="border-t-2 text-base font-bold"><td>Net profit</td><td className="text-end tabular-nums">{fmtBase(r.net.budget)}</td><td className="text-end tabular-nums">{fmtBase(r.net.actual)}</td><td className="text-end tabular-nums"><V v={r.net.actual - r.net.budget} /></td><td /></tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
