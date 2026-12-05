import Link from "next/link";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { PageHeader, Stat } from "@/components/admin";
import { committedStock, warehouseOptions } from "@/lib/server/hq-stock";
import { available, fmtQty, fromMilli, milli, needsReorder, stockValue } from "@/lib/hq/stock";
import { fmtBase } from "@/lib/hq/base";

export const metadata = { title: "Stock" };

export default async function Stock({ searchParams }: { searchParams: Promise<{ serial?: string; f?: string; w?: string }> }) {
  const h = await requireHq("stock.view");
  const { serial: q, f, w } = await searchParams;
  const places = await warehouseOptions();
  const place = places.find((p) => p.id === w);
  if (place) return <PlaceStock place={place} places={places} low={f === "low"} canEdit={h.can("stock.edit")} />;
  const [items, committed] = await Promise.all([
    db.hqItem.findMany({ where: { trackStock: true }, orderBy: [{ active: "desc" }, { name: "asc" }] }),
    committedStock(),
  ]);
  const rows = items.map((i) => {
    const onHand = milli(i.onHand), promised = committed.get(i.id) ?? 0, free = available(onHand, promised);
    return { i, onHand, promised, free, value: stockValue(onHand, i.avgCostMinor), low: needsReorder(free, i.reorderLevel) };
  }).filter((r) => (f === "low" ? r.low : true));
  const total = rows.reduce((n, r) => n + r.value, 0);
  // The stock account in the books should match (it won't if someone posts a journal to it by hand).
  const account = await db.hqAccount.findFirst({ where: { systemKey: "STOCK" }, select: { id: true } });
  const sums = account ? await db.hqJournalLine.aggregate({ where: { accountId: account.id }, _sum: { debitPence: true, creditPence: true } }) : null;
  const books = (sums?._sum.debitPence ?? 0) - (sums?._sum.creditPence ?? 0);
  const allValue = f === "low" ? null : total;
  const low = rows.filter((r) => r.low).length;
  const term = q?.trim().slice(0, 60);
  const found = term ? await db.hqSerial.findMany({ where: { serial: { contains: term, mode: "insensitive" } }, include: { item: { select: { id: true, name: true } } }, take: 50, orderBy: { serial: "asc" } }) : [];
  const [deliveries, clients] = term && found.length ? await Promise.all([
    db.hqDeliveryNote.findMany({ where: { id: { in: found.map((s) => s.deliveryId).filter((x): x is string => !!x) } }, select: { id: true, number: true, date: true } }),
    db.hqClient.findMany({ where: { id: { in: found.map((s) => s.clientId).filter((x): x is string => !!x) } }, select: { id: true, name: true } }),
  ]) : [[], []];
  return (
    <div>
      <PageHeader title="Stock" sub="Hardware and MEP materials in the warehouse, at average cost. Goods come in on goods received and go out on delivery notes."
        actions={h.can("stock.edit") || h.can("catalogue.edit") ? <>
          {h.can("stock.edit") && <><Link href="/platform/stock/transfers/new" className="btn-secondary">Move stock</Link><Link href="/platform/stock/receive" className="btn-primary">Receive goods</Link><Link href="/platform/stock/receive?opening=1" className="btn-secondary">Opening stock</Link></>}
          {h.can("catalogue.edit") && <Link href="/platform/stock/import" className="btn-secondary">Bulk upload items</Link>}
        </> : null} />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Stat label="Stock value" value={fmtBase(total)} sub={`${rows.length} stock item${rows.length === 1 ? "" : "s"}${allValue !== null && allValue !== books ? ` · the books say ${fmtBase(books)}` : ""}`} />
        <Stat label="To reorder" value={String(low)} sub="free stock at or under its reorder level" />
        <form className="card" action="/platform/stock">
          <label className="label" htmlFor="serial">Find a serial number</label>
          <div className="flex gap-2"><input id="serial" name="serial" className="input font-mono" defaultValue={term} placeholder="e.g. SN12345" /><button className="btn-secondary">Find</button></div>
        </form>
      </div>
      {term && (
        <div className="card mb-4">
          <h2 className="mb-2 font-semibold">Serial numbers matching “{term}”</h2>
          {found.map((s) => {
            const dn = deliveries.find((d) => d.id === s.deliveryId), cl = clients.find((c) => c.id === s.clientId);
            return (
              <div key={s.id} className="flex flex-wrap items-center gap-3 border-b border-slate-100 py-1.5 text-sm last:border-0">
                <span className="font-mono font-semibold">{s.serial}</span>
                <Link href={`/platform/stock/${s.item.id}`} className="text-violet-700">{s.item.name}</Link>
                <span className="badge bg-slate-100">{s.status === "IN_STOCK" ? "In stock" : s.status === "DELIVERED" ? "Delivered" : "Written off"}</span>
                {cl && <Link href={`/platform/clients/${cl.id}`} className="text-violet-700">{cl.name}</Link>}
                {dn && <Link href={`/platform/deliveries/${dn.id}`} className="font-mono text-xs text-violet-700">{dn.number}</Link>}
              </div>
            );
          })}
          {!found.length && <p className="text-sm text-slate-500">No serial number like that.</p>}
        </div>
      )}
      <div className="mb-3 flex flex-wrap gap-2">
        <Link href="/platform/stock" className={`badge px-3 py-1.5 text-sm ${f !== "low" ? "bg-violet-700 text-white" : "bg-white ring-1 ring-slate-200"}`}>All</Link>
        <Link href="/platform/stock?f=low" className={`badge px-3 py-1.5 text-sm ${f === "low" ? "bg-violet-700 text-white" : "bg-white ring-1 ring-slate-200"}`}>To reorder</Link>
        <PlaceChips places={places} />
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Item</th><th>Code</th><th className="text-end">On hand</th><th className="text-end">On orders</th><th className="text-end">Free to sell</th><th className="text-end">Reorder at</th><th className="text-end">Average cost</th><th className="text-end">Value</th></tr></thead>
          <tbody>
            {rows.map(({ i, onHand, promised, free, value, low: l }) => (
              <tr key={i.id} className={i.active ? "" : "opacity-60"}>
                <td><Link href={`/platform/stock/${i.id}`} className="font-semibold text-violet-700">{i.name}</Link>{i.serialized && <span className="badge ms-2 bg-slate-100 text-xs">serials</span>}</td>
                <td className="font-mono text-xs">{i.sku}</td>
                <td className="text-end tabular-nums">{fromMilli(onHand)}</td>
                <td className="text-end tabular-nums">{promised ? fromMilli(promised) : ""}</td>
                <td className={`text-end tabular-nums ${free < 0 ? "font-semibold text-red-700" : l ? "font-semibold text-amber-700" : ""}`}>{fromMilli(free)}</td>
                <td className="text-end tabular-nums">{i.reorderLevel != null ? fmtQty(i.reorderLevel) : ""}</td>
                <td className="text-end tabular-nums">{fmtBase(i.avgCostMinor)}</td>
                <td className="text-end tabular-nums">{fmtBase(value)}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={8} className="text-center text-slate-500">{f === "low" ? "Nothing to reorder." : <>No stock items yet. Upload many at once with <Link href="/platform/stock/import" className="text-violet-700">Bulk upload items</Link>, add one under <Link href="/platform/catalogue" className="text-violet-700">Items and services</Link>, or with “Create new item” when you receive goods or raise a purchase order.</>}</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

type Place = Awaited<ReturnType<typeof warehouseOptions>>[number];

function PlaceChips({ places, current }: { places: Place[]; current?: string }) {
  if (places.length < 2) return <Link href="/platform/stock/warehouses" className="ms-auto text-sm text-violet-700">Warehouses, branches and vans</Link>;
  return (
    <>
      <span className="ms-2 self-center text-sm text-slate-400">|</span>
      {places.map((p) => <Link key={p.id} href={`/platform/stock?w=${p.id}`} className={`badge px-3 py-1.5 text-sm ${current === p.id ? "bg-violet-700 text-white" : "bg-white ring-1 ring-slate-200"}`}>{p.name}</Link>)}
      <Link href="/platform/stock/warehouses" className="ms-auto self-center text-sm text-violet-700">Manage places</Link>
    </>
  );
}

/** Stock at one warehouse, branch or van. */
async function PlaceStock({ place, places, low, canEdit }: { place: Place; places: Place[]; low: boolean; canEdit: boolean }) {
  const held = await db.hqItemStock.findMany({ where: { warehouseId: place.id, OR: [{ onHand: { not: 0 } }, { reorderLevel: { not: null } }] }, include: { item: true } });
  const rows = held.map((r) => ({ r, qty: milli(r.onHand), short: r.reorderLevel != null && milli(r.onHand) <= milli(r.reorderLevel) }))
    .filter((x) => (low ? x.short : true)).sort((a, b) => a.r.item.name.localeCompare(b.r.item.name));
  const value = rows.reduce((n, x) => n + stockValue(x.qty, x.r.item.avgCostMinor), 0);
  const base = `/platform/stock?w=${place.id}`;
  return (
    <div>
      <Link href="/platform/stock" className="text-sm text-slate-500">← All stock</Link>
      <PageHeader title={place.name} sub="Stock kept here, at average cost. The reorder column is what this place should keep, set on each stock item."
        actions={canEdit ? <><Link href={`/platform/stock/transfers/new?to=${place.id}`} className="btn-primary">Send stock here</Link><Link href={`/platform/stock/transfers/new?to=${place.id}&fill=1`} className="btn-secondary">Top up what&apos;s short</Link><Link href={`/platform/stock/transfers/new?from=${place.id}`} className="btn-secondary">Move stock out</Link></> : null} />
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <Stat label="Stock value here" value={fmtBase(value)} sub={`${rows.length} item${rows.length === 1 ? "" : "s"}`} />
        <Stat label="To top up" value={String(rows.filter((x) => x.short).length)} sub="at or under what this place should keep" />
      </div>
      <div className="mb-3 flex flex-wrap gap-2">
        <Link href={base} className={`badge px-3 py-1.5 text-sm ${!low ? "bg-violet-700 text-white" : "bg-white ring-1 ring-slate-200"}`}>All here</Link>
        <Link href={`${base}&f=low`} className={`badge px-3 py-1.5 text-sm ${low ? "bg-violet-700 text-white" : "bg-white ring-1 ring-slate-200"}`}>To top up</Link>
        <PlaceChips places={places} current={place.id} />
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Item</th><th>Code</th><th className="text-end">On hand here</th><th className="text-end">Keep at least</th><th className="text-end">Average cost</th><th className="text-end">Value</th></tr></thead>
          <tbody>
            {rows.map(({ r, qty, short }) => (
              <tr key={r.itemId}>
                <td><Link href={`/platform/stock/${r.itemId}`} className="font-semibold text-violet-700">{r.item.name}</Link></td>
                <td className="font-mono text-xs">{r.item.sku}</td>
                <td className={`text-end tabular-nums ${short ? "font-semibold text-amber-700" : ""}`}>{fromMilli(qty)}</td>
                <td className="text-end tabular-nums">{r.reorderLevel != null ? fmtQty(r.reorderLevel) : ""}</td>
                <td className="text-end tabular-nums">{fmtBase(r.item.avgCostMinor)}</td>
                <td className="text-end tabular-nums">{fmtBase(stockValue(qty, r.item.avgCostMinor))}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={6} className="text-center text-slate-500">{low ? "Nothing to top up here." : "No stock here yet. Send some with a transfer."}</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
