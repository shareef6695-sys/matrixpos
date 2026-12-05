import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { ActionForm } from "@/components/FormMessage";
import { saveBudget } from "@/lib/server/actions/hq-assets";
import { budgetPeriods } from "@/lib/hq/assets";
import { minorToInput } from "@/lib/hq/money";
import { baseCurrency } from "@/lib/hq/base";

export const metadata = { title: "Change budget" };

export default async function EditBudget({ params }: { params: Promise<{ id: string }> }) {
  await requireHq("accounts.edit");
  const { id } = await params;
  const b = await db.hqBudget.findUnique({ where: { id }, include: { lines: true } });
  if (!b) notFound();
  const accounts = await db.hqAccount.findMany({ where: { type: { in: ["INCOME", "EXPENSE"] }, OR: [{ archived: false }, { id: { in: b.lines.map((l) => l.accountId) } }] }, orderBy: { code: "asc" } });
  const periods = budgetPeriods(b.startPeriod);
  const cur = baseCurrency();
  const amt = new Map(b.lines.map((l) => [`${l.accountId}|${l.period}`, l.amountMinor]));
  const month = (p: string) => new Date(`${p}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" });
  return (
    <div>
      <Link href={`/platform/accounts/budgets/${b.id}`} className="text-sm text-slate-500">← {b.name}</Link>
      <h1 className="mb-1 text-2xl font-bold tracking-tight">Change {b.name}</h1>
      <p className="mb-4 text-sm text-slate-600">{periods[0]} to {periods[11]}, in {cur}. Type a yearly amount to spread it evenly, or fill in the months. Income and costs are both positive.</p>
      <ActionForm action={saveBudget} submit="Save budget">
        <input type="hidden" name="id" value={b.id} />
        <div className="mb-3 max-w-sm"><label className="label">Name</label><input name="name" className="input" defaultValue={b.name} maxLength={120} /></div>
        <div className="card mb-4 overflow-x-auto p-0">
          <table className="table text-xs">
            <thead><tr><th className="sticky start-0 bg-white">Account</th><th>Year (spread)</th>{periods.map((p) => <th key={p}>{month(p)}</th>)}</tr></thead>
            <tbody>
              {accounts.map((a) => (
                <tr key={a.id}>
                  <td className="sticky start-0 whitespace-nowrap bg-white">{a.code} {a.name}</td>
                  <td><input name={`a_${a.id}_year`} className="input w-24 py-1 text-xs" inputMode="decimal" /></td>
                  {periods.map((p, i) => { const v = amt.get(`${a.id}|${p}`); return <td key={p}><input name={`a_${a.id}_${i}`} className="input w-20 py-1 text-xs" inputMode="decimal" defaultValue={v ? minorToInput(v, cur) : ""} /></td>; })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </ActionForm>
    </div>
  );
}
