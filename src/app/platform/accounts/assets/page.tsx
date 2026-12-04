import Link from "next/link";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { PageHeader } from "@/components/admin";
import { ErrorBanner, Pill, Tabs } from "@/components/hq/ui";
import { ActionForm } from "@/components/FormMessage";
import { runDepreciation, undoDepreciationRun } from "@/lib/server/actions/hq-assets";
import { assetAccounts, chargedByAsset, chargedOf, previewDepreciation, registerCheck } from "@/lib/server/hq-assets";
import { addMonths, bookValue, monthlyCharge } from "@/lib/hq/assets";
import { ASSET_STATUS } from "@/lib/hq/labels";
import { fmtBase } from "@/lib/hq/base";
import { fmtDate, londonDate } from "@/lib/dates";

export const metadata = { title: "Fixed assets" };

export default async function Assets({ searchParams }: { searchParams: Promise<{ f?: string; error?: string }> }) {
  const h = await requireHq("accounts.view");
  const { f = "ACTIVE", error } = await searchParams;
  const status = f === "DISPOSED" ? "DISPOSED" : f === "all" ? undefined : "ACTIVE";
  const [assets, runs, { all }, check] = await Promise.all([
    db.hqAsset.findMany({ where: status ? { status } : {}, orderBy: { number: "asc" } }),
    db.hqDepreciationRun.findMany({ orderBy: { period: "desc" }, take: 24 }),
    assetAccounts(),
    registerCheck(),
  ]);
  const posted = await chargedByAsset(assets.map((a) => a.id));
  const acct = new Map(all.map((a) => [a.id, `${a.code} ${a.name}`]));
  const thisMonth = londonDate().slice(0, 7);
  const next = runs[0] ? addMonths(runs[0].period, 1) : thisMonth;
  const preview = await previewDepreciation(next);
  const totals = assets.reduce((t, a) => { const c = chargedOf(a, posted); return { cost: t.cost + a.costMinor, charged: t.charged + c, nbv: t.nbv + bookValue({ costMinor: a.costMinor, chargedMinor: c }) }; }, { cost: 0, charged: 0, nbv: 0 });
  const mismatched = check.filter((r) => r.register !== r.books);
  return (
    <div>
      <PageHeader title="Fixed assets" sub="Equipment, furniture and vehicles the business owns, depreciated straight line each month."
        actions={h.can("accounts.edit") ? <Link href="/platform/accounts/assets/new" className="btn-primary">Add an asset</Link> : null} />
      <ErrorBanner error={error} />
      {mismatched.length > 0 && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <div className="font-semibold">The register and the books don&apos;t agree</div>
          {mismatched.map((r) => <div key={r.account.id}>{r.account.code} {r.account.name}: register {fmtBase(r.register)}, books {fmtBase(r.books)}</div>)}
          <div className="mt-1 text-xs">Usually a bill to a fixed asset account that isn&apos;t in the register yet, or an asset added here whose bill hasn&apos;t been entered.</div>
        </div>
      )}
      <Tabs base="/platform/accounts/assets" current={status ?? "all"} tabs={[["ACTIVE", "In use"], ["DISPOSED", "Sold or scrapped"], ["all", "All"]]} />
      <div className="card overflow-x-auto p-0">
        <table className="table text-sm">
          <thead><tr><th>No.</th><th>Asset</th><th>Account</th><th>In use from</th><th className="text-end">Life</th><th className="text-end">Cost</th><th className="text-end">Depreciation</th><th className="text-end">Book value</th><th className="text-end">A month</th><th>Status</th></tr></thead>
          <tbody>
            {assets.map((a) => {
              const c = chargedOf(a, posted);
              return (
                <tr key={a.id}>
                  <td className="font-mono text-xs">{a.number}</td>
                  <td><Link href={`/platform/accounts/assets/${a.id}`} className="font-semibold text-violet-700">{a.name}</Link>{a.location && <span className="block text-xs text-slate-500">{a.location}</span>}</td>
                  <td className="text-slate-600">{acct.get(a.costAccountId)}</td><td>{fmtDate(a.inServiceDate)}</td>
                  <td className="text-end">{a.lifeMonths % 12 ? `${a.lifeMonths} mo` : `${a.lifeMonths / 12} yr`}</td>
                  <td className="text-end tabular-nums">{fmtBase(a.costMinor)}</td><td className="text-end tabular-nums">{fmtBase(c)}</td>
                  <td className="text-end font-semibold tabular-nums">{fmtBase(a.costMinor - c)}</td><td className="text-end tabular-nums text-slate-500">{a.status === "ACTIVE" && c < a.costMinor - a.residualMinor ? fmtBase(monthlyCharge(a)) : ""}</td>
                  <td><Pill s={a.status} map={ASSET_STATUS} /></td>
                </tr>
              );
            })}
            {!assets.length && <tr><td colSpan={10} className="text-center text-slate-500">No assets here yet.</td></tr>}
          </tbody>
          {assets.length > 1 && <tfoot><tr className="font-semibold"><td colSpan={5}>Total</td><td className="text-end tabular-nums">{fmtBase(totals.cost)}</td><td className="text-end tabular-nums">{fmtBase(totals.charged)}</td><td className="text-end tabular-nums">{fmtBase(totals.nbv)}</td><td colSpan={2} /></tr></tfoot>}
        </table>
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        {h.can("accounts.edit") && (
          <div className="card">
            <div className="mb-1 font-semibold">Monthly depreciation</div>
            <p className="mb-3 text-sm text-slate-600">
              {preview.length ? <>{next}: {fmtBase(preview.reduce((n, p) => n + p.amountMinor, 0))} on {preview.length} asset{preview.length === 1 ? "" : "s"}. Dr 6900 Depreciation / Cr each depreciation account, dated the month&apos;s last day.</> : `Nothing to depreciate for ${next}.`}
            </p>
            <ActionForm action={runDepreciation} className="flex items-end gap-2" submit="Post depreciation">
              <div><label className="label">Month</label><input name="period" type="month" className="input" defaultValue={next} /></div>
            </ActionForm>
          </div>
        )}
        <div className="card overflow-x-auto p-0">
          <div className="px-4 pt-3 font-semibold">Depreciation posted</div>
          <table className="table text-sm">
            <tbody>
              {runs.map((r, i) => (
                <tr key={r.id}><td>{r.period}</td><td className="text-end tabular-nums">{fmtBase(r.totalMinor)}</td>
                  <td className="text-end">{i === 0 && h.can("accounts.edit") && <form action={undoDepreciationRun}><input type="hidden" name="id" value={r.id} /><button className="text-xs text-red-700">Undo</button></form>}</td></tr>
              ))}
              {!runs.length && <tr><td className="text-slate-500">None yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
