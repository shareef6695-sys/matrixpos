// HR and payroll (ERP phase 4): pure functions, unit tested. Money is in the books' minor units (halalas for
// Horizon HQ, pence for Matrix HQ). Dates are YYYY-MM-DD strings in the HQ's own time zone.
import type { HqLineDraft } from "./books";

// ---------------- Dates ----------------

const day = (ymd: string) => Date.UTC(Number(ymd.slice(0, 4)), Number(ymd.slice(5, 7)) - 1, Number(ymd.slice(8, 10)));
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((day(b) - day(a)) / 86_400_000); // b - a
export const isYmd = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(day(s)) && iso(day(s)) === s;
export const isPeriod = (s: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(s);

/** The first and last day of a pay period (YYYY-MM). */
export function periodDates(period: string) {
  const [y, m] = period.split("-").map(Number);
  return { start: iso(Date.UTC(y, m - 1, 1)), end: iso(Date.UTC(y, m, 0)) };
}

/** The weekend: Friday and Saturday in Saudi Arabia, Saturday and Sunday in the UK. */
export const weekendFor = (saudi: boolean): number[] => (saudi ? [5, 6] : [6, 0]);

/** Working days from `from` to `to`, both included, leaving out the weekend. */
export function workingDays(from: string, to: string, weekend: number[]) {
  if (to < from) return 0;
  let n = 0;
  for (let t = day(from); t <= day(to); t += 86_400_000) if (!weekend.includes(new Date(t).getUTCDay())) n++;
  return n;
}

/** Calendar days of [from, to] that fall inside [start, end]. */
export function overlapDays(from: string, to: string, start: string, end: string) {
  const a = from > start ? from : start, b = to < end ? to : end;
  return b < a ? 0 : daysBetween(a, b) + 1;
}

/** Days to go until `expiry` (negative once it has passed). */
export const daysUntil = (expiry: string, today: string) => daysBetween(today, expiry);

// ---------------- Leave ----------------

/** Paid annual leave a year. Saudi Labour Law: 21 days, 30 after five years' service. UK: 5.6 weeks (28 days). */
export function annualEntitlement(o: { saudi: boolean; startDate: string; asOf: string; override?: number | null }) {
  if (o.override != null) return o.override;
  if (!o.saudi) return 28;
  return serviceYears(o.startDate, o.asOf) >= 5 ? 30 : 21;
}

/** This calendar year's entitlement, pro rata (to the half day) for someone who joined during it. */
export function leaveThisYear(o: { saudi: boolean; startDate: string; asOf: string; override?: number | null }) {
  const full = annualEntitlement(o);
  const year = o.asOf.slice(0, 4);
  if (o.startDate.slice(0, 4) < year) return full;
  if (o.startDate.slice(0, 4) > year) return 0;
  const days = daysBetween(o.startDate, `${year}-12-31`) + 1;
  const total = daysBetween(`${year}-01-01`, `${year}-12-31`) + 1;
  return Math.round((full * days * 2) / total) / 2;
}

// ---------------- GOSI (Saudi social insurance) ----------------

export const GOSI_WAGE_CAP = 4_500_000; // SAR 45,000 a month, in halalas
/** Registered with GOSI before this day: the old annuity rate (9% each side) stays. */
export const GOSI_NEW_SYSTEM_FROM = "2024-07-03";

/**
 * GOSI rates (percent of basic + housing, capped at SAR 45,000) for a month.
 * - Saudis registered before 3 July 2024: annuities 9% + 9%, SANED 0.75% + 0.75%, occupational hazards 2% (employer).
 *   Employee 9.75%, employer 11.75%.
 * - Saudis first registered from 3 July 2024: annuities go up 0.5% each side every 1 July from 2025 until 11% in
 *   2028 (Social Insurance Law 2024). From July 2026: employee 10.75%, employer 12.75%.
 * - Everyone else: occupational hazards only, 2%, paid by the employer.
 */
export function gosiRates(o: { saudi: boolean; registeredOn: string; period: string }) {
  if (!o.saudi) return { employee: 0, employer: 2, annuity: 0 };
  let annuity = 9;
  if (o.registeredOn >= GOSI_NEW_SYSTEM_FROM) {
    const { start } = periodDates(o.period);
    const y = Number(start.slice(0, 4));
    const steps = (start >= `${y}-07-01` ? y : y - 1) - 2024; // 1 July 2025 = 1 step
    annuity = 9 + 0.5 * Math.min(4, Math.max(0, steps));
  }
  return { employee: annuity + 0.75, employer: annuity + 0.75 + 2, annuity };
}

const pct = (minor: number, p: number) => Math.round((minor * p) / 100);

export function gosiFor(o: { saudi: boolean; registeredOn: string; period: string; basicMinor: number; housingMinor: number }) {
  const wage = Math.min(GOSI_WAGE_CAP, Math.max(0, o.basicMinor + o.housingMinor));
  const r = gosiRates(o);
  return { wage, employee: pct(wage, r.employee), employer: pct(wage, r.employer), rates: r };
}

// ---------------- End-of-service benefit (Saudi Labour Law, articles 84 and 85) ----------------

export type Leaving = "RESIGNED" | "TERMINATED" | "CONTRACT_END" | "RETIRED" | "OTHER";
export const LEAVING: { value: Leaving; label: string }[] = [
  { value: "RESIGNED", label: "Resigned" },
  { value: "TERMINATED", label: "Ended by the company" },
  { value: "CONTRACT_END", label: "Fixed-term contract ended" },
  { value: "RETIRED", label: "Retired" },
  { value: "OTHER", label: "Other (force majeure, death, illness)" },
];
export const isLeaving = (v: string): v is Leaving => LEAVING.some((l) => l.value === v);

/** Years of service, as a fraction, from the start date to the last day worked (both included). */
export const serviceYears = (start: string, end: string) => Math.max(0, daysBetween(start, end) + 1) / 365;

/** The full award (article 84): half a month's wage for each of the first five years, a month for each after. */
export function eosbFull(years: number, monthlyWageMinor: number) {
  const months = Math.min(years, 5) * 0.5 + Math.max(0, years - 5);
  return Math.round(monthlyWageMinor * months);
}

/**
 * What's due when someone leaves. Resigning (article 85): nothing under two years, a third of the award from two to
 * five years, two thirds from five to ten, all of it from ten. Any other reason: the full award.
 */
export function eosbDue(years: number, monthlyWageMinor: number, leaving: Leaving) {
  const full = eosbFull(years, monthlyWageMinor);
  if (leaving !== "RESIGNED") return full;
  const share = years < 2 ? 0 : years < 5 ? 1 / 3 : years < 10 ? 2 / 3 : 1;
  return Math.round(full * share);
}

// ---------------- Saudi payslip ----------------

export interface PayInput {
  saudi: boolean;
  period: string;
  startDate: string;
  endDate?: string | null;
  leaving?: Leaving | null;
  registeredOn?: string | null;
  basicMinor: number; housingMinor: number; transportMinor: number; otherAllowMinor: number;
  additionsMinor?: number;
  unpaidDays?: number;
  otherDeductMinor?: number;
  /** The end-of-service provision already built up for them (from earlier posted pay runs). */
  eosbAccruedMinor?: number;
}

export interface Payslip {
  days: number;
  basicMinor: number; housingMinor: number; transportMinor: number; otherAllowMinor: number;
  additionsMinor: number; unpaidDays: number; absenceMinor: number; otherDeductMinor: number;
  gosiEmployeeMinor: number; gosiEmployerMinor: number;
  eosbAccrualMinor: number; eosbPaidMinor: number;
  grossMinor: number; netMinor: number;
}

/** Fixed monthly pay: the wage that end of service and unpaid leave are worked out on. */
export const monthlyWage = (p: { basicMinor: number; housingMinor: number; transportMinor: number; otherAllowMinor: number }) =>
  p.basicMinor + p.housingMinor + p.transportMinor + p.otherAllowMinor;

/**
 * One month's pay. A month counts as 30 days: joiners and leavers are paid for the days they worked, and each unpaid
 * leave day takes 1/30 of the fixed monthly pay. GOSI is on the basic and housing actually paid. The end-of-service
 * provision is topped up to the full award for their service at the end of the month; for a leaver, it is paid out
 * (by the reason they left) and whatever is left of the provision is released.
 */
export function payslip(p: PayInput): Payslip {
  const { start, end } = periodDates(p.period);
  const leaves = !!p.endDate && p.endDate <= end;
  const from = p.startDate > start ? p.startDate : start;
  const to = leaves ? p.endDate! : end;
  const worked = overlapDays(from, to, start, end);
  const fullMonth = from === start && to === end;
  const days = fullMonth ? 30 : Math.min(30, worked);
  const part = (m: number) => (fullMonth ? m : Math.round((m * days) / 30));
  const basic = part(p.basicMinor), housing = part(p.housingMinor), transport = part(p.transportMinor), other = part(p.otherAllowMinor);
  const unpaidDays = Math.min(days, Math.max(0, p.unpaidDays ?? 0));
  const absence = Math.round((monthlyWage(p) * unpaidDays) / 30);
  const additions = p.additionsMinor ?? 0;
  const gross = basic + housing + transport + other + additions - absence;
  // Unpaid leave comes off basic and housing first for GOSI, in proportion.
  const fixed = basic + housing + transport + other;
  const gosiBase = fixed ? Math.round(((basic + housing) * (fixed - absence)) / fixed) : 0;
  const gosi = gosiFor({ saudi: p.saudi, registeredOn: p.registeredOn || p.startDate, period: p.period, basicMinor: gosiBase, housingMinor: 0 });
  const lastDay = leaves ? p.endDate! : end;
  const target = worked > 0 ? eosbFull(serviceYears(p.startDate, lastDay), monthlyWage(p)) : 0;
  const accrued = p.eosbAccruedMinor ?? 0;
  const paid = leaves ? eosbDue(serviceYears(p.startDate, lastDay), monthlyWage(p), p.leaving ?? "OTHER") : 0;
  // Still working: provision becomes `target`. Leaving: it goes to nil after paying out `paid`.
  const accrual = leaves ? paid - accrued : target - accrued;
  const otherDeduct = Math.max(0, p.otherDeductMinor ?? 0);
  return {
    days, basicMinor: basic, housingMinor: housing, transportMinor: transport, otherAllowMinor: other,
    additionsMinor: additions, unpaidDays, absenceMinor: absence, otherDeductMinor: otherDeduct,
    gosiEmployeeMinor: gosi.employee, gosiEmployerMinor: gosi.employer,
    eosbAccrualMinor: accrual, eosbPaidMinor: paid,
    grossMinor: gross, netMinor: gross - gosi.employee - otherDeduct + paid,
  };
}

type SlipTotals = Pick<Payslip, "basicMinor" | "housingMinor" | "transportMinor" | "otherAllowMinor" | "additionsMinor" | "absenceMinor"
  | "otherDeductMinor" | "gosiEmployeeMinor" | "gosiEmployerMinor" | "eosbAccrualMinor" | "eosbPaidMinor" | "netMinor">;

const signed = (account: HqLineDraft["account"], amount: number, description?: string): HqLineDraft =>
  amount >= 0 ? { account, debit: amount, credit: 0, description } : { account, debit: 0, credit: -amount, description };
const nonZero = (lines: HqLineDraft[]) => lines.filter((l) => l.debit !== 0 || l.credit !== 0);
const sum = <T>(xs: T[], f: (x: T) => number) => xs.reduce((n, x) => n + f(x), 0);

/**
 * The Saudi pay run's journal:
 * Dr 6000 basic + additions - unpaid leave, Dr 6005 allowances, Dr 6010 GOSI (employer), Dr/Cr 6020 end of service
 * / Cr 2210 GOSI (both shares), Cr/Dr 2500 provision, Cr 1160 advances recovered, Cr 2220 net pay.
 */
export function saudiPayrollJournal(slips: SlipTotals[]): HqLineDraft[] {
  const s = (f: (x: SlipTotals) => number) => sum(slips, f);
  const accrual = s((x) => x.eosbAccrualMinor), paid = s((x) => x.eosbPaidMinor);
  return nonZero([
    signed({ key: "WAGES" }, s((x) => x.basicMinor + x.additionsMinor - x.absenceMinor), "Basic pay, additions less unpaid leave"),
    signed({ key: "ALLOWANCES" }, s((x) => x.housingMinor + x.transportMinor + x.otherAllowMinor), "Housing, transport and other allowances"),
    signed({ key: "EMPLOYER_SS" }, s((x) => x.gosiEmployerMinor), "GOSI, employer's share"),
    signed({ key: "EOSB_EXP" }, accrual, "End-of-service benefit for the month"),
    signed({ key: "EOSB" }, paid - accrual, accrual - paid >= 0 ? "End-of-service provision" : "End-of-service paid to leavers"),
    signed({ key: "PAYROLL_TAX" }, -s((x) => x.gosiEmployeeMinor + x.gosiEmployerMinor), "GOSI owed (both shares)"),
    signed({ key: "STAFF_ADVANCES" }, -s((x) => x.otherDeductMinor), "Advances and loans recovered"),
    signed({ key: "NET_PAY" }, -s((x) => x.netMinor), "Net pay owed"),
  ]);
}

/** Paying the net pay: Dr salaries payable / Cr the bank. */
export const payrollPaidJournal = (netMinor: number, bankId: string): HqLineDraft[] =>
  nonZero([signed({ key: "NET_PAY" }, netMinor, "Salaries paid"), signed({ id: bankId }, -netMinor)]);

// ---------------- UK payroll import ----------------

export interface UkRow {
  name: string; niNumber?: string;
  grossMinor: number; taxMinor: number; eeNiMinor: number; erNiMinor: number;
  eePensionMinor: number; erPensionMinor: number; studentLoanMinor: number; otherDeductMinor: number; netMinor: number;
}

/** Column headings a payroll provider's export might use, matched without case, spaces or punctuation. */
const UK_COLUMNS: Record<keyof UkRow, string[]> = {
  name: ["employee", "employeename", "name", "fullname"],
  niNumber: ["ninumber", "nino", "nationalinsurancenumber", "ni"],
  grossMinor: ["gross", "grosspay", "totalgross", "totalpay"],
  taxMinor: ["paye", "tax", "incometax", "payetax"],
  eeNiMinor: ["employeeni", "eeni", "eesni", "niee", "employeenic", "employeesni"],
  erNiMinor: ["employerni", "erni", "ersni", "nier", "employernic", "employersni"],
  eePensionMinor: ["employeepension", "eepension", "eespension", "pensionee", "employeespension"],
  erPensionMinor: ["employerpension", "erpension", "erspension", "pensioner", "employerspension"],
  studentLoanMinor: ["studentloan", "sl", "studentloans", "studentandpostgraduateloan"],
  otherDeductMinor: ["otherdeductions", "deductions", "otherdeduction"],
  netMinor: ["net", "netpay", "takehome", "takehomepay"],
};
const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Splits one CSV line, allowing quoted fields with commas and doubled quotes. */
export function csvCells(line: string): string[] {
  const out: string[] = [];
  let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c;
    } else if (c === '"') q = true;
    else if (c === ",") { out.push(cur); cur = ""; } else cur += c;
  }
  out.push(cur);
  return out.map((c) => c.trim());
}

const money = (s: string): number | null => {
  const t = s.replace(/[£,\s]/g, "");
  if (!t) return 0;
  const neg = /^\(.*\)$/.test(t) || t.startsWith("-");
  const n = Number(t.replace(/[()-]/g, ""));
  if (!Number.isFinite(n)) return null;
  return (neg ? -1 : 1) * Math.round(n * 100);
};

/**
 * Reads a payroll provider's CSV (one row per employee). Needs at least a name, gross and net (or the deductions to
 * work out net). Each row has to add up: net = gross - PAYE - employee NI - employee pension - student loan - other.
 */
export function parseUkPayroll(csv: string): { rows: UkRow[] } | { error: string } {
  const lines = csv.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return { error: "The file needs a heading row and at least one employee" };
  const heads = csvCells(lines[0]).map(squash);
  const col = {} as Record<keyof UkRow, number>;
  for (const [k, names] of Object.entries(UK_COLUMNS) as [keyof UkRow, string[]][]) col[k] = heads.findIndex((h) => names.includes(h));
  if (col.name < 0) return { error: "No employee name column (call it Employee or Name)" };
  if (col.grossMinor < 0) return { error: "No gross pay column (call it Gross)" };
  const rows: UkRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const c = csvCells(lines[i]);
    const name = c[col.name] ?? "";
    if (!name || /^total/i.test(name)) continue;
    const get = (k: keyof UkRow) => (col[k] < 0 ? 0 : money(c[col[k]] ?? ""));
    const r = {
      grossMinor: get("grossMinor"), taxMinor: get("taxMinor"), eeNiMinor: get("eeNiMinor"), erNiMinor: get("erNiMinor"),
      eePensionMinor: get("eePensionMinor"), erPensionMinor: get("erPensionMinor"), studentLoanMinor: get("studentLoanMinor"),
      otherDeductMinor: get("otherDeductMinor"),
    };
    const bad = Object.entries(r).find(([, v]) => v == null);
    if (bad) return { error: `Row ${i + 1} (${name}): ${bad[0].replace("Minor", "")} isn't an amount` };
    const v = r as Record<keyof typeof r, number>;
    const worked = v.grossMinor - v.taxMinor - v.eeNiMinor - v.eePensionMinor - v.studentLoanMinor - v.otherDeductMinor;
    const net = col.netMinor < 0 ? worked : money(c[col.netMinor] ?? "");
    if (net == null) return { error: `Row ${i + 1} (${name}): net pay isn't an amount` };
    if (net !== worked) return { error: `Row ${i + 1} (${name}): net pay ${(net / 100).toFixed(2)} doesn't match gross less deductions (${(worked / 100).toFixed(2)})` };
    rows.push({ name: name.slice(0, 120), niNumber: col.niNumber >= 0 ? (c[col.niNumber] || undefined) : undefined, ...v, netMinor: net });
  }
  if (!rows.length) return { error: "No employees found in the file" };
  return { rows };
}

/**
 * The UK pay run's journal from the provider's figures:
 * Dr 6000 gross, Dr 6010 employer's NI, Dr 6020 employer's pension / Cr 2210 PAYE, NI and student loans,
 * Cr 2220 pensions (both shares), Cr 1160 other deductions, Cr 2230 net wages owed.
 */
export function ukPayrollJournal(rows: Omit<UkRow, "name">[]): HqLineDraft[] {
  const s = (f: (x: Omit<UkRow, "name">) => number) => sum(rows, f);
  return nonZero([
    signed({ key: "WAGES" }, s((r) => r.grossMinor), "Gross pay"),
    signed({ key: "EMPLOYER_SS" }, s((r) => r.erNiMinor), "Employer's National Insurance"),
    signed({ key: "PENSION_EXP" }, s((r) => r.erPensionMinor), "Employer's pension contributions"),
    signed({ key: "PAYROLL_TAX" }, -s((r) => r.taxMinor + r.eeNiMinor + r.erNiMinor + r.studentLoanMinor), "PAYE, NI and student loans owed to HMRC"),
    signed({ key: "PENSION_OWED" }, -s((r) => r.eePensionMinor + r.erPensionMinor), "Pension contributions owed"),
    signed({ key: "STAFF_ADVANCES" }, -s((r) => r.otherDeductMinor), "Other deductions"),
    signed({ key: "NET_PAY" }, -s((r) => r.netMinor), "Net wages owed"),
  ]);
}

// ---------------- Expense claims ----------------

/** Approving a claim: Dr each expense (net) and VAT on purchases / Cr expense claims owed. */
export function expenseClaimJournal(lines: { accountId: string; netMinor: number; taxMinor: number; description?: string }[]): HqLineDraft[] {
  const total = sum(lines, (l) => l.netMinor + l.taxMinor);
  return nonZero([
    ...lines.map((l) => signed({ id: l.accountId }, l.netMinor, l.description)),
    signed({ key: "VAT_INPUT" }, sum(lines, (l) => l.taxMinor), "VAT on expenses"),
    signed({ key: "EXPENSES_OWED" }, -total, "Owed to the employee"),
  ]);
}

/** Paying a claim: Dr expense claims owed / Cr the bank. */
export const expensePaidJournal = (totalMinor: number, bankId: string): HqLineDraft[] =>
  nonZero([signed({ key: "EXPENSES_OWED" }, totalMinor, "Expense claim paid"), signed({ id: bankId }, -totalMinor)]);

// ---------------- WPS ----------------

/** A Saudi IBAN: SA, 2 check digits, 20 more (24 characters), passing the mod-97 check. */
export function validIban(raw: string) {
  const s = raw.replace(/\s/g, "").toUpperCase();
  if (!/^SA\d{2}[0-9A-Z]{20}$/.test(s)) return false;
  const moved = (s.slice(4) + s.slice(0, 4)).replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let r = 0;
  for (const d of moved) r = (r * 10 + Number(d)) % 97;
  return r === 1;
}
export const validSaudiId = (s: string) => /^[12]\d{9}$/.test(s);

const amt = (minor: number) => (minor / 100).toFixed(2);
const cell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

export interface WpsSlip {
  name: string; idNumber: string | null; iban: string | null;
  basicMinor: number; housingMinor: number; transportMinor: number; otherAllowMinor: number; additionsMinor: number; eosbPaidMinor: number;
  absenceMinor: number; gosiEmployeeMinor: number; otherDeductMinor: number; netMinor: number;
}

/** What stops a payslip going in the WPS file. */
export function wpsProblems(slips: WpsSlip[]) {
  const out: string[] = [];
  for (const s of slips) {
    if (!s.idNumber || !validSaudiId(s.idNumber)) out.push(`${s.name}: national ID or Iqama number should be 10 digits starting 1 or 2`);
    if (!s.iban || !validIban(s.iban)) out.push(`${s.name}: needs a valid Saudi IBAN (SA and 22 digits)`);
    if (s.netMinor <= 0) out.push(`${s.name}: net pay is nil`);
  }
  return out;
}

/**
 * The wage file for the bank and Mudad, one row per employee: ID, name, IBAN, basic, housing, other earnings,
 * deductions, net and the payment date. Banks each have their own upload template; this holds every column they ask
 * for, and the establishment's own details go in the bank's portal.
 */
export function wpsCsv(o: { establishment: { name: string; molId?: string | null; iban?: string | null }; payDate: string; period: string; slips: WpsSlip[] }) {
  const head = ["Employee ID", "Employee name", "IBAN", "Basic salary", "Housing allowance", "Other earnings", "Deductions", "Net salary", "Payment date", "Period"];
  const rows = o.slips.map((s) => [
    s.idNumber ?? "", s.name, (s.iban ?? "").replace(/\s/g, "").toUpperCase(),
    amt(s.basicMinor), amt(s.housingMinor), amt(s.transportMinor + s.otherAllowMinor + s.additionsMinor + s.eosbPaidMinor),
    amt(s.absenceMinor + s.gosiEmployeeMinor + s.otherDeductMinor), amt(s.netMinor), o.payDate, o.period,
  ]);
  return "﻿" + [head, ...rows].map((r) => r.map((c) => cell(String(c))).join(",")).join("\r\n") + "\r\n";
}

// ---------------- Document alerts ----------------

export interface ExpiryAlert { employeeId: string; name: string; what: string; date: string; days: number }

/** Iqama (or right to work) and passport expiries within `within` days, soonest first. */
export function expiryAlerts(people: { id: string; name: string; idExpiry: string | null; passportExpiry: string | null }[], today: string, saudi: boolean, within = 60): ExpiryAlert[] {
  const out: ExpiryAlert[] = [];
  for (const p of people) {
    const add = (what: string, date: string | null) => {
      if (!date) return;
      const d = daysUntil(date, today);
      if (d <= within) out.push({ employeeId: p.id, name: p.name, what, date, days: d });
    };
    add(saudi ? "Iqama" : "Right to work", p.idExpiry);
    add("Passport", p.passportExpiry);
  }
  return out.sort((a, b) => a.days - b.days);
}
