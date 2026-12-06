import Link from "next/link";
import { CompanyLogo } from "@/components/hq/CompanyLogo";
import { notFound } from "next/navigation";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { companyDetails } from "@/lib/server/company";
import { ErrorBanner, Pill, SentBanner } from "@/components/hq/ui";
import { DocActions } from "@/components/hq/DocActions";
import { sheetShareText } from "@/lib/server/hq-sheets";
import { phoneOf } from "@/lib/server/hq-pdf";
import { billTo } from "@/lib/server/hq-docs";
import { deliveryAction } from "@/lib/server/actions/hq-orders";
import { DELIVERY_STATUS } from "@/lib/hq/labels";
import { fmtQty } from "@/lib/hq/stock";
import { fmtDate, fmtDateTime, londonDate } from "@/lib/dates";
import { isSaudiHq } from "@/lib/hq/base";
import { LEGAL } from "@/lib/legal";
import { salesChain } from "@/lib/server/hq-chain";
import { SalesChain } from "@/components/hq/SalesChain";

export const metadata = { title: "Delivery note" };

export default async function DeliveryPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; sent?: string }> }) {
  const h = await requireHq("orders.view");
  const { id } = await params;
  const { error, sent } = await searchParams;
  const d = await db.hqDeliveryNote.findUnique({
    where: { id },
    include: { warehouse: { select: { name: true, kind: true } }, lines: { orderBy: { position: "asc" } }, salesOrder: { include: { client: { include: { contacts: true } }, quote: { select: { number: true } } } }, invoice: { select: { id: true, number: true } } },
  });
  if (!d) notFound();
  const edit = h.can("orders.edit");
  const s = await companyDetails();
  const c = d.salesOrder.client;
  const saudi = isSaudiHq();
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <Link href={`/platform/orders/${d.salesOrderId}`} className="text-sm text-slate-500">← Order {d.salesOrder.number}</Link>
          <h1 className="text-2xl font-bold tracking-tight">Delivery note {d.number} <Pill s={d.status} map={DELIVERY_STATUS} /></h1>
          <p className="text-sm text-slate-500">
            For <Link href={`/platform/clients/${c.id}`} className="font-semibold text-violet-700">{c.name}</Link>
            {d.invoice && <> · invoiced on <Link href={`/platform/invoices/${d.invoice.id}`} className="font-mono text-violet-700">{d.invoice.number}</Link></>}
            {d.deliveredAt && ` · delivered ${fmtDateTime(d.deliveredAt)}`}{d.cancelledAt && ` · cancelled ${fmtDateTime(d.cancelledAt)}`}
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          {edit && d.status === "DRAFT" && (
            <form action={deliveryAction} className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="id" value={d.id} /><input type="hidden" name="op" value="deliver" />
              <div><label className="label">Delivered on</label><input type="date" name="date" className="input" defaultValue={londonDate(d.date)} /></div>
              <div><label className="label">Signed for by</label><input name="receivedBy" className="input" maxLength={120} placeholder="Name" /></div>
              <button className="btn-primary">Mark as delivered</button>
            </form>
          )}
          <DocActions pdf={`/api/hq/pdf/delivery/${d.id}`}
            email={edit && d.status !== "CANCELLED" ? { kind: "delivery", id: d.id, to: billTo(c).billToEmail } : null}
            whatsapp={d.status === "CANCELLED" ? null : {
              phone: phoneOf(c), country: c.country,
              text: await sheetShareText("delivery", d.id, c.name, `delivery note ${d.number} for your order ${d.salesOrder.clientRef ?? d.salesOrder.number}`),
            }} />
          {edit && d.status === "DRAFT" && <form action={deliveryAction}><input type="hidden" name="id" value={d.id} /><input type="hidden" name="op" value="delete" /><button className="btn-secondary text-red-700">Delete</button></form>}
          {edit && d.status === "DELIVERED" && <form action={deliveryAction}><input type="hidden" name="id" value={d.id} /><input type="hidden" name="op" value="cancel" /><button className="btn-secondary text-red-700">Cancel (goods came back)</button></form>}
        </div>
      </div>
      <ErrorBanner error={error} />
      <SentBanner sent={sent} />
      <SalesChain chain={await salesChain({ orderId: d.salesOrderId })} here={d.id} />

      <div className="mx-auto max-w-3xl bg-white p-8 text-sm text-slate-800 shadow-sm ring-1 ring-slate-200 print:max-w-none print:p-0 print:shadow-none print:ring-0">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div>
            <CompanyLogo url={s.logoUrl} name={s.name} />
            <div className="text-2xl font-bold tracking-tight text-violet-800">{s.name}</div>
            {saudi && LEGAL.companyAr && <div className="text-lg font-semibold text-violet-800" dir="rtl" lang="ar">{LEGAL.companyAr}</div>}
            {s.address.map((l) => <div key={l}>{l}</div>)}
            {[s.email, s.phone].filter(Boolean).map((l) => <div key={l}>{l}</div>)}
          </div>
          <div className="text-end">
            <div className="text-2xl font-bold tracking-tight">Delivery note</div>
            {saudi && <div className="text-lg font-semibold" dir="rtl" lang="ar">إشعار تسليم</div>}
            <div className="mt-1 font-mono">{d.number}</div>
            <div className="mt-3">Date: {fmtDate(d.date)}</div>
            <div>Our order: <span className="font-mono">{d.salesOrder.number}</span></div>
            {d.salesOrder.clientRef && <div>Your order: <span className="font-mono">{d.salesOrder.clientRef}</span></div>}
            {d.salesOrder.quote && <div>Quote: <span className="font-mono">{d.salesOrder.quote.number}</span></div>}
          </div>
        </div>
        <div className="mt-8 grid gap-6 sm:grid-cols-2">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Customer</div>
            <div className="mt-1 font-semibold">{c.name}</div>
            {c.nameAr && <div dir="rtl" lang="ar">{c.nameAr}</div>}
            {c.phone && <div>{c.phone}</div>}
          </div>
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Deliver to</div>
            <div className="mt-1 whitespace-pre-line">{d.deliverTo}</div>
            {d.carrier && <div className="mt-1 text-slate-600">By: {d.carrier}</div>}
            {d.warehouse && <div className="mt-1 text-slate-600 print:hidden">From: {d.warehouse.name}</div>}
          </div>
        </div>
        <table className="mt-6 w-full">
          <thead>
            <tr className="border-b border-slate-300 text-start text-xs uppercase tracking-wide text-slate-500"><th className="py-2">#</th><th className="py-2">Description</th><th className="py-2 ps-4 text-end">Qty</th></tr>
          </thead>
          <tbody>
            {d.lines.map((l, i) => (
              <tr key={l.id} className="border-b border-slate-100 align-top">
                <td className="py-3 pe-3 text-slate-500">{i + 1}</td>
                <td className="py-3 pe-3">
                  <div className="whitespace-pre-line">{l.description}</div>
                  {l.serials.length > 0 && <div className="mt-1 font-mono text-xs text-slate-600">S/N: {l.serials.join(", ")}</div>}
                </td>
                <td className="whitespace-nowrap py-3 ps-4 text-end tabular-nums">{fmtQty(l.quantity)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {d.notes && <div className="mt-6 whitespace-pre-line">{d.notes}</div>}
        <div className="mt-12 grid gap-8 sm:grid-cols-2">
          <div><div className="border-b border-slate-400 pb-8">{d.receivedBy ?? ""}</div><div className="mt-1 text-xs text-slate-500">Received in good condition by (name and signature)</div></div>
          <div><div className="border-b border-slate-400 pb-8">{d.deliveredAt ? fmtDate(d.date) : ""}</div><div className="mt-1 text-xs text-slate-500">Date</div></div>
        </div>
      </div>
    </div>
  );
}
