import Link from "next/link";
import type { HqVatReturn } from "@prisma/client";
import { db } from "@/lib/server/db";
import type { HqSession } from "@/lib/server/hq";
import { hqSettings, rollingTurnover } from "@/lib/server/hq-vat";
import { saudiReturnFor } from "@/lib/server/hq-saudi";
import { fileSaudiVatReturn, prepareSaudiVatReturn, saveSaudiVatSettings } from "@/lib/server/actions/hq-saudi";
import { PageHeader } from "@/components/admin";
import { BooksNav } from "@/components/hq/BooksNav";
import { VatRatesCard } from "@/components/hq/VatRatesCard";
import { ActionForm } from "@/components/FormMessage";
import { PrintButton } from "@/components/PrintButton";
import { SA_VAT_THRESHOLD, saudiVatPeriods, type SaudiVatReturn } from "@/lib/hq/saudi-vat";
import { LEGAL, seller } from "@/lib/legal";
import { fmtDate, fmtDateTime, londonDate } from "@/lib/dates";
import { fmtBase } from "@/lib/hq/base";

/** Horizon HQ's VAT page: registration, monthly or quarterly returns worked out from the documents, filed on ZATCA's portal. */
export async function SaudiVatPage({ h, error }: { h: HqSession; error?: string }) {
  const today = londonDate();
  const [s, turnover, returns] = await Promise.all([hqSettings(), rollingTurnover(today), db.hqVatReturn.findMany({ orderBy: { periodStart: "desc" } })]);
  const from = s?.vatRegisteredFrom ? londonDate(s.vatRegisteredFrom) : null;
  const months = (s?.vatPeriodMonths ?? 3) as 1 | 3;
  const periods = from && s?.vatPeriodMonths ? saudiVatPeriods(from, months, today).reverse() : [];
  const byPeriod = new Map(returns.map((r) => [`${londonDate(r.periodStart)}|${londonDate(r.periodEnd)}`, r]));
  const pct = Math.min(100, Math.round((turnover / SA_VAT_THRESHOLD) * 100));
  const edit = h.can("accounts.edit");
  return (
    <div>
      <PageHeader title="VAT" sub="Saudi VAT returns worked out from your invoices, credit notes and bills, in the layout of ZATCA's form. File them on the ZATCA portal, then record them here." />
      <BooksNav current="/platform/accounts/vat" />
      {error && <p className="mb-4 text-sm text-red-600">{error}</p>}
      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <div className="card">
          <h2 className="mb-3 font-semibold">Registration</h2>
          {edit ? (
            <ActionForm action={saveSaudiVatSettings} className="space-y-3" submit="Save">
              <div className="grid gap-3 sm:grid-cols-2">
                <div><label className="label">Registered for VAT from</label><input type="date" name="vatRegisteredFrom" className="input" defaultValue={from ?? ""} /></div>
                <div>
                  <label className="label">Returns</label>
                  <select name="vatPeriodMonths" className="input" defaultValue={s?.vatPeriodMonths ?? 3}>
                    <option value="3">Quarterly (sales under SAR 40 million a year)</option><option value="1">Monthly</option>
                  </select>
                </div>
              </div>
              <p className="text-xs text-slate-500">The VAT number on invoices is {seller().vatNumber || <b>not set</b>} (INVOICE_VAT_NUMBER in app.env).</p>
            </ActionForm>
          ) : <p className="text-sm">{from ? `Registered from ${fmtDate(from)}, ${months === 1 ? "monthly" : "quarterly"} returns.` : "Registration date not set."}</p>}
        </div>
        <div className="card">
          <h2 className="mb-1 font-semibold">Sales in the last 12 months</h2>
          <p className="mb-3 text-sm text-slate-600"><b>{fmtBase(turnover)}</b>. Registration is compulsory from {fmtBase(SA_VAT_THRESHOLD)}; monthly returns from SAR 40 million.</p>
          <div className="h-3 overflow-hidden rounded-full bg-slate-100"><div className="h-full bg-violet-600" style={{ width: `${pct}%` }} /></div>
          <p className="mt-3 text-xs text-slate-500">Each return is due, with the VAT, by the last day of the month after the period.</p>
        </div>
      </div>
      <VatRatesCard registeredFrom={from} />
      <div className="card overflow-x-auto p-0">
        <h2 className="p-4 pb-0 font-semibold">Returns</h2>
        <table className="table">
          <thead><tr><th>Period</th><th>Due</th><th className="text-end">Net VAT (box 16)</th><th>Status</th><th /></tr></thead>
          <tbody>
            {periods.map((q) => {
              const r = byPeriod.get(`${q.start}|${q.end}`);
              const late = !r?.filedAt && q.due < today;
              return (
                <tr key={q.start}>
                  <td>{fmtDate(q.start)} to {fmtDate(q.end)}</td>
                  <td className={late ? "font-semibold text-red-700" : ""}>{fmtDate(q.due)}</td>
                  <td className="text-end tabular-nums">{r ? fmtBase(r.box5) : ""}</td>
                  <td>{r?.status === "FILED" ? <span className="badge bg-emerald-100 text-emerald-800">Filed</span> : q.end >= today ? <span className="badge bg-slate-100 text-slate-700">In progress</span> : <span className="badge bg-amber-100 text-amber-800">{r ? "Draft" : "To do"}</span>}</td>
                  <td className="text-end">
                    {r ? <Link href={`/platform/accounts/vat/${r.id}`} className="text-violet-700">Open</Link> : edit && (
                      <form action={prepareSaudiVatReturn}>
                        <input type="hidden" name="start" value={q.start} /><input type="hidden" name="end" value={q.end} /><input type="hidden" name="due" value={q.due} />
                        <button className="text-violet-700">{q.end >= today ? "Preview" : "Work it out"}</button>
                      </form>
                    )}
                  </td>
                </tr>
              );
            })}
            {!periods.length && <tr><td colSpan={5} className="text-slate-500">Save your registration date above to see your returns.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const SALES: [string, string][] = [
  ["1", "Standard rated sales (15%)"], ["2", "Private healthcare, private education and first homes sold to citizens"],
  ["3", "Zero-rated domestic sales"], ["4", "Exports"], ["5", "Exempt sales"],
];
const PURCHASES: [string, string][] = [
  ["7", "Standard rated domestic purchases (15%)"], ["8", "Imports subject to VAT paid at customs"],
  ["9", "Imports subject to VAT under the reverse charge"], ["10", "Zero-rated purchases"], ["11", "Exempt purchases"],
];

/** One Saudi return, as ZATCA's form lays it out. */
export async function SaudiVatReturnView({ h, r }: { h: HqSession; r: HqVatReturn }) {
  const x = r.boxes as unknown as SaudiVatReturn | null;
  const start = londonDate(r.periodStart), end = londonDate(r.periodEnd);
  const ended = end < londonDate();
  const edit = h.can("accounts.edit");
  const check = r.status === "FILED" ? null : await saudiReturnFor(start, end, { corrections: x?.corrections, carriedForward: x?.carriedForward });
  const row = (n: string, label: string, b: { amount: number; vat: number } | undefined, bold = false) => (
    <tr key={n} className={bold ? "font-semibold" : ""}>
      <td className="w-10 py-1.5 align-top font-mono text-xs text-slate-400">{n}</td><td className="py-1.5 pe-3">{label}</td>
      <td className="py-1.5 text-end tabular-nums">{fmtBase(b?.amount ?? 0)}</td><td className="py-1.5 text-end tabular-nums">{fmtBase(b?.vat ?? 0)}</td>
    </tr>
  );
  const one = (n: string, label: string, v: number, bold = false) => (
    <tr key={n} className={bold ? "text-base font-bold" : ""}><td className="py-1.5 font-mono text-xs text-slate-400">{n}</td><td className="py-1.5" colSpan={2}>{label}</td><td className="py-1.5 text-end tabular-nums">{fmtBase(v)}</td></tr>
  );
  return (
    <div>
      <PageHeader title={`VAT return: ${fmtDate(start)} to ${fmtDate(end)}`} sub={`Due ${fmtDate(r.dueDate)}`} actions={<PrintButton />} />
      <BooksNav current="/platform/accounts/vat" />
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="card overflow-x-auto">
          <h2 className="text-lg font-bold">{LEGAL.company}{seller().vatNumber ? ` · VAT ${seller().vatNumber}` : ""}</h2>
          <p className="mb-4 text-sm text-slate-500">{r.status === "FILED" ? `Filed ${fmtDateTime(r.filedAt!)}${r.reference ? ` · ZATCA reference ${r.reference}` : ""}` : ended ? "Draft, worked out from the documents" : "Preview: the period hasn't ended yet"}</p>
          {x ? (
            <table className="w-full text-sm">
              <thead><tr className="text-xs text-slate-500"><th /><th className="text-start">Sales</th><th className="text-end">Amount (SAR)</th><th className="text-end">VAT (SAR)</th></tr></thead>
              <tbody>
                {SALES.map(([n, l]) => row(n, l, x.sales[Number(n) as 1]))}
                {row("6", "Total sales", x.totalSales, true)}
                <tr><td colSpan={4} className="pt-4 text-xs font-semibold text-slate-500">Purchases</td></tr>
                {PURCHASES.map(([n, l]) => row(n, l, x.purchases[Number(n) as 7]))}
                {row("12", "Total purchases", x.totalPurchases, true)}
                <tr><td colSpan={4} className="pt-4" /></tr>
                {one("13", `Total VAT due for the period${x.reverseChargeDue ? ` (includes ${fmtBase(x.reverseChargeDue)} reverse charge, also reclaimed in box 9)` : ""}`, x.vatDue)}
                {one("14", "Corrections from previous periods (up to SAR 5,000)", x.corrections)}
                {one("15", "VAT credit carried forward from previous periods", x.carriedForward)}
                {one("16", "Net VAT due (or to reclaim)", x.net, true)}
              </tbody>
            </table>
          ) : <p className="text-sm text-slate-500">Work the return out again to see its boxes.</p>}
          <p className="mt-4 text-xs text-slate-500">
            Sales with VAT go in box 1; sales without VAT in box 3 for Saudi clients and box 4 for clients abroad. Bills go in the box chosen on each bill
            (VAT on the line, reverse charge, customs, zero-rated, exempt); bills without VAT that aren&apos;t marked are left off. Credit notes and voided documents count against their own period. Box 2 isn&apos;t used.
          </p>
          {check && Math.abs(check.difference) > 100 && (
            <p className="mt-3 rounded-lg bg-amber-50 p-3 text-xs text-amber-900">The VAT in the books for this period ({fmtBase(check.ledgerOutput - check.ledgerInput)}) differs from the documents by {fmtBase(check.difference)}. A manual journal or bank line may have touched the VAT accounts: check them before filing.</p>
          )}
        </div>
        <div className="space-y-4 print:hidden">
          {r.status === "FILED" ? (
            <div className="card text-sm"><h2 className="mb-2 font-semibold">Filed</h2><p className="text-slate-600">The period&apos;s VAT has moved to &ldquo;VAT payable to ZATCA&rdquo;. When you pay it through SADAD (or get a refund), match the bank line to that account.</p></div>
          ) : edit ? (
            <>
              <div className="card text-sm">
                <h2 className="mb-2 font-semibold">Check the figures</h2>
                <form action={prepareSaudiVatReturn} className="space-y-2">
                  <input type="hidden" name="start" value={start} /><input type="hidden" name="end" value={end} /><input type="hidden" name="due" value={londonDate(r.dueDate)} />
                  <div><label className="label">Box 14: corrections (SAR, minus to reduce)</label><input name="corrections" className="input" inputMode="decimal" defaultValue={x ? (x.corrections / 100).toFixed(2) : "0.00"} /></div>
                  <div><label className="label">Box 15: credit carried forward (SAR)</label><input name="carriedForward" className="input" inputMode="decimal" defaultValue={x ? (x.carriedForward / 100).toFixed(2) : "0.00"} /></div>
                  <button className="btn-secondary">Work it out again</button>
                </form>
              </div>
              {ended && (
                <div className="card">
                  <h2 className="mb-3 font-semibold">Record as filed</h2>
                  <ActionForm action={fileSaudiVatReturn} className="space-y-3 text-sm" submit="Record as filed">
                    <input type="hidden" name="id" value={r.id} />
                    <div><label className="label">ZATCA reference (optional)</label><input name="reference" className="input" /></div>
                    <label className="flex items-start gap-2"><input type="checkbox" name="confirm" className="mt-1" /><span>I&apos;ve submitted this return on the ZATCA portal with these figures.</span></label>
                  </ActionForm>
                  <p className="mt-3 text-xs text-slate-500">Recording it locks the books up to {fmtDate(end)}.</p>
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
