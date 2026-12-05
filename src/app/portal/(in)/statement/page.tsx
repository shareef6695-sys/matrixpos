import Link from "next/link";
import { requirePortal } from "@/lib/server/hq-portal";
import { statementEntries } from "@/lib/server/hq-portal-data";
import { buildStatement } from "@/lib/hq/portal";
import { PrintButton } from "@/components/PrintButton";
import { formatMoney } from "@/lib/hq/money";
import { addDays, fmtDate, londonDate, londonDayStart } from "@/lib/dates";

export const metadata = { title: "Statement" };

export default async function PortalStatement({ searchParams }: { searchParams: Promise<{ from?: string; c?: string }> }) {
  const { client } = await requirePortal();
  const sp = await searchParams;
  const all = await statementEntries(client.id);
  const currencies = [...all.keys()].sort();
  const currency = currencies.includes(sp.c ?? "") ? sp.c! : currencies[0];
  const from = sp.from && /^\d{4}-\d{2}-\d{2}$/.test(sp.from) ? sp.from : addDays(londonDate(), -183);
  const s = currency ? buildStatement(all.get(currency)!, londonDayStart(from)) : null;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <h1 className="text-2xl font-bold">Statement of account</h1>
        <form className="ms-auto flex flex-wrap items-end gap-2 text-sm print:hidden">
          {currencies.length > 1 && <div><label className="label">Currency</label><select name="c" className="input" defaultValue={currency}>{currencies.map((c) => <option key={c}>{c}</option>)}</select></div>}
          <div><label className="label">From</label><input type="date" name="from" className="input" defaultValue={from} /></div>
          <button className="btn-secondary">Show</button>
        </form>
        <div className="print:hidden"><PrintButton label="Print or save as PDF" /></div>
      </div>
      <p className="text-sm text-slate-600">{client.name} · {fmtDate(londonDayStart(from))} to {fmtDate(new Date())}{currency ? ` · ${currency}` : ""}</p>
      {!s ? <p className="card text-sm text-slate-600">No invoices yet.</p> : (
        <div className="card overflow-x-auto p-0">
          <table className="table">
            <thead><tr><th>Date</th><th>Details</th><th className="text-end">Invoiced</th><th className="text-end">Paid or credited</th><th className="text-end">Balance</th></tr></thead>
            <tbody>
              <tr><td>{fmtDate(londonDayStart(from))}</td><td className="text-slate-600">Owed before this date</td><td /><td /><td className="text-end tabular-nums">{formatMoney(s.opening, currency)}</td></tr>
              {s.rows.map((r, i) => (
                <tr key={i}>
                  <td>{fmtDate(r.date)}</td>
                  <td>{r.href ? <a href={r.href} className="text-teal-700">Invoice {r.ref}</a> : r.ref}{r.due && <span className="ms-2 text-xs text-slate-500">due {fmtDate(r.due)}</span>}</td>
                  <td className="text-end tabular-nums">{r.debit ? formatMoney(r.debit, currency) : ""}</td>
                  <td className="text-end tabular-nums">{r.credit ? formatMoney(r.credit, currency) : ""}</td>
                  <td className="text-end tabular-nums">{formatMoney(r.balance, currency)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr className="font-bold"><td colSpan={2}>Balance now</td><td className="text-end tabular-nums">{formatMoney(s.invoiced, currency)}</td><td className="text-end tabular-nums">{formatMoney(s.paid, currency)}</td><td className="text-end tabular-nums">{formatMoney(s.closing, currency)}</td></tr></tfoot>
          </table>
        </div>
      )}
      <p className="text-xs text-slate-500 print:hidden">Something not right? Reply to any of our emails, or see your <Link href="/portal/invoices" className="text-teal-700">invoices</Link>.</p>
    </div>
  );
}
