import Link from "next/link";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { PageHeader } from "@/components/admin";
import { Pill, Tabs } from "@/components/hq/ui";
import { DELIVERY_STATUS } from "@/lib/hq/labels";
import { fmtDate } from "@/lib/dates";
import type { HqDeliveryStatus } from "@prisma/client";

export const metadata = { title: "Delivery notes" };

const TABS: [string, string][] = [["all", "All"], ["DRAFT", "Not sent yet"], ["DELIVERED", "Delivered"], ["CANCELLED", "Cancelled"]];

export default async function Deliveries({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  await requireHq("orders.view");
  const { f = "all" } = await searchParams;
  const status = TABS.some(([k]) => k === f) && f !== "all" ? (f as HqDeliveryStatus) : undefined;
  const notes = await db.hqDeliveryNote.findMany({
    where: status ? { status } : {}, orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 500,
    include: { salesOrder: { select: { id: true, number: true, client: { select: { name: true } } } }, _count: { select: { lines: true } } },
  });
  return (
    <div>
      <PageHeader title="Delivery notes" sub="Goods going out to clients. Start one from a confirmed sales order." />
      <Tabs base="/platform/deliveries" current={status ?? "all"} tabs={TABS} />
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Number</th><th>Client</th><th>Order</th><th>Date</th><th>Lines</th><th>Signed for by</th><th>Status</th></tr></thead>
          <tbody>
            {notes.map((d) => (
              <tr key={d.id}>
                <td><Link href={`/platform/deliveries/${d.id}`} className="font-mono text-xs font-semibold text-violet-700">{d.number}</Link></td>
                <td>{d.salesOrder.client.name}</td>
                <td><Link href={`/platform/orders/${d.salesOrder.id}`} className="font-mono text-xs text-violet-700">{d.salesOrder.number}</Link></td>
                <td>{fmtDate(d.date)}</td><td>{d._count.lines}</td><td>{d.receivedBy}</td><td><Pill s={d.status} map={DELIVERY_STATUS} /></td>
              </tr>
            ))}
            {!notes.length && <tr><td colSpan={7} className="text-center text-slate-500">No delivery notes here.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
