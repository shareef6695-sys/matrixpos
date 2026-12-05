import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { PageHeader, Stat } from "@/components/admin";
import { ActionForm } from "@/components/FormMessage";
import { saveAdjustment } from "@/lib/server/actions/hq-orders";
import { savePlaceReorder } from "@/lib/server/actions/hq-warehouses";
import { committedStock, warehouseOptions } from "@/lib/server/hq-stock";
import { WAREHOUSE_KIND_LABEL } from "@/lib/hq/warehouses";
import { available, fmtQty, fromMilli, milli, stockValue } from "@/lib/hq/stock";
import { STOCK_MOVE_LABEL } from "@/lib/hq/labels";
import { fmtBase } from "@/lib/hq/base";
import { fmtDate, londonDate } from "@/lib/dates";

export const metadata = { title: "Stock item" };

const link = (source: string | null, id: string | null) =>
  !id ? null : source === "RECEIPT" ? `/platform/stock/receipts/${id}` : source === "DELIVERY" ? `/platform/deliveries/${id}` : source === "TRANSFER" ? `/platform/stock/transfers/${id}` : null;

export default async function StockItem({ params }: { params: Promise<{ id: string }> }) {
  const h = await requireHq("stock.view");
  const { id } = await params;
  const i = await db.hqItem.findUnique({ where: { id } });
  if (!i) notFound();
  const [moves, serials, committed] = await Promise.all([
    db.hqStockMove.findMany({ where: { itemId: id }, orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 300 }),
    i.serialized ? db.hqSerial.findMany({ where: { itemId: id, status: "IN_STOCK" }, orderBy: { serial: "asc" }, take: 2000 }) : Promise.resolve([]),
    committedStock(),
  ]);
  const [places, held, transit] = await Promise.all([
    warehouseOptions(),
    db.hqItemStock.findMany({ where: { itemId: id } }),
    db.hqWarehouse.findFirst({ where: { kind: "TRANSIT" }, select: { id: true } }),
  ]);
  const at = new Map(held.map((r) => [r.warehouseId, r]));
  const placeName = new Map(places.map((w) => [w.id, w.name]));
  if (transit) placeName.set(transit.id, "In transit");
  const onTheWay = transit ? Number(at.get(transit.id)?.onHand ?? 0) : 0;
  const multi = places.length > 1 || onTheWay !== 0;
  const onHand = milli(i.onHand), promised = committed.get(id) ?? 0;
  return (
    <div>
      <Link href="/platform/stock" className="text-sm text-slate-500">← Stock</Link>
      <PageHeader title={i.name} sub={[i.sku, i.serialized ? "serial numbers" : null, i.unit !== "each" ? `per ${i.unit}` : null].filter(Boolean).join(" · ") || undefined}
        actions={<Link href={`/platform/catalogue#${i.id}`} className="btn-secondary">Item settings</Link>} />
      {!i.trackStock && <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Stock isn&apos;t kept for this item. Switch on “Keep stock” in the catalogue.</p>}
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <Stat label="On hand" value={fmtQty(i.onHand)} sub={multi ? "in all places" : undefined} />
        <Stat label="On orders" value={String(fromMilli(promised))} sub="confirmed, not yet delivered" />
        <Stat label="Free to sell" value={String(fromMilli(available(onHand, promised)))} sub={i.reorderLevel != null ? `reorder at ${fmtQty(i.reorderLevel)}` : undefined} />
        <Stat label="Value" value={fmtBase(stockValue(onHand, i.avgCostMinor))} sub={`${fmtBase(i.avgCostMinor)} each on average`} />
      </div>
      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <div className="space-y-4">
          {i.trackStock && multi && (
            <div className="card overflow-x-auto p-0">
              <table className="table">
                <thead><tr><th>Where</th><th className="text-end">On hand</th><th className="text-end">Keep at least</th></tr></thead>
                <tbody>
                  {places.map((w) => {
                    const r = at.get(w.id);
                    const short = r?.reorderLevel != null && Number(r.onHand) <= Number(r.reorderLevel);
                    return (
                      <tr key={w.id}>
                        <td>{w.name} <span className="text-xs text-slate-500">{WAREHOUSE_KIND_LABEL[w.kind]}{w.isDefault ? ", default" : ""}</span></td>
                        <td className={`text-end tabular-nums ${short ? "font-semibold text-amber-700" : ""}`}>{fmtQty(r?.onHand ?? 0)}</td>
                        <td className="text-end">
                          {h.can("stock.edit") ? (
                            <form action={savePlaceReorder} className="flex justify-end gap-1">
                              <input type="hidden" name="itemId" value={i.id} /><input type="hidden" name="warehouseId" value={w.id} />
                              <input name="reorderLevel" className="input w-20 py-1 text-end" inputMode="decimal" defaultValue={r?.reorderLevel != null ? fmtQty(r.reorderLevel) : ""} aria-label={`Keep at least, ${w.name}`} />
                              <button className="btn-secondary py-1 text-xs">Save</button>
                            </form>
                          ) : r?.reorderLevel != null ? fmtQty(r.reorderLevel) : ""}
                        </td>
                      </tr>
                    );
                  })}
                  {onTheWay !== 0 && <tr><td>In transit</td><td className="text-end tabular-nums">{fmtQty(onTheWay)}</td><td /></tr>}
                </tbody>
              </table>
            </div>
          )}
          {i.serialized && (
            <div className="card">
              <h2 className="mb-2 font-semibold">Serial numbers in stock ({serials.length})</h2>
              <div className="flex flex-wrap gap-1">{serials.map((s) => <span key={s.id} className="badge bg-slate-100 font-mono" title={s.warehouseId ? placeName.get(s.warehouseId) : undefined}>{s.serial}{multi && s.warehouseId && <span className="ms-1 font-sans text-slate-500">{placeName.get(s.warehouseId)}</span>}</span>)}</div>
              {!serials.length && <p className="text-sm text-slate-500">None.</p>}
            </div>
          )}
          <div className="card overflow-x-auto p-0">
            <table className="table">
              <thead><tr><th>Date</th><th>What</th><th>Reference</th><th className="text-end">In / out</th><th className="text-end">Unit cost</th><th className="text-end">Value</th><th className="text-end">On hand after</th></tr></thead>
              <tbody>
                {moves.map((m) => {
                  const href = link(m.source, m.sourceId);
                  return (
                    <tr key={m.id}>
                      <td>{fmtDate(m.date)}</td>
                      <td>{STOCK_MOVE_LABEL[m.kind] ?? m.kind}{multi && m.warehouseId && <span className="text-xs text-slate-500">, {placeName.get(m.warehouseId) ?? "elsewhere"}</span>}{m.reason && <div className="text-xs text-slate-500">{m.reason}</div>}{m.serials.length > 0 && <div className="font-mono text-xs text-slate-500">{m.serials.join(", ")}</div>}</td>
                      <td>{href ? <Link href={href} className="font-mono text-xs text-violet-700">{m.reference}</Link> : <span className="text-xs">{m.reference}</span>}</td>
                      <td className={`text-end tabular-nums ${Number(m.quantity) < 0 ? "text-red-700" : "text-emerald-700"}`}>{Number(m.quantity) > 0 ? "+" : ""}{fmtQty(m.quantity)}</td>
                      <td className="text-end tabular-nums">{fmtBase(m.unitCostMinor)}</td>
                      <td className="text-end tabular-nums">{fmtBase(m.valueMinor)}</td>
                      <td className="text-end tabular-nums">{fmtQty(m.onHandAfter)}</td>
                    </tr>
                  );
                })}
                {!moves.length && <tr><td colSpan={7} className="text-center text-slate-500">No stock has come in or gone out yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
        {h.can("stock.edit") && i.trackStock && (
          <div className="card h-fit">
            <h2 className="mb-1 font-semibold">Adjust stock</h2>
            <p className="mb-3 text-xs text-slate-500">For a stock count, damage, loss or stock found. The difference goes to stock adjustments in the books.</p>
            <ActionForm action={saveAdjustment} className="space-y-3" submit="Adjust" reset>
              <input type="hidden" name="itemId" value={i.id} />
              {places.length > 1 && <div><label className="label">Where</label><select name="warehouseId" className="input">{places.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></div>}
              <div className="flex gap-3 text-sm">
                <label className="flex items-center gap-1"><input type="radio" name="mode" value="count" defaultChecked /> Counted</label>
                <label className="flex items-center gap-1"><input type="radio" name="mode" value="change" /> Add or take off</label>
              </div>
              <div><label className="label">Quantity (counted, or e.g. -2 to take off)</label><input name="quantity" className="input" inputMode="decimal" required /></div>
              <div><label className="label">Reason</label><input name="reason" className="input" maxLength={200} placeholder="Stock count, damaged, found…" required /></div>
              <div><label className="label">Date</label><input type="date" name="date" className="input" defaultValue={londonDate()} /></div>
              <div><label className="label">Cost of one unit, for stock found (blank = average)</label><input name="unitCost" className="input" inputMode="decimal" /></div>
              {i.serialized && <div><label className="label">Serial numbers going or found, one per line</label><textarea name="serials" className="input min-h-20 font-mono text-xs" /></div>}
            </ActionForm>
          </div>
        )}
      </div>
    </div>
  );
}
