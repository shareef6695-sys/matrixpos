import type { HqEmployee } from "@prisma/client";
import { LEAVING } from "@/lib/hq/hr";
import { minorToInput } from "@/lib/hq/money";
import { baseCurrency } from "@/lib/hq/base";
import { londonDate } from "@/lib/dates";

const d = (x: Date | null | undefined) => (x ? londonDate(x) : "");

/** The staff record form's fields (Saudi fields for Horizon HQ, UK ones for Matrix HQ). */
export function EmployeeFields({ e, saudi, userEmail }: { e?: HqEmployee | null; saudi: boolean; userEmail?: string | null }) {
  const cur = baseCurrency();
  const m = (v: number | undefined) => (v ? minorToInput(v, cur) : "");
  return (
    <>
      {e && <input type="hidden" name="id" value={e.id} />}
      <fieldset className="card grid gap-3 sm:grid-cols-2">
        <legend className="px-1 font-semibold">Who</legend>
        <div><label className="label">Full name</label><input name="name" className="input" required maxLength={120} defaultValue={e?.name} /></div>
        {saudi && <div><label className="label">Name in Arabic (optional)</label><input name="nameAr" className="input" dir="rtl" maxLength={120} defaultValue={e?.nameAr ?? ""} /></div>}
        <div><label className="label">Job title</label><input name="jobTitle" className="input" maxLength={120} defaultValue={e?.jobTitle ?? ""} /></div>
        <div><label className="label">Department</label><input name="department" className="input" maxLength={120} defaultValue={e?.department ?? ""} /></div>
        <div><label className="label">Email</label><input name="email" type="email" className="input" maxLength={200} defaultValue={e?.email ?? ""} /></div>
        <div><label className="label">Phone</label><input name="phone" className="input" maxLength={40} defaultValue={e?.phone ?? ""} /></div>
        <div className="sm:col-span-2"><label className="label">Their HQ sign-in email (optional: lets them ask for leave and claim expenses themselves)</label><input name="userEmail" type="email" className="input" maxLength={200} defaultValue={userEmail ?? ""} /></div>
      </fieldset>
      <fieldset className="card mt-4 grid gap-3 sm:grid-cols-2">
        <legend className="px-1 font-semibold">Employment</legend>
        <div><label className="label">Start date</label><input name="startDate" type="date" className="input" required defaultValue={d(e?.startDate)} /></div>
        <div><label className="label">Annual leave days (blank = {saudi ? "21, or 30 after five years" : "28 including bank holidays"})</label><input name="annualLeaveDays" className="input" inputMode="numeric" defaultValue={e?.annualLeaveDays ?? ""} /></div>
        <div><label className="label">Last day worked (only when they leave)</label><input name="endDate" type="date" className="input" defaultValue={d(e?.endDate)} /></div>
        <div><label className="label">Why they left</label>
          <select name="leaving" className="input" defaultValue={e?.leaving ?? ""}><option value="">-</option>{LEAVING.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}</select>
        </div>
      </fieldset>
      <fieldset className="card mt-4 grid gap-3 sm:grid-cols-2">
        <legend className="px-1 font-semibold">Documents</legend>
        <div><label className="label">Nationality (country code)</label><input name="nationality" className="input uppercase" maxLength={2} defaultValue={e?.nationality ?? (saudi ? "SA" : "GB")} /></div>
        {saudi ? (
          <>
            <div><label className="label">National ID or Iqama number</label><input name="idNumber" className="input" inputMode="numeric" maxLength={10} defaultValue={e?.idNumber ?? ""} /></div>
            <div><label className="label">Iqama expiry</label><input name="idExpiry" type="date" className="input" defaultValue={d(e?.idExpiry)} /></div>
            <div><label className="label">First registered with GOSI (blank = start date)</label><input name="gosiRegisteredOn" type="date" className="input" defaultValue={d(e?.gosiRegisteredOn)} /></div>
          </>
        ) : (
          <>
            <div><label className="label">National Insurance number</label><input name="niNumber" className="input uppercase" maxLength={13} defaultValue={e?.niNumber ?? ""} /></div>
            <div><label className="label">Right to work expires (if limited)</label><input name="idExpiry" type="date" className="input" defaultValue={d(e?.idExpiry)} /></div>
          </>
        )}
        <div><label className="label">Passport number</label><input name="passportNo" className="input" maxLength={30} defaultValue={e?.passportNo ?? ""} /></div>
        <div><label className="label">Passport expiry</label><input name="passportExpiry" type="date" className="input" defaultValue={d(e?.passportExpiry)} /></div>
      </fieldset>
      <fieldset className="card mt-4 grid gap-3 sm:grid-cols-2">
        <legend className="px-1 font-semibold">Pay ({cur} a month){saudi ? "" : ": for the record; the payroll provider runs the payroll"}</legend>
        <div><label className="label">Basic salary</label><input name="basic" className="input" inputMode="decimal" defaultValue={m(e?.basicMinor)} /></div>
        {saudi && <div><label className="label">Housing allowance</label><input name="housing" className="input" inputMode="decimal" defaultValue={m(e?.housingMinor)} /></div>}
        {saudi && <div><label className="label">Transport allowance</label><input name="transport" className="input" inputMode="decimal" defaultValue={m(e?.transportMinor)} /></div>}
        {saudi && <div><label className="label">Other fixed allowances</label><input name="otherAllow" className="input" inputMode="decimal" defaultValue={m(e?.otherAllowMinor)} /></div>}
        {saudi && <div className="sm:col-span-2"><label className="label">End-of-service provision already in the books for them (from before payroll ran here; blank = none)</label><input name="eosbOpening" className="input" inputMode="decimal" defaultValue={m(e?.eosbOpeningMinor)} /></div>}
        <div><label className="label">Bank</label><input name="bankName" className="input" maxLength={120} defaultValue={e?.bankName ?? ""} /></div>
        <div><label className="label">{saudi ? "IBAN (for the WPS file)" : "IBAN or account (optional)"}</label><input name="iban" className="input uppercase" maxLength={40} defaultValue={e?.iban ?? ""} /></div>
      </fieldset>
      <div className="card mt-4"><label className="label">Notes</label><textarea name="notes" className="input" rows={3} maxLength={4000} defaultValue={e?.notes ?? ""} /></div>
      <div className="mt-4" />
    </>
  );
}
