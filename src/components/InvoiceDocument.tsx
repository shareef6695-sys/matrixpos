import type { SubscriptionInvoice } from "@prisma/client";
import { Logo } from "./Logo";
import { CompanyLogo } from "./hq/CompanyLogo";
import { COUNTRIES, formatMoney, toDecimal, type CurrencyCode } from "@/lib/region";
import { printedRegistration, seller } from "@/lib/legal";
import { qrPath } from "@/lib/qr";
import { zatcaQr } from "@/lib/zatca/qr";
import { fmtDate } from "@/lib/dates";
import { companyDetails } from "@/lib/server/company";

/** A printable A4 invoice. Use the browser's Print → Save as PDF to download it. */
export async function InvoiceDocument({ inv }: { inv: SubscriptionInvoice }) {
  const s = await companyDetails();
  const paid = inv.status === "PAID";
  const money = (n: number) => formatMoney(n, inv.currency as CurrencyCode);
  const home = COUNTRIES[s.country];
  // A Saudi VAT-registered seller issues tax invoices in English and Arabic, with the ZATCA QR code.
  const saudi = s.country === "SA" && !!s.vatNumber;
  const vatPct = inv.netPence ? Math.round((inv.vatPence / inv.netPence) * 1000) / 10 : 0;
  const qr = saudi && inv.status !== "VOID"
    ? qrPath(zatcaQr({ sellerName: s.name, vatNumber: s.vatNumber, timestamp: inv.issuedAt, total: toDecimal(inv.totalPence, inv.currency), vat: toDecimal(inv.vatPence, inv.currency) }))
    : null;
  const title = paid ? "Receipt" : inv.status === "VOID" ? "Invoice (cancelled)" : saudi ? "Tax invoice" : "Invoice";
  return (
    <div className="mx-auto max-w-3xl bg-white p-8 text-sm text-slate-800 shadow-sm ring-1 ring-slate-200 print:max-w-none print:p-0 print:shadow-none print:ring-0">
      <div className="flex flex-wrap items-start justify-between gap-6">
        <div>
          {s.logoUrl ? <CompanyLogo url={s.logoUrl} name={s.name} className="max-h-16 max-w-[240px]" /> : <Logo className="text-2xl" />}
          <div className="mt-3 font-semibold">{s.name}</div>
          {saudi && s.nameAr && <div dir="rtl" className="font-semibold">{s.nameAr}</div>}
          {s.address.map((l) => <div key={l}>{l}</div>)}
          {[s.email, s.phone, s.website].filter(Boolean).map((l) => <div key={l}>{l}</div>)}
          {printedRegistration(s.companyNumber, s.country) && <div>{printedRegistration(s.companyNumber, s.country)}</div>}
          {s.vatNumber && <div>{saudi ? "VAT registration no. / الرقم الضريبي" : "VAT no."} {s.vatNumber}</div>}
        </div>
        <div className="text-end">
          <div className="text-2xl font-bold tracking-tight">{title}</div>
          {saudi && inv.status === "OPEN" && <div dir="rtl" className="text-lg font-bold">فاتورة ضريبية</div>}
          <div className="mt-1 font-mono">{inv.number}</div>
          <div className="mt-3">Date: {fmtDate(inv.issuedAt)}</div>
          {!paid && inv.dueAt && inv.status === "OPEN" && <div>Due: {fmtDate(inv.dueAt)}</div>}
          {paid && inv.paidAt && <div>Paid: {fmtDate(inv.paidAt)}{inv.method === "CARD" ? " by card" : " by bank transfer"}</div>}
          <div className={`mt-2 inline-block rounded px-2 py-0.5 text-xs font-bold ${paid ? "bg-emerald-100 text-emerald-800" : inv.status === "VOID" ? "bg-slate-200 text-slate-700" : "bg-amber-100 text-amber-800"}`}>
            {paid ? "PAID" : inv.status === "VOID" ? "VOID" : "UNPAID"}
          </div>
        </div>
      </div>

      <div className="mt-8">
        <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Bill to</div>
        <div className="mt-1 font-semibold">{inv.billToName}</div>
        {inv.billToAddress && <div>{inv.billToAddress}</div>}
        {inv.billToEmail && <div>{inv.billToEmail}</div>}
        {inv.billToVatNumber && <div>VAT no. {inv.billToVatNumber}</div>}
      </div>

      <table className="mt-8 w-full">
        <thead>
          <tr className="border-b border-slate-300 text-start text-xs uppercase tracking-wide text-slate-500">
            <th className="py-2">Description</th><th className="py-2 text-end">Amount</th>
          </tr>
        </thead>
        <tbody>
          <tr className="border-b border-slate-100">
            <td className="py-3">
              {inv.description}
              {inv.periodStart && inv.periodEnd && <div className="text-xs text-slate-500">{fmtDate(inv.periodStart)} to {fmtDate(inv.periodEnd)}</div>}
            </td>
            <td className="py-3 text-end tabular-nums">{money(inv.netPence)}</td>
          </tr>
        </tbody>
        <tfoot className="tabular-nums">
          <tr><td className="pt-3 text-end">Subtotal</td><td className="pt-3 text-end">{money(inv.netPence)}</td></tr>
          {inv.vatPence > 0 && <tr><td className="text-end">VAT at {vatPct}%{saudi ? " / ضريبة القيمة المضافة" : ""}</td><td className="text-end">{money(inv.vatPence)}</td></tr>}
          <tr className="text-base font-bold"><td className="pt-2 text-end">Total</td><td className="pt-2 text-end">{money(inv.totalPence)}</td></tr>
        </tfoot>
      </table>

      {!inv.vatPence && (seller().chargeVat
        ? <p className="mt-6 text-xs text-slate-500">Supply of services to a business outside {home.code === "GB" ? "the UK" : home.name}: outside the scope of {home.code === "GB" ? "UK" : home.name} VAT. The customer accounts for any VAT due in their own country under the reverse charge.</p>
        : <p className="mt-6 text-xs text-slate-500">{s.name} is not registered for VAT, so no VAT has been charged.</p>)}
      {inv.status === "OPEN" && inv.method === "BANK" && s.bank.length > 0 && (
        <div className="mt-8 rounded-lg bg-slate-50 p-4 print:border print:border-slate-300">
          <div className="font-semibold">How to pay</div>
          <p className="mt-1">By bank transfer, using <b>{inv.number}</b> as the reference.</p>
          <div className="mt-2">{s.bank.map((l) => <div key={l}>{l}</div>)}</div>
        </div>
      )}
      {qr && (
        <div className="mt-8 flex justify-center">
          <svg viewBox={`-2 -2 ${qr.size + 4} ${qr.size + 4}`} width={140} height={140} shapeRendering="crispEdges" role="img" aria-label="ZATCA QR code">
            <rect x={-2} y={-2} width={qr.size + 4} height={qr.size + 4} fill="#fff" />
            <path d={qr.path} fill="#000" />
          </svg>
        </div>
      )}
      <p className="mt-10 text-center text-xs text-slate-500">Thank you for using MatrixPOS.</p>
    </div>
  );
}
