import "server-only";
// HR and payroll (ERP phase 4): numbering, building pay runs from staff records and leave, and their journals.
import { randomBytes } from "node:crypto";
import type { HqEmployee, HqPayslip, Prisma, PrismaClient } from "@prisma/client";
import { db } from "./db";
import { postHq, unpostHq } from "./hq-books";
import { hqTz, isSaudiHq } from "@/lib/hq/base";
import { londonDate, londonDayStart } from "@/lib/dates";
import {
  expenseClaimJournal, expensePaidJournal, isLeaving, overlapDays, payrollPaidJournal, payslip, periodDates, saudiPayrollJournal,
  ukPayrollJournal, workingDays, weekendFor, leaveThisYear, expiryAlerts,
} from "@/lib/hq/hr";

type Tx = Prisma.TransactionClient | PrismaClient;

export class HrError extends Error {}

const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const code = () => Array.from(randomBytes(5), (b) => ALPHABET[b % ALPHABET.length]).join("");
const year = (at: Date) => at.toLocaleDateString("en-GB", { year: "numeric", timeZone: hqTz() });
export const ymdOf = (d: Date | null | undefined) => (d ? londonDate(d) : null);

/** E0001, E0002... */
export async function nextEmployeeNumber(tx: Tx = db) {
  const last = await tx.hqEmployee.findFirst({ where: { number: { startsWith: "E" } }, orderBy: { number: "desc" }, select: { number: true } });
  const n = last ? Number(last.number.slice(1)) || 0 : 0;
  return `E${String(n + 1).padStart(4, "0")}`;
}

export async function nextClaimNumber(at = new Date()) {
  for (;;) {
    const number = `MPEX-${year(at)}-${code()}`;
    if (!(await db.hqExpenseClaim.findUnique({ where: { number } }))) return number;
  }
}

/** The staff record linked to someone's HQ sign-in, if any. */
export const myEmployee = (userId: string) => db.hqEmployee.findUnique({ where: { userId } });

/** Working days in a leave request, by the HQ's weekend. */
export const leaveDays = (from: string, to: string) => workingDays(from, to, weekendFor(isSaudiHq()));

/** Annual leave: this year's entitlement, what's been approved or asked for, and what's left. */
export async function leaveBalance(e: Pick<HqEmployee, "id" | "startDate" | "annualLeaveDays">, today = londonDate()) {
  const y = today.slice(0, 4);
  const entitled = leaveThisYear({ saudi: isSaudiHq(), startDate: londonDate(e.startDate), asOf: today, override: e.annualLeaveDays });
  const rows = await db.hqLeave.findMany({
    where: { employeeId: e.id, type: "ANNUAL", status: { in: ["APPROVED", "REQUESTED"] }, fromDate: { gte: londonDayStart(`${y}-01-01`), lt: londonDayStart(`${Number(y) + 1}-01-01`) } },
    select: { days: true, status: true },
  });
  const taken = rows.filter((r) => r.status === "APPROVED").reduce((n, r) => n + r.days, 0);
  const asked = rows.filter((r) => r.status === "REQUESTED").reduce((n, r) => n + r.days, 0);
  return { entitled, taken, asked, left: entitled - taken };
}

/** Anyone whose last day has passed is marked as left. */
export const settleLeavers = (today = londonDate()) =>
  db.hqEmployee.updateMany({ where: { status: "ACTIVE", endDate: { lt: londonDayStart(today) } }, data: { status: "LEFT" } });

/** Iqama / right to work and passport expiries within 60 days, for working staff. */
export async function documentAlerts(today = londonDate()) {
  await settleLeavers(today);
  const people = await db.hqEmployee.findMany({ where: { status: "ACTIVE" }, select: { id: true, name: true, idExpiry: true, passportExpiry: true } });
  return expiryAlerts(people.map((p) => ({ id: p.id, name: p.name, idExpiry: ymdOf(p.idExpiry), passportExpiry: ymdOf(p.passportExpiry) })), today, isSaudiHq());
}

/**
 * The end-of-service provision for someone: what was already in the books when payroll started here, plus what pay
 * runs already in the books added (leaving out one run).
 */
export async function eosbAccrued(employeeId: string, exceptRunId?: string, tx: Tx = db) {
  const e = await tx.hqEmployee.findUnique({ where: { id: employeeId }, select: { eosbOpeningMinor: true } });
  const r = await tx.hqPayslip.aggregate({
    where: { employeeId, run: { status: { in: ["POSTED", "PAID"] }, kind: "SAUDI", ...(exceptRunId ? { id: { not: exceptRunId } } : {}) } },
    _sum: { eosbAccrualMinor: true, eosbPaidMinor: true },
  });
  return (e?.eosbOpeningMinor ?? 0) + (r._sum.eosbAccrualMinor ?? 0) - (r._sum.eosbPaidMinor ?? 0);
}

/** Calendar days of approved unpaid leave in the month. */
async function unpaidDaysIn(employeeId: string, period: string, tx: Tx) {
  const { start, end } = periodDates(period);
  const rows = await tx.hqLeave.findMany({ where: { employeeId, type: "UNPAID", status: "APPROVED", fromDate: { lte: londonDayStart(end) }, toDate: { gte: londonDayStart(start) } } });
  return rows.reduce((n, l) => n + overlapDays(londonDate(l.fromDate), londonDate(l.toDate), start, end), 0);
}

/** One employee's payslip for the month, from their record, unpaid leave and what's typed on the slip. */
async function slipFor(e: HqEmployee, period: string, runId: string | null, extra: { additionsMinor?: number; otherDeductMinor?: number; unpaidDays?: number | null }, tx: Tx) {
  const p = payslip({
    saudi: e.nationality === "SA", period, startDate: londonDate(e.startDate), endDate: ymdOf(e.endDate),
    leaving: e.leaving && isLeaving(e.leaving) ? e.leaving : null, registeredOn: ymdOf(e.gosiRegisteredOn),
    basicMinor: e.basicMinor, housingMinor: e.housingMinor, transportMinor: e.transportMinor, otherAllowMinor: e.otherAllowMinor,
    additionsMinor: extra.additionsMinor ?? 0, otherDeductMinor: extra.otherDeductMinor ?? 0,
    unpaidDays: extra.unpaidDays ?? (await unpaidDaysIn(e.id, period, tx)),
    eosbAccruedMinor: await eosbAccrued(e.id, runId ?? undefined, tx),
  });
  return { ...p, employeeId: e.id, name: e.name, idNumber: e.idNumber, iban: e.iban };
}

/** Everyone on the payroll for some of the month: started by its end and not left before it began. */
export async function payrollStaff(period: string, tx: Tx = db) {
  const { start, end } = periodDates(period);
  return tx.hqEmployee.findMany({
    where: { startDate: { lte: londonDayStart(end) }, OR: [{ endDate: null }, { endDate: { gte: londonDayStart(start) } }] },
    orderBy: { number: "asc" },
  });
}

/** Totals kept on the run. */
async function refreshRunTotals(runId: string, tx: Tx) {
  const slips = await tx.hqPayslip.findMany({ where: { runId } });
  const gross = slips.reduce((n, s) => n + s.grossMinor, 0);
  const net = slips.reduce((n, s) => n + s.netMinor, 0);
  const employer = slips.reduce((n, s) => n + s.gosiEmployerMinor + s.erNiMinor + s.erPensionMinor, 0);
  await tx.hqPayRun.update({ where: { id: runId }, data: { grossMinor: gross, netMinor: net, employerCostMinor: employer } });
}

/**
 * Builds (or rebuilds) a draft Saudi pay run's payslips, keeping what was typed on each slip. Unpaid days come from
 * approved unpaid leave, unless `keepUnpaid` (when posting: keep what the slip says).
 */
export async function buildSaudiRun(runId: string, tx: Tx = db, keepUnpaid = false) {
  const run = await tx.hqPayRun.findUniqueOrThrow({ where: { id: runId }, include: { payslips: true } });
  if (run.status !== "DRAFT") throw new HrError("Only a draft pay run can be worked out again");
  const kept = new Map(run.payslips.map((s) => [s.employeeId, s]));
  const staff = await payrollStaff(run.period, tx);
  await tx.hqPayslip.deleteMany({ where: { runId } });
  for (const e of staff) {
    const k = kept.get(e.id);
    const s = await slipFor(e, run.period, run.id, { additionsMinor: k?.additionsMinor, otherDeductMinor: k?.otherDeductMinor, unpaidDays: keepUnpaid && k ? k.unpaidDays : null }, tx);
    await tx.hqPayslip.create({ data: { ...s, runId, additionsNote: k?.additionsNote ?? null, deductNote: k?.deductNote ?? null } });
  }
  await refreshRunTotals(runId, tx);
}

/** Changes one slip's additions, deductions or unpaid days, and works it out again. */
export async function updateSlip(slipId: string, v: { additionsMinor: number; additionsNote: string | null; otherDeductMinor: number; deductNote: string | null; unpaidDays: number }, tx: Tx = db) {
  const slip = await tx.hqPayslip.findUniqueOrThrow({ where: { id: slipId }, include: { run: true, employee: true } });
  if (slip.run.status !== "DRAFT") throw new HrError("This pay run is already in the books. Reopen it first.");
  if (!slip.employee) throw new HrError("This payslip's employee has been removed");
  const s = await slipFor(slip.employee, slip.run.period, slip.runId, { additionsMinor: v.additionsMinor, otherDeductMinor: v.otherDeductMinor, unpaidDays: v.unpaidDays }, tx);
  await tx.hqPayslip.update({ where: { id: slipId }, data: { ...s, additionsNote: v.additionsNote, deductNote: v.deductNote } });
  await refreshRunTotals(slip.runId, tx);
}

export function runProblems(slips: Pick<HqPayslip, "name" | "netMinor">[]) {
  if (!slips.length) return ["There's nobody on this pay run"];
  return slips.filter((s) => s.netMinor < 0).map((s) => `${s.name}: net pay would be below nil`);
}

/** Puts a pay run in the books, dated its pay date. */
export async function postPayRun(runId: string, userId: string, tx: Tx) {
  const run = await tx.hqPayRun.findUniqueOrThrow({ where: { id: runId }, include: { payslips: true } });
  if (run.status !== "DRAFT") throw new HrError("This pay run is already in the books");
  const problems = runProblems(run.payslips);
  if (problems.length) throw new HrError(problems.join(". "));
  if (run.kind === "SAUDI") {
    // The provision may have moved since the draft was made (another month posted): work every slip out again.
    await buildSaudiRun(runId, tx, true);
  }
  const slips = await tx.hqPayslip.findMany({ where: { runId } });
  const lines = run.kind === "SAUDI" ? saudiPayrollJournal(slips) : ukPayrollJournal(slips);
  await postHq(tx, { date: run.payDate, source: "PAYRUN", sourceId: run.id, reference: `Payroll ${run.period}`, memo: `Payroll for ${run.period}`, userId, lines });
  await tx.hqPayRun.update({ where: { id: runId }, data: { status: "POSTED", postedAt: new Date(), postedById: userId } });
}

/** Takes a pay run back out of the books (before it's paid), so it can be changed. */
export async function reopenPayRun(runId: string, tx: Tx) {
  const run = await tx.hqPayRun.findUniqueOrThrow({ where: { id: runId } });
  if (run.status !== "POSTED") throw new HrError(run.status === "PAID" ? "Undo the payment first" : "This pay run isn't in the books");
  if (run.kind === "SAUDI") {
    const later = await tx.hqPayRun.findFirst({ where: { kind: "SAUDI", period: { gt: run.period }, status: { not: "DRAFT" } }, select: { period: true } });
    if (later) throw new HrError(`The ${later.period} payroll is already in the books and builds on this one. Reopen that first.`);
  }
  await unpostHq(tx, "PAYRUN", run.id);
  await tx.hqPayRun.update({ where: { id: runId }, data: { status: "DRAFT", postedAt: null, postedById: null } });
}

export async function payPayRun(runId: string, bankId: string, date: Date, userId: string, tx: Tx) {
  const run = await tx.hqPayRun.findUniqueOrThrow({ where: { id: runId } });
  if (run.status !== "POSTED") throw new HrError("Put the pay run in the books first");
  await postHq(tx, { date, source: "PAYRUN_PAID", sourceId: run.id, reference: `Salaries ${run.period}`, userId, lines: payrollPaidJournal(run.netMinor, bankId) });
  await tx.hqPayRun.update({ where: { id: runId }, data: { status: "PAID", paidAt: date, paidFromId: bankId } });
}

export async function unpayPayRun(runId: string, tx: Tx) {
  const run = await tx.hqPayRun.findUniqueOrThrow({ where: { id: runId } });
  if (run.status !== "PAID") return;
  await unpostHq(tx, "PAYRUN_PAID", run.id);
  await tx.hqPayRun.update({ where: { id: runId }, data: { status: "POSTED", paidAt: null, paidFromId: null } });
}

// ---------------- Expense claims ----------------

export async function postClaim(claimId: string, userId: string, date: Date, tx: Tx) {
  const c = await tx.hqExpenseClaim.findUniqueOrThrow({ where: { id: claimId }, include: { lines: true, employee: { select: { name: true } } } });
  await postHq(tx, {
    date, source: "CLAIM", sourceId: c.id, reference: c.number, memo: `${c.employee.name}: ${c.title}`, userId,
    lines: expenseClaimJournal(c.lines.map((l) => ({ accountId: l.accountId, netMinor: l.netMinor, taxMinor: l.taxMinor, description: l.description }))),
  });
}

export async function payClaim(claimId: string, bankId: string, date: Date, userId: string, tx: Tx) {
  const c = await tx.hqExpenseClaim.findUniqueOrThrow({ where: { id: claimId } });
  if (c.status !== "APPROVED") throw new HrError("Only an approved claim can be paid");
  await postHq(tx, { date, source: "CLAIM_PAID", sourceId: c.id, reference: c.number, userId, lines: expensePaidJournal(c.totalMinor, bankId) });
  await tx.hqExpenseClaim.update({ where: { id: claimId }, data: { status: "PAID", paidAt: date, paidFromId: bankId } });
}
