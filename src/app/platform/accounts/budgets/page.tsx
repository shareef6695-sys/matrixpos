import Link from "next/link";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { PageHeader } from "@/components/admin";
import { ActionForm } from "@/components/FormMessage";
import { createBudget } from "@/lib/server/actions/hq-assets";
import { companyYear } from "@/lib/server/hq-vat";
import { addMonths } from "@/lib/hq/assets";
import { fmtBase } from "@/lib/hq/base";

export const metadata = { title: "Budgets" };

export default async function Budgets() {
  const h = await requireHq("accounts.view");
  const [budgets, year] = await Promise.all([
    db.hqBudget.findMany({ orderBy: [{ startPeriod: "desc" }, { name: "asc" }], include: { lines: { select: { amountMinor: true, accountId: true } } } }),
    companyYear(),
  ]);
  const types = new Map((await db.hqAccount.findMany({ where: { type: { in: ["INCOME", "EXPENSE"] } }, select: { id: true, type: true } })).map((a) => [a.id, a.type]));
  const thisYear = year.start.slice(0, 7);
  const suggested = budgets.some((b) => b.startPeriod === thisYear) ? addMonths(thisYear, 12) : thisYear;
  return (
    <div>
      <PageHeader title="Budgets" sub="What you expect to earn and spend each month, by account, and how the year is going against it." />
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Budget</th><th>Year</th><th className="text-end">Income</th><th className="text-end">Costs</th><th className="text-end">Profit</th></tr></thead>
          <tbody>
            {budgets.map((b) => {
              const inc = b.lines.filter((l) => types.get(l.accountId) === "INCOME").reduce((n, l) => n + l.amountMinor, 0);
              const cost = b.lines.filter((l) => types.get(l.accountId) === "EXPENSE").reduce((n, l) => n + l.amountMinor, 0);
              return (
                <tr key={b.id}>
                  <td><Link href={`/platform/accounts/budgets/${b.id}`} className="font-semibold text-violet-700">{b.name}</Link></td>
                  <td>{b.startPeriod} to {addMonths(b.startPeriod, 11)}</td>
                  <td className="text-end tabular-nums">{fmtBase(inc)}</td><td className="text-end tabular-nums">{fmtBase(cost)}</td><td className="text-end font-semibold tabular-nums">{fmtBase(inc - cost)}</td>
                </tr>
              );
            })}
            {!budgets.length && <tr><td colSpan={5} className="text-center text-slate-500">No budgets yet.</td></tr>}
          </tbody>
        </table>
      </div>
      {h.can("accounts.edit") && (
        <div className="card mt-6 max-w-2xl">
          <div className="mb-2 font-semibold">New budget</div>
          <ActionForm action={createBudget} className="grid gap-3 sm:grid-cols-3" submit="Create">
            <div><label className="label">Name</label><input name="name" className="input" defaultValue="Budget" maxLength={120} /></div>
            <div><label className="label">First month</label><input name="startPeriod" type="month" className="input" defaultValue={suggested} /></div>
            <div><label className="label">Start from</label>
              <select name="copyFrom" className="input"><option value="">Blank</option>{budgets.map((b) => <option key={b.id} value={b.id}>Copy {b.name} {b.startPeriod}</option>)}</select>
            </div>
          </ActionForm>
        </div>
      )}
    </div>
  );
}
