import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { ErrorBanner, Pill } from "@/components/hq/ui";
import { ActionForm } from "@/components/FormMessage";
import { payRunAction, saveSlip } from "@/lib/server/actions/hq-hr";
import { runProblems } from "@/lib/server/hq-hr";
import { PAYRUN_STATUS } from "@/lib/hq/labels";
import { saudiPayrollJournal, ukPayrollJournal, wpsProblems } from "@/lib/hq/hr";
import { minorToInput } from "@/lib/hq/money";
import { baseCurrency, fmtBase, hqBase } from "@/lib/hq/base";
import { chartFor } from "@/lib/hq/books";
import { fmtDate, fmtDateTime, londonDate } from "@/lib/dates";

export const metadata = { title: "Pay run" };

function Op({ id, op, label, primary, danger, children }: { id: string; op: string; label: string; primary?: boolean; danger?: boolean; children?: React.ReactNode }) {
  return (
    <form action={payRunAction} className="flex items-center gap-2">
      <input type="hidden" name="id" value={id} /><input type="hidden" name="op" value={op} />
      {children}
      <button className={primary ? "btn-primary" : danger ? "btn-secondary text-red-700" : "btn-secondary"}>{label}</button>
    </form>
  );
}
const m = (n: number) => (n ? fmtBase(n) : "");

export default async function PayRun({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; slip?: string }> }) {
  await requireHq("payroll.edit");
  const { id } = await params;
  const { error, slip: editing } = await searchParams;
  const run = await db.hqPayRun.findUnique({ where: { id }, include: { payslips: { orderBy: { name: "asc" }, include: { employee: { select: { number: true } } } } } });
  if (!run) notFound();
  const saudi = run.kind === "SAUDI";
  const slips = run.payslips;
  const journal = saudi ? saudiPayrollJournal(slips) : ukPayrollJournal(slips);
  const keys = journal.flatMap((l) => ("key" in l.account ? [l.account.key] : []));
  const [accounts, banks] = await Promise.all([
    db.hqAccount.findMany({ where: { systemKey: { in: keys } }, select: { systemKey: true, code: true, name: true } }),
    run.status === "POSTED" ? db.hqAccount.findMany({ where: { isBank: true, archived: false }, orderBy: { code: "asc" } }) : Promise.resolve([]),
  ]);
  // Books that haven't posted anything yet don't have their accounts yet: name them from the chart they'll get.
  const acct = new Map<string | null, string>([...chartFor(hqBase().country).map((a) => [a.key ?? null, `${a.code} ${a.name}`] as const), ...accounts.map((a) => [a.systemKey, `${a.code} ${a.name}`] as const)]);
  const problems = run.status === "DRAFT" ? runProblems(slips) : [];
  const wps = saudi ? wpsProblems(slips) : [];
  const edit = slips.find((s) => s.id === editing && run.status === "DRAFT" && saudi);
  const sum = (f: (s: (typeof slips)[number]) => number) => slips.reduce((n, s) => n + f(s), 0);
  const unmatched = slips.filter((s) => !s.employeeId).length;
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/platform/people/payroll" className="text-sm text-slate-500">← Payroll</Link>
          <h1 className="text-2xl font-bold tracking-tight">Payroll {run.period} <Pill s={run.status} map={PAYRUN_STATUS} /></h1>
          <p className="text-sm text-slate-500">
            Pay date {fmtDate(run.payDate)} · {slips.length} {slips.length === 1 ? "person" : "people"}
            {run.sourceName && ` · imported from ${run.sourceName}`}{run.postedAt && ` · in the books ${fmtDateTime(run.postedAt)}`}{run.paidAt && ` · paid ${fmtDate(run.paidAt)}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {run.status === "DRAFT" && saudi && <Op id={run.id} op="rebuild" label="Work out again" />}
          {run.status === "DRAFT" && !problems.length && <Op id={run.id} op="post" label="Put in the books" primary />}
          {run.status === "DRAFT" && <Op id={run.id} op="delete" label="Delete" danger />}
          {run.status === "POSTED" && <Op id={run.id} op="reopen" label="Reopen" danger />}
          {run.status === "PAID" && <Op id={run.id} op="unpay" label="Undo payment" danger />}
          {saudi && !wps.length && <a href={`/api/hq/wps?run=${run.id}`} className="btn-secondary">WPS file</a>}
        </div>
      </div>
      <ErrorBanner error={error} />
      {problems.length > 0 && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">{problems.map((p) => <div key={p}>{p}</div>)}</div>}
      {saudi && wps.length > 0 && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <div className="font-semibold">Before the WPS file can be made</div>
          {wps.map((p) => <div key={p}>{p}</div>)}
        </div>
      )}
      {!saudi && unmatched > 0 && <p className="mb-4 text-sm text-slate-600">{unmatched} row{unmatched === 1 ? " isn't" : "s aren't"} linked to a staff record (matched by NI number or name). The journal is the same either way.</p>}
      {run.status === "DRAFT" && saudi && <p className="mb-4 text-sm text-slate-600">Change someone&apos;s pay on their staff record, then <i>Work out again</i>. Overtime, bonuses, unpaid days and advances recovered are changed on the payslip itself.</p>}

      {edit && (
        <div className="card mb-4 max-w-3xl">
          <div className="mb-2 font-semibold">{edit.name}: this month only</div>
          <ActionForm action={saveSlip} className="grid gap-3 sm:grid-cols-2" submit="Save">
            <input type="hidden" name="id" value={edit.id} />
            <div><label className="label">Additions: overtime, bonus ({baseCurrency()})</label><input name="additions" className="input" inputMode="decimal" defaultValue={edit.additionsMinor ? minorToInput(edit.additionsMinor, baseCurrency()) : ""} /></div>
            <div><label className="label">What for</label><input name="additionsNote" className="input" maxLength={200} defaultValue={edit.additionsNote ?? ""} /></div>
            <div><label className="label">Advances or loans recovered ({baseCurrency()})</label><input name="deduct" className="input" inputMode="decimal" defaultValue={edit.otherDeductMinor ? minorToInput(edit.otherDeductMinor, baseCurrency()) : ""} /></div>
            <div><label className="label">What for</label><input name="deductNote" className="input" maxLength={200} defaultValue={edit.deductNote ?? ""} /></div>
            <div><label className="label">Unpaid days (from approved unpaid leave; change if needed)</label><input name="unpaidDays" className="input" inputMode="numeric" defaultValue={edit.unpaidDays} /></div>
          </ActionForm>
        </div>
      )}

      <div className="card overflow-x-auto p-0">
        {saudi ? (
          <table className="table text-sm">
            <thead><tr><th>Name</th><th className="text-end">Days</th><th className="text-end">Basic</th><th className="text-end">Allowances</th><th className="text-end">Additions</th><th className="text-end">Unpaid leave</th><th className="text-end">GOSI (employee)</th><th className="text-end">Advances</th><th className="text-end">End of service paid</th><th className="text-end">Net pay</th><th className="text-end">GOSI (company)</th><th className="text-end">EOSB provision</th><th /></tr></thead>
            <tbody>
              {slips.map((s) => (
                <tr key={s.id} className={s.id === editing ? "bg-violet-50" : ""}>
                  <td>{s.employeeId ? <Link href={`/platform/people/${s.employeeId}`} className="text-violet-700">{s.name}</Link> : s.name}</td>
                  <td className="text-end">{s.days}</td><td className="text-end tabular-nums">{m(s.basicMinor)}</td>
                  <td className="text-end tabular-nums">{m(s.housingMinor + s.transportMinor + s.otherAllowMinor)}</td>
                  <td className="text-end tabular-nums" title={s.additionsNote ?? ""}>{m(s.additionsMinor)}</td>
                  <td className="text-end tabular-nums">{s.absenceMinor ? `${fmtBase(-s.absenceMinor)} (${s.unpaidDays}d)` : ""}</td>
                  <td className="text-end tabular-nums">{m(-s.gosiEmployeeMinor)}</td><td className="text-end tabular-nums" title={s.deductNote ?? ""}>{m(-s.otherDeductMinor)}</td>
                  <td className="text-end tabular-nums">{m(s.eosbPaidMinor)}</td><td className="text-end font-semibold tabular-nums">{fmtBase(s.netMinor)}</td>
                  <td className="text-end tabular-nums text-slate-500">{m(s.gosiEmployerMinor)}</td><td className="text-end tabular-nums text-slate-500">{m(s.eosbAccrualMinor)}</td>
                  <td className="whitespace-nowrap text-end">
                    {run.status === "DRAFT" && <Link href={`?slip=${s.id}`} className="text-violet-700">Change</Link>}{" "}
                    <Link href={`/platform/people/payroll/${run.id}/slip/${s.id}`} className="text-violet-700">Payslip</Link>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr className="font-semibold"><td>Total</td><td /><td className="text-end tabular-nums">{fmtBase(sum((s) => s.basicMinor))}</td><td className="text-end tabular-nums">{fmtBase(sum((s) => s.housingMinor + s.transportMinor + s.otherAllowMinor))}</td><td className="text-end tabular-nums">{m(sum((s) => s.additionsMinor))}</td><td className="text-end tabular-nums">{m(-sum((s) => s.absenceMinor))}</td><td className="text-end tabular-nums">{m(-sum((s) => s.gosiEmployeeMinor))}</td><td className="text-end tabular-nums">{m(-sum((s) => s.otherDeductMinor))}</td><td className="text-end tabular-nums">{m(sum((s) => s.eosbPaidMinor))}</td><td className="text-end tabular-nums">{fmtBase(run.netMinor)}</td><td className="text-end tabular-nums">{fmtBase(sum((s) => s.gosiEmployerMinor))}</td><td className="text-end tabular-nums">{fmtBase(sum((s) => s.eosbAccrualMinor))}</td><td /></tr></tfoot>
          </table>
        ) : (
          <table className="table text-sm">
            <thead><tr><th>Name</th><th className="text-end">Gross</th><th className="text-end">PAYE</th><th className="text-end">Employee NI</th><th className="text-end">Employee pension</th><th className="text-end">Student loan</th><th className="text-end">Other</th><th className="text-end">Net pay</th><th className="text-end">Employer NI</th><th className="text-end">Employer pension</th></tr></thead>
            <tbody>
              {slips.map((s) => (
                <tr key={s.id}>
                  <td>{s.employeeId ? <Link href={`/platform/people/${s.employeeId}`} className="text-violet-700">{s.name}</Link> : s.name}</td>
                  <td className="text-end tabular-nums">{fmtBase(s.grossMinor)}</td><td className="text-end tabular-nums">{m(s.taxMinor)}</td><td className="text-end tabular-nums">{m(s.eeNiMinor)}</td>
                  <td className="text-end tabular-nums">{m(s.eePensionMinor)}</td><td className="text-end tabular-nums">{m(s.studentLoanMinor)}</td><td className="text-end tabular-nums">{m(s.otherDeductMinor)}</td>
                  <td className="text-end font-semibold tabular-nums">{fmtBase(s.netMinor)}</td><td className="text-end tabular-nums text-slate-500">{m(s.erNiMinor)}</td><td className="text-end tabular-nums text-slate-500">{m(s.erPensionMinor)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr className="font-semibold"><td>Total</td><td className="text-end tabular-nums">{fmtBase(run.grossMinor)}</td><td className="text-end tabular-nums">{fmtBase(sum((s) => s.taxMinor))}</td><td className="text-end tabular-nums">{fmtBase(sum((s) => s.eeNiMinor))}</td><td className="text-end tabular-nums">{fmtBase(sum((s) => s.eePensionMinor))}</td><td className="text-end tabular-nums">{fmtBase(sum((s) => s.studentLoanMinor))}</td><td className="text-end tabular-nums">{fmtBase(sum((s) => s.otherDeductMinor))}</td><td className="text-end tabular-nums">{fmtBase(run.netMinor)}</td><td className="text-end tabular-nums">{fmtBase(sum((s) => s.erNiMinor))}</td><td className="text-end tabular-nums">{fmtBase(sum((s) => s.erPensionMinor))}</td></tr></tfoot>
          </table>
        )}
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <div className="card overflow-x-auto p-0">
          <div className="px-4 pt-3 font-semibold">{run.status === "DRAFT" ? "What goes in the books" : "In the books"}</div>
          <table className="table text-sm">
            <thead><tr><th>Account</th><th className="text-end">Debit</th><th className="text-end">Credit</th></tr></thead>
            <tbody>
              {journal.map((l, i) => (
                <tr key={i}><td>{"key" in l.account ? acct.get(l.account.key) ?? l.account.key : ""}<span className="block text-xs text-slate-500">{l.description}</span></td>
                  <td className="text-end tabular-nums">{m(l.debit)}</td><td className="text-end tabular-nums">{m(l.credit)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        {run.status === "POSTED" && (
          <div className="card self-start">
            <div className="mb-2 font-semibold">Record the salary payment</div>
            <p className="mb-2 text-sm text-slate-600">{fmtBase(run.netMinor)} net pay{saudi ? ", usually through the bank's WPS salary upload" : ""}. {saudi ? "GOSI is paid separately from 2210 when its invoice comes." : "PAYE and NI go to HMRC from 2210, pensions from 2220."}</p>
            <Op id={run.id} op="pay" label="Mark as paid" primary>
              <select name="bankId" className="input">{banks.map((b) => <option key={b.id} value={b.id}>{b.code} {b.name}</option>)}</select>
              <input name="date" type="date" className="input w-40" defaultValue={londonDate(run.payDate)} />
            </Op>
          </div>
        )}
      </div>
    </div>
  );
}
