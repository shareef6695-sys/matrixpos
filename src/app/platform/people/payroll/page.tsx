import Link from "next/link";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { PageHeader } from "@/components/admin";
import { Pill } from "@/components/hq/ui";
import { ActionForm } from "@/components/FormMessage";
import { createPayRun, importUkPayroll } from "@/lib/server/actions/hq-hr";
import { PAYRUN_STATUS } from "@/lib/hq/labels";
import { fmtBase, isSaudiHq } from "@/lib/hq/base";
import { fmtDate, londonDate } from "@/lib/dates";
import { periodDates } from "@/lib/hq/hr";

export const metadata = { title: "Payroll" };

export default async function Payroll() {
  await requireHq("payroll.edit");
  const saudi = isSaudiHq();
  const runs = await db.hqPayRun.findMany({ where: { kind: saudi ? "SAUDI" : "IMPORT" }, orderBy: { period: "desc" }, take: 60, include: { _count: { select: { payslips: true } } } });
  const latest = runs[0]?.period;
  const thisMonth = londonDate().slice(0, 7);
  const next = latest && latest >= thisMonth ? (() => { const [y, m] = latest.split("-").map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`; })() : thisMonth;
  const payDay = saudi ? `${next}-27` : periodDates(next).end;
  return (
    <div>
      <PageHeader title="Payroll" sub={saudi
        ? "Monthly payroll: pay and allowances from each staff record, unpaid leave, GOSI, the end-of-service provision, payslips and the WPS file for the bank."
        : "The payroll provider runs the payroll (PAYE, NI, pensions, RTI). Import its summary each month to put it in the books."} />
      <div className="card mb-6 max-w-3xl">
        <div className="mb-2 font-semibold">{saudi ? "Start a pay run" : "Import a month's payroll"}</div>
        {saudi ? (
          <ActionForm action={createPayRun} className="grid gap-3 sm:grid-cols-3" submit="Work it out">
            <div><label className="label">Month</label><input name="period" type="month" className="input" required defaultValue={next} /></div>
            <div><label className="label">Pay date</label><input name="payDate" type="date" className="input" required defaultValue={payDay} /></div>
          </ActionForm>
        ) : (
          <ActionForm action={importUkPayroll} className="grid gap-3 sm:grid-cols-2" submit="Import">
            <div><label className="label">Month</label><input name="period" type="month" className="input" required defaultValue={next} /></div>
            <div><label className="label">Pay date</label><input name="payDate" type="date" className="input" required defaultValue={payDay} /></div>
            <div className="sm:col-span-2"><label className="label">The provider&apos;s payroll summary (CSV)</label><input name="file" type="file" accept=".csv,text/csv" className="input" /></div>
            <div className="sm:col-span-2"><label className="label">…or paste it here</label><textarea name="csv" className="input font-mono text-xs" rows={4} placeholder={"Employee,NI Number,Gross,PAYE,Employee NI,Employer NI,Employee Pension,Employer Pension,Student Loan,Net Pay"} /></div>
            <p className="text-xs text-slate-500 sm:col-span-2">One row per employee. Columns are found by their headings: Employee (or Name), Gross, PAYE (or Tax), Employee NI, Employer NI, Employee Pension, Employer Pension, Student Loan, Other Deductions, Net. Missing columns count as nil; each row has to add up.</p>
          </ActionForm>
        )}
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Month</th><th>Pay date</th><th className="text-end">People</th><th>Status</th><th className="text-end">Gross</th><th className="text-end">{saudi ? "GOSI (company)" : "Employer NI and pension"}</th><th className="text-end">Net pay</th></tr></thead>
          <tbody>
            {runs.map((r) => (
              <tr key={r.id}>
                <td><Link href={`/platform/people/payroll/${r.id}`} className="font-semibold text-violet-700">{r.period}</Link></td>
                <td>{fmtDate(r.payDate)}</td><td className="text-end">{r._count.payslips}</td><td><Pill s={r.status} map={PAYRUN_STATUS} /></td>
                <td className="text-end tabular-nums">{fmtBase(r.grossMinor)}</td><td className="text-end tabular-nums">{fmtBase(r.employerCostMinor)}</td><td className="text-end tabular-nums">{fmtBase(r.netMinor)}</td>
              </tr>
            ))}
            {!runs.length && <tr><td colSpan={7} className="text-center text-slate-500">No payroll yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
