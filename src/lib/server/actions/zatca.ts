"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/server/db";
import { requireAdmin } from "@/lib/server/auth";
import { audit } from "@/lib/server/till";
import { onboardTill, resendCorrected, sendInvoice, type OnboardResult } from "@/lib/server/zatca";

/** Registers a till with ZATCA using an OTP from the Fatoora portal. Owners only. */
export async function registerTill(_: OnboardResult | null, f: FormData): Promise<OnboardResult> {
  const s = await requireAdmin("OWNER");
  const p = z.object({ registerId: z.string().min(1), env: z.enum(["SANDBOX", "SIMULATION", "PRODUCTION"]), otp: z.string().trim() }).safeParse({
    registerId: f.get("registerId"), env: f.get("env"), otp: f.get("otp"),
  });
  if (!p.success) return { ok: false, message: "Check the form and try again." };
  const r = await onboardTill(s.orgId, p.data.registerId, p.data.env, p.data.otp);
  await audit(s.orgId, s.userId, r.ok ? "zatca.registered" : "zatca.register_failed", { registerId: p.data.registerId, env: p.data.env, message: r.message });
  revalidatePath("/admin/stores");
  revalidatePath(`/admin/stores/zatca/${p.data.registerId}`);
  return r;
}

/** Sends a sale's e-invoice to ZATCA now, instead of waiting for the next retry. */
export async function resendZatca(f: FormData) {
  const s = await requireAdmin("MANAGER");
  const saleId = String(f.get("saleId") ?? "");
  const inv = await db.zatcaInvoice.findFirst({ where: { saleId, organizationId: s.orgId }, select: { status: true } });
  if (!inv) return;
  await sendInvoice(saleId);
  revalidatePath(`/admin/sales/${saleId}`);
}

/** Builds a rejected e-invoice again with today's business details and VAT reasons, and sends it as a new document. */
export async function correctZatca(f: FormData) {
  const s = await requireAdmin("MANAGER");
  const saleId = String(f.get("saleId") ?? "");
  const status = await resendCorrected(s.orgId, saleId);
  if (status !== "NONE") await audit(s.orgId, s.userId, "zatca.corrected", { saleId, status });
  revalidatePath(`/admin/sales/${saleId}`);
  revalidatePath("/admin/sales/zatca");
}
