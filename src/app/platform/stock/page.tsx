import Link from "next/link";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { PageHeader, Stat } from "@/components/admin";
import { committedStock } from "@/lib/server/hq-stock";
import { available, fmtQty, fromMilli, milli, needsReorder, stockValue } from "@/lib/hq/stock";
import { fmtBase } from "@/lib/hq/base";

export const metadata = { title: "Stock" };

export default async function Stock({ searchParams }: { searchParams: Promise<{ serial?: string; f?: string }> }) {
  const h = await requireHq("stock.view");
  const { serial: q, f } = await searchParams;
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
          {h.can("stock.edit") && <><Link href="/platform/stock/receive" className="btn-primary">Receive goods</Link><Link href="/platform/stock/receive?opening=1" className="btn-secondary">Opening stock</Link></>}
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
      <div className="mb-3 flex gap-2">
        <Link href="/platform/stock" className={`badge px-3 py-1.5 text-sm ${f !== "low" ? "bg-violet-700 text-white" : "bg-white ring-1 ring-slate-200"}`}>All</Link>
        <Link href="/platform/stock?f=low" className={`badge px-3 py-1.5 text-sm ${f === "low" ? "bg-violet-700 text-white" : "bg-white ring-1 ring-slate-200"}`}>To reorder</Link>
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
