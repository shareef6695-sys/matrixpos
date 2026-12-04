import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { ErrorBanner, Pill } from "@/components/hq/ui";
import { deleteEmployee } from "@/lib/server/actions/hq-hr";
import { eosbAccrued, leaveBalance } from "@/lib/server/hq-hr";
import { CLAIM_STATUS, EMPLOYEE_STATUS, LEAVE_STATUS, LEAVE_TYPE, PAYRUN_STATUS } from "@/lib/hq/labels";
import { LEAVING, eosbDue, eosbFull, gosiRates, monthlyWage, serviceYears } from "@/lib/hq/hr";
import { fmtBase, isSaudiHq } from "@/lib/hq/base";
import { fmtDate, londonDate } from "@/lib/dates";

export const metadata = { title: "Staff record" };

const Row = ({ k, v }: { k: string; v: React.ReactNode }) => (v ? <div className="flex justify-between gap-3 py-1"><dt className="text-slate-500">{k}</dt><dd className="text-end">{v}</dd></div> : null);

export default async function Employee({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const h = await requireHq("hr.view");
  const { id } = await params;
  const { error } = await searchParams;
  const e = await db.hqEmployee.findUnique({
    where: { id },
    include: {
      leave: { orderBy: { fromDate: "desc" }, take: 30 },
      claims: { orderBy: { createdAt: "desc" }, take: 20 },
      payslips: { orderBy: { run: { period: "desc" } }, take: 24, include: { run: { select: { id: true, period: true, status: true } } } },
    },
  });
  if (!e) notFound();
  const saudi = isSaudiHq();
  const today = londonDate();
  const last = e.endDate ? londonDate(e.endDate) : today;
  const years = serviceYears(londonDate(e.startDate), last);
  const [balance, accrued, user] = await Promise.all([
    leaveBalance(e, today),
    saudi ? eosbAccrued(e.id) : Promise.resolve(0),
    e.userId ? db.user.findUnique({ where: { id: e.userId }, select: { email: true } }) : null,
  ]);
  const wage = monthlyWage(e);
  const gosi = gosiRates({ saudi: e.nationality === "SA", registeredOn: e.gosiRegisteredOn ? londonDate(e.gosiRegisteredOn) : londonDate(e.startDate), period: today.slice(0, 7) });
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/platform/people" className="text-sm text-slate-500">← Staff</Link>
          <h1 className="text-2xl font-bold tracking-tight">{e.name} {e.nameAr && <span className="ms-1 text-lg font-normal text-slate-500" dir="rtl">{e.nameAr}</span>} <Pill s={e.status} map={EMPLOYEE_STATUS} /></h1>
          <p className="text-sm text-slate-500"><span className="font-mono">{e.number}</span>{e.jobTitle && ` · ${e.jobTitle}`}{e.department && `, ${e.department}`} · started {fmtDate(e.startDate)}{e.endDate && ` · last day ${fmtDate(e.endDate)}`}</p>
        </div>
        {h.can("hr.edit") && (
          <div className="flex gap-2">
            <Link href={`/platform/people/${e.id}/edit`} className="btn-secondary">Edit</Link>
            {!e.payslips.length && !e.claims.length && (
              <form action={deleteEmployee}><input type="hidden" name="id" value={e.id} /><button className="btn-secondary text-red-700">Delete</button></form>
            )}
          </div>
        )}
      </div>
      <ErrorBanner error={error} />
      <div className="grid gap-4 lg:grid-cols-3">
        <dl className="card text-sm">
          <div className="mb-1 font-semibold">Details</div>
          <Row k="Email" v={e.email} /><Row k="Phone" v={e.phone} /><Row k="Signs in as" v={user?.email} />
          <Row k="Nationality" v={e.nationality} />
          <Row k={saudi ? "National ID / Iqama" : "Right to work"} v={saudi ? e.idNumber : null} />
          <Row k={saudi ? "Iqama expires" : "Right to work expires"} v={e.idExpiry && fmtDate(e.idExpiry)} />
          <Row k="Passport" v={e.passportNo} /><Row k="Passport expires" v={e.passportExpiry && fmtDate(e.passportExpiry)} />
          <Row k="NI number" v={e.niNumber} />
          <Row k="Bank" v={[e.bankName, e.iban].filter(Boolean).join(" · ")} />
          {e.leaving && <Row k="Left because" v={LEAVING.find((l) => l.value === e.leaving)?.label} />}
        </dl>
        <dl className="card text-sm">
          <div className="mb-1 font-semibold">Pay a month</div>
          <Row k="Basic" v={fmtBase(e.basicMinor)} />
          {saudi && <><Row k="Housing" v={e.housingMinor ? fmtBase(e.housingMinor) : null} /><Row k="Transport" v={e.transportMinor ? fmtBase(e.transportMinor) : null} /><Row k="Other allowances" v={e.otherAllowMinor ? fmtBase(e.otherAllowMinor) : null} /></>}
          <Row k="Total" v={<b>{fmtBase(wage)}</b>} />
          {saudi && <Row k="GOSI" v={`employee ${gosi.employee}%, company ${gosi.employer}% of basic + housing`} />}
        </dl>
        <dl className="card text-sm">
          <div className="mb-1 font-semibold">Leave and service</div>
          <Row k={`Annual leave ${today.slice(0, 4)}`} v={`${balance.entitled} days`} />
          <Row k="Taken" v={`${balance.taken} days`} />
          {balance.asked > 0 && <Row k="Asked for" v={`${balance.asked} days`} />}
          <Row k="Left to take" v={<b>{balance.left} days</b>} />
          <Row k="Service" v={`${years.toFixed(2)} years`} />
          {saudi && <>
            <Row k="End of service (full award)" v={fmtBase(eosbFull(years, wage))} />
            <Row k="If they resigned now" v={fmtBase(eosbDue(years, wage, "RESIGNED"))} />
            <Row k="Provision in the books" v={fmtBase(accrued)} />
          </>}
        </dl>
      </div>

      <h2 className="mb-2 mt-6 font-semibold">Leave</h2>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Kind</th><th>From</th><th>To</th><th className="text-end">Working days</th><th>Status</th><th>Why</th></tr></thead>
          <tbody>
            {e.leave.map((l) => <tr key={l.id}><td>{LEAVE_TYPE[l.type]}</td><td>{fmtDate(l.fromDate)}</td><td>{fmtDate(l.toDate)}</td><td className="text-end">{l.days}</td><td><Pill s={l.status} map={LEAVE_STATUS} /></td><td className="text-slate-600">{l.reason}</td></tr>)}
            {!e.leave.length && <tr><td colSpan={6} className="text-center text-slate-500">No leave yet. <Link href="/platform/people/leave" className="underline">Book leave</Link></td></tr>}
          </tbody>
        </table>
      </div>

      {h.can("payroll.edit") && e.payslips.length > 0 && <>
        <h2 className="mb-2 mt-6 font-semibold">Payslips</h2>
        <div className="card overflow-x-auto p-0">
          <table className="table">
            <thead><tr><th>Month</th><th>Status</th><th className="text-end">Gross</th><th className="text-end">Net</th><th /></tr></thead>
            <tbody>
              {e.payslips.map((s) => <tr key={s.id}><td><Link href={`/platform/people/payroll/${s.run.id}`} className="text-violet-700">{s.run.period}</Link></td><td><Pill s={s.run.status} map={PAYRUN_STATUS} /></td><td className="text-end tabular-nums">{fmtBase(s.grossMinor)}</td><td className="text-end tabular-nums">{fmtBase(s.netMinor)}</td><td className="text-end"><Link href={`/platform/people/payroll/${s.run.id}/slip/${s.id}`} className="text-sm text-violet-700">Payslip</Link></td></tr>)}
            </tbody>
          </table>
        </div>
      </>}

      {e.claims.length > 0 && <>
        <h2 className="mb-2 mt-6 font-semibold">Expense claims</h2>
        <div className="card overflow-x-auto p-0">
          <table className="table">
            <thead><tr><th>Number</th><th>What</th><th>Status</th><th className="text-end">Total</th></tr></thead>
            <tbody>
              {e.claims.map((c) => <tr key={c.id}><td><Link href={`/platform/people/expenses/${c.id}`} className="font-mono text-xs font-semibold text-violet-700">{c.number}</Link></td><td>{c.title}</td><td><Pill s={c.status} map={CLAIM_STATUS} /></td><td className="text-end tabular-nums">{fmtBase(c.totalMinor)}</td></tr>)}
            </tbody>
          </table>
        </div>
      </>}
      {e.notes && <div className="card mt-6 whitespace-pre-line text-sm"><div className="mb-1 font-semibold">Notes</div>{e.notes}</div>}
    </div>
  );
}
