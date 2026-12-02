"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/server/db";
import { requireHq, hqAudit } from "@/lib/server/hq";
import type { FormState } from "./auth";

const str = (f: FormData, k: string, max = 200) => String(f.get(k) ?? "").trim().slice(0, max);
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
  revalidatePath("/platform", "layout");
  revalidatePath("/q", "layout");
  revalidatePath("/i", "layout");
  return { ok: "Saved. New quotes, invoices and emails use these details." };
}
