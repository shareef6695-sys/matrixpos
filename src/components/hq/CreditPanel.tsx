import { approveCredit } from "@/lib/server/actions/hq-credit";
import type { DocCredit } from "@/lib/server/hq-credit";
import { fmtBase } from "@/lib/hq/base";
import { fmtDateTime } from "@/lib/dates";

/**
 * On a draft order or invoice: says when it is over the client's credit limit (or they're on stop), and lets a
 * manager approve it. Nothing shows when it's within the limit.
 */
export function CreditPanel({ kind, id, credit, canApprove, approvedBy, approvedAt, note }: {
  kind: "order" | "invoice"; id: string; credit: DocCredit | null; canApprove: boolean; approvedBy?: string | null; approvedAt?: Date | null; note?: string | null;
}) {
  if (!credit || credit.verdict.ok) return null;
  if (credit.approved) {
    return <p className="mb-4 rounded-lg bg-sky-50 p-3 text-sm text-sky-800">Over the credit limit, approved by {approvedBy ?? "a manager"}{approvedAt ? ` on ${fmtDateTime(approvedAt)}` : ""}{note ? `: ${note}` : ""}.</p>;
  }
  const v = credit.verdict;
  return (
    <div className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
      <p className="font-semibold">{v.reason === "stop" ? "This client is on stop" : `Over the credit limit by ${fmtBase(v.over)}`}</p>
      <p className="mt-1">{v.message}</p>
      {canApprove ? (
        <form action={approveCredit} className="mt-2 flex flex-wrap items-end gap-2">
          <input type="hidden" name="kind" value={kind} /><input type="hidden" name="id" value={id} />
          <div className="min-w-64 flex-1"><label className="label">Why it&apos;s fine</label><input name="note" className="input" maxLength={300} required placeholder="e.g. paying on delivery, director agreed" /></div>
          <button className="btn-secondary">Approve this {kind === "order" ? "order" : "invoice"}</button>
        </form>
      ) : <p className="mt-1 text-xs">Ask a manager to approve it, or take a payment first.</p>}
    </div>
  );
}
