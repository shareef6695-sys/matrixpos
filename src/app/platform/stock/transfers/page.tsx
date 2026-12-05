import Link from "next/link";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { PageHeader } from "@/components/admin";
import { TRANSFER_STATUS } from "@/lib/hq/warehouses";
import { fmtDate } from "@/lib/dates";

export const metadata = { title: "Stock transfers" };

const FILTERS = [["", "All"], ["DRAFT", "Drafts"], ["IN_TRANSIT", "On their way"], ["RECEIVED", "Received"], ["CANCELLED", "Cancelled"]] as const;

export default async function Transfers({ searchParams }: { searchParams: Promise<{ f?: string; w?: string }> }) {
  const h = await requireHq("stock.view");
  const { f, w } = await searchParams;
  const status = FILTERS.some(([k]) => k && k === f) ? f : undefined;
  const transfers = await db.hqTransfer.findMany({
    where: { ...(status ? { status } : {}), ...(w ? { OR: [{ fromId: w }, { toId: w }] } : {}) },
    include: { from: { select: { name: true } }, to: { select: { name: true } }, lines: { select: { quantity: true } } },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 300,
  });
  return (
    <div>
      <Link href="/platform/stock" className="text-sm text-slate-500">← Stock</Link>
      <PageHeader title="Stock transfers" sub="Stock moved between the warehouse, branches and vans. Goods sent show as on their way until the other end receives them."
        actions={h.can("stock.edit") ? <><Link href="/platform/stock/transfers/new" className="btn-primary">Move stock</Link><Link href="/platform/stock/warehouses" className="btn-secondary">Places</Link></> : <Link href="/platform/stock/warehouses" className="btn-secondary">Places</Link>} />
      <div className="mb-3 flex flex-wrap gap-2">
        {FILTERS.map(([k, label]) => <Link key={k} href={k ? `/platform/stock/transfers?f=${k}` : "/platform/stock/transfers"} className={`badge px-3 py-1.5 text-sm ${(status ?? "") === k ? "bg-violet-700 text-white" : "bg-white ring-1 ring-slate-200"}`}>{label}</Link>)}
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Number</th><th>Date</th><th>From</th><th>To</th><th className="text-end">Lines</th><th>Status</th></tr></thead>
          <tbody>
            {transfers.map((t) => {
              const st = TRANSFER_STATUS[t.status] ?? { label: t.status, cls: "bg-slate-100" };
              return (
                <tr key={t.id}>
                  <td><Link href={`/platform/stock/transfers/${t.id}`} className="font-mono font-semibold text-violet-700">{t.number}</Link></td>
                  <td>{fmtDate(t.date)}</td>
                  <td>{t.from.name}</td>
                  <td>{t.to.name}</td>
                  <td className="text-end tabular-nums">{t.lines.length}</td>
                  <td><span className={`badge ${st.cls}`}>{st.label}</span></td>
                </tr>
              );
            })}
            {!transfers.length && <tr><td colSpan={6} className="text-center text-slate-500">No transfers{status ? " like that" : " yet"}.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
