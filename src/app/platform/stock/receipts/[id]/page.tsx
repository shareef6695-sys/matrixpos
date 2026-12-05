import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { PageHeader } from "@/components/admin";
import { ErrorBanner } from "@/components/hq/ui";
import { receiptAction } from "@/lib/server/actions/hq-orders";
import { fmtQty } from "@/lib/hq/stock";
import { formatMoney } from "@/lib/hq/money";
import { fmtDate, fmtDateTime } from "@/lib/dates";

export const metadata = { title: "Goods received" };

export default async function ReceiptPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const h = await requireHq("stock.view");
  const { id } = await params;
  const { error } = await searchParams;
  const r = await db.hqReceipt.findUnique({ where: { id }, include: { supplier: true, warehouse: { select: { name: true } }, purchaseOrder: { select: { id: true, number: true } }, lines: { orderBy: { position: "asc" }, include: { item: { select: { id: true, name: true } } } } } });
  if (!r) notFound();
  return (
    <div>
      <Link href="/platform/stock/receipts" className="text-sm text-slate-500">← Goods received</Link>
      <PageHeader title={`${r.kind === "OPENING" ? "Opening stock" : "Goods received"} ${r.number}`}
        sub={[fmtDate(r.date), r.supplier?.name, r.warehouse ? `into ${r.warehouse.name}` : null, r.reference ? `their ref ${r.reference}` : null, r.status === "CANCELLED" && r.cancelledAt ? `cancelled ${fmtDateTime(r.cancelledAt)}` : null].filter(Boolean).join(" · ")}
        actions={h.can("stock.edit") && r.status === "RECEIVED" ? (
          <form action={receiptAction}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="op" value="cancel" /><button className="btn-secondary text-red-700">Cancel (entered by mistake)</button></form>
        ) : null} />
      <ErrorBanner error={error} />
      {r.purchaseOrder && <p className="mb-3 text-sm">Against purchase order <Link href={`/platform/purchasing/orders/${r.purchaseOrder.id}`} className="font-mono text-violet-700">{r.purchaseOrder.number}</Link></p>}
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Item</th><th className="text-end">Qty</th><th className="text-end">Cost of one</th><th className="text-end">Amount</th></tr></thead>
          <tbody>
            {r.lines.map((l) => (
              <tr key={l.id}>
                <td>{l.item ? <Link href={`/platform/stock/${l.item.id}`} className="text-violet-700">{l.item.name}</Link> : l.description}{l.serials.length > 0 && <div className="font-mono text-xs text-slate-500">{l.serials.join(", ")}</div>}</td>
                <td className="text-end tabular-nums">{fmtQty(l.quantity)}</td>
                <td className="text-end tabular-nums">{formatMoney(l.unitCostMinor, r.currency)}</td>
                <td className="text-end tabular-nums">{formatMoney(Math.round(Number(l.quantity) * l.unitCostMinor), r.currency)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr className="font-bold"><td colSpan={3} className="text-end">Total (before VAT)</td><td className="text-end tabular-nums">{formatMoney(r.totalMinor, r.currency)}</td></tr></tfoot>
        </table>
      </div>
      {r.notes && <p className="mt-3 text-sm text-slate-600">{r.notes}</p>}
      {r.kind === "PURCHASE" && r.status === "RECEIVED" && !r.purchaseOrderId && h.can("accounts.edit") && (
        <p className="mt-4 text-sm text-slate-600">When the supplier&apos;s bill arrives, <Link href={`/platform/bills/new${r.supplierId ? `?supplier=${r.supplierId}` : ""}`} className="text-violet-700">add it</Link> with its lines on <b>2150 Goods received, not yet billed</b>, so the cost isn&apos;t counted twice.</p>
      )}
    </div>
  );
}
