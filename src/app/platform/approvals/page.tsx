import Link from "next/link";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { PageHeader } from "@/components/admin";
import { requestAction, poAction, releaseBill } from "@/lib/server/actions/hq-purchasing";
import { leaveAction, claimAction } from "@/lib/server/actions/hq-hr";
import { purchasingRules } from "@/lib/server/hq-purchasing";
import { myEmployee } from "@/lib/server/hq-hr";
import { needsApproval } from "@/lib/hq/purchasing";
import { LEAVE_TYPE } from "@/lib/hq/labels";
import { formatMoney } from "@/lib/hq/money";
import { fmtBase } from "@/lib/hq/base";
import { fmtDate } from "@/lib/dates";

export const metadata = { title: "Approvals" };
export const dynamic = "force-dynamic";

type Act = (f: FormData) => Promise<void>;
function Btn({ action, id, op, label, primary, note }: { action: Act; id: string; op?: string; label: string; primary?: boolean; note?: boolean }) {
  return (
    <form action={action} className="flex items-center gap-1">
      <input type="hidden" name="id" value={id} />{op && <input type="hidden" name="op" value={op} />}
      {note && <input name="note" className="input w-40 py-1 text-xs" placeholder="Why (required)" maxLength={1000} required />}
      <button className={`${primary ? "btn-primary" : "btn-secondary"} px-2 py-1 text-xs`}>{label}</button>
    </form>
  );
}

function Item({ href, title, sub, amount, children }: { href: string; title: string; sub: React.ReactNode; amount?: string; children?: React.ReactNode }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <Link href={href} className="font-semibold text-violet-700">{title}</Link>
        <div className="text-sm text-slate-500">{sub}</div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {amount && <span className="me-2 font-semibold tabular-nums">{amount}</span>}
        {children}
      </div>
    </li>
  );
}

function Section({ title, n, children }: { title: string; n: number; children: React.ReactNode }) {
  if (!n) return null;
  return (
    <div className="card mb-4">
      <h2 className="font-semibold">{title} <span className="ms-1 rounded-full bg-violet-100 px-2 text-xs text-violet-800">{n}</span></h2>
      <ul className="divide-y">{children}</ul>
    </div>
  );
}

export default async function Approvals() {
  const h = await requireHq("self.service");
  const owner = h.role === "OWNER";
  const hr = h.can("hr.edit"), payroll = h.can("payroll.edit");
  const approver = hr || payroll;
  const me = await myEmployee(h.userId);
  const none = Promise.resolve([]);
  const [rules, requests, orders, bills, leave, claims, runsToPost, runsToPay, claimsToPay, mine] = await Promise.all([
    purchasingRules(),
    owner ? db.hqPurchaseRequest.findMany({ where: { status: "SUBMITTED" }, orderBy: { submittedAt: "asc" }, include: { supplier: { select: { name: true } } } }) : none,
    owner ? db.hqPurchaseOrder.findMany({ where: { status: "AWAITING_APPROVAL" }, orderBy: { createdAt: "asc" }, include: { supplier: { select: { name: true } } } }) : none,
    owner ? db.hqBill.findMany({ where: { matchStatus: { in: ["HELD", "APPROVAL"] }, status: { not: "VOID" } }, orderBy: { date: "asc" }, include: { supplier: { select: { name: true } } } }) : none,
    hr ? db.hqLeave.findMany({ where: { status: "REQUESTED" }, orderBy: { fromDate: "asc" }, include: { employee: { select: { name: true, userId: true } } } }) : none,
    approver ? db.hqExpenseClaim.findMany({ where: { status: "SUBMITTED" }, orderBy: { submittedAt: "asc" }, include: { employee: { select: { name: true, userId: true } } } }) : none,
    payroll ? db.hqPayRun.findMany({ where: { status: "DRAFT" }, orderBy: { period: "asc" } }) : none,
    payroll ? db.hqPayRun.findMany({ where: { status: "POSTED" }, orderBy: { period: "asc" } }) : none,
    payroll ? db.hqExpenseClaim.findMany({ where: { status: "APPROVED" }, orderBy: { decidedAt: "asc" }, include: { employee: { select: { name: true } } } }) : none,
    Promise.all([
      db.hqPurchaseRequest.findMany({ where: { requestedById: h.userId, status: "SUBMITTED" }, select: { id: true, number: true, title: true } }),
      me ? db.hqLeave.findMany({ where: { employeeId: me.id, status: "REQUESTED" }, select: { id: true, type: true, fromDate: true, toDate: true } }) : Promise.resolve([]),
      me ? db.hqExpenseClaim.findMany({ where: { employeeId: me.id, status: { in: ["SUBMITTED", "APPROVED"] } }, select: { id: true, number: true, title: true, status: true, totalMinor: true } }) : Promise.resolve([]),
    ]),
  ]);
  // Only what this person can actually decide: not their own leave or claim (unless owner), and claims over the limit go to the owner.
  const leaveForMe = leave.filter((l) => owner || l.employee.userId !== h.userId);
  const claimsForMe = claims.filter((c) => (owner || c.employee.userId !== h.userId) && (owner || !needsApproval(c.totalMinor, rules.limit)));
  const count = requests.length + orders.length + bills.length + leaveForMe.length + claimsForMe.length + runsToPost.length + runsToPay.length + claimsToPay.length;
  const [myRequests, myLeave, myClaims] = mine;
  const waitingOnOthers = myRequests.length + myLeave.length + myClaims.length;
  return (
    <div className="max-w-4xl">
      <PageHeader title="Approvals" sub={count ? `${count} thing${count === 1 ? "" : "s"} waiting for you.` : "Nothing is waiting for you."} />
      <Section title="Purchase requests" n={requests.length}>
        {requests.map((r) => (
          <Item key={r.id} href={`/platform/purchasing/requests/${r.id}`} title={`${r.number} · ${r.title}`} sub={<>{r.supplier?.name ?? "No supplier yet"}{r.neededBy && ` · needed by ${fmtDate(r.neededBy)}`} · over the {fmtBase(rules.limit)} limit</>} amount={formatMoney(r.totalMinor, r.currency)}>
            <Btn action={requestAction} id={r.id} op="approve" label="Approve" primary /><Btn action={requestAction} id={r.id} op="reject" label="Reject" note />
          </Item>
        ))}
      </Section>
      <Section title="Purchase orders" n={orders.length}>
        {orders.map((o) => (
          <Item key={o.id} href={`/platform/purchasing/orders/${o.id}`} title={`${o.number} · ${o.supplier.name}`} sub={`Raised ${fmtDate(o.createdAt)}`} amount={formatMoney(o.totalMinor, o.currency)}>
            <Btn action={poAction} id={o.id} op="approve" label="Approve" primary /><Btn action={poAction} id={o.id} op="reject" label="Reject" note />
          </Item>
        ))}
      </Section>
      <Section title="Supplier bills on hold or over the limit" n={bills.length}>
        {bills.map((b) => (
          <Item key={b.id} href={`/platform/bills/${b.id}`} title={`${b.reference ?? "Bill"} · ${b.supplier?.name ?? "Supplier"}`} sub={b.matchNotes ?? "Doesn't match its purchase order"} amount={formatMoney(b.totalMinor, b.currency)}>
            <Btn action={releaseBill} id={b.id} label={b.matchStatus === "APPROVAL" ? "Approve for payment" : "Release for payment"} primary />
          </Item>
        ))}
      </Section>
      <Section title="Leave" n={leaveForMe.length}>
        {leaveForMe.map((l) => (
          <Item key={l.id} href="/platform/people/leave?f=REQUESTED" title={`${l.employee.name} · ${LEAVE_TYPE[l.type]}`} sub={`${fmtDate(l.fromDate)} to ${fmtDate(l.toDate)} · ${l.days} working day${l.days === 1 ? "" : "s"}${l.reason ? ` · ${l.reason}` : ""}`}>
            <Btn action={leaveAction} id={l.id} op="approve" label="Approve" primary /><Btn action={leaveAction} id={l.id} op="reject" label="Reject" />
          </Item>
        ))}
      </Section>
      <Section title="Expense claims" n={claimsForMe.length}>
        {claimsForMe.map((c) => (
          <Item key={c.id} href={`/platform/people/expenses/${c.id}`} title={`${c.number} · ${c.employee.name}`} sub={c.title} amount={fmtBase(c.totalMinor)}>
            <Btn action={claimAction} id={c.id} op="approve" label="Approve" primary /><Btn action={claimAction} id={c.id} op="reject" label="Reject" note />
          </Item>
        ))}
      </Section>
      <Section title="Payroll" n={runsToPost.length + runsToPay.length}>
        {runsToPost.map((r) => <Item key={r.id} href={`/platform/people/payroll/${r.id}`} title={`Payroll ${r.period}`} sub={`Draft: check it and put it in the books (pay date ${fmtDate(r.payDate)})`} amount={fmtBase(r.netMinor)} />)}
        {runsToPay.map((r) => <Item key={r.id} href={`/platform/people/payroll/${r.id}`} title={`Payroll ${r.period}`} sub={`In the books, to pay on ${fmtDate(r.payDate)}`} amount={fmtBase(r.netMinor)} />)}
      </Section>
      <Section title="Expense claims to pay" n={claimsToPay.length}>
        {claimsToPay.map((c) => <Item key={c.id} href={`/platform/people/expenses/${c.id}`} title={`${c.number} · ${c.employee.name}`} sub={c.title} amount={fmtBase(c.totalMinor)} />)}
      </Section>
      {waitingOnOthers > 0 && (
        <div className="card mb-4">
          <h2 className="font-semibold text-slate-600">Yours, waiting on someone else</h2>
          <ul className="divide-y text-sm">
            {myRequests.map((r) => <li key={r.id} className="py-2"><Link href={`/platform/purchasing/requests/${r.id}`} className="text-violet-700">{r.number} · {r.title}</Link>: waiting for the owner</li>)}
            {myLeave.map((l) => <li key={l.id} className="py-2"><Link href="/platform/people/leave" className="text-violet-700">{LEAVE_TYPE[l.type]} {fmtDate(l.fromDate)} to {fmtDate(l.toDate)}</Link>: waiting for approval</li>)}
            {myClaims.map((c) => <li key={c.id} className="py-2"><Link href={`/platform/people/expenses/${c.id}`} className="text-violet-700">{c.number} · {c.title} ({fmtBase(c.totalMinor)})</Link>: {c.status === "SUBMITTED" ? "waiting for approval" : "approved, to be paid"}</li>)}
          </ul>
        </div>
      )}
      {!count && !waitingOnOthers && <p className="card text-sm text-slate-600">All clear.</p>}
    </div>
  );
}
