import { fmtDate } from "@/lib/dates";
import { salesVatCode } from "@/lib/hq/saudi-vat";
import { CompanyLogo } from "@/components/hq/CompanyLogo";
import { printedRegistration } from "@/lib/legal";
import { companyDetails } from "@/lib/server/company";
import { formatMoney } from "@/lib/hq/money";
import { isSaudiHq } from "@/lib/hq/base";
import { LEGAL } from "@/lib/legal";
import { qrPath } from "@/lib/qr";
import { zatcaQr } from "@/lib/zatca/qr";

export interface DocLine { id: string; description: string; quantity: unknown; unitMinor: number; discountPct: unknown; taxPct: unknown; amountMinor: number; item?: { vatCode?: string | null } | null }
export interface DocData {
  kind: "quote" | "invoice" | "credit" | "order";
  /** A sales order: the client's own order number. */
  clientRef?: string | null;
  /** A credit note: the invoice it is against. */
  against?: string;
  /** The documents it comes from, printed under the date: the quote, our order, the delivery notes. */
  refs?: [string, string][];
  number: string; title: string | null; status: string; currency: string;
  issueDate: Date; endDate: Date | null;
  subtotalMinor: number; discountMinor: number; taxMinor: number; totalMinor: number; paidMinor?: number;
  notes: string | null; terms: string | null;
  billToName: string; billToNameAr?: string | null; billToAddress: string | null; billToEmail: string | null; billToVatNumber: string | null;
  lines: DocLine[];
  /** Horizon HQ: the signed e-invoice's QR code and whether it went as a simplified invoice. */
  zatca?: { qr: string; simplified: boolean } | null;
  /** An invoice that can be paid online: its payment link. */
  payUrl?: string | null;
}

const decimal = (minor: number) => `${minor < 0 ? "-" : ""}${Math.floor(Math.abs(minor) / 100)}.${String(Math.abs(minor) % 100).padStart(2, "0")}`;

const qty = (q: unknown) => Number(q).toLocaleString("en-GB", { maximumFractionDigits: 3 });

/**
 * Horizon HQ issues tax invoices: the Arabic title, and the ZATCA QR code (Phase 2 once e-invoiced, otherwise the
 * Phase 1 fields). Shared by the page and the PDF.
 */
export function taxDoc(d: DocData, sellerName: string, vatNumber: string | null | undefined, paid: boolean) {
  const saudi = isSaudiHq() && (d.kind === "invoice" || d.kind === "credit") && !!vatNumber;
  const qrText = saudi && d.status !== "DRAFT" && d.status !== "VOID"
    ? d.zatca?.qr ?? zatcaQr({ sellerName: LEGAL.companyAr || sellerName, vatNumber: vatNumber!, timestamp: d.issueDate, total: decimal(d.totalMinor), vat: decimal(d.taxMinor) })
    : null;
  const arabic = !isSaudiHq() ? null : d.kind === "quote" ? "عرض سعر" : d.kind === "order" ? "أمر بيع" : !saudi ? null
    : d.kind === "credit" ? "إشعار دائن" : d.zatca?.simplified ? "فاتورة ضريبية مبسطة" : "فاتورة ضريبية";
  const heading = saudi && d.kind === "invoice" && d.status !== "VOID" ? (d.zatca?.simplified ? "Simplified tax invoice" : "Tax invoice")
    : d.kind === "credit" ? (d.status === "VOID" ? "Credit note (cancelled)" : "Credit note") : d.kind === "quote" ? "Quote" : d.kind === "order" ? "Sales order" : paid ? "Receipt" : d.status === "VOID" ? "Invoice (cancelled)" : "Invoice";
  return { saudi, qrText, arabic, heading };
}

/** Bank details go on quotes and on invoices with something left to pay. */
export const showBank = (d: DocData, due: number) =>
  (d.kind === "quote" && d.status !== "DECLINED") || (d.kind === "invoice" && due > 0 && d.status !== "VOID");

/** A printable A4 quote or invoice. Print → Save as PDF downloads it. */
export async function HqDocument({ d }: { d: DocData }) {
  const s = await companyDetails();
  const paid = d.kind === "invoice" && d.status === "PAID";
  const due = d.totalMinor - (d.paidMinor ?? 0);
  const anyDiscount = d.lines.some((l) => Number(l.discountPct) > 0);
  const anyTax = d.lines.some((l) => Number(l.taxPct) > 0);
  // Zero-rated, exempt and out of scope lines: the tax invoice gives the reason (VAT Regulations, Article 53).
  const noVatReasons = [...new Map(d.lines.map((l) => salesVatCode(l.item?.vatCode)).filter((c): c is NonNullable<typeof c> => !!c).map((c) => [c.code, c])).values()];
  const noVatMark = (code: string | null | undefined) => noVatReasons.findIndex((c) => c.code === code) + 1;
  const { saudi, qrText, arabic, heading } = taxDoc(d, s.name, s.vatNumber, paid);
  const qr = qrText ? qrPath(qrText) : null;
  const registration = printedRegistration(s.companyNumber, s.country);
  return (
    <div data-no-tr dir="ltr" className="mx-auto max-w-3xl bg-white p-8 text-sm text-slate-800 shadow-sm ring-1 ring-slate-200 print:max-w-none print:p-0 print:shadow-none print:ring-0">
      <div className="flex flex-wrap items-start justify-between gap-6">
        <div>
          <CompanyLogo url={s.logoUrl} name={s.name} />
          <div className="text-2xl font-bold tracking-tight text-violet-800">{s.name}</div>
          {isSaudiHq() && LEGAL.companyAr && <div className="text-lg font-semibold text-violet-800" dir="rtl" lang="ar">{LEGAL.companyAr}</div>}
          {s.address.map((l) => <div key={l}>{l}</div>)}
          {[s.email, s.phone, s.website].filter(Boolean).map((l) => <div key={l}>{l}</div>)}
          {registration && <div>{registration}</div>}
          {s.vatNumber && <div>VAT no. {s.vatNumber}{saudi && <span lang="ar"> · الرقم الضريبي</span>}</div>}
        </div>
        <div className="text-end">
          <div className="text-2xl font-bold tracking-tight">{heading}</div>
          {arabic && <div className="text-lg font-semibold" dir="rtl" lang="ar">{arabic}</div>}
          <div className="mt-1 font-mono">{d.number}</div>
          <div className="mt-3">Date: {fmtDate(d.issueDate)}</div>
          {d.against && <div>Against invoice: <span className="font-mono">{d.against}</span></div>}
          {d.clientRef && <div>Your order: <span className="font-mono">{d.clientRef}</span></div>}
          {d.refs?.map(([k, v]) => <div key={k}>{k}: <span className="font-mono">{v}</span></div>)}
          {d.endDate && <div>{d.kind === "quote" ? "Valid until" : d.kind === "order" ? "Deliver by" : "Due"}: {fmtDate(d.endDate)}</div>}
        </div>
      </div>

      <div className="mt-8">
        <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{d.kind === "quote" ? "Prepared for" : d.kind === "order" ? "Ordered by" : d.kind === "credit" ? "Credited to" : "Bill to"}</div>
        <div className="mt-1 font-semibold">{d.billToName}</div>
        {d.billToNameAr && <div dir="rtl" lang="ar">{d.billToNameAr}</div>}
        {d.billToAddress && <div>{d.billToAddress}</div>}
        {d.billToEmail && <div>{d.billToEmail}</div>}
        {d.billToVatNumber && <div>VAT no. {d.billToVatNumber}</div>}
      </div>
      {d.title && <div className="mt-6 text-base font-semibold">{d.title}</div>}

      <table className="mt-6 w-full">
        <thead>
          <tr className="border-b border-slate-300 text-start text-xs uppercase tracking-wide text-slate-500">
            <th className="py-2">Description</th><th className="py-2 ps-4 text-end">Qty</th><th className="py-2 ps-4 text-end">Price</th>
            {anyDiscount && <th className="py-2 ps-4 text-end">Discount</th>}
            {anyTax && <th className="py-2 ps-4 text-end">VAT</th>}
            <th className="py-2 ps-4 text-end">Amount</th>
          </tr>
        </thead>
        <tbody>
          {d.lines.map((l) => (
            <tr key={l.id} className="border-b border-slate-100 align-top">
              <td className="whitespace-pre-line py-3 pe-3">{l.description}</td>
              <td className="whitespace-nowrap py-3 ps-4 text-end tabular-nums">{qty(l.quantity)}</td>
              <td className="whitespace-nowrap py-3 ps-4 text-end tabular-nums">{formatMoney(l.unitMinor, d.currency)}</td>
              {anyDiscount && <td className="whitespace-nowrap py-3 ps-4 text-end tabular-nums">{Number(l.discountPct) ? `${Number(l.discountPct)}%` : ""}</td>}
              {anyTax && <td className="whitespace-nowrap py-3 ps-4 text-end tabular-nums">{Number(l.taxPct)}%{salesVatCode(l.item?.vatCode) ? <sup>{noVatMark(l.item?.vatCode)}</sup> : null}</td>}
              <td className="whitespace-nowrap py-3 ps-4 text-end tabular-nums">{formatMoney(l.amountMinor, d.currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {noVatReasons.length > 0 && (
        <ul className="mt-2 text-xs text-slate-600">
          {noVatReasons.map((c, i) => <li key={c.code}><sup>{i + 1}</sup> {c.text} ({c.code}{c.category === "Z" ? ", zero-rated" : c.category === "E" ? ", exempt" : ""}) / {c.category === "Z" ? "خاضع لنسبة الصفر" : c.category === "E" ? "معفى من الضريبة" : "غير خاضع للضريبة"}</li>)}
        </ul>
      )}
      <table className="ms-auto mt-3 tabular-nums">
        <tbody>
          {d.discountMinor > 0 && <>
            <tr><td className="pe-6 text-end">Subtotal</td><td className="text-end">{formatMoney(d.subtotalMinor, d.currency)}</td></tr>
            <tr><td className="pe-6 text-end">Discount</td><td className="text-end">-{formatMoney(d.discountMinor, d.currency)}</td></tr>
          </>}
          {d.taxMinor > 0 && <tr><td className="pe-6 text-end">VAT</td><td className="text-end">{formatMoney(d.taxMinor, d.currency)}</td></tr>}
          <tr className="text-base font-bold"><td className="pe-6 pt-2 text-end">{d.kind === "credit" ? "Total credited" : "Total"} ({d.currency})</td><td className="pt-2 text-end">{formatMoney(d.totalMinor, d.currency)}</td></tr>
          {d.kind === "invoice" && (d.paidMinor ?? 0) > 0 && <>
            <tr><td className="pe-6 text-end">Paid</td><td className="text-end">-{formatMoney(d.paidMinor!, d.currency)}</td></tr>
            <tr className="font-bold"><td className="pe-6 text-end">Left to pay</td><td className="text-end">{formatMoney(due, d.currency)}</td></tr>
          </>}
        </tbody>
      </table>

      {!d.taxMinor && !s.chargeVat && <p className="mt-6 text-xs text-slate-500">{s.name} is not registered for VAT, so no VAT is charged.</p>}
      {d.notes && <div className="mt-6 whitespace-pre-line">{d.notes}</div>}
      {d.payUrl && (
        <div className="mt-8 rounded-lg bg-violet-50 p-4 print:border print:border-slate-300">
          <div className="font-semibold">Pay online by card</div>
          <p className="mt-1"><a href={d.payUrl} className="break-all font-semibold text-violet-700 underline print:text-black print:no-underline">{d.payUrl}</a></p>
        </div>
      )}
      {showBank(d, due) && s.bank.length > 0 && (
        <div className="mt-8 rounded-lg bg-slate-50 p-4 print:border print:border-slate-300">
          <div className="font-semibold">{d.kind === "quote" ? "Bank details" : "How to pay"}</div>
          <p className="mt-1">By bank transfer, using <b>{d.number}</b> as the reference.</p>
          <div className="mt-2">{s.bank.map((l) => <div key={l}>{l}</div>)}</div>
        </div>
      )}
      {d.terms && <div className="mt-6 whitespace-pre-line text-xs text-slate-600"><div className="font-semibold">Terms</div>{d.terms}</div>}
      {qr && (
        <div className="mt-6 flex items-center gap-3">
          <svg viewBox={`-2 -2 ${qr.size + 4} ${qr.size + 4}`} width={120} height={120} shapeRendering="crispEdges" role="img" aria-label="ZATCA QR code">
            <rect x={-2} y={-2} width={qr.size + 4} height={qr.size + 4} fill="#fff" /><path d={qr.path} fill="#000" />
          </svg>
          <div className="text-xs text-slate-500">{d.zatca ? "ZATCA e-invoice" : "ZATCA QR code"}</div>
        </div>
      )}
    </div>
  );
}

