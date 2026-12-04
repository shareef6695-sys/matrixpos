import Link from "next/link";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { PageHeader } from "@/components/admin";
import { ErrorBanner, Pill, Tabs } from "@/components/hq/ui";
import { ActionForm } from "@/components/FormMessage";
import { leaveAction, requestLeave } from "@/lib/server/actions/hq-hr";
import { leaveBalance, myEmployee } from "@/lib/server/hq-hr";
import { LEAVE_STATUS, LEAVE_TYPE } from "@/lib/hq/labels";
import { isSaudiHq } from "@/lib/hq/base";
import { fmtDate } from "@/lib/dates";
import type { HqLeaveStatus } from "@prisma/client";

export const metadata = { title: "Leave" };

const TABS: [string, string][] = [["all", "All"], ["REQUESTED", "Waiting for approval"], ["APPROVED", "Approved"], ["REJECTED", "Rejected"], ["CANCELLED", "Cancelled"]];

function Op({ id, op, label, primary, danger }: { id: string; op: string; label: string; primary?: boolean; danger?: boolean }) {
  return (
    <form action={leaveAction} className="inline">
      <input type="hidden" name="id" value={id} /><input type="hidden" name="op" value={op} />
      <button className={`${primary ? "btn-primary" : "btn-secondary"} px-2 py-1 text-xs ${danger ? "text-red-700" : ""}`}>{label}</button>
    </form>
  );
}

export default async function Leave({ searchParams }: { searchParams: Promise<{ f?: string; error?: string }> }) {
  const h = await requireHq("self.service");
  const { f = "all", error } = await searchParams;
  const status = TABS.some(([k]) => k === f) && f !== "all" ? (f as HqLeaveStatus) : undefined;
  const everyone = h.can("hr.view");
  const me = await myEmployee(h.userId);
  const [rows, staff, balance] = await Promise.all([
    db.hqLeave.findMany({
      where: { ...(status ? { status } : {}), ...(everyone ? {} : { employeeId: me?.id ?? "-" }) },
      orderBy: { fromDate: "desc" }, take: 300, include: { employee: { select: { id: true, name: true, userId: true } } },
    }),
    h.can("hr.edit") ? db.hqEmployee.findMany({ where: { status: "ACTIVE" }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : Promise.resolve([]),
    me ? leaveBalance(me) : Promise.resolve(null),
  ]);
  const myslips = me ? await db.hqPayslip.findMany({ where: { employeeId: me.id, run: { status: { not: "DRAFT" } } }, orderBy: { run: { period: "desc" } }, take: 6, include: { run: { select: { id: true, period: true } } } }) : [];
  return (
    <div>
      <PageHeader title="Leave" sub={`Working days are counted without the weekend (${isSaudiHq() ? "Friday and Saturday" : "Saturday and Sunday"}). Approved unpaid leave comes off the payroll.`} />
      <ErrorBanner error={error} />
      <div className="mb-6 grid gap-4 lg:grid-cols-3">
        <div className="card lg:col-span-2">
          <div className="mb-2 font-semibold">{h.can("hr.edit") ? "Book or ask for leave" : "Ask for leave"}</div>
          {!me && !h.can("hr.edit") ? (
            <p className="text-sm text-slate-600">Your sign-in isn&apos;t linked to a staff record yet. Ask the owner to add your sign-in email to your record under Staff.</p>
          ) : (
            <ActionForm action={requestLeave} className="grid gap-3 sm:grid-cols-2" submit="Send" reset>
              {h.can("hr.edit") && (
                <div className="sm:col-span-2"><label className="label">Who</label>
                  <select name="employeeId" className="input" defaultValue={me?.id ?? ""}><option value="">Choose…</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
                </div>
              )}
              <div><label className="label">Kind</label><select name="type" className="input">{Object.entries(LEAVE_TYPE).filter(([k]) => k !== "HAJJ" || isSaudiHq()).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
              <div />
              <div><label className="label">First day</label><input name="from" type="date" className="input" required /></div>
              <div><label className="label">Last day</label><input name="to" type="date" className="input" /></div>
              <div className="sm:col-span-2"><label className="label">Note (optional)</label><input name="reason" className="input" maxLength={1000} /></div>
            </ActionForm>
          )}
        </div>
        {balance && (
          <div className="card text-sm">
            <div className="font-semibold">Your annual leave this year</div>
            <div className="mt-2 text-3xl font-bold">{balance.left} <span className="text-base font-normal text-slate-500">days left</span></div>
            <p className="mt-1 text-slate-600">{balance.entitled} a year, {balance.taken} taken{balance.asked ? `, ${balance.asked} waiting for approval` : ""}.</p>
            {myslips.length > 0 && (
              <div className="mt-3 border-t pt-2">
                <div className="font-semibold">Your payslips</div>
                {myslips.map((p) => <Link key={p.id} href={`/platform/people/payroll/${p.run.id}/slip/${p.id}`} className="me-3 text-violet-700">{p.run.period}</Link>)}
              </div>
            )}
          </div>
        )}
      </div>
      <Tabs base="/platform/people/leave" current={status ?? "all"} tabs={TABS} />
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr>{everyone && <th>Who</th>}<th>Kind</th><th>From</th><th>To</th><th className="text-end">Days</th><th>Status</th><th>Note</th><th /></tr></thead>
          <tbody>
            {rows.map((l) => {
              const mine = l.employee.userId === h.userId;
              return (
                <tr key={l.id}>
                  {everyone && <td><Link href={`/platform/people/${l.employee.id}`} className="text-violet-700">{l.employee.name}</Link></td>}
                  <td>{LEAVE_TYPE[l.type]}</td><td>{fmtDate(l.fromDate)}</td><td>{fmtDate(l.toDate)}</td><td className="text-end">{l.days}</td>
                  <td><Pill s={l.status} map={LEAVE_STATUS} /></td><td className="text-slate-600">{l.reason}{l.decisionNote && <span className="block text-xs">HR: {l.decisionNote}</span>}</td>
                  <td className="whitespace-nowrap text-end">
                    {l.status === "REQUESTED" && h.can("hr.edit") && (!mine || h.role === "OWNER") && <><Op id={l.id} op="approve" label="Approve" primary /> <Op id={l.id} op="reject" label="Reject" danger /> </>}
                    {(l.status === "REQUESTED" || l.status === "APPROVED") && (mine || h.can("hr.edit")) && <Op id={l.id} op="cancel" label="Cancel" danger />}
                  </td>
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan={8} className="text-center text-slate-500">No leave here.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
