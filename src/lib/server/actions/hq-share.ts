"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/server/db";
import { requireHq, hqAudit } from "@/lib/server/hq";
import { str } from "@/lib/server/hq-doc-form";
import { emailCreditNote } from "@/lib/server/hq-docs";
import { emailSheet, type SheetKind } from "@/lib/server/hq-sheets";

const KINDS = {
  credit: { perm: "invoices.edit", path: (id: string) => `/platform/credit-notes/${id}` },
  order: { perm: "orders.edit", path: (id: string) => `/platform/orders/${id}` },
  delivery: { perm: "orders.edit", path: (id: string) => `/platform/deliveries/${id}` },
  po: { perm: "purchasing.edit", path: (id: string) => `/platform/purchasing/orders/${id}` },
  payslip: { perm: "payroll.edit", path: () => "" },
} as const;

/** Emails a credit note, sales order, delivery note, purchase order or payslip as a PDF, then goes back to it. */
export async function emailDocument(f: FormData) {
  const kind = str(f, "kind", 20) as keyof typeof KINDS;
  const k = KINDS[kind];
  if (!k) return;
  const h = await requireHq(k.perm);
  const id = str(f, "id", 40);
  const back = kind === "payslip" ? str(f, "back", 200) : k.path(id);
  if (!back.startsWith("/platform/")) return;
  const msg = kind === "credit" ? await emailCreditNote(id) : await emailSheet(kind as SheetKind, id);
  if (!msg) {
    // An approved purchase order that's been emailed has gone to the supplier.
    if (kind === "po") await db.hqPurchaseOrder.updateMany({ where: { id, status: "APPROVED" }, data: { status: "SENT", sentAt: new Date() } });
    await hqAudit(h, `${kind}.email`, { id });
  }
  revalidatePath(back);
  redirect(`${back}?${msg ? `error=${encodeURIComponent(msg)}` : "sent=1"}`);
}
