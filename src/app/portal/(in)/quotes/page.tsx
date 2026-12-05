import { db } from "@/lib/server/db";
import { requirePortal } from "@/lib/server/hq-portal";
import { formatMoney } from "@/lib/hq/money";
import { fmtDate } from "@/lib/dates";

export const metadata = { title: "Quotes" };

const STATUS: Record<string, [string, string]> = {
  SENT: ["Waiting for you", "bg-amber-100 text-amber-800"], ACCEPTED: ["Accepted", "bg-emerald-100 text-emerald-800"], ORDERED: ["Ordered", "bg-emerald-100 text-emerald-800"],
  INVOICED: ["Invoiced", "bg-emerald-100 text-emerald-800"], DECLINED: ["Declined", "bg-slate-100 text-slate-500"],
};

export default async function PortalQuotes() {
  const { client } = await requirePortal();
  const quotes = await db.hqQuote.findMany({ where: { clientId: client.id, status: { not: "DRAFT" } }, orderBy: { issueDate: "desc" }, take: 500, select: { id: true, number: true, title: true, issueDate: true, expiryDate: true, status: true, totalMinor: true, currency: true, publicToken: true } });
  const now = new Date();
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Quotes</h1>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Quote</th><th>Date</th><th>Valid until</th><th>Status</th><th className="text-end">Total</th><th /></tr></thead>
          <tbody>
            {quotes.map((q) => {
              const expired = q.status === "SENT" && q.expiryDate && q.expiryDate < now;
              const [label, cls] = expired ? ["Expired", "bg-slate-100 text-slate-500"] : STATUS[q.status] ?? [q.status, "bg-slate-100"];
              return (
                <tr key={q.id}>
                  <td><a href={`/q/${q.publicToken}`} className="font-mono font-semibold text-teal-700">{q.number}</a>{q.title && <div className="text-xs text-slate-500">{q.title}</div>}</td>
                  <td>{fmtDate(q.issueDate)}</td>
                  <td>{q.expiryDate ? fmtDate(q.expiryDate) : ""}</td>
                  <td><span className={`badge ${cls}`}>{label}</span></td>
                  <td className="text-end tabular-nums">{formatMoney(q.totalMinor, q.currency)}</td>
                  <td className="text-end">{q.status === "SENT" && !expired ? <a href={`/q/${q.publicToken}`} className="btn-secondary py-1 text-xs">Review and answer</a> : <a href={`/api/doc/quote/${q.publicToken}?download=1`} className="text-xs text-teal-700">PDF</a>}</td>
                </tr>
              );
            })}
            {!quotes.length && <tr><td colSpan={6} className="text-center text-slate-500">No quotes yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
