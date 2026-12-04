import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { ErrorBanner, Pill } from "@/components/hq/ui";
import { claimAction } from "@/lib/server/actions/hq-hr";
import { purchasingRules } from "@/lib/server/hq-purchasing";
import { needsApproval } from "@/lib/hq/purchasing";
import { CLAIM_STATUS } from "@/lib/hq/labels";
import { fmtBase } from "@/lib/hq/base";
import { fmtDate, fmtDateTime, londonDate } from "@/lib/dates";

export const metadata = { title: "Expense claim" };

function Op({ id, op, label, primary, danger, note, children }: { id: string; op: string; label: string; primary?: boolean; danger?: boolean; note?: string; children?: React.ReactNode }) {
  return (
    <form action={claimAction} className="flex items-center gap-2">
      <input type="hidden" name="id" value={id} /><input type="hidden" name="op" value={op} />
      {note && <input name="note" className="input w-56" placeholder={note} maxLength={1000} />}
      {children}
      <button className={primary ? "btn-primary" : danger ? "btn-secondary text-red-700" : "btn-secondary"}>{label}</button>
    </form>
  );
}

export default async function Claim({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const h = await requireHq("self.service");
  const { id } = await params;
  const { error } = await searchParams;
  const c = await db.hqExpenseClaim.findUnique({ where: { id }, include: { lines: { orderBy: { position: "asc" } }, employee: true } });
  const approver = h.can("hr.edit") || h.can("payroll.edit");
  const mine = c?.employee.userId === h.userId;
  if (!c || (!mine && !approver && !h.can("hr.view"))) notFound();
  const [accounts, banks, rules, people] = await Promise.all([
    db.hqAccount.findMany({ where: { id: { in: c.lines.map((l) => l.accountId) } }, select: { id: true, code: true, name: true } }),
    h.can("payroll.edit") && c.status === "APPROVED" ? db.hqAccount.findMany({ where: { isBank: true, archived: false }, orderBy: { code: "asc" } }) : Promise.resolve([]),
    purchasingRules(),
    db.user.findMany({ where: { id: { in: [c.decidedById].filter((x): x is string => !!x) } }, select: { id: true, name: true } }),
  ]);
  const acct = new Map(accounts.map((a) => [a.id, `${a.code} ${a.name}`]));
  const over = needsApproval(c.totalMinor, rules.limit);
  const canApprove = approver && (!mine || h.role === "OWNER") && (!over || h.role === "OWNER");
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/platform/people/expenses" className="text-sm text-slate-500">← Expense claims</Link>
          <h1 className="text-2xl font-bold tracking-tight">{c.title} <Pill s={c.status} map={CLAIM_STATUS} /></h1>
          <p className="text-sm text-slate-500"><span className="font-mono">{c.number}</span> · {c.employee.name} · made {fmtDateTime(c.createdAt)}{c.paidAt && ` · paid ${fmtDate(c.paidAt)}`}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(mine || approver) && (c.status === "DRAFT" || c.status === "REJECTED") && <>
            <Link href={`/platform/people/expenses/${c.id}/edit`} className="btn-secondary">Edit</Link>
            <Op id={c.id} op="submit" label="Send for approval" primary />
            <Op id={c.id} op="delete" label="Delete" danger />
          </>}
          {c.status === "SUBMITTED" && canApprove && <><Op id={c.id} op="approve" label="Approve" primary /><Op id={c.id} op="reject" label="Reject" note="Why (required)" danger /></>}
          {c.status === "APPROVED" && approver && <Op id={c.id} op="unapprove" label="Undo approval" danger />}
          {c.status === "PAID" && h.can("payroll.edit") && <Op id={c.id} op="unpay" label="Undo payment" danger />}
        </div>
      </div>
      <ErrorBanner error={error} />
      {c.status === "SUBMITTED" && !canApprove && approver && (
        <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{mine && h.role !== "OWNER" ? "Someone else has to approve your own claim." : `Over the ${fmtBase(rules.limit)} limit, so the owner approves it.`}</p>
      )}
      {c.decisionNote && <p className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">Rejected{people[0] && ` by ${people[0].name}`}: {c.decisionNote}</p>}
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Date</th><th>What</th><th>For</th><th>Receipt</th><th className="text-end">Net</th><th className="text-end">VAT</th><th className="text-end">Paid</th></tr></thead>
          <tbody>
            {c.lines.map((l) => (
              <tr key={l.id}><td>{fmtDate(l.date)}</td><td>{l.description}</td><td className="text-slate-600">{acct.get(l.accountId)}</td><td>{l.receiptRef}</td>
                <td className="text-end tabular-nums">{fmtBase(l.netMinor)}</td><td className="text-end tabular-nums">{l.taxMinor ? fmtBase(l.taxMinor) : ""}</td><td className="text-end tabular-nums">{fmtBase(l.netMinor + l.taxMinor)}</td></tr>
            ))}
          </tbody>
          <tfoot><tr><td colSpan={4} className="font-semibold">Total</td><td className="text-end tabular-nums">{fmtBase(c.netMinor)}</td><td className="text-end tabular-nums">{fmtBase(c.taxMinor)}</td><td className="text-end font-semibold tabular-nums">{fmtBase(c.totalMinor)}</td></tr></tfoot>
        </table>
      </div>
      {c.status === "APPROVED" && h.can("payroll.edit") && (
        <div className="card mt-4 max-w-xl">
          <div className="mb-2 font-semibold">Record the payment</div>
          <Op id={c.id} op="pay" label="Mark as paid" primary>
            <select name="bankId" className="input">{banks.map((b) => <option key={b.id} value={b.id}>{b.code} {b.name}</option>)}</select>
            <input name="date" type="date" className="input w-40" defaultValue={londonDate()} />
          </Op>
        </div>
      )}
    </div>
  );
}
