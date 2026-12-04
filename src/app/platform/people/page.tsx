import Link from "next/link";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { PageHeader } from "@/components/admin";
import { Pill, Tabs } from "@/components/hq/ui";
import { documentAlerts, settleLeavers } from "@/lib/server/hq-hr";
import { EMPLOYEE_STATUS } from "@/lib/hq/labels";
import { fmtBase, isSaudiHq } from "@/lib/hq/base";
import { monthlyWage } from "@/lib/hq/hr";
import { fmtDate } from "@/lib/dates";

export const metadata = { title: "Staff" };

export default async function Staff({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const h = await requireHq("hr.view");
  const { f = "ACTIVE" } = await searchParams;
  const status = f === "LEFT" ? "LEFT" : f === "all" ? undefined : "ACTIVE";
  await settleLeavers();
  const [people, alerts, waiting] = await Promise.all([
    db.hqEmployee.findMany({ where: status ? { status } : {}, orderBy: { number: "asc" } }),
    documentAlerts(),
    Promise.all([db.hqLeave.count({ where: { status: "REQUESTED" } }), db.hqExpenseClaim.count({ where: { status: "SUBMITTED" } })]),
  ]);
  const saudi = isSaudiHq();
  return (
    <div>
      <PageHeader title="Staff" sub={saudi ? "Staff records, Iqama and passport expiries, and what payroll works from." : "Staff records, right to work and passport expiries."}
        actions={h.can("hr.edit") ? <Link href="/platform/people/new" className="btn-primary">Add staff</Link> : null} />
      {alerts.length > 0 && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <div className="font-semibold">Documents expiring in the next 60 days</div>
          <ul className="mt-1 space-y-0.5">
            {alerts.map((a) => (
              <li key={a.employeeId + a.what}>
                <Link href={`/platform/people/${a.employeeId}`} className="underline">{a.name}</Link>: {a.what} {a.days < 0 ? <b>expired {-a.days} day{a.days === -1 ? "" : "s"} ago</b> : a.days === 0 ? <b>expires today</b> : `expires in ${a.days} day${a.days === 1 ? "" : "s"}`} ({fmtDate(a.date)})
              </li>
            ))}
          </ul>
        </div>
      )}
      {(waiting[0] > 0 || waiting[1] > 0) && h.can("hr.edit") && (
        <div className="mb-4 rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
          Waiting for approval:{" "}
          {waiting[0] > 0 && <Link href="/platform/people/leave?f=REQUESTED" className="font-semibold underline">{waiting[0]} leave request{waiting[0] === 1 ? "" : "s"}</Link>}
          {waiting[0] > 0 && waiting[1] > 0 && " and "}
          {waiting[1] > 0 && <Link href="/platform/people/expenses?f=SUBMITTED" className="font-semibold underline">{waiting[1]} expense claim{waiting[1] === 1 ? "" : "s"}</Link>}
        </div>
      )}
      <Tabs base="/platform/people" current={status ?? "all"} tabs={[["ACTIVE", "Working"], ["LEFT", "Left"], ["all", "Everyone"]]} />
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>No.</th><th>Name</th><th>Job</th><th>Started</th>{saudi && <th>Iqama / ID</th>}<th>Status</th><th className="text-end">Monthly pay</th></tr></thead>
          <tbody>
            {people.map((e) => (
              <tr key={e.id}>
                <td className="font-mono text-xs">{e.number}</td>
                <td><Link href={`/platform/people/${e.id}`} className="font-semibold text-violet-700">{e.name}</Link>{e.nationality !== (saudi ? "SA" : "GB") && <span className="ms-1 text-xs text-slate-500">{e.nationality}</span>}</td>
                <td>{[e.jobTitle, e.department].filter(Boolean).join(", ")}</td>
                <td>{fmtDate(e.startDate)}</td>
                {saudi && <td className="font-mono text-xs">{e.idNumber}{e.idExpiry && <span className="ms-1 text-slate-500">to {fmtDate(e.idExpiry)}</span>}</td>}
                <td><Pill s={e.status} map={EMPLOYEE_STATUS} /></td>
                <td className="text-end tabular-nums">{fmtBase(monthlyWage(e))}</td>
              </tr>
            ))}
            {!people.length && <tr><td colSpan={7} className="text-center text-slate-500">No staff here yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
