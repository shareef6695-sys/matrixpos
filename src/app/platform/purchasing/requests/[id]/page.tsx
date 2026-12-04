import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { ErrorBanner, Pill } from "@/components/hq/ui";
import { PurchaseLines } from "@/components/hq/PurchaseLines";
import { requestAction } from "@/lib/server/actions/hq-purchasing";
import { purchasingRules } from "@/lib/server/hq-purchasing";
import { needsApproval } from "@/lib/hq/purchasing";
import { REQUEST_STATUS } from "@/lib/hq/labels";
import { baseCurrency, fmtBase } from "@/lib/hq/base";
import { fmtDate, fmtDateTime } from "@/lib/dates";

export const metadata = { title: "Purchase request" };

function Op({ id, op, label, primary, danger, note }: { id: string; op: string; label: string; primary?: boolean; danger?: boolean; note?: string }) {
  return (
    <form action={requestAction} className="flex items-center gap-2">
      <input type="hidden" name="id" value={id} /><input type="hidden" name="op" value={op} />
      {note && <input name="note" className="input w-56" placeholder={note} maxLength={1000} />}
      <button className={primary ? "btn-primary" : danger ? "btn-secondary text-red-700" : "btn-secondary"}>{label}</button>
    </form>
  );
}

export default async function RequestPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const h = await requireHq("purchasing.view");
  const { id } = await params;
  const { error } = await searchParams;
  const r = await db.hqPurchaseRequest.findUnique({ where: { id }, include: { lines: { orderBy: { position: "asc" } }, supplier: true, order: { select: { id: true, number: true } } } });
  if (!r) notFound();
  const [accounts, items, rules, people] = await Promise.all([
    db.hqAccount.findMany({ where: { id: { in: r.lines.map((l) => l.accountId).filter((x): x is string => !!x) } }, select: { id: true, code: true, name: true } }),
    db.hqItem.findMany({ where: { id: { in: r.lines.map((l) => l.itemId).filter((x): x is string => !!x) } }, select: { id: true, name: true, trackStock: true } }),
    purchasingRules(),
    db.user.findMany({ where: { id: { in: [r.requestedById, r.decidedById].filter((x): x is string => !!x) } }, select: { id: true, name: true } }),
  ]);
  const name = (uid: string | null) => people.find((p) => p.id === uid)?.name ?? "";
  const mine = r.requestedById === h.userId || h.can("purchasing.edit");
  const owner = h.role === "OWNER";
  const over = needsApproval(r.baseMinor, rules.limit);
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/platform/purchasing/requests" className="text-sm text-slate-500">← Purchase requests</Link>
          <h1 className="text-2xl font-bold tracking-tight">{r.title} <Pill s={r.status} map={REQUEST_STATUS} /></h1>
          <p className="text-sm text-slate-500">
            <span className="font-mono">{r.number}</span> · asked by {name(r.requestedById) || "HQ"} {fmtDateTime(r.createdAt)}
            {r.neededBy && ` · needed by ${fmtDate(r.neededBy)}`}{r.supplier && ` · supplier ${r.supplier.name}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {mine && (r.status === "DRAFT" || r.status === "REJECTED") && <Link href={`/platform/purchasing/requests/${r.id}/edit`} className="btn-secondary">Edit</Link>}
          {mine && (r.status === "DRAFT" || r.status === "REJECTED") && <Op id={r.id} op="submit" label={over && !owner ? "Send for approval" : "Submit"} primary />}
          {owner && r.status === "SUBMITTED" && <><Op id={r.id} op="approve" label="Approve" primary /><Op id={r.id} op="reject" label="Reject" note="Why (required)" danger /></>}
          {h.can("purchasing.edit") && r.status === "APPROVED" && <Link href={`/platform/purchasing/orders/new?request=${r.id}`} className="btn-primary">Raise purchase order</Link>}
          {r.order && <Link href={`/platform/purchasing/orders/${r.order.id}`} className="btn-secondary">Order {r.order.number}</Link>}
          {mine && !["ORDERED", "CANCELLED"].includes(r.status) && <Op id={r.id} op="cancel" label="Cancel" danger />}
          {mine && r.status === "DRAFT" && <Op id={r.id} op="delete" label="Delete" danger />}
        </div>
      </div>
      <ErrorBanner error={error} />
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <div className="card text-sm">
          <div className="font-semibold">Approval</div>
          <p className="mt-1 text-slate-600">
            {fmtBase(r.baseMinor)} with VAT{r.currency !== baseCurrency() && ` (${r.currency})`}: {over ? `over the ${fmtBase(rules.limit)} limit, so the owner approves it.` : `within the ${fmtBase(rules.limit)} limit.`}
          </p>
          {r.decidedAt && <p className="mt-1">{r.status === "REJECTED" ? "Rejected" : "Approved"} {fmtDateTime(r.decidedAt)}{r.decidedById && ` by ${name(r.decidedById)}`}{r.decisionNote && `: ${r.decisionNote}`}</p>}
        </div>
        {r.reason && <div className="card text-sm"><div className="font-semibold">Why</div><p className="mt-1 whitespace-pre-line text-slate-600">{r.reason}</p></div>}
      </div>
      <PurchaseLines lines={r.lines} currency={r.currency} accounts={new Map(accounts.map((a) => [a.id, `${a.code} ${a.name}`]))} items={new Map(items.map((i) => [i.id, i]))} />
    </div>
  );
}
