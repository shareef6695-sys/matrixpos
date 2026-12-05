import { mappingPickerData } from "@/lib/server/hq-mapping";
import { AccountPick, type PickAccount } from "@/components/hq/AccountPick";
import Link from "next/link";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { PageHeader } from "@/components/admin";
import { ActionForm } from "@/components/FormMessage";
import { saveWarehouse } from "@/lib/server/actions/hq-warehouses";
import { WAREHOUSE_KIND_LABEL } from "@/lib/hq/warehouses";
import { milli, stockValue } from "@/lib/hq/stock";
import { fmtBase } from "@/lib/hq/base";

export const metadata = { title: "Warehouses, branches and vans" };

type Place = { id: string; code: string; name: string; kind: string; address: string | null; keeperId: string | null; isDefault: boolean; active: boolean; stockAccountId: string | null };
type Books = { accounts: PickAccount[] } | null;

function Fields({ w, people, books }: { w?: Place; people: { id: string; name: string }[]; books: Books }) {
  return (
    <>
      {w && <input type="hidden" name="id" value={w.id} />}
      <div className="grid gap-3 sm:grid-cols-[1fr_120px_140px]">
        <div><label className="label">Name</label><input name="name" className="input" defaultValue={w?.name} maxLength={80} required placeholder="e.g. Jeddah branch, Van 2" /></div>
        <div><label className="label">Code</label><input name="code" className="input font-mono uppercase" defaultValue={w?.code} maxLength={12} required placeholder="JED" /></div>
        <div><label className="label">Kind</label><select name="kind" className="input" defaultValue={w?.kind ?? "WAREHOUSE"}><option value="WAREHOUSE">Warehouse</option><option value="BRANCH">Branch</option><option value="VAN">Van</option></select></div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label">Address or plate number (optional)</label><input name="address" className="input" defaultValue={w?.address ?? ""} maxLength={300} /></div>
        <div><label className="label">In charge (optional)</label><select name="keeperId" className="input" defaultValue={w?.keeperId ?? ""}><option value="">Nobody set</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
      </div>
      {books && <AccountPick name="stockAccountId" label="Inventory account for stock kept here" kind="stock" accounts={books.accounts} value={w?.stockAccountId} defaultLabel="each item's own" />}
      <div className="flex flex-wrap gap-4 text-sm">
        <label className="flex items-center gap-1"><input type="checkbox" name="isDefault" defaultChecked={w?.isDefault} /> Default place for goods in and out</label>
        {w && <label className="flex items-center gap-1"><input type="checkbox" name="active" defaultChecked={w.active} /> In use</label>}
      </div>
    </>
  );
}

export default async function Warehouses() {
  const h = await requireHq("stock.view");
  const [places, held, members] = await Promise.all([
    db.hqWarehouse.findMany({ where: { kind: { not: "TRANSIT" } }, orderBy: [{ active: "desc" }, { isDefault: "desc" }, { kind: "asc" }, { name: "asc" }] }),
    db.hqItemStock.findMany({ where: { onHand: { not: 0 } }, include: { item: { select: { avgCostMinor: true } } } }),
    db.hqMember.findMany({ include: { user: { select: { id: true, name: true, active: true } } } }),
  ]);
  const books: Books = h.can("accounts.edit") ? { accounts: (await mappingPickerData()).all } : null;
  const people = members.filter((m) => m.user.active).map((m) => ({ id: m.user.id, name: m.user.name ?? "" })).sort((a, b) => a.name.localeCompare(b.name));
  const names = new Map(members.map((m) => [m.user.id, m.user.name]));
  const totals = new Map<string, { items: number; value: number }>();
  for (const r of held) {
    const t = totals.get(r.warehouseId) ?? { items: 0, value: 0 };
    t.items++; t.value += stockValue(milli(r.onHand), r.item.avgCostMinor);
    totals.set(r.warehouseId, t);
  }
  const transitId = (await db.hqWarehouse.findFirst({ where: { kind: "TRANSIT" }, select: { id: true } }))?.id;
  const onTheWay = transitId ? totals.get(transitId) : undefined;
  const edit = h.can("stock.edit");
  return (
    <div>
      <Link href="/platform/stock" className="text-sm text-slate-500">← Stock</Link>
      <PageHeader title="Warehouses, branches and vans" sub="Every place stock is kept. Goods received, deliveries and stock counts each say which place; transfers move stock between them. Each item keeps one average cost across all places."
        actions={edit ? <Link href="/platform/stock/transfers/new" className="btn-primary">Move stock</Link> : null} />
      <div className="grid gap-6 xl:grid-cols-[1fr_420px]">
        <div className="space-y-3">
          {places.map((w) => {
            const t = totals.get(w.id);
            return (
              <div key={w.id} className={`card ${w.active ? "" : "opacity-60"}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`/platform/stock?w=${w.id}`} className="text-lg font-semibold text-violet-700">{w.name}</Link>
                  <span className="badge bg-slate-100 font-mono text-xs">{w.code}</span>
                  <span className="badge bg-slate-100 text-xs">{WAREHOUSE_KIND_LABEL[w.kind]}</span>
                  {w.isDefault && <span className="badge bg-violet-100 text-xs text-violet-800">Default</span>}
                  {!w.active && <span className="badge bg-slate-200 text-xs">Not in use</span>}
                  <span className="ms-auto text-sm tabular-nums text-slate-600">{t ? `${t.items} item${t.items === 1 ? "" : "s"} · ${fmtBase(t.value)}` : "Empty"}</span>
                </div>
                {(w.address || w.keeperId) && <p className="mt-1 text-sm text-slate-500">{[w.address, w.keeperId ? `In charge: ${names.get(w.keeperId) ?? "someone"}` : null].filter(Boolean).join(" · ")}</p>}
                {edit && (
                  <details className="mt-2">
                    <summary className="cursor-pointer text-sm text-violet-700">Edit</summary>
                    <ActionForm action={saveWarehouse} className="mt-3 space-y-3" submit="Save"><Fields w={w} people={people} books={books} /></ActionForm>
                  </details>
                )}
              </div>
            );
          })}
          {onTheWay && <p className="text-sm text-slate-600">On its way between places: {onTheWay.items} item{onTheWay.items === 1 ? "" : "s"}, {fmtBase(onTheWay.value)}. See <Link href="/platform/stock/transfers?f=IN_TRANSIT" className="text-violet-700">transfers on their way</Link>.</p>}
        </div>
        {edit && (
          <div className="card h-fit">
            <h2 className="mb-3 font-semibold">Add a place</h2>
            <ActionForm action={saveWarehouse} className="space-y-3" submit="Add" reset><Fields people={people} books={books} /></ActionForm>
          </div>
        )}
      </div>
    </div>
  );
}
