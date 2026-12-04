"use server";
// HR and payroll (ERP phase 4): staff records, leave, expense claims and pay runs.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/server/db";
import { requireHq, hqAudit, type HqSession } from "@/lib/server/hq";
import { HqLockedError, ensureHqChart } from "@/lib/server/hq-books";
import { chargesVatOn } from "@/lib/server/hq-vat";
import { purchasingRules } from "@/lib/server/hq-purchasing";
import {
  HrError, buildSaudiRun, leaveDays, myEmployee, nextClaimNumber, nextEmployeeNumber, payClaim, payPayRun, postClaim,
  postPayRun, reopenPayRun, unpayPayRun, updateSlip,
} from "@/lib/server/hq-hr";
import { unpostHq } from "@/lib/server/hq-books";
import { str, opt, ymd } from "@/lib/server/hq-doc-form";
import { isLeaving, isPeriod, parseUkPayroll, validIban, validSaudiId } from "@/lib/hq/hr";
import { needsApproval } from "@/lib/hq/purchasing";
import { parseMoney } from "@/lib/hq/money";
import { baseCurrency, isSaudiHq } from "@/lib/hq/base";
import { londonDate, londonDayStart } from "@/lib/dates";
import type { FormState } from "./auth";
import type { HqLeaveType } from "@prisma/client";

const back = (path: string, error: string): never => redirect(`${path}?error=${encodeURIComponent(error)}`);
const today = () => londonDayStart(londonDate());
const isOwner = (h: HqSession) => h.role === "OWNER";
const money = (f: FormData, k: string) => {
  const s = str(f, k, 30);
  return s ? parseMoney(s, baseCurrency()) : 0;
};
async function guarded(path: string, f: () => Promise<unknown>) {
  try {
    await f();
  } catch (e) {
    if (e instanceof HqLockedError || e instanceof HrError) back(path, e.message);
    throw e;
  }
}

// ---------------- Staff ----------------

export async function saveEmployee(_: FormState, f: FormData): Promise<FormState> {
  const h = await requireHq("hr.edit");
  const id = opt(f, "id", 40);
  const name = str(f, "name", 120);
  if (!name) return { error: "Enter their name" };
  const startDate = ymd(str(f, "startDate"));
  if (!startDate) return { error: "Enter the date they started" };
  const endDate = ymd(str(f, "endDate"));
  if (endDate && endDate < startDate) return { error: "The last day can't be before the start date" };
  const leaving = str(f, "leaving", 20);
  if (endDate && !isLeaving(leaving)) return { error: "Say why they left: it decides the end-of-service benefit" };
  const nationality = (str(f, "nationality", 2) || (isSaudiHq() ? "SA" : "GB")).toUpperCase();
  if (!/^[A-Z]{2}$/.test(nationality)) return { error: "Nationality is a two-letter country code, e.g. SA, IN, GB" };
  const idNumber = opt(f, "idNumber", 20)?.replace(/\s/g, "") ?? null;
  if (isSaudiHq() && idNumber && !validSaudiId(idNumber)) return { error: "The national ID or Iqama number is 10 digits, starting 1 (Saudi) or 2 (Iqama)" };
  const iban = opt(f, "iban", 40)?.replace(/\s/g, "").toUpperCase() ?? null;
  if (isSaudiHq() && iban && !validIban(iban)) return { error: "That isn't a valid Saudi IBAN (SA and 22 more characters)" };
  const pay = { eosbOpeningMinor: money(f, "eosbOpening"), basicMinor: money(f, "basic"), housingMinor: money(f, "housing"), transportMinor: money(f, "transport"), otherAllowMinor: money(f, "otherAllow") };
  if (Object.values(pay).some((v) => v == null || v < 0)) return { error: "Check the pay amounts" };
  const leaveTyped = str(f, "annualLeaveDays", 3);
  const annualLeaveDays = leaveTyped ? Number(leaveTyped) : null;
  if (annualLeaveDays != null && (!Number.isInteger(annualLeaveDays) || annualLeaveDays < 0 || annualLeaveDays > 60)) return { error: "Annual leave is a whole number of days" };
  const userEmail = str(f, "userEmail", 200).toLowerCase();
  let userId: string | null = null;
  if (userEmail) {
    const u = await db.user.findUnique({ where: { email: userEmail }, select: { id: true } });
    if (!u) return { error: `No one signs in as ${userEmail}. Add them as HQ staff first, or leave it blank.` };
    const other = await db.hqEmployee.findFirst({ where: { userId: u.id, ...(id ? { id: { not: id } } : {}) } });
    if (other) return { error: `${userEmail} is already linked to ${other.name}` };
    userId = u.id;
  }
  const data = {
    name, nameAr: opt(f, "nameAr", 120), email: opt(f, "email", 200), phone: opt(f, "phone", 40), jobTitle: opt(f, "jobTitle", 120),
    department: opt(f, "department", 120), startDate, endDate, leaving: endDate ? leaving : null, status: endDate && endDate <= today() ? ("LEFT" as const) : ("ACTIVE" as const),
    nationality, idNumber, idExpiry: ymd(str(f, "idExpiry")), passportNo: opt(f, "passportNo", 30), passportExpiry: ymd(str(f, "passportExpiry")),
    niNumber: opt(f, "niNumber", 13)?.replace(/\s/g, "").toUpperCase() ?? null, gosiRegisteredOn: ymd(str(f, "gosiRegisteredOn")),
    iban, bankName: opt(f, "bankName", 120), ...(pay as Record<keyof typeof pay, number>), annualLeaveDays, notes: opt(f, "notes", 4000), userId,
  };
  let employeeId = id;
  if (id) {
    if (!(await db.hqEmployee.findUnique({ where: { id } }))) return { error: "Employee not found" };
    await db.hqEmployee.update({ where: { id }, data });
  } else {
    employeeId = (await db.hqEmployee.create({ data: { ...data, number: await nextEmployeeNumber() } })).id;
  }
  await hqAudit(h, id ? "employee.update" : "employee.create", { employeeId: employeeId! });
  revalidatePath("/platform/people");
  redirect(`/platform/people/${employeeId}`);
}

export async function deleteEmployee(f: FormData) {
  const h = await requireHq("hr.edit");
  const id = str(f, "id", 40);
  const path = `/platform/people/${id}`;
  const [slips, claims] = await Promise.all([db.hqPayslip.count({ where: { employeeId: id } }), db.hqExpenseClaim.count({ where: { employeeId: id } })]);
  if (slips || claims) back(path, "They have payslips or expense claims, so the record has to stay. Give them a last day instead.");
  await db.hqEmployee.delete({ where: { id } });
  await hqAudit(h, "employee.delete", { employeeId: id });
  redirect("/platform/people");
}

// ---------------- Leave ----------------

const LEAVE_TYPES: HqLeaveType[] = ["ANNUAL", "SICK", "UNPAID", "COMPASSIONATE", "PARENTAL", "HAJJ", "OTHER"];

/** Whose record this is for: HR can choose anyone; everyone else only themselves. */
async function whose(h: HqSession, typed: string | null, manage: boolean) {
  if (typed && manage) return db.hqEmployee.findUnique({ where: { id: typed } });
  return myEmployee(h.userId);
}

export async function requestLeave(_: FormState, f: FormData): Promise<FormState> {
  const h = await requireHq("self.service");
  const e = await whose(h, opt(f, "employeeId", 40), h.can("hr.edit"));
  if (!e) return { error: h.can("hr.edit") ? "Choose who it's for" : "Your sign-in isn't linked to a staff record yet. Ask the owner to link it." };
  const type = str(f, "type", 20) as HqLeaveType;
  if (!LEAVE_TYPES.includes(type)) return { error: "Choose the kind of leave" };
  const from = str(f, "from"), to = str(f, "to") || from;
  const fromDate = ymd(from), toDate = ymd(to);
  if (!fromDate || !toDate) return { error: "Enter the first and last day" };
  if (toDate < fromDate) return { error: "The last day can't be before the first" };
  const days = leaveDays(from, to);
  if (!days) return { error: "Those days are all weekend" };
  const clash = await db.hqLeave.findFirst({ where: { employeeId: e.id, status: { in: ["REQUESTED", "APPROVED"] }, fromDate: { lte: toDate }, toDate: { gte: fromDate } } });
  if (clash) return { error: "That overlaps leave already asked for" };
  // HR booking it for someone is approved straight away; anyone asking for themselves waits for HR.
  const direct = (h.can("hr.edit") && e.userId !== h.userId) || isOwner(h);
  const l = await db.hqLeave.create({
    data: { employeeId: e.id, type, fromDate, toDate, days, reason: opt(f, "reason", 1000), requestedById: h.userId, ...(direct ? { status: "APPROVED", decidedById: h.userId, decidedAt: new Date() } : {}) },
  });
  await hqAudit(h, "leave.request", { leaveId: l.id, employeeId: e.id, days });
  revalidatePath("/platform/people/leave");
  revalidatePath("/platform/approvals");
  revalidatePath(`/platform/people/${e.id}`);
  return { ok: direct ? `Booked: ${days} working day${days === 1 ? "" : "s"}` : `Asked for ${days} working day${days === 1 ? "" : "s"}. HR will approve it.` };
}

export async function leaveAction(f: FormData) {
  const h = await requireHq("self.service");
  const id = str(f, "id", 40);
  const op = str(f, "op", 20);
  const l = await db.hqLeave.findUnique({ where: { id }, include: { employee: { select: { userId: true } } } });
  if (!l) return;
  const mine = l.employee.userId === h.userId;
  if ((op === "approve" || op === "reject") && l.status === "REQUESTED" && h.can("hr.edit") && (!mine || isOwner(h))) {
    await db.hqLeave.update({ where: { id }, data: { status: op === "approve" ? "APPROVED" : "REJECTED", decidedById: h.userId, decidedAt: new Date(), decisionNote: opt(f, "note", 1000) } });
  } else if (op === "cancel" && (l.status === "REQUESTED" || l.status === "APPROVED") && (mine || h.can("hr.edit"))) {
    if (l.type === "UNPAID" && l.status === "APPROVED") {
      const run = await db.hqPayRun.findFirst({ where: { kind: "SAUDI", status: { not: "DRAFT" }, payslips: { some: { employeeId: l.employeeId, unpaidDays: { gt: 0 } } }, period: { gte: londonDate(l.fromDate).slice(0, 7), lte: londonDate(l.toDate).slice(0, 7) } } });
      if (run) back("/platform/people/leave", `The ${run.period} payroll already took this unpaid leave off. Reopen that pay run first.`);
    }
    await db.hqLeave.update({ where: { id }, data: { status: "CANCELLED" } });
  } else return;
  await hqAudit(h, `leave.${op}`, { leaveId: id });
  revalidatePath("/platform/people/leave");
  revalidatePath("/platform/approvals");
  revalidatePath(`/platform/people/${l.employeeId}`);
}

// ---------------- Expense claims ----------------

const MAX_LINES = 10;

export async function saveClaim(_: FormState, f: FormData): Promise<FormState> {
  const h = await requireHq("self.service");
  const manage = h.can("hr.edit") || h.can("payroll.edit");
  const id = opt(f, "id", 40);
  const existing = id ? await db.hqExpenseClaim.findUnique({ where: { id }, include: { employee: { select: { userId: true } } } }) : null;
  if (id && !existing) return { error: "Claim not found" };
  if (existing && existing.status !== "DRAFT" && existing.status !== "REJECTED") return { error: "Only a draft or rejected claim can be changed" };
  if (existing && existing.employee.userId !== h.userId && !manage) return { error: "This isn't your claim" };
  const e = existing ? await db.hqEmployee.findUnique({ where: { id: existing.employeeId } }) : await whose(h, opt(f, "employeeId", 40), manage);
  if (!e) return { error: manage ? "Choose who it's for" : "Your sign-in isn't linked to a staff record yet. Ask the owner to link it." };
  const title = str(f, "title", 200);
  if (!title) return { error: "Give the claim a title, e.g. \"Riyadh site visit, November\"" };
  const vatOn = await chargesVatOn(new Date());
  const accounts = new Set((await db.hqAccount.findMany({ where: { type: { in: ["EXPENSE", "ASSET"] }, isBank: false, archived: false }, select: { id: true } })).map((a) => a.id));
  const lines: { position: number; date: Date; description: string; accountId: string; netMinor: number; taxPct: number; taxMinor: number; receiptRef: string | null }[] = [];
  for (let i = 0; i < MAX_LINES; i++) {
    const description = str(f, `l${i}_description`, 300);
    const amount = str(f, `l${i}_amount`, 30);
    if (!description && !amount) continue;
    const label = description || `Line ${i + 1}`;
    const date = ymd(str(f, `l${i}_date`));
    if (!date) return { error: `${label}: enter the date` };
    if (!description) return { error: `Line ${i + 1}: say what it was` };
    const gross = parseMoney(amount, baseCurrency());
    if (gross == null || gross <= 0) return { error: `${label}: enter the amount paid` };
    const accountId = str(f, `l${i}_account`, 40);
    if (!accounts.has(accountId)) return { error: `${label}: choose what it was for` };
    const taxPct = vatOn ? Number(str(f, `l${i}_vat`, 6) || 0) : 0;
    if (![0, 5, 15, 20].includes(taxPct)) return { error: `${label}: choose the VAT rate on the receipt` };
    // Receipts show what was paid, VAT included: split the VAT out of it.
    const taxMinor = Math.round((gross * taxPct) / (100 + taxPct));
    lines.push({ position: lines.length, date, description, accountId, netMinor: gross - taxMinor, taxPct, taxMinor, receiptRef: opt(f, `l${i}_receipt`, 120) });
  }
  if (!lines.length) return { error: "Add at least one expense" };
  const net = lines.reduce((n, l) => n + l.netMinor, 0), tax = lines.reduce((n, l) => n + l.taxMinor, 0);
  const data = { title, netMinor: net, taxMinor: tax, totalMinor: net + tax };
  let claimId = id;
  if (id) {
    await db.$transaction([db.hqExpenseLine.deleteMany({ where: { claimId: id } }), db.hqExpenseClaim.update({ where: { id }, data: { ...data, status: "DRAFT", lines: { create: lines } } })]);
  } else {
    claimId = (await db.hqExpenseClaim.create({ data: { ...data, number: await nextClaimNumber(), employeeId: e.id, createdById: h.userId, lines: { create: lines } } })).id;
  }
  await hqAudit(h, id ? "claim.update" : "claim.create", { claimId: claimId!, total: net + tax });
  revalidatePath("/platform/people/expenses");
  revalidatePath("/platform/approvals");
  redirect(`/platform/people/expenses/${claimId}`);
}

export async function claimAction(f: FormData) {
  const h = await requireHq("self.service");
  const id = str(f, "id", 40);
  const op = str(f, "op", 20);
  const path = `/platform/people/expenses/${id}`;
  const c = await db.hqExpenseClaim.findUnique({ where: { id }, include: { employee: { select: { userId: true } } } });
  if (!c) return;
  const mine = c.employee.userId === h.userId;
  const approver = h.can("hr.edit") || h.can("payroll.edit");
  if (op === "submit" && (c.status === "DRAFT" || c.status === "REJECTED") && (mine || approver)) {
    await db.hqExpenseClaim.update({ where: { id }, data: { status: "SUBMITTED", submittedAt: new Date(), decidedAt: null, decidedById: null, decisionNote: null } });
  } else if (op === "approve" && c.status === "SUBMITTED" && approver) {
    if (mine && !isOwner(h)) back(path, "Someone else has to approve your own claim");
    const { limit } = await purchasingRules();
    if (needsApproval(c.totalMinor, limit) && !isOwner(h)) back(path, "This claim is over the approval limit, so the owner approves it");
    await guarded(path, () => db.$transaction(async (tx) => {
      await ensureHqChart(tx);
      await postClaim(id, h.userId, today(), tx);
      await tx.hqExpenseClaim.update({ where: { id }, data: { status: "APPROVED", decidedById: h.userId, decidedAt: new Date(), postedAt: today() } });
    }));
  } else if (op === "reject" && c.status === "SUBMITTED" && approver) {
    const note = opt(f, "note", 1000);
    if (!note) back(path, "Say why it's rejected, so they can change it");
    await db.hqExpenseClaim.update({ where: { id }, data: { status: "REJECTED", decidedById: h.userId, decidedAt: new Date(), decisionNote: note } });
  } else if (op === "unapprove" && c.status === "APPROVED" && approver) {
    await guarded(path, () => db.$transaction(async (tx) => {
      await unpostHq(tx, "CLAIM", id);
      await tx.hqExpenseClaim.update({ where: { id }, data: { status: "SUBMITTED", decidedById: null, decidedAt: null, postedAt: null } });
    }));
  } else if (op === "pay" && c.status === "APPROVED" && h.can("payroll.edit")) {
    const bank = await db.hqAccount.findFirst({ where: { id: str(f, "bankId", 40), isBank: true } });
    if (!bank) back(path, "Choose the account it was paid from");
    const date = ymd(str(f, "date")) ?? today();
    await guarded(path, () => db.$transaction(async (tx) => payClaim(id, bank!.id, date, h.userId, tx)));
  } else if (op === "unpay" && c.status === "PAID" && h.can("payroll.edit")) {
    await guarded(path, () => db.$transaction(async (tx) => {
      await unpostHq(tx, "CLAIM_PAID", id);
      await tx.hqExpenseClaim.update({ where: { id }, data: { status: "APPROVED", paidAt: null, paidFromId: null } });
    }));
  } else if (op === "delete" && (c.status === "DRAFT" || c.status === "REJECTED") && (mine || approver)) {
    await db.hqExpenseClaim.delete({ where: { id } });
    await hqAudit(h, "claim.delete", { claimId: id, number: c.number });
    redirect("/platform/people/expenses");
  } else return;
  await hqAudit(h, `claim.${op}`, { claimId: id });
  revalidatePath(path);
  revalidatePath("/platform/people/expenses");
  revalidatePath("/platform/approvals");
}

// ---------------- Payroll ----------------

export async function createPayRun(_: FormState, f: FormData): Promise<FormState> {
  const h = await requireHq("payroll.edit");
  if (!isSaudiHq()) return { error: "Matrix HQ's payroll is run by the payroll provider: import its journal instead" };
  const period = str(f, "period", 7);
  if (!isPeriod(period)) return { error: "Choose the month" };
  const payDate = ymd(str(f, "payDate"));
  if (!payDate) return { error: "Enter the pay date" };
  if (await db.hqPayRun.findUnique({ where: { kind_period: { kind: "SAUDI", period } } })) return { error: `There's already a pay run for ${period}` };
  const run = await db.hqPayRun.create({ data: { kind: "SAUDI", period, payDate, createdById: h.userId } });
  await db.$transaction(async (tx) => buildSaudiRun(run.id, tx), { timeout: 60_000 });
  await hqAudit(h, "payrun.create", { runId: run.id, period });
  revalidatePath("/platform/people/payroll");
  revalidatePath("/platform/approvals");
  redirect(`/platform/people/payroll/${run.id}`);
}

export async function importUkPayroll(_: FormState, f: FormData): Promise<FormState> {
  const h = await requireHq("payroll.edit");
  const period = str(f, "period", 7);
  if (!isPeriod(period)) return { error: "Choose the month" };
  const payDate = ymd(str(f, "payDate"));
  if (!payDate) return { error: "Enter the pay date" };
  const file = f.get("file");
  let csv = str(f, "csv", 500_000);
  let sourceName: string | null = null;
  if (file instanceof File && file.size > 0) {
    if (file.size > 2_000_000) return { error: "That file is too big for a payroll summary" };
    csv = await file.text();
    sourceName = file.name.slice(0, 200);
  }
  if (!csv) return { error: "Choose the payroll provider's CSV, or paste it in" };
  const parsed = parseUkPayroll(csv);
  if ("error" in parsed) return { error: parsed.error };
  if (await db.hqPayRun.findUnique({ where: { kind_period: { kind: "IMPORT", period } } })) return { error: `There's already a payroll for ${period}. Delete it first to import again.` };
  const staff = await db.hqEmployee.findMany({ select: { id: true, name: true, niNumber: true } });
  const match = (r: { name: string; niNumber?: string }) =>
    staff.find((s) => r.niNumber && s.niNumber && s.niNumber === r.niNumber.replace(/\s/g, "").toUpperCase())
    ?? staff.find((s) => s.name.toLowerCase().replace(/\s+/g, " ") === r.name.toLowerCase().replace(/\s+/g, " "));
  const run = await db.hqPayRun.create({
    data: {
      kind: "IMPORT", period, payDate, sourceName, createdById: h.userId,
      grossMinor: parsed.rows.reduce((n, r) => n + r.grossMinor, 0), netMinor: parsed.rows.reduce((n, r) => n + r.netMinor, 0),
      employerCostMinor: parsed.rows.reduce((n, r) => n + r.erNiMinor + r.erPensionMinor, 0),
      payslips: {
        create: parsed.rows.map((r) => ({
          employeeId: match(r)?.id ?? null, name: r.name, grossMinor: r.grossMinor, netMinor: r.netMinor, taxMinor: r.taxMinor, eeNiMinor: r.eeNiMinor,
          erNiMinor: r.erNiMinor, eePensionMinor: r.eePensionMinor, erPensionMinor: r.erPensionMinor, studentLoanMinor: r.studentLoanMinor, otherDeductMinor: r.otherDeductMinor,
        })),
      },
    },
  });
  await hqAudit(h, "payrun.import", { runId: run.id, period, rows: parsed.rows.length });
  revalidatePath("/platform/people/payroll");
  revalidatePath("/platform/approvals");
  redirect(`/platform/people/payroll/${run.id}`);
}

export async function saveSlip(_: FormState, f: FormData): Promise<FormState> {
  const h = await requireHq("payroll.edit");
  const id = str(f, "id", 40);
  const additions = money(f, "additions"), deduct = money(f, "deduct");
  if (additions == null || additions < 0 || deduct == null || deduct < 0) return { error: "Check the amounts" };
  const unpaid = Number(str(f, "unpaidDays", 3) || 0);
  if (!Number.isInteger(unpaid) || unpaid < 0 || unpaid > 30) return { error: "Unpaid days is a whole number up to 30" };
  try {
    await updateSlip(id, { additionsMinor: additions, additionsNote: opt(f, "additionsNote", 200), otherDeductMinor: deduct, deductNote: opt(f, "deductNote", 200), unpaidDays: unpaid });
  } catch (e) {
    if (e instanceof HrError) return { error: e.message };
    throw e;
  }
  const slip = await db.hqPayslip.findUnique({ where: { id }, select: { runId: true } });
  await hqAudit(h, "payslip.update", { slipId: id });
  revalidatePath(`/platform/people/payroll/${slip?.runId}`);
  return { ok: "Saved" };
}

export async function payRunAction(f: FormData) {
  const h = await requireHq("payroll.edit");
  const id = str(f, "id", 40);
  const op = str(f, "op", 20);
  const path = `/platform/people/payroll/${id}`;
  const run = await db.hqPayRun.findUnique({ where: { id } });
  if (!run) return;
  if (op === "rebuild" && run.status === "DRAFT" && run.kind === "SAUDI") {
    await guarded(path, () => db.$transaction(async (tx) => buildSaudiRun(id, tx), { timeout: 60_000 }));
  } else if (op === "post" && run.status === "DRAFT") {
    await guarded(path, () => db.$transaction(async (tx) => { await ensureHqChart(tx); await postPayRun(id, h.userId, tx); }, { timeout: 60_000 }));
  } else if (op === "reopen" && run.status === "POSTED") {
    await guarded(path, () => db.$transaction(async (tx) => reopenPayRun(id, tx)));
  } else if (op === "pay" && run.status === "POSTED") {
    const bank = await db.hqAccount.findFirst({ where: { id: str(f, "bankId", 40), isBank: true } });
    if (!bank) back(path, "Choose the account the salaries were paid from");
    const date = ymd(str(f, "date")) ?? run.payDate;
    await guarded(path, () => db.$transaction(async (tx) => payPayRun(id, bank!.id, date, h.userId, tx)));
  } else if (op === "unpay" && run.status === "PAID") {
    await guarded(path, () => db.$transaction(async (tx) => unpayPayRun(id, tx)));
  } else if (op === "delete" && run.status === "DRAFT") {
    await db.hqPayRun.delete({ where: { id } });
    await hqAudit(h, "payrun.delete", { runId: id, period: run.period });
    redirect("/platform/people/payroll");
  } else return;
  await hqAudit(h, `payrun.${op}`, { runId: id });
  revalidatePath(path);
  revalidatePath("/platform/people/payroll");
  revalidatePath("/platform/approvals");
}
