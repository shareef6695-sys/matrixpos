import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { ErrorBanner, Pill } from "@/components/hq/ui";
import { assetAction } from "@/lib/server/actions/hq-assets";
import { bookValue, lastMonth, monthlyCharge } from "@/lib/hq/assets";
import { ASSET_STATUS } from "@/lib/hq/labels";
import { fmtBase } from "@/lib/hq/base";
import { fmtDate, londonDate } from "@/lib/dates";

export const metadata = { title: "Fixed asset" };

const Row = ({ k, v }: { k: string; v: React.ReactNode }) => (v ? <div className="flex justify-between gap-3 py-1"><dt className="text-slate-500">{k}</dt><dd className="text-end">{v}</dd></div> : null);

export default async function Asset({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const h = await requireHq("accounts.view");
  const { id } = await params;
  const { error } = await searchParams;
  const a = await db.hqAsset.findUnique({ where: { id }, include: { depreciation: { include: { run: true }, orderBy: { run: { period: "desc" } } } } });
  if (!a) notFound();
  const [accounts, banks] = await Promise.all([
    db.hqAccount.findMany({ where: { id: { in: [a.costAccountId, a.depAccountId, a.disposalBankId].filter((x): x is string => !!x) } }, select: { id: true, code: true, name: true } }),
    a.status === "ACTIVE" && h.can("accounts.edit") ? db.hqAccount.findMany({ where: { isBank: true, archived: false }, orderBy: { code: "asc" } }) : Promise.resolve([]),
  ]);
  const acct = (x: string | null) => { const r = accounts.find((y) => y.id === x); return r ? `${r.code} ${r.name}` : ""; };
  const charged = a.openingDepMinor + a.depreciation.reduce((n, d) => n + d.amountMinor, 0);
  const fn = { costMinor: a.costMinor, residualMinor: a.residualMinor, lifeMonths: a.lifeMonths, inService: londonDate(a.inServiceDate) };
  const gain = a.proceedsMinor != null ? a.proceedsMinor - (a.costMinor - charged) : null;
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/platform/accounts/assets" className="text-sm text-slate-500">← Fixed assets</Link>
          <h1 className="text-2xl font-bold tracking-tight">{a.name} <Pill s={a.status} map={ASSET_STATUS} /></h1>
          <p className="text-sm text-slate-500"><span className="font-mono">{a.number}</span> · bought {fmtDate(a.purchaseDate)}{a.supplierName && ` from ${a.supplierName}`}{a.location && ` · ${a.location}`}</p>
        </div>
        {h.can("accounts.edit") && (
          <div className="flex gap-2">
            <Link href={`/platform/accounts/assets/${a.id}/edit`} className="btn-secondary">Edit</Link>
            {a.status === "DISPOSED" && <form action={assetAction}><input type="hidden" name="id" value={a.id} /><input type="hidden" name="op" value="undispose" /><button className="btn-secondary text-red-700">Undo disposal</button></form>}
            {a.status === "ACTIVE" && !a.depreciation.length && <form action={assetAction}><input type="hidden" name="id" value={a.id} /><input type="hidden" name="op" value="delete" /><button className="btn-secondary text-red-700">Delete</button></form>}
          </div>
        )}
      </div>
      <ErrorBanner error={error} />
      <div className="grid gap-4 lg:grid-cols-3">
        <dl className="card text-sm">
          <Row k="Cost" v={<b>{fmtBase(a.costMinor)}</b>} />
          <Row k="Worth at end of life" v={a.residualMinor ? fmtBase(a.residualMinor) : null} />
          <Row k="Depreciation charged" v={fmtBase(charged)} />
          {a.openingDepMinor > 0 && <Row k="of which before the register" v={fmtBase(a.openingDepMinor)} />}
          <Row k="Book value" v={<b>{fmtBase(bookValue({ costMinor: a.costMinor, chargedMinor: charged }))}</b>} />
        </dl>
        <dl className="card text-sm">
          <Row k="Account" v={acct(a.costAccountId)} /><Row k="Depreciation account" v={acct(a.depAccountId)} />
          <Row k="In use from" v={fmtDate(a.inServiceDate)} />
          <Row k="Useful life" v={`${a.lifeMonths / 12} years, to ${lastMonth(fn)}`} />
          <Row k="A month" v={fmtBase(monthlyCharge(fn))} />
          <Row k="Serial number" v={a.serialNo} />
        </dl>
        {a.status === "DISPOSED" ? (
          <dl className="card text-sm">
            <div className="mb-1 font-semibold">{a.proceedsMinor ? "Sold" : "Scrapped"} {a.disposedOn && fmtDate(a.disposedOn)}</div>
            <Row k="For" v={fmtBase(a.proceedsMinor ?? 0)} />
            <Row k="Into" v={acct(a.disposalBankId)} />
            {gain != null && <Row k={gain >= 0 ? "Profit" : "Loss"} v={fmtBase(Math.abs(gain))} />}
            <Row k="Note" v={a.disposalNote} />
          </dl>
        ) : h.can("accounts.edit") ? (
          <form action={assetAction} className="card space-y-2 text-sm">
            <div className="font-semibold">Sell or scrap it</div>
            <input type="hidden" name="id" value={a.id} /><input type="hidden" name="op" value="dispose" />
            <div><label className="label">Date</label><input name="date" type="date" className="input" defaultValue={londonDate()} /></div>
            <div><label className="label">Sold for (blank if scrapped)</label><input name="proceeds" className="input" inputMode="decimal" /></div>
            <div><label className="label">Paid into</label><select name="bankId" className="input">{banks.map((b) => <option key={b.id} value={b.id}>{b.code} {b.name}</option>)}</select></div>
            <div><label className="label">Note</label><input name="note" className="input" maxLength={500} /></div>
            <button className="btn-secondary">Record disposal</button>
            <p className="text-xs text-slate-500">No depreciation is charged in the month it goes. A sale may need an invoice for VAT: raise one as usual and leave the sale price blank here if the invoice already brings the money in.</p>
          </form>
        ) : null}
      </div>
      <h2 className="mb-2 mt-6 font-semibold">Depreciation</h2>
      <div className="card overflow-x-auto p-0">
        <table className="table text-sm">
          <thead><tr><th>Month</th><th className="text-end">Charged</th></tr></thead>
          <tbody>
            {a.depreciation.map((d) => <tr key={d.id}><td>{d.run.period}</td><td className="text-end tabular-nums">{fmtBase(d.amountMinor)}</td></tr>)}
            {!a.depreciation.length && <tr><td colSpan={2} className="text-center text-slate-500">None charged yet.</td></tr>}
          </tbody>
        </table>
      </div>
      {a.notes && <div className="card mt-6 whitespace-pre-line text-sm">{a.notes}</div>}
    </div>
  );
}
