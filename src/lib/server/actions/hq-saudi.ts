"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/server/db";
import { requireHq, hqAudit } from "@/lib/server/hq";
import { HqLockedError, lockDate, postHq } from "@/lib/server/hq-books";
import { creditBroughtForward, saudiReturnFor } from "@/lib/server/hq-saudi";
import { vatReturnJournal } from "@/lib/hq/books";
import { isSaudiHq } from "@/lib/hq/base";
import { parseMoney } from "@/lib/hq/money";
import { londonDate, londonDayStart } from "@/lib/dates";
import type { FormState } from "./auth";
import { onboardHq, submitHqDoc } from "@/lib/server/hq-zatca";
import type { ZatcaEnv } from "@/lib/zatca/csr";

const str = (f: FormData, k: string, max = 200) => String(f.get(k) ?? "").trim().slice(0, max);
const ymdOk = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
const VAT = "/platform/accounts/vat";
const back = (path: string, msg?: string): never => redirect(msg ? `${path}${path.includes("?") ? "&" : "?"}error=${encodeURIComponent(msg)}` : path);

function saudiOnly() {
  if (!isSaudiHq()) back(VAT, "This is for Saudi VAT returns");
}

/** Signed SAR amount from a form field ("-1,250.50" or blank for nil). */
const sar = (f: FormData, k: string) => {
  const v = str(f, k, 30);
  if (!v) return 0;
  return parseMoney(v, "SAR");
};

export async function saveSaudiVatSettings(_: FormState, f: FormData): Promise<FormState> {
  const h = await requireHq("accounts.edit");
  saudiOnly();
  const from = str(f, "vatRegisteredFrom");
  if (from && !ymdOk(from)) return { error: "Choose the date your VAT registration starts" };
  const months = Number(str(f, "vatPeriodMonths"));
  if (from && ![1, 3].includes(months)) return { error: "Choose monthly or quarterly returns" };
  const data = { vatRegisteredFrom: from ? londonDayStart(from) : null, vatPeriodMonths: from ? months : null };
  await db.hqSettings.upsert({ where: { id: "hq" }, create: { id: "hq", ...data }, update: data });
  await hqAudit(h, "vat.settings", { from: from || null, months: data.vatPeriodMonths });
  revalidatePath(VAT);
  return { ok: "Saved" };
}

/** The return's figures as stored: box 1 output VAT (with the reverse charge), box 4 input VAT, box 5 net (box 16). */
function stored(x: Awaited<ReturnType<typeof saudiReturnFor>>["ret"]) {
  return {
    box1: x.totalSales.vat + x.reverseChargeDue, box2: 0, box3: x.totalSales.vat + x.reverseChargeDue, box4: x.totalPurchases.vat, box5: x.net,
    box6: x.totalSales.amount, box7: x.totalPurchases.amount, box8: 0, box9: 0, boxes: JSON.parse(JSON.stringify(x)),
  };
}

/** Works out (or again) a draft Saudi return for a period from the invoices, credit notes and bills. */
export async function prepareSaudiVatReturn(f: FormData) {
  const h = await requireHq("accounts.edit");
  saudiOnly();
  const start = str(f, "start"), end = str(f, "end"), due = str(f, "due");
  if (!ymdOk(start) || !ymdOk(end) || !ymdOk(due) || end < start) back(VAT, "That period isn't right");
  const key = { periodStart: londonDayStart(start), periodEnd: londonDayStart(end) };
  const existing = await db.hqVatReturn.findUnique({ where: { periodStart_periodEnd: key } });
  if (existing?.status === "FILED") redirect(`${VAT}/${existing.id}`);
  const prev = (existing?.boxes ?? null) as { corrections?: number; carriedForward?: number } | null;
  const typedCorr = f.has("corrections") ? sar(f, "corrections") : prev?.corrections ?? 0;
  const typedCf = f.has("carriedForward") ? sar(f, "carriedForward") : prev?.carriedForward ?? (await creditBroughtForward(start));
  if (typedCorr === null || typedCf === null) back(existing ? `${VAT}/${existing.id}` : VAT, "Type the amounts in riyals, e.g. 1250.50");
  if (Math.abs(typedCorr!) > 500_000) back(existing ? `${VAT}/${existing.id}` : VAT, "Corrections on a return are limited to SAR 5,000. Larger errors need a correction of the earlier return with ZATCA.");
  const { ret } = await saudiReturnFor(start, end, { corrections: typedCorr!, carriedForward: typedCf! });
  const data = { ...stored(ret), dueDate: londonDayStart(due) };
  const r = existing ? await db.hqVatReturn.update({ where: { id: existing.id }, data }) : await db.hqVatReturn.create({ data: { ...key, ...data } });
  await hqAudit(h, "vat.prepare", { start, end });
  redirect(`${VAT}/${r.id}`);
}

/**
 * Records a return as filed on ZATCA's portal (there is no filing API): moves the period's VAT into "VAT payable to
 * ZATCA" and locks the books to the end of the period. The figures are worked out again first; if anything moved
 * since they were checked, nothing is filed.
 */
export async function fileSaudiVatReturn(_: FormState, f: FormData): Promise<FormState> {
  const h = await requireHq("accounts.edit");
  if (!isSaudiHq()) return { error: "This is for Saudi VAT returns" };
  const r = await db.hqVatReturn.findUnique({ where: { id: str(f, "id", 40) } });
  if (!r) return { error: "That return wasn't found" };
  if (r.status === "FILED") return { error: "This return has already been filed" };
  const start = londonDate(r.periodStart), end = londonDate(r.periodEnd);
  if (end >= londonDate()) return { error: "The period hasn't ended yet" };
  if (f.get("confirm") !== "on") return { error: "Tick the box to confirm the return was submitted on ZATCA's portal with these figures" };
  const prev = (r.boxes ?? {}) as { corrections?: number; carriedForward?: number };
  const { ret, ledgerOutput, ledgerInput } = await saudiReturnFor(start, end, { corrections: prev.corrections, carriedForward: prev.carriedForward });
  const now = stored(ret);
  if (now.box1 !== r.box1 || now.box4 !== r.box4 || now.box6 !== r.box6 || now.box7 !== r.box7) {
    await db.hqVatReturn.update({ where: { id: r.id }, data: now });
    revalidatePath(`${VAT}/${r.id}`);
    return { error: "Something for this period has changed since the figures were worked out. They've been updated: check them again before filing." };
  }
  const lock = await lockDate();
  if (lock && lock >= r.periodEnd) return { error: "The books are locked past the end of this period, so its VAT can't be moved. Unlock under Books → Lock date first." };
  const reference = str(f, "reference", 60) || null;
  try {
    await db.$transaction(async (tx) => {
      // The VAT accounts are cleared by what they hold for the period, so they start the next one at nil.
      await postHq(tx, { date: r.periodEnd, source: "VAT_RETURN", sourceId: r.id, reference: reference ?? `VAT ${end}`, memo: `VAT return ${start} to ${end}`, userId: h.userId, lines: vatReturnJournal(ledgerOutput, ledgerInput) });
      await tx.hqVatReturn.update({ where: { id: r.id }, data: { status: "FILED", filedAt: new Date(), filedById: h.userId, reference } });
      const current = (await tx.hqSettings.findUnique({ where: { id: "hq" } }))?.lockDate;
      if (!current || current < r.periodEnd) await tx.hqSettings.upsert({ where: { id: "hq" }, create: { id: "hq", lockDate: r.periodEnd }, update: { lockDate: r.periodEnd } });
    });
  } catch (e) {
    if (e instanceof HqLockedError) return { error: e.message };
    throw e;
  }
  await hqAudit(h, "vat.file", { id: r.id, net: ret.net });
  revalidatePath(`${VAT}/${r.id}`);
  return { ok: "Recorded as filed" };
}

// ---------------- ZATCA e-invoicing for HQ documents ----------------

const ZATCA = "/platform/accounts/zatca";

/** Horizon's national address for e-invoices, and the switch. Only the owner can switch e-invoicing on or off. */
export async function saveHqZatcaSettings(_: FormState, f: FormData): Promise<FormState> {
  const h = await requireHq("accounts.edit");
  if (!isSaudiHq()) return { error: "ZATCA e-invoicing is for Horizon HQ" };
  const building = str(f, "zatcaBuilding", 10), postcode = str(f, "zatcaPostcode", 10);
  if (building && !/^\d{4}$/.test(building)) return { error: "The building number is 4 digits" };
  if (postcode && !/^\d{5}$/.test(postcode)) return { error: "The postal code is 5 digits" };
  const data: Record<string, unknown> = {
    zatcaStreet: str(f, "zatcaStreet", 120) || null, zatcaBuilding: building || null, zatcaDistrict: str(f, "zatcaDistrict", 120) || null,
    zatcaCity: str(f, "zatcaCity", 120) || null, zatcaPostcode: postcode || null,
  };
  if (h.role === "OWNER") {
    const on = f.get("zatcaEnabled") === "on";
    if (on && !(await db.hqZatcaDevice.findUnique({ where: { id: "hq" }, select: { id: true } }))) return { error: "Register with ZATCA below before switching e-invoicing on" };
    data.zatcaEnabled = on;
  }
  await db.hqSettings.upsert({ where: { id: "hq" }, create: { id: "hq", ...data }, update: data });
  await hqAudit(h, "zatca.settings", { enabled: (data.zatcaEnabled as boolean | undefined) ?? null });
  revalidatePath(ZATCA);
  return { ok: "Saved" };
}

export async function onboardHqZatca(_: FormState, f: FormData): Promise<FormState & { checks?: { name: string; status: string; errors: string[] }[] }> {
  const h = await requireHq("accounts.edit");
  if (h.role !== "OWNER") return { error: "Only the owner can register Horizon HQ with ZATCA" };
  const env = str(f, "env", 20) as ZatcaEnv;
  if (!["SANDBOX", "SIMULATION", "PRODUCTION"].includes(env)) return { error: "Choose where to register" };
  const r = await onboardHq(env, str(f, "otp", 10));
  await hqAudit(h, "zatca.onboard", { env, ok: r.ok });
  revalidatePath(ZATCA);
  return r.ok ? { ok: r.message, checks: r.checks } : { error: r.message, checks: r.checks };
}

/** Tries a document again (a simplified one waiting to be reported, or one ZATCA couldn't be reached for). */
export async function retryHqZatca(f: FormData) {
  const h = await requireHq("invoices.edit");
  const doc = await db.hqZatcaDoc.findUnique({ where: { id: str(f, "id", 40) } });
  if (doc && ["PENDING", "FAILED"].includes(doc.status)) await submitHqDoc(doc.id);
  await hqAudit(h, "zatca.retry", { id: doc?.id ?? null });
  const back = str(f, "back", 200);
  redirect(back.startsWith("/platform/") ? back : ZATCA);
}
