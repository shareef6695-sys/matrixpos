import Link from "next/link";
import { db } from "@/lib/server/db";
import { requirePortal } from "@/lib/server/hq-portal";
import { formatMoney } from "@/lib/hq/money";
import { fmtDate } from "@/lib/dates";
import { onlinePay } from "@/lib/server/hq-online-pay";

export const metadata = { title: "Your account" };

export default async function PortalHome() {
  const { client, contact } = await requirePortal();
  const [open, quotes] = await Promise.all([
    db.hqInvoice.findMany({ where: { clientId: client.id, status: { in: ["SENT", "PARTIAL"] } }, orderBy: { dueDate: "asc" }, select: { id: true, number: true, dueDate: true, totalMinor: true, paidMinor: true, currency: true, publicToken: true } }),
    db.hqQuote.findMany({ where: { clientId: client.id, status: "SENT" }, orderBy: { issueDate: "desc" }, select: { id: true, number: true, title: true, totalMinor: true, currency: true, expiryDate: true, publicToken: true } }),
  ]);
  const now = new Date();
  const payOn = (await onlinePay()).on;
  const owed = new Map<string, { all: number; late: number }>();
  for (const i of open) {
    const o = owed.get(i.currency) ?? { all: 0, late: 0 };
    o.all += i.totalMinor - i.paidMinor;
    if (i.dueDate < now) o.late += i.totalMinor - i.paidMinor;
    owed.set(i.currency, o);
  }
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Hello {contact.name.split(" ")[0]}</h1>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="card"><div className="text-xs font-semibold uppercase text-slate-500">To pay</div><div className="mt-1 text-2xl font-bold">{owed.size ? [...owed].map(([c, o]) => formatMoney(o.all, c)).join(" + ") : "Nothing"}</div><div className="text-xs text-slate-500">{open.length} unpaid invoice{open.length === 1 ? "" : "s"}</div></div>
        <div className="card"><div className="text-xs font-semibold uppercase text-slate-500">Overdue</div><div className={`mt-1 text-2xl font-bold ${[...owed.values()].some((o) => o.late) ? "text-red-700" : ""}`}>{[...owed].filter(([, o]) => o.late).map(([c, o]) => formatMoney(o.late, c)).join(" + ") || "Nothing"}</div></div>
        <div className="card"><div className="text-xs font-semibold uppercase text-slate-500">Quotes waiting for you</div><div className="mt-1 text-2xl font-bold">{quotes.length}</div></div>
      </div>
      {open.length > 0 && (
        <div className="card overflow-x-auto p-0">
          <h2 className="p-4 font-semibold">Unpaid invoices</h2>
          <table className="table">
            <thead><tr><th>Invoice</th><th>Due</th><th className="text-end">Left to pay</th><th /></tr></thead>
            <tbody>
              {open.map((i) => (
                <tr key={i.id}>
                  <td><a href={`/i/${i.publicToken}`} className="font-mono font-semibold text-teal-700">{i.number}</a></td>
                  <td className={i.dueDate < now ? "font-semibold text-red-700" : ""}>{fmtDate(i.dueDate)}{i.dueDate < now ? " (overdue)" : ""}</td>
                  <td className="text-end tabular-nums">{formatMoney(i.totalMinor - i.paidMinor, i.currency)}</td>
                  <td className="text-end">{payOn && <a href={`/pay/${i.publicToken}`} className="btn-primary px-3 py-1 text-xs">Pay now</a>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="border-t border-slate-100 p-4 text-xs text-slate-500">{payOn && "Pay now opens a secure card payment page. "}Paying by bank transfer? Our bank details are on each invoice. Please put the invoice number as the reference.</p>
        </div>
      )}
      {quotes.length > 0 && (
        <div className="card">
          <h2 className="mb-2 font-semibold">Quotes waiting for your answer</h2>
          <ul className="space-y-2 text-sm">
            {quotes.map((q) => <li key={q.id} className="flex flex-wrap items-center gap-3"><a href={`/q/${q.publicToken}`} className="font-mono font-semibold text-teal-700">{q.number}</a><span>{q.title}</span><span className="tabular-nums">{formatMoney(q.totalMinor, q.currency)}</span>{q.expiryDate && <span className="text-xs text-slate-500">valid until {fmtDate(q.expiryDate)}</span>}<a href={`/q/${q.publicToken}`} className="btn-secondary ms-auto py-1 text-xs">Review and answer</a></li>)}
          </ul>
        </div>
      )}
      <p className="text-sm text-slate-600">See every <Link href="/portal/invoices" className="text-teal-700">invoice</Link>, your <Link href="/portal/statement" className="text-teal-700">statement</Link>, or the <Link href="/portal/warranty" className="text-teal-700">warranty</Link> on equipment we&apos;ve supplied.</p>
    </div>
  );
}
