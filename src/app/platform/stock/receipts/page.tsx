import Link from "next/link";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { PageHeader } from "@/components/admin";
import { formatMoney } from "@/lib/hq/money";
import { fmtDate } from "@/lib/dates";

export const metadata = { title: "Goods received" };

export default async function Receipts() {
  const h = await requireHq("stock.view");
  const receipts = await db.hqReceipt.findMany({ orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 500, include: { supplier: { select: { name: true } }, _count: { select: { lines: true } } } });
  return (
    <div>
      <PageHeader title="Goods received" sub="Every delivery into the warehouse, and opening stock." actions={h.can("stock.edit") ? <Link href="/platform/stock/receive" className="btn-primary">Receive goods</Link> : null} />
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Number</th><th>Date</th><th>From</th><th>Their ref</th><th>Lines</th><th>Status</th><th className="text-end">Cost</th></tr></thead>
          <tbody>
            {receipts.map((r) => (
              <tr key={r.id} className={r.status === "CANCELLED" ? "opacity-60" : ""}>
                <td><Link href={`/platform/stock/receipts/${r.id}`} className="font-mono text-xs font-semibold text-violet-700">{r.number}</Link></td>
                <td>{fmtDate(r.date)}</td><td>{r.kind === "OPENING" ? "Opening stock" : r.supplier?.name ?? ""}</td><td className="font-mono text-xs">{r.reference}</td>
                <td>{r._count.lines}</td><td>{r.status === "CANCELLED" ? "Cancelled" : "Received"}</td>
                <td className="text-end tabular-nums">{formatMoney(r.totalMinor, r.currency)}</td>
              </tr>
            ))}
            {!receipts.length && <tr><td colSpan={7} className="text-center text-slate-500">Nothing received yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
