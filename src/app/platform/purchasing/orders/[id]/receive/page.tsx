import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { PageHeader } from "@/components/admin";
import { PoReceiveForm, type PoReceiveRow } from "@/components/hq/PoReceiveForm";
import { receivePo } from "@/lib/server/actions/hq-purchasing";
import { stateOf, toReceive } from "@/lib/hq/purchasing";
import { fromMilli } from "@/lib/hq/stock";
import { londonDate } from "@/lib/dates";
import { warehouseOptions } from "@/lib/server/hq-stock";

export const metadata = { title: "Receive against a purchase order" };

export default async function ReceivePo({ params }: { params: Promise<{ id: string }> }) {
  await requireHq("purchasing.edit");
  const { id } = await params;
  const o = await db.hqPurchaseOrder.findUnique({ where: { id }, include: { supplier: true, lines: { orderBy: { position: "asc" } } } });
  if (!o) notFound();
  if (!["APPROVED", "SENT", "PARTLY_RECEIVED"].includes(o.status)) redirect(`/platform/purchasing/orders/${id}`);
  const items = new Map((await db.hqItem.findMany({ where: { id: { in: o.lines.map((l) => l.itemId).filter((x): x is string => !!x) } } })).map((i) => [i.id, i]));
  const rows: PoReceiveRow[] = o.lines.filter((l) => toReceive(stateOf(l)) > 0).map((l) => {
    const it = l.itemId ? items.get(l.itemId) : undefined;
    return { poLineId: l.id, name: l.description.split("\n")[0], left: fromMilli(toReceive(stateOf(l))), stock: !!it?.trackStock, serialized: !!it?.trackStock && it.serialized };
  });
  const places = await warehouseOptions();
  return (
    <div>
      <Link href={`/platform/purchasing/orders/${o.id}`} className="text-sm text-slate-500">← Order {o.number}</Link>
      <PageHeader title="Receive goods" sub={`${o.supplier.name} · order ${o.number}. Stock goes in at the order's price.`} />
      <PoReceiveForm action={receivePo} poId={o.id} rows={rows} date={londonDate()} places={places} />
    </div>
  );
}
