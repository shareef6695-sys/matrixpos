import Link from "next/link";
import { CompanyLogo } from "@/components/hq/CompanyLogo";
import { notFound } from "next/navigation";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { companyDetails } from "@/lib/server/company";
import { ErrorBanner, Pill, SentBanner } from "@/components/hq/ui";
import { DocActions } from "@/components/hq/DocActions";
import { sheetShareText } from "@/lib/server/hq-sheets";
import { PurchaseLines } from "@/components/hq/PurchaseLines";
import { poAction } from "@/lib/server/actions/hq-purchasing";
import { purchasingRules } from "@/lib/server/hq-purchasing";
import { needsApproval, stateOf, toBill, toReceive } from "@/lib/hq/purchasing";
import { fmtQty } from "@/lib/hq/stock";
import { BILL_STATUS, MATCH_STATUS, PO_STATUS } from "@/lib/hq/labels";
import { formatMoney } from "@/lib/hq/money";
import { fmtBase, isSaudiHq } from "@/lib/hq/base";
import { fmtDate, fmtDateTime } from "@/lib/dates";
import { LEGAL } from "@/lib/legal";

export const metadata = { title: "Purchase order" };

function Op({ id, op, label, primary, danger }: { id: string; op: string; label: string; primary?: boolean; danger?: boolean }) {
  return (
    <form action={poAction}>
      <input type="hidden" name="id" value={id} /><input type="hidden" name="op" value={op} />
      <button className={primary ? "btn-primary" : danger ? "btn-secondary text-red-700" : "btn-secondary"}>{label}</button>
    </form>
  );
}

export default async function PoPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; sent?: string }> }) {
  const h = await requireHq("purchasing.view");
  const { id } = await params;
  const { error, sent } = await searchParams;
  const o = await db.hqPurchaseOrder.findUnique({
    where: { id },
    include: {
      supplier: true, request: { select: { id: true, number: true, title: true } }, lines: { orderBy: { position: "asc" } },
      receipts: { orderBy: { createdAt: "asc" }, select: { id: true, number: true, date: true, status: true, reference: true } },
      bills: { orderBy: { createdAt: "asc" }, select: { id: true, reference: true, date: true, status: true, matchStatus: true, totalMinor: true, currency: true } },
    },
  });
  if (!o) notFound();
  const [accounts, items, rules, s, approver] = await Promise.all([
    db.hqAccount.findMany({ where: { id: { in: o.lines.map((l) => l.accountId).filter((x): x is string => !!x) } }, select: { id: true, code: true, name: true } }),
    db.hqItem.findMany({ where: { id: { in: o.lines.map((l) => l.itemId).filter((x): x is string => !!x) } }, select: { id: true, name: true, trackStock: true } }),
    purchasingRules(),
    companyDetails(),
    o.approvedById ? db.user.findUnique({ where: { id: o.approvedById }, select: { name: true } }) : null,
  ]);
  const edit = h.can("purchasing.edit");
  const owner = h.role === "OWNER";
  const states = o.lines.map(stateOf);
  const receivable = ["APPROVED", "SENT", "PARTLY_RECEIVED"].includes(o.status) && states.some((x) => toReceive(x) > 0);
  const billable = !["DRAFT", "AWAITING_APPROVAL", "CANCELLED"].includes(o.status) && states.some((x) => toBill(x) > 0);
  const live = o.receipts.filter((r) => r.status === "RECEIVED").length + o.bills.filter((b) => b.status !== "VOID").length;
  const saudi = isSaudiHq();
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <Link href="/platform/purchasing/orders" className="text-sm text-slate-500">← Purchase orders</Link>
          <h1 className="text-2xl font-bold tracking-tight">Purchase order {o.number} <Pill s={o.status} map={PO_STATUS} /></h1>
          <p className="text-sm text-slate-500">
            To <b>{o.supplier.name}</b>
            {o.request && <> · from request <Link href={`/platform/purchasing/requests/${o.request.id}`} className="font-mono text-violet-700">{o.request.number}</Link></>}
            {o.approvedAt && ` · approved ${fmtDateTime(o.approvedAt)}${approver ? ` by ${approver.name}` : ""}`}{o.sentAt && ` · sent ${fmtDateTime(o.sentAt)}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {edit && o.status === "DRAFT" && <Link href={`/platform/purchasing/orders/${o.id}/edit`} className="btn-secondary">Edit</Link>}
          {edit && o.status === "DRAFT" && <Op id={o.id} op="submit" label={needsApproval(o.baseMinor, rules.limit) && !owner ? "Submit (may need approval)" : "Approve and finish"} primary />}
          {owner && o.status === "AWAITING_APPROVAL" && <><Op id={o.id} op="approve" label="Approve" primary /><Op id={o.id} op="reject" label="Send back to draft" danger /></>}
          {edit && o.status === "APPROVED" && <Op id={o.id} op="sent" label="Mark as sent to supplier" primary />}
          {edit && receivable && <Link href={`/platform/purchasing/orders/${o.id}/receive`} className="btn-primary">Receive goods</Link>}
          {edit && h.can("accounts.edit") && billable && <Link href={`/platform/purchasing/orders/${o.id}/bill`} className="btn-primary">Enter supplier&apos;s bill</Link>}
          {!["DRAFT", "AWAITING_APPROVAL"].includes(o.status) && (
            <DocActions pdf={`/api/hq/pdf/po/${o.id}`}
              email={edit && o.status !== "CANCELLED" ? { kind: "po", id: o.id, to: o.supplier.email } : null}
              whatsapp={o.status === "CANCELLED" ? null : {
                phone: o.supplier.phone,
                text: await sheetShareText("po", o.id, o.supplier.name, `our purchase order ${o.number} for ${formatMoney(o.totalMinor, o.currency)}`),
              }} />
          )}
          {edit && ["APPROVED", "SENT", "PARTLY_RECEIVED", "RECEIVED"].includes(o.status) && <Op id={o.id} op="close" label="Close" />}
          {edit && o.status === "CLOSED" && <Op id={o.id} op="reopen" label="Reopen" />}
          {edit && !["CLOSED", "CANCELLED"].includes(o.status) && !live && <Op id={o.id} op="cancel" label="Cancel order" danger />}
          {edit && o.status === "DRAFT" && <Op id={o.id} op="delete" label="Delete" danger />}
        </div>
      </div>
      <ErrorBanner error={error} />
      <SentBanner sent={sent} />
      {o.status === "AWAITING_APPROVAL" && <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900 print:hidden">{fmtBase(o.baseMinor)} with VAT is over the {fmtBase(rules.limit)} limit, so the owner needs to approve this order before it goes to the supplier.</p>}

      <div className="mb-4 print:hidden">
        <PurchaseLines lines={o.lines} currency={o.currency} accounts={new Map(accounts.map((a) => [a.id, `${a.code} ${a.name}`]))} items={new Map(items.map((i) => [i.id, i]))} progress={!["DRAFT", "AWAITING_APPROVAL"].includes(o.status)} />
      </div>

      {(o.receipts.length > 0 || o.bills.length > 0) && (
        <div className="mb-4 grid gap-4 md:grid-cols-2 print:hidden">
          <div className="card">
            <h2 className="mb-2 font-semibold">Goods received</h2>
            {o.receipts.map((r) => (
              <div key={r.id} className="flex items-center justify-between gap-2 border-b border-slate-100 py-1.5 text-sm last:border-0">
                <Link href={`/platform/stock/receipts/${r.id}`} className="font-mono text-xs font-semibold text-violet-700">{r.number}</Link>
                <span>{fmtDate(r.date)}</span><span className="text-xs">{r.reference}</span><span>{r.status === "CANCELLED" ? "Cancelled" : "Received"}</span>
              </div>
            ))}
            {!o.receipts.length && <p className="text-sm text-slate-500">Nothing yet.</p>}
          </div>
          <div className="card">
            <h2 className="mb-2 font-semibold">Supplier&apos;s bills</h2>
            {o.bills.map((b) => (
              <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 py-1.5 text-sm last:border-0">
                <Link href={`/platform/bills/${b.id}`} className="font-mono text-xs font-semibold text-violet-700">{b.reference ?? "Bill"}</Link>
                <span>{fmtDate(b.date)}</span>
                {b.status === "VOID" ? <Pill s="VOID" map={BILL_STATUS} /> : b.matchStatus && <Pill s={b.matchStatus} map={MATCH_STATUS} />}
                <span className="tabular-nums">{formatMoney(b.totalMinor, b.currency)}</span>
              </div>
            ))}
            {!o.bills.length && <p className="text-sm text-slate-500">None yet.</p>}
          </div>
        </div>
      )}

      {/* The order as the supplier sees it. */}
      <div className="mx-auto max-w-3xl bg-white p-8 text-sm text-slate-800 shadow-sm ring-1 ring-slate-200 print:max-w-none print:p-0 print:shadow-none print:ring-0">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div>
            <CompanyLogo url={s.logoUrl} name={s.name} />
            <div className="text-2xl font-bold tracking-tight text-violet-800">{s.name}</div>
            {saudi && LEGAL.companyAr && <div className="text-lg font-semibold text-violet-800" dir="rtl" lang="ar">{LEGAL.companyAr}</div>}
            {s.address.map((l) => <div key={l}>{l}</div>)}
            {[s.email, s.phone].filter(Boolean).map((l) => <div key={l}>{l}</div>)}
            {s.vatNumber && <div>VAT no. {s.vatNumber}</div>}
          </div>
          <div className="text-end">
            <div className="text-2xl font-bold tracking-tight">Purchase order</div>
            {saudi && <div className="text-lg font-semibold" dir="rtl" lang="ar">أمر شراء</div>}
            <div className="mt-1 font-mono">{o.number}</div>
            <div className="mt-3">Date: {fmtDate(o.orderDate)}</div>
            {o.expectedDate && <div>Deliver by: {fmtDate(o.expectedDate)}</div>}
          </div>
        </div>
        <div className="mt-8 grid gap-6 sm:grid-cols-2">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Supplier</div>
            <div className="mt-1 font-semibold">{o.supplier.name}</div>
            {o.supplier.address && <div className="whitespace-pre-line">{o.supplier.address}</div>}
            {o.supplier.vatNumber && <div>VAT no. {o.supplier.vatNumber}</div>}
          </div>
          {o.deliverTo && <div><div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Deliver to</div><div className="mt-1 whitespace-pre-line">{o.deliverTo}</div></div>}
        </div>
        <table className="mt-6 w-full">
          <thead><tr className="border-b border-slate-300 text-start text-xs uppercase tracking-wide text-slate-500"><th className="py-2">Description</th><th className="py-2 ps-4 text-end">Qty</th><th className="py-2 ps-4 text-end">Price</th><th className="py-2 ps-4 text-end">VAT</th><th className="py-2 ps-4 text-end">Amount</th></tr></thead>
          <tbody>
            {o.lines.map((l) => (
              <tr key={l.id} className="border-b border-slate-100 align-top">
                <td className="whitespace-pre-line py-3 pe-3">{l.description}</td>
                <td className="py-3 ps-4 text-end tabular-nums">{fmtQty(l.quantity)}</td>
                <td className="py-3 ps-4 text-end tabular-nums">{formatMoney(l.unitMinor, o.currency)}</td>
                <td className="py-3 ps-4 text-end tabular-nums">{Number(l.taxPct) ? `${Number(l.taxPct)}%` : ""}</td>
                <td className="py-3 ps-4 text-end tabular-nums">{formatMoney(l.netMinor, o.currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <table className="ms-auto mt-3 tabular-nums"><tbody>
          {o.taxMinor > 0 && <tr><td className="pe-6 text-end">VAT</td><td className="text-end">{formatMoney(o.taxMinor, o.currency)}</td></tr>}
          <tr className="text-base font-bold"><td className="pe-6 pt-2 text-end">Total ({o.currency})</td><td className="pt-2 text-end">{formatMoney(o.totalMinor, o.currency)}</td></tr>
        </tbody></table>
        {o.notes && <div className="mt-6 whitespace-pre-line">{o.notes}</div>}
        {o.terms && <div className="mt-6 whitespace-pre-line text-xs text-slate-600"><div className="font-semibold">Terms</div>{o.terms}</div>}
        <p className="mt-6 text-xs text-slate-500">Please quote {o.number} on your delivery note and invoice.</p>
      </div>
    </div>
  );
}
