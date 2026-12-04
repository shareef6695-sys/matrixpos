import Link from "next/link";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { PageHeader } from "@/components/admin";
import { Pill } from "@/components/hq/ui";
import { formatMoney } from "@/lib/hq/money";
import { ORDER_STATUS } from "@/lib/hq/labels";
import { fmtDate } from "@/lib/dates";
import type { HqOrderStatus } from "@prisma/client";

export const metadata = { title: "Sales orders" };

const TABS: [string, string][] = [["open", "Open"], ["DRAFT", "Drafts"], ["CONFIRMED", "To deliver"], ["PARTLY_DELIVERED", "Part delivered"], ["DELIVERED", "Delivered"], ["CLOSED", "Closed"], ["CANCELLED", "Cancelled"], ["all", "All"]];
const OPEN: HqOrderStatus[] = ["DRAFT", "CONFIRMED", "PARTLY_DELIVERED", "DELIVERED"];

export default async function Orders({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const h = await requireHq("orders.view");
  const { f = "open" } = await searchParams;
  const tab = TABS.some(([k]) => k === f) ? f : "open";
  const where = tab === "all" ? {} : tab === "open" ? { status: { in: OPEN } } : { status: tab as HqOrderStatus };
  const orders = await db.hqSalesOrder.findMany({ where, include: { client: { select: { name: true } } }, orderBy: { orderDate: "desc" }, take: 500 });
  return (
    <div>
      <PageHeader title="Sales orders" sub="A client's confirmed order: deliver it on one or more delivery notes, then invoice what went out." actions={h.can("orders.edit") ? <Link href="/platform/orders/new" className="btn-primary">New sales order</Link> : null} />
      <div className="mb-4 flex flex-wrap gap-2">
        {TABS.map(([k, label]) => (
          <Link key={k} href={k === "open" ? "/platform/orders" : `/platform/orders?f=${k}`} className={`badge px-3 py-1.5 text-sm ${tab === k ? "bg-violet-700 text-white" : "bg-white ring-1 ring-slate-200"}`}>{label}</Link>
        ))}
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Number</th><th>Client</th><th>Their ref</th><th>Title</th><th>Date</th><th>Deliver by</th><th>Status</th><th className="text-end">Total</th></tr></thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id}>
                <td><Link href={`/platform/orders/${o.id}`} className="font-mono text-xs font-semibold text-violet-700">{o.number}</Link></td>
                <td>{o.client.name}</td><td className="font-mono text-xs">{o.clientRef}</td><td>{o.title}</td><td>{fmtDate(o.orderDate)}</td>
                <td>{o.deliveryDate ? fmtDate(o.deliveryDate) : ""}</td><td><Pill s={o.status} map={ORDER_STATUS} /></td>
                <td className="text-end tabular-nums">{formatMoney(o.totalMinor, o.currency)}</td>
              </tr>
            ))}
            {!orders.length && <tr><td colSpan={8} className="text-center text-slate-500">No orders here.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
