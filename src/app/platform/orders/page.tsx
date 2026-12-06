import Link from "next/link";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { PageHeader } from "@/components/admin";
import { Pill } from "@/components/hq/ui";
import { formatMoney } from "@/lib/hq/money";
import { ORDER_STATUS } from "@/lib/hq/labels";
import { fmtDate } from "@/lib/dates";
import type { HqOrderStatus } from "@prisma/client";
import { salesFromQuote } from "@/lib/server/hq-chain";
import { saveSalesRules } from "@/lib/server/actions/hq-orders";
import { ActionForm } from "@/components/FormMessage";

export const metadata = { title: "Sales orders" };

const TABS: [string, string][] = [["open", "Open"], ["DRAFT", "Drafts"], ["CONFIRMED", "To deliver"], ["PARTLY_DELIVERED", "Part delivered"], ["DELIVERED", "Delivered"], ["CLOSED", "Closed"], ["CANCELLED", "Cancelled"], ["all", "All"]];
const OPEN: HqOrderStatus[] = ["DRAFT", "CONFIRMED", "PARTLY_DELIVERED", "DELIVERED"];

export default async function Orders({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const h = await requireHq("orders.view");
  const { f = "open" } = await searchParams;
  const tab = TABS.some(([k]) => k === f) ? f : "open";
  const where = tab === "all" ? {} : tab === "open" ? { status: { in: OPEN } } : { status: tab as HqOrderStatus };
  const orders = await db.hqSalesOrder.findMany({ where, include: { client: { select: { name: true } }, quote: { select: { id: true, number: true } } }, orderBy: { orderDate: "desc" }, take: 500 });
  const rule = await salesFromQuote();
  const newButton = !h.can("orders.edit") ? null : rule
    ? <Link href="/platform/quotes?f=ACCEPTED" className="btn-primary">Order from an accepted quote</Link>
    : <Link href="/platform/orders/new" className="btn-primary">New sales order</Link>;
  return (
    <div>
      <PageHeader title="Sales orders" sub="A client's confirmed order: deliver it on one or more delivery notes, then invoice what went out." actions={newButton} />
      {rule && <p className="mb-4 text-sm text-slate-600">Every sale follows the accepted quote: quote → sales order → delivery note → invoice. Open an accepted quote and choose <b>Turn into sales order</b>.</p>}
      <div className="mb-4 flex flex-wrap gap-2">
        {TABS.map(([k, label]) => (
          <Link key={k} href={k === "open" ? "/platform/orders" : `/platform/orders?f=${k}`} className={`badge px-3 py-1.5 text-sm ${tab === k ? "bg-violet-700 text-white" : "bg-white ring-1 ring-slate-200"}`}>{label}</Link>
        ))}
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Number</th><th>Quote</th><th>Client</th><th>Their ref</th><th>Title</th><th>Date</th><th>Deliver by</th><th>Status</th><th className="text-end">Total</th></tr></thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id}>
                <td><Link href={`/platform/orders/${o.id}`} className="font-mono text-xs font-semibold text-violet-700">{o.number}</Link></td>
                <td>{o.quote ? <Link href={`/platform/quotes/${o.quote.id}`} className="font-mono text-xs text-violet-700">{o.quote.number}</Link> : ""}</td>
                <td>{o.client.name}</td><td className="font-mono text-xs">{o.clientRef}</td><td>{o.title}</td><td>{fmtDate(o.orderDate)}</td>
                <td>{o.deliveryDate ? fmtDate(o.deliveryDate) : ""}</td><td><Pill s={o.status} map={ORDER_STATUS} /></td>
                <td className="text-end tabular-nums">{formatMoney(o.totalMinor, o.currency)}</td>
              </tr>
            ))}
            {!orders.length && <tr><td colSpan={9} className="text-center text-slate-500">No orders here.</td></tr>}
          </tbody>
        </table>
      </div>
      {h.role === "OWNER" && (
        <div className="card mt-6 max-w-2xl text-sm">
          <h2 className="mb-2 font-semibold">How sales are made</h2>
          <ActionForm action={saveSalesRules} className="space-y-2" submit="Save">
            <label className="flex items-start gap-2"><input type="checkbox" name="salesFromQuote" defaultChecked={rule} className="mt-1" /> <span>Every sale follows the accepted quote. Sales orders are only made from an accepted quote and keep to its lines and prices, quotes aren&apos;t invoiced directly, and goods are invoiced from their order once delivered (never more than was ordered or delivered). Untick to allow orders and invoices without a quote.</span></label>
          </ActionForm>
        </div>
      )}
    </div>
  );
}
