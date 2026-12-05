import Link from "next/link";
import { CompanyLogo } from "@/components/hq/CompanyLogo";
import { notFound } from "next/navigation";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { DocActions } from "@/components/hq/DocActions";
import { ErrorBanner, SentBanner } from "@/components/hq/ui";
import { companyDetails } from "@/lib/server/company";
import { fmtBase } from "@/lib/hq/base";
import { fmtDate } from "@/lib/dates";

export const metadata = { title: "Payslip" };

const Line = ({ k, v, neg }: { k: string; v: number; neg?: boolean }) =>
  v ? <tr><td className="py-1">{k}</td><td className="py-1 text-end tabular-nums">{neg ? `−${fmtBase(v)}` : fmtBase(v)}</td></tr> : null;

export default async function Payslip({ params, searchParams }: { params: Promise<{ id: string; slipId: string }>; searchParams: Promise<{ error?: string; sent?: string }> }) {
  const h = await requireHq("self.service");
  const { id, slipId } = await params;
  const { error, sent } = await searchParams;
  const s = await db.hqPayslip.findFirst({ where: { id: slipId, runId: id }, include: { run: true, employee: true } });
  // Payroll sees every payslip; everyone else only their own, once it's in the books.
  if (!s || (!h.can("payroll.edit") && (s.employee?.userId !== h.userId || s.run.status === "DRAFT"))) notFound();
  const back = h.can("payroll.edit") ? `/platform/people/payroll/${id}` : "/platform/people/leave";
  const company = await companyDetails();
  const saudi = s.run.kind === "SAUDI";
  return (
    <div className="max-w-2xl">
      <div className="mb-4 flex items-center justify-between print:hidden">
        <Link href={back} className="text-sm text-slate-500">← {h.can("payroll.edit") ? `Payroll ${s.run.period}` : "Back"}</Link>
        <div className="flex flex-wrap gap-2">
          <DocActions pdf={`/api/hq/pdf/payslip/${s.id}`}
            email={h.can("payroll.edit") && s.run.status !== "DRAFT" ? { kind: "payslip", id: s.id, to: s.employee?.email ?? null, back: `/platform/people/payroll/${id}/slip/${s.id}` } : null} />
        </div>
      </div>
      <ErrorBanner error={error} />
      <SentBanner sent={sent} what="Payslip emailed to the employee." />
      <div className="card">
        <div className="flex justify-between gap-4">
          <div><CompanyLogo url={company.logoUrl} name={company.name} className="mb-2 max-h-12 max-w-[200px]" /><div className="text-lg font-bold">{company.name}</div><div className="whitespace-pre-line text-xs text-slate-500">{company.address.join("\n")}</div></div>
          <div className="text-end"><div className="text-xl font-bold">Payslip</div><div className="text-sm text-slate-600">{s.number && `${s.number} · `}{s.run.period} · paid {fmtDate(s.run.payDate)}</div></div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 text-sm">
          <div><span className="text-slate-500">Name</span><div className="font-semibold">{s.name}</div>{s.employee?.nameAr && <div dir="rtl">{s.employee.nameAr}</div>}</div>
          <div><span className="text-slate-500">Staff no.</span><div>{s.employee?.number}</div></div>
          {s.employee?.jobTitle && <div><span className="text-slate-500">Job</span><div>{s.employee.jobTitle}</div></div>}
          {saudi ? <div><span className="text-slate-500">ID / Iqama</span><div>{s.idNumber}</div></div> : s.employee?.niNumber && <div><span className="text-slate-500">NI number</span><div>{s.employee.niNumber}</div></div>}
          {saudi && s.days !== 30 && <div><span className="text-slate-500">Days paid</span><div>{s.days} of 30</div></div>}
        </div>
        <div className="mt-4 grid gap-6 sm:grid-cols-2">
          <table className="w-full text-sm">
            <thead><tr><th className="border-b pb-1 text-start">Earnings</th><th className="border-b" /></tr></thead>
            <tbody>
              {saudi ? <>
                <Line k="Basic salary" v={s.basicMinor} /><Line k="Housing allowance" v={s.housingMinor} /><Line k="Transport allowance" v={s.transportMinor} />
                <Line k="Other allowances" v={s.otherAllowMinor} /><Line k={s.additionsNote ? `Additions: ${s.additionsNote}` : "Overtime and bonus"} v={s.additionsMinor} />
                <Line k={`Unpaid leave (${s.unpaidDays} days)`} v={s.absenceMinor} neg /><Line k="End-of-service benefit" v={s.eosbPaidMinor} />
              </> : <Line k="Gross pay" v={s.grossMinor} />}
            </tbody>
          </table>
          <table className="w-full text-sm">
            <thead><tr><th className="border-b pb-1 text-start">Deductions</th><th className="border-b" /></tr></thead>
            <tbody>
              {saudi ? <>
                <Line k="GOSI" v={s.gosiEmployeeMinor} /><Line k={s.deductNote ? `Recovered: ${s.deductNote}` : "Advances recovered"} v={s.otherDeductMinor} />
              </> : <>
                <Line k="Income tax (PAYE)" v={s.taxMinor} /><Line k="National Insurance" v={s.eeNiMinor} /><Line k="Pension" v={s.eePensionMinor} />
                <Line k="Student loan" v={s.studentLoanMinor} /><Line k="Other deductions" v={s.otherDeductMinor} />
              </>}
            </tbody>
          </table>
        </div>
        <div className="mt-4 flex justify-between border-t pt-3 text-lg font-bold"><span>Net pay</span><span className="tabular-nums">{fmtBase(s.netMinor)}</span></div>
        {s.iban && <p className="mt-1 text-xs text-slate-500">Paid to {s.iban}</p>}
        {saudi && s.gosiEmployerMinor > 0 && <p className="mt-3 text-xs text-slate-500">The company also paid {fmtBase(s.gosiEmployerMinor)} GOSI for you this month.</p>}
      </div>
    </div>
  );
}
