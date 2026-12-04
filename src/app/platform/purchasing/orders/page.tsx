import Link from "next/link";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { PageHeader } from "@/components/admin";
import { Pill } from "@/components/hq/ui";
import { PO_STATUS } from "@/lib/hq/labels";
import { formatMoney } from "@/lib/hq/money";
import { fmtDate } from "@/lib/dates";
import type { HqPoStatus } from "@prisma/client";

export const metadata = { title: "Purchase orders" };

const TABS: [string, string][] = [["open", "Open"], ["DRAFT", "Drafts"], ["AWAITING_APPROVAL", "Waiting for approval"], ["SENT", "To receive"], ["PARTLY_RECEIVED", "Part received"], ["RECEIVED", "To bill"], ["CLOSED", "Closed"], ["all", "All"]];
const OPEN: HqPoStatus[] = ["DRAFT", "AWAITING_APPROVAL", "APPROVED", "SENT", "PARTLY_RECEIVED", "RECEIVED"];

export default async function PurchaseOrders({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const h = await requireHq("purchasing.view");
  const { f = "open" } = await searchParams;
  const tab = TABS.some(([k]) => k === f) ? f : "open";
  const where = tab === "all" ? {} : tab === "open" ? { status: { in: OPEN } } : tab === "SENT" ? { status: { in: ["APPROVED", "SENT"] as HqPoStatus[] } } : { status: tab as HqPoStatus };
  const orders = await db.hqPurchaseOrder.findMany({ where, orderBy: { orderDate: "desc" }, take: 500, include: { supplier: { select: { name: true } } } });
  return (
    <div>
      <PageHeader title="Purchase orders" sub="Orders to suppliers. Receive the goods against the order, then match the supplier's bill to what was ordered and received."
        actions={h.can("purchasing.edit") ? <Link href="/platform/purchasing/orders/new" className="btn-primary">New purchase order</Link> : null} />
      <div className="mb-4 flex flex-wrap gap-2">
        {TABS.map(([k, label]) => <Link key={k} href={k === "open" ? "/platform/purchasing/orders" : `/platform/purchasing/orders?f=${k}`} className={`badge px-3 py-1.5 text-sm ${tab === k ? "bg-violet-700 text-white" : "bg-white ring-1 ring-slate-200"}`}>{label}</Link>)}
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Number</th><th>Supplier</th><th>Date</th><th>Expected</th><th>Status</th><th className="text-end">Total</th></tr></thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id}>
                <td><Link href={`/platform/purchasing/orders/${o.id}`} className="font-mono text-xs font-semibold text-violet-700">{o.number}</Link></td>
                <td>{o.supplier.name}</td><td>{fmtDate(o.orderDate)}</td><td>{o.expectedDate ? fmtDate(o.expectedDate) : ""}</td>
                <td><Pill s={o.status} map={PO_STATUS} /></td><td className="text-end tabular-nums">{formatMoney(o.totalMinor, o.currency)}</td>
              </tr>
            ))}
            {!orders.length && <tr><td colSpan={6} className="text-center text-slate-500">No purchase orders here.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
