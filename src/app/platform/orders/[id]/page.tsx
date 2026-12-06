import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/server/db";
import { docCredit } from "@/lib/server/hq-credit";
import { CreditPanel } from "@/components/hq/CreditPanel";
import { requireHq } from "@/lib/server/hq";
import { billTo } from "@/lib/server/hq-docs";
import { HqDocument } from "@/components/hq/HqDocument";
import { ErrorBanner, Pill, SentBanner } from "@/components/hq/ui";
import { DocActions } from "@/components/hq/DocActions";
import { sheetShareText } from "@/lib/server/hq-sheets";
import { phoneOf } from "@/lib/server/hq-pdf";
import { orderAction, orderToInvoice } from "@/lib/server/actions/hq-orders";
import { lineState } from "@/lib/server/hq-stock";
import { deliverable, fmtQty, fromMilli, invoiceable, milli } from "@/lib/hq/stock";
import { DELIVERY_STATUS, INVOICE_STATUS, ORDER_STATUS } from "@/lib/hq/labels";
import { fmtDate, fmtDateTime } from "@/lib/dates";
import { formatMoney } from "@/lib/hq/money";

export const metadata = { title: "Sales order" };

function Op({ id, op, label, primary, danger }: { id: string; op: string; label: string; primary?: boolean; danger?: boolean }) {
  return (
    <form action={orderAction}>
      <input type="hidden" name="id" value={id} /><input type="hidden" name="op" value={op} />
      <button className={primary ? "btn-primary" : danger ? "btn-secondary text-red-700" : "btn-secondary"}>{label}</button>
    </form>
  );
}

export default async function OrderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; sent?: string }> }) {
  const h = await requireHq("orders.view");
  const { id } = await params;
  const { error, sent } = await searchParams;
  const o = await db.hqSalesOrder.findUnique({
    where: { id },
    include: {
      client: { include: { contacts: true } }, quote: { select: { id: true, number: true } },
      lines: { orderBy: { position: "asc" }, include: { item: { select: { id: true, name: true, trackStock: true, kind: true, onHand: true, serialized: true, vatCode: true } } } },
      deliveries: { orderBy: { createdAt: "asc" }, include: { _count: { select: { lines: true } }, invoice: { select: { id: true, number: true } } } },
      invoices: { orderBy: { createdAt: "asc" }, select: { id: true, number: true, status: true, totalMinor: true, currency: true, issueDate: true } },
    },
  });
  if (!o) notFound();
  const credit = o.status === "DRAFT" ? await docCredit("order", o.id) : null;
  const creditBy = o.creditOkById ? (await db.user.findUnique({ where: { id: o.creditOkById }, select: { name: true } }))?.name : null;
  const edit = h.can("orders.edit");
  const open = ["CONFIRMED", "PARTLY_DELIVERED", "DELIVERED"].includes(o.status);
  const states = o.lines.map((l) => ({ l, s: lineState(l) }));
  const toDeliver = states.reduce((n, x) => n + deliverable(x.s), 0);
  const toInvoice = states.reduce((n, x) => n + invoiceable(x.s), 0);
  const draftInvoice = o.invoices.some((i) => i.status === "DRAFT");
  const live = o.deliveries.filter((d) => d.status !== "CANCELLED").length + o.invoices.filter((i) => i.status !== "VOID").length;
  const to = billTo(o.client);
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <Link href="/platform/orders" className="text-sm text-slate-500">← Sales orders</Link>
          <h1 className="text-2xl font-bold tracking-tight">Sales order {o.number} <Pill s={o.status} map={ORDER_STATUS} /></h1>
          <p className="text-sm text-slate-500">
            For <Link href={`/platform/clients/${o.clientId}`} className="font-semibold text-violet-700">{o.client.name}</Link>
            {o.clientRef && <> · their order <span className="font-mono">{o.clientRef}</span></>}
            {o.quote && <> · from quote <Link href={`/platform/quotes/${o.quote.id}`} className="font-mono text-violet-700">{o.quote.number}</Link></>}
            {o.confirmedAt && ` · confirmed ${fmtDateTime(o.confirmedAt)}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {edit && (o.status === "DRAFT" || o.status === "CONFIRMED") && !live && <Link href={`/platform/orders/${o.id}/edit`} className="btn-secondary">Edit</Link>}
          {edit && o.status === "DRAFT" && <Op id={o.id} op="confirm" label="Confirm order" primary />}
          {edit && (o.status === "CONFIRMED" || o.status === "PARTLY_DELIVERED") && toDeliver > 0 && <Link href={`/platform/orders/${o.id}/deliver`} className="btn-primary">New delivery note</Link>}
          {h.can("invoices.edit") && open && toInvoice > 0 && !draftInvoice && (
            <form action={orderToInvoice}><input type="hidden" name="id" value={o.id} /><button className={toDeliver ? "btn-secondary" : "btn-primary"}>Invoice {toDeliver ? "what's delivered" : "the order"}</button></form>
          )}
          <DocActions pdf={`/api/hq/pdf/order/${o.id}`}
            email={edit && o.status !== "DRAFT" && o.status !== "CANCELLED" ? { kind: "order", id: o.id, to: to.billToEmail } : null}
            whatsapp={o.status === "DRAFT" || o.status === "CANCELLED" ? null : {
              phone: phoneOf(o.client), country: o.client.country,
              text: await sheetShareText("order", o.id, o.client.name, `our order confirmation ${o.number} for ${formatMoney(o.totalMinor, o.currency)}`),
            }} />
          {edit && o.status === "CONFIRMED" && !live && <Op id={o.id} op="unconfirm" label="Back to draft" />}
          {edit && open && <Op id={o.id} op="close" label="Close (nothing more to send)" />}
          {edit && o.status === "CLOSED" && <Op id={o.id} op="reopen" label="Reopen" />}
          {edit && o.status !== "CANCELLED" && o.status !== "CLOSED" && !live && <Op id={o.id} op="cancel" label="Cancel order" danger />}
          {edit && (o.status === "DRAFT" || o.status === "CANCELLED") && !o.deliveries.length && !o.invoices.length && <Op id={o.id} op="delete" label="Delete" danger />}
        </div>
      </div>
      <ErrorBanner error={error} />
      <CreditPanel kind="order" id={o.id} credit={credit} canApprove={h.can("credit.manage")} approvedBy={creditBy} approvedAt={o.creditOkAt} note={o.creditOkNote} />
      <SentBanner sent={sent} />

      {o.status !== "DRAFT" && (
        <div className="card mb-4 overflow-x-auto p-0 print:hidden">
          <table className="table">
            <thead><tr><th>Item</th><th className="text-end">Ordered</th><th className="text-end">Delivered</th><th className="text-end">Invoiced</th><th className="text-end">Left to deliver</th><th className="text-end">In stock</th></tr></thead>
            <tbody>
              {states.map(({ l, s }) => {
                const left = deliverable(s);
                const short = l.item?.trackStock && left > milli(l.item.onHand);
                return (
                  <tr key={l.id}>
                    <td>{l.item ? <Link href={l.item.trackStock ? `/platform/stock/${l.item.id}` : `/platform/catalogue#${l.item.id}`} className="text-violet-700">{l.description.split("\n")[0]}</Link> : l.description.split("\n")[0]}{!s.needsDelivery && <span className="ms-2 text-xs text-slate-500">no delivery needed</span>}</td>
                    <td className="text-end tabular-nums">{fmtQty(l.quantity)}</td>
                    <td className="text-end tabular-nums">{s.needsDelivery ? fmtQty(l.deliveredQty) : "—"}</td>
                    <td className="text-end tabular-nums">{fmtQty(l.invoicedQty)}</td>
                    <td className="text-end tabular-nums">{s.needsDelivery ? fromMilli(left) : "—"}</td>
                    <td className={`text-end tabular-nums ${short ? "font-semibold text-red-700" : ""}`}>{l.item?.trackStock ? fmtQty(l.item.onHand) : ""}{short && " (short)"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {(o.deliveries.length > 0 || o.invoices.length > 0) && (
        <div className="mb-4 grid gap-4 md:grid-cols-2 print:hidden">
          <div className="card">
            <h2 className="mb-2 font-semibold">Delivery notes</h2>
            {o.deliveries.map((d) => (
              <div key={d.id} className="flex items-center justify-between gap-2 border-b border-slate-100 py-1.5 text-sm last:border-0">
                <Link href={`/platform/deliveries/${d.id}`} className="font-mono text-xs font-semibold text-violet-700">{d.number}</Link>
                <span>{fmtDate(d.date)}</span><Pill s={d.status} map={DELIVERY_STATUS} />
                {d.invoice ? <Link href={`/platform/invoices/${d.invoice.id}`} className="text-xs text-violet-700">invoiced on {d.invoice.number}</Link> : d.status === "DELIVERED" ? <span className="text-xs text-amber-700">not invoiced yet</span> : <span />}
              </div>
            ))}
            {!o.deliveries.length && <p className="text-sm text-slate-500">None yet.</p>}
          </div>
          <div className="card">
            <h2 className="mb-2 font-semibold">Invoices</h2>
            {o.invoices.map((i) => (
              <div key={i.id} className="flex items-center justify-between gap-2 border-b border-slate-100 py-1.5 text-sm last:border-0">
                <Link href={`/platform/invoices/${i.id}`} className="font-mono text-xs font-semibold text-violet-700">{i.number}</Link>
                <span>{fmtDate(i.issueDate)}</span><Pill s={i.status} map={INVOICE_STATUS} /><span className="tabular-nums">{formatMoney(i.totalMinor, i.currency)}</span>
              </div>
            ))}
            {!o.invoices.length && <p className="text-sm text-slate-500">None yet.</p>}
          </div>
        </div>
      )}
      {o.deliveryAddress && <p className="mb-4 text-sm text-slate-600 print:hidden"><b>Deliver to:</b> {o.deliveryAddress}</p>}

      <HqDocument d={{
        kind: "order", number: o.number, title: o.title, status: o.status, currency: o.currency, issueDate: o.orderDate, endDate: o.deliveryDate, clientRef: o.clientRef,
        refs: o.quote ? [["Quote", o.quote.number]] : undefined,
        subtotalMinor: o.subtotalMinor, discountMinor: o.discountMinor, taxMinor: o.taxMinor, totalMinor: o.totalMinor, notes: o.notes, terms: o.terms,
        billToName: to.billToName, billToAddress: to.billToAddress, billToEmail: to.billToEmail, billToVatNumber: to.billToVatNumber, lines: o.lines,
      }} />
    </div>
  );
}
