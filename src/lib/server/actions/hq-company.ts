"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/server/db";
import { requireHq, hqAudit } from "@/lib/server/hq";
import type { FormState } from "./auth";
import { PDFDocument } from "pdf-lib";
import { parseLogo } from "@/lib/hq/logo";
import { bookMissingGatewayFees } from "@/lib/server/hq-online-pay";

const str = (f: FormData, k: string, max = 200) => String(f.get(k) ?? "").trim().slice(0, max);
function revalidateDocs() {
  revalidatePath("/platform", "layout");
  revalidatePath("/q", "layout");
  revalidatePath("/i", "layout");
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Saves the company details printed on quotes, invoices and credit notes. A blank field uses the environment setting. */
export async function saveCompanyDetails(_: FormState, f: FormData): Promise<FormState> {
  const h = await requireHq("accounts.edit");
  const email = str(f, "companyEmail");
  if (email && !EMAIL.test(email)) return { error: "Enter a valid contact email, like info@yourcompany.co.uk" };
  const website = str(f, "companyWebsite");
  if (website && /[\s<>"]/.test(website)) return { error: "Enter the website without spaces, like www.yourcompany.co.uk" };
  const data = {
    companyName: str(f, "companyName", 120) || null,
    companyAddress: str(f, "companyAddress", 500) || null,
    companyEmail: email || null,
    companyPhone: str(f, "companyPhone", 40) || null,
    companyWebsite: website || null,
    companyNumber: str(f, "companyNumber", 20) || null,
    bankDetails: str(f, "bankDetails", 500) || null,
  };
  await db.hqSettings.upsert({ where: { id: "hq" }, create: { id: "hq", ...data }, update: data });
  await hqAudit(h, "company.details", { fields: Object.entries(data).filter(([, v]) => v).map(([k]) => k).join(",") });
  revalidateDocs();
  return { ok: "Saved. New quotes, invoices and emails use these details." };
}

/** Books the card fee on online payments that don't have one yet (payments taken before fees were booked by themselves). */
export async function bookCardFees(_: FormState, _f: FormData): Promise<FormState> {
  const h = await requireHq("accounts.edit");
  const { booked, left } = await bookMissingGatewayFees();
  await hqAudit(h, "company.online-payments.fees", { booked, left });
  revalidatePath("/platform/accounts", "layout");
  if (!booked && !left) return { ok: "Every online payment already has its card fee in the books." };
  const msg = booked ? `Booked the card fee on ${booked} payment${booked === 1 ? "" : "s"}.` : "No fees were booked.";
  return left ? { error: `${msg} ${left} could not be booked yet: the gateway hasn't settled them, there's no exchange rate for their currency, or their month is locked.` } : { ok: msg };
}

/** Online payments: whether invoices carry a payment link, and whether clients may pay part of an invoice with it. */
export async function saveOnlinePayments(_: FormState, f: FormData): Promise<FormState> {
  const h = await requireHq("accounts.edit");
  const data = { payOnline: f.get("payOnline") === "on", payOnlinePart: f.get("payOnlinePart") === "on" };
  await db.hqSettings.upsert({ where: { id: "hq" }, create: { id: "hq", ...data }, update: data });
  await hqAudit(h, "company.online-payments", data);
  revalidateDocs();
  revalidatePath("/portal", "layout");
  return { ok: data.payOnline ? "Saved. Unpaid invoices now carry a payment link." : "Saved. Invoices no longer carry a payment link." };
}

/** Saves the company logo: a PNG or JPEG the browser has already scaled down (see LogoUpload). */
export async function saveCompanyLogo(_: FormState, f: FormData): Promise<FormState> {
  const h = await requireHq("accounts.edit");
  const r = parseLogo(String(f.get("logo") ?? ""));
  if ("error" in r) return { error: r.error };
  try {
    // The PDFs draw it, so make sure pdf-lib can read it before keeping it.
    const pdf = await PDFDocument.create();
    await (r.type === "image/png" ? pdf.embedPng(r.bytes) : pdf.embedJpg(r.bytes));
  } catch {
    return { error: "That image couldn't be read. Try saving it again as a PNG." };
  }
  const data = { logo: Buffer.from(r.bytes), logoType: r.type, logoUpdatedAt: new Date() };
  await db.hqSettings.upsert({ where: { id: "hq" }, create: { id: "hq", ...data }, update: data });
  await hqAudit(h, "company.logo", { bytes: r.bytes.length });
  revalidateDocs();
  return { ok: "Logo saved. It now shows on your documents, their PDFs and the HQ menu." };
}

export async function removeCompanyLogo(): Promise<FormState> {
  const h = await requireHq("accounts.edit");
  await db.hqSettings.updateMany({ where: { id: "hq" }, data: { logo: null, logoType: null, logoUpdatedAt: null } });
  await hqAudit(h, "company.logo", { removed: true });
  revalidateDocs();
  return { ok: "Logo removed." };
}
