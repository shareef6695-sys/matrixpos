import Link from "next/link";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { PageHeader } from "@/components/admin";
import { Pill, Tabs } from "@/components/hq/ui";
import { ActionForm } from "@/components/FormMessage";
import { purchasingRules } from "@/lib/server/hq-purchasing";
import { savePurchasingRules } from "@/lib/server/actions/hq-purchasing";
import { REQUEST_STATUS } from "@/lib/hq/labels";
import { formatMoney, minorToInput } from "@/lib/hq/money";
import { baseCurrency, fmtBase } from "@/lib/hq/base";
import { fmtDate } from "@/lib/dates";
import type { HqPurchaseStatus } from "@prisma/client";

export const metadata = { title: "Purchase requests" };

const TABS: [string, string][] = [["all", "All"], ["DRAFT", "Drafts"], ["SUBMITTED", "Waiting for approval"], ["APPROVED", "Approved"], ["ORDERED", "Ordered"], ["REJECTED", "Rejected"]];

export default async function Requests({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const h = await requireHq("purchasing.view");
  const { f = "all" } = await searchParams;
  const status = TABS.some(([k]) => k === f) && f !== "all" ? (f as HqPurchaseStatus) : undefined;
  const [requests, waiting, rules] = await Promise.all([
    db.hqPurchaseRequest.findMany({ where: status ? { status } : {}, orderBy: { createdAt: "desc" }, take: 500, include: { supplier: { select: { name: true } } } }),
    h.role === "OWNER" ? Promise.all([db.hqPurchaseRequest.count({ where: { status: "SUBMITTED" } }), db.hqPurchaseOrder.count({ where: { status: "AWAITING_APPROVAL" } })]) : Promise.resolve([0, 0]),
    purchasingRules(),
  ]);
  const users = await db.user.findMany({ where: { id: { in: requests.map((r) => r.requestedById).filter((x): x is string => !!x) } }, select: { id: true, name: true } });
  const who = new Map(users.map((u) => [u.id, u.name]));
  return (
    <div>
      <PageHeader title="Purchase requests" sub={`Ask to buy something. Over ${fmtBase(rules.limit)} with VAT, the owner approves it; then it becomes a purchase order. Bills and expenses entered without an order follow the same limit.`}
        actions={h.can("purchasing.request") ? <Link href="/platform/purchasing/requests/new" className="btn-primary">New request</Link> : null} />
      {(waiting[0] > 0 || waiting[1] > 0) && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          Waiting for your approval:{" "}
          {waiting[0] > 0 && <Link href="/platform/purchasing/requests?f=SUBMITTED" className="font-semibold underline">{waiting[0]} request{waiting[0] === 1 ? "" : "s"}</Link>}
          {waiting[0] > 0 && waiting[1] > 0 && " and "}
          {waiting[1] > 0 && <Link href="/platform/purchasing/orders?f=AWAITING_APPROVAL" className="font-semibold underline">{waiting[1]} purchase order{waiting[1] === 1 ? "" : "s"}</Link>}
        </div>
      )}
      <Tabs base="/platform/purchasing/requests" current={status ?? "all"} tabs={TABS} />
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Number</th><th>What</th><th>Asked by</th><th>Supplier</th><th>Needed by</th><th>Status</th><th className="text-end">Total</th></tr></thead>
          <tbody>
            {requests.map((r) => (
              <tr key={r.id}>
                <td><Link href={`/platform/purchasing/requests/${r.id}`} className="font-mono text-xs font-semibold text-violet-700">{r.number}</Link></td>
                <td>{r.title}</td><td>{who.get(r.requestedById ?? "") ?? ""}</td><td>{r.supplier?.name}</td>
                <td>{r.neededBy ? fmtDate(r.neededBy) : ""}</td><td><Pill s={r.status} map={REQUEST_STATUS} /></td>
                <td className="text-end tabular-nums">{formatMoney(r.totalMinor, r.currency)}</td>
              </tr>
            ))}
            {!requests.length && <tr><td colSpan={7} className="text-center text-slate-500">No requests here.</td></tr>}
          </tbody>
        </table>
      </div>
      {h.role === "OWNER" && (
        <details className="card mt-6 max-w-xl">
          <summary className="cursor-pointer font-semibold">Approval limit, price check and two people for bills</summary>
          <ActionForm action={savePurchasingRules} className="mt-3 space-y-3" submit="Save">
            <div><label className="label">Owner approves purchases over ({baseCurrency()}, with VAT; blank = {fmtBase(baseCurrency() === "SAR" ? 500_000 : 100_000)})</label><input name="limit" className="input" inputMode="decimal" defaultValue={minorToInput(rules.limit, baseCurrency())} /></div>
            <div><label className="label">Hold a supplier&apos;s bill when its price is more than this % over the order (blank = 0)</label><input name="tolerance" className="input" inputMode="decimal" defaultValue={rules.tolerancePct ? String(rules.tolerancePct) : ""} /></div>
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="billTwoPeople" defaultChecked={rules.billTwoPeople} className="mt-1" /> <span>Two people for bills: whoever enters a supplier&apos;s bill can&apos;t also record paying it (you can). Untick only if one person does all the accounts.</span></label>
          </ActionForm>
        </details>
      )}
    </div>
  );
}
