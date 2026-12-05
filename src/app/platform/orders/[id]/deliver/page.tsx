import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { PageHeader } from "@/components/admin";
import { DeliveryForm, type DeliveryRow } from "@/components/hq/DeliveryForm";
import { saveDelivery } from "@/lib/server/actions/hq-orders";
import { lineState, stockAt, warehouseOptions } from "@/lib/server/hq-stock";
import { deliverable, fromMilli, milli } from "@/lib/hq/stock";
import { londonDate } from "@/lib/dates";

export const metadata = { title: "New delivery note" };

export default async function Deliver({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ w?: string }> }) {
  await requireHq("orders.edit");
  const { id } = await params;
  const places = await warehouseOptions();
  const { w } = await searchParams;
  const place = places.find((p) => p.id === w) ?? places[0];
  const o = await db.hqSalesOrder.findUnique({ where: { id }, include: { client: true, lines: { orderBy: { position: "asc" }, include: { item: true } } } });
  if (!o) notFound();
  if (o.status !== "CONFIRMED" && o.status !== "PARTLY_DELIVERED") redirect(`/platform/orders/${id}`);
  // What's already on a draft delivery note is on its way, so it isn't offered again.
  const drafts = await db.hqDeliveryLine.findMany({ where: { delivery: { salesOrderId: o.id, status: "DRAFT" } }, select: { orderLineId: true, quantity: true, serials: true } });
  const onDraft = new Set(drafts.flatMap((d) => d.serials.map((s) => s.toUpperCase())));
  const there = place ? await stockAt(place.id) : new Map<string, number>();
  const rows: DeliveryRow[] = [];
  for (const l of o.lines) {
    const left = deliverable(lineState(l)) - drafts.filter((d) => d.orderLineId === l.id).reduce((n, d) => n + milli(d.quantity), 0);
    if (left <= 0) continue;
    const serialized = !!l.item?.trackStock && l.item.serialized;
    const serials = serialized
      ? (await db.hqSerial.findMany({ where: { itemId: l.item!.id, status: "IN_STOCK", ...(place ? { warehouseId: place.id } : {}) }, orderBy: { serial: "asc" }, take: 2000, select: { serial: true } })).map((s) => s.serial).filter((s) => !onDraft.has(s.toUpperCase()))
      : [];
    rows.push({ orderLineId: l.id, name: l.description.split("\n")[0], left: fromMilli(left), onHand: l.item?.trackStock ? fromMilli(place ? there.get(l.item.id) ?? 0 : milli(l.item.onHand)) : null, serialized, serials });
  }
  const address = o.deliveryAddress ?? ([o.client.addressLine1, o.client.addressLine2, o.client.district, o.client.town, o.client.postcode].filter(Boolean).join(", ") || "");
  return (
    <div>
      <Link href={`/platform/orders/${o.id}`} className="text-sm text-slate-500">← Order {o.number}</Link>
      <PageHeader title="New delivery note" sub={`${o.client.name} · order ${o.number}${o.clientRef ? ` · their order ${o.clientRef}` : ""}`} />
      {rows.length
        ? <DeliveryForm key={place?.id} action={saveDelivery} orderId={o.id} rows={rows} deliverTo={address} date={londonDate()} places={places} place={place?.id ?? ""} />
        : <p className="card text-sm text-slate-600">Everything on this order has been delivered or is on a draft delivery note.</p>}
    </div>
  );
}
