import Link from "next/link";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { PageHeader } from "@/components/admin";
import { TransferForm, type TransferRow } from "@/components/hq/TransferForm";
import { saveTransfer } from "@/lib/server/actions/hq-warehouses";
import { warehouseOptions } from "@/lib/server/hq-stock";
import { restockSuggestions } from "@/lib/hq/warehouses";
import { fromMilli, milli } from "@/lib/hq/stock";
import { londonDate } from "@/lib/dates";

export const metadata = { title: "Move stock" };

export default async function NewTransfer({ searchParams }: { searchParams: Promise<{ from?: string; to?: string; fill?: string }> }) {
  await requireHq("stock.edit");
  const sp = await searchParams;
  const places = await warehouseOptions();
  if (places.length < 2) {
    return (
      <div>
        <Link href="/platform/stock" className="text-sm text-slate-500">← Stock</Link>
        <PageHeader title="Move stock" />
        <p className="card text-sm text-slate-600">There&apos;s only one place to keep stock so far. <Link href="/platform/stock/warehouses" className="text-violet-700">Add a branch, van or warehouse</Link> first.</p>
      </div>
    );
  }
  const ids = places.map((p) => p.id);
  const [items, held, serialRows] = await Promise.all([
    db.hqItem.findMany({ where: { trackStock: true, active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, sku: true, serialized: true } }),
    db.hqItemStock.findMany({ where: { warehouseId: { in: ids } }, select: { itemId: true, warehouseId: true, onHand: true, reorderLevel: true } }),
    db.hqSerial.findMany({ where: { status: "IN_STOCK", warehouseId: { in: ids } }, orderBy: { serial: "asc" }, take: 20_000, select: { itemId: true, warehouseId: true, serial: true } }),
  ]);
  const stock: Record<string, Record<string, number>> = {};
  for (const r of held) (stock[r.warehouseId] ??= {})[r.itemId] = Number(r.onHand);
  const serials: Record<string, Record<string, string[]>> = {};
  for (const s of serialRows) ((serials[s.warehouseId!] ??= {})[s.itemId] ??= []).push(s.serial);
  const valid = (id?: string) => (id && ids.includes(id) ? id : undefined);
  let to = valid(sp.to), from = valid(sp.from);
  let lines: TransferRow[] = [];
  if (sp.fill === "1" && to) {
    const onHand = new Map(held.map((r) => [`${r.warehouseId}|${r.itemId}`, milli(r.onHand)]));
    const levels = new Map(held.filter((r) => r.reorderLevel != null).map((r) => [`${r.warehouseId}|${r.itemId}`, milli(r.reorderLevel!)]));
    const serialized = new Set(items.filter((i) => i.serialized).map((i) => i.id));
    const wanted = restockSuggestions({ places, onHand, levels }).filter((s) => s.toId === to && (!from || s.fromId === from));
    from ??= wanted[0]?.fromId;
    lines = wanted.filter((s) => s.fromId === from).map((s) => ({ itemId: s.itemId, quantity: serialized.has(s.itemId) ? "" : String(fromMilli(s.qtyMilli)), serials: "" }));
  }
  from ??= places.find((p) => p.id !== to)?.id ?? places[0].id;
  to ??= places.find((p) => p.id !== from)!.id;
  return (
    <div>
      <Link href="/platform/stock/transfers" className="text-sm text-slate-500">← Transfers</Link>
      <PageHeader title="Move stock" sub="From one warehouse, branch or van to another. Nothing changes in the books: the stock keeps its average cost wherever it is." />
      {sp.fill === "1" && !lines.length && <p className="mb-4 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">Nothing needs topping up there, or no other place has spare stock to send.</p>}
      <TransferForm action={saveTransfer} items={items} places={places} stock={stock} serials={serials} from={from} to={to} lines={lines} date={londonDate()} />
    </div>
  );
}
