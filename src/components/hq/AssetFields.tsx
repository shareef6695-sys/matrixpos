import type { HqAsset } from "@prisma/client";
import { minorToInput } from "@/lib/hq/money";
import { baseCurrency } from "@/lib/hq/base";
import { londonDate } from "@/lib/dates";

type Acc = { id: string; code: string; name: string };

/** The fixed asset form. Once depreciation has been charged, only the description can change. */
export function AssetFields({ a, cost, dep, locked, defaults, classes = [] }: { a?: HqAsset | null; cost: Acc[]; dep: Acc[]; locked?: boolean; defaults?: { costAccountId?: string; depAccountId?: string; lifeYears?: number }; classes?: { id: string; name: string }[] }) {
  const cur = baseCurrency();
  const d = (x: Date | null | undefined) => (x ? londonDate(x) : "");
  return (
    <>
      {a && <input type="hidden" name="id" value={a.id} />}
      <div className="card grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2"><label className="label">What it is</label><input name="name" className="input" required maxLength={200} defaultValue={a?.name} placeholder="e.g. Dell Latitude 7450 laptop" /></div>
        <div><label className="label">Serial number</label><input name="serialNo" className="input" maxLength={120} defaultValue={a?.serialNo ?? ""} /></div>
        <div><label className="label">Where it is, or who has it</label><input name="location" className="input" maxLength={200} defaultValue={a?.location ?? ""} /></div>
        <div><label className="label">Bought from</label><input name="supplierName" className="input" maxLength={200} defaultValue={a?.supplierName ?? ""} /></div>
      </div>
      {locked ? (
        <p className="mt-4 text-sm text-slate-600">Depreciation has been charged on this asset, so its cost, life and accounts can&apos;t change. To correct them, undo those depreciation months first.</p>
      ) : (
        <div className="card mt-4 grid gap-3 sm:grid-cols-2">
          {classes.length > 0 && (
            <div className="sm:col-span-2"><label className="label">Asset class (sets its accounts and where its depreciation goes)</label>
              <select name="classId" className="input" defaultValue={a?.classId ?? ""}><option value="">No class: use the accounts below</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
            </div>
          )}
          <div><label className="label">Fixed asset account</label>
            <select name="costAccountId" className="input" defaultValue={a?.costAccountId ?? defaults?.costAccountId}>{cost.map((x) => <option key={x.id} value={x.id}>{x.code} {x.name}</option>)}</select>
          </div>
          <div><label className="label">Its depreciation account</label>
            <select name="depAccountId" className="input" defaultValue={a?.depAccountId ?? defaults?.depAccountId}>{dep.map((x) => <option key={x.id} value={x.id}>{x.code} {x.name}</option>)}</select>
          </div>
          <div><label className="label">Bought on</label><input name="purchaseDate" type="date" className="input" required defaultValue={d(a?.purchaseDate)} /></div>
          <div><label className="label">First used on (blank = bought on)</label><input name="inServiceDate" type="date" className="input" defaultValue={d(a?.inServiceDate)} /></div>
          <div><label className="label">Cost ({cur}, without VAT you can reclaim)</label><input name="cost" className="input" inputMode="decimal" required defaultValue={a ? minorToInput(a.costMinor, cur) : ""} /></div>
          <div><label className="label">Useful life (years){classes.length > 0 && ", blank = the class's"}</label><input name="lifeYears" className="input" inputMode="decimal" required={!classes.length} defaultValue={a ? String(a.lifeMonths / 12) : String(defaults?.lifeYears ?? 3)} /></div>
          <div><label className="label">Worth at the end of its life (blank = nothing)</label><input name="residual" className="input" inputMode="decimal" defaultValue={a?.residualMinor ? minorToInput(a.residualMinor, cur) : ""} /></div>
          <div><label className="label">Depreciation already in the books before this register (blank = none)</label><input name="openingDep" className="input" inputMode="decimal" defaultValue={a?.openingDepMinor ? minorToInput(a.openingDepMinor, cur) : ""} /></div>
          <p className="text-xs text-slate-500 sm:col-span-2">The register doesn&apos;t post the purchase: enter the supplier&apos;s bill (or a journal) to the fixed asset account as usual. Straight-line depreciation starts in the month it was first used.</p>
        </div>
      )}
      <div className="card mt-4"><label className="label">Notes</label><textarea name="notes" className="input" rows={2} maxLength={4000} defaultValue={a?.notes ?? ""} /></div>
      <div className="mt-4" />
    </>
  );
}
