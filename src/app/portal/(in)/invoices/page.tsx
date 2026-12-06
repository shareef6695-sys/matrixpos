import { db } from "@/lib/server/db";
import { requirePortal } from "@/lib/server/hq-portal";
import { formatMoney } from "@/lib/hq/money";
import { fmtDate } from "@/lib/dates";
import { onlinePay } from "@/lib/server/hq-online-pay";
import { payable } from "@/lib/hq/online-pay";

export const metadata = { title: "Invoices" };

const STATUS: Record<string, [string, string]> = { SENT: ["Unpaid", "bg-amber-100 text-amber-800"], PARTIAL: ["Part paid", "bg-sky-100 text-sky-800"], PAID: ["Paid", "bg-emerald-100 text-emerald-800"], VOID: ["Cancelled", "bg-slate-100 text-slate-500"] };

export default async function PortalInvoices() {
  const { client } = await requirePortal();
  const [invoices, credits] = await Promise.all([
    db.hqInvoice.findMany({ where: { clientId: client.id, status: { not: "DRAFT" } }, orderBy: { issueDate: "desc" }, take: 500, select: { id: true, number: true, title: true, issueDate: true, dueDate: true, status: true, totalMinor: true, paidMinor: true, currency: true, publicToken: true } }),
    db.hqCreditNote.findMany({ where: { invoice: { clientId: client.id }, status: { not: "VOID" } }, orderBy: { date: "desc" }, take: 200, select: { id: true, number: true, date: true, totalMinor: true, currency: true, publicToken: true, invoice: { select: { number: true } } } }),
  ]);
  const now = new Date();
  const payOn = (await onlinePay()).on;
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Invoices</h1>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Invoice</th><th>Date</th><th>Due</th><th>Status</th><th className="text-end">Total</th><th className="text-end">Left to pay</th><th /></tr></thead>
          <tbody>
            {invoices.map((i) => {
              const [label, cls] = STATUS[i.status] ?? [i.status, "bg-slate-100"];
              const late = (i.status === "SENT" || i.status === "PARTIAL") && i.dueDate < now;
              return (
                <tr key={i.id}>
                  <td><a href={`/i/${i.publicToken}`} className="font-mono font-semibold text-teal-700">{i.number}</a>{i.title && <div className="text-xs text-slate-500">{i.title}</div>}</td>
                  <td>{fmtDate(i.issueDate)}</td>
                  <td className={late ? "font-semibold text-red-700" : ""}>{fmtDate(i.dueDate)}</td>
                  <td><span className={`badge ${late ? "bg-red-100 text-red-800" : cls}`}>{late ? "Overdue" : label}</span></td>
                  <td className="text-end tabular-nums">{formatMoney(i.totalMinor, i.currency)}</td>
                  <td className="text-end tabular-nums">{i.status === "VOID" ? "" : formatMoney(i.totalMinor - i.paidMinor, i.currency)}</td>
                  <td className="whitespace-nowrap text-end">{payOn && payable(i.status, i.totalMinor, i.paidMinor) && <a href={`/pay/${i.publicToken}`} className="btn-primary me-3 px-3 py-1 text-xs">Pay now</a>}<a href={`/api/doc/invoice/${i.publicToken}?download=1`} className="text-xs text-teal-700">PDF</a></td>
                </tr>
              );
            })}
            {!invoices.length && <tr><td colSpan={7} className="text-center text-slate-500">No invoices yet.</td></tr>}
          </tbody>
        </table>
      </div>
      {credits.length > 0 && (
        <div className="card overflow-x-auto p-0">
          <h2 className="p-4 font-semibold">Credit notes</h2>
          <table className="table">
            <tbody>
              {credits.map((c) => <tr key={c.id}><td className="font-mono font-semibold">{c.number}</td><td>{fmtDate(c.date)}</td><td>against {c.invoice.number}</td><td className="text-end tabular-nums">{formatMoney(c.totalMinor, c.currency)}</td><td className="text-end"><a href={`/api/doc/credit/${c.publicToken}?download=1`} className="text-xs text-teal-700">PDF</a></td></tr>)}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
