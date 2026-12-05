"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/server/db";
import { requireHq, hqAudit } from "@/lib/server/hq";
import { parseMoney } from "@/lib/hq/money";
import { baseCurrency } from "@/lib/hq/base";
import type { FormState } from "./auth";

const str = (f: FormData, k: string, max = 500) => String(f.get(k) ?? "").trim().slice(0, max);

/** A client's credit limit (blank for none) and whether they're on stop. */
export async function saveCredit(_: FormState, f: FormData): Promise<FormState> {
  const h = await requireHq("credit.manage");
  const id = str(f, "clientId", 40);
  const c = await db.hqClient.findUnique({ where: { id } });
  if (!c) return { error: "Client not found" };
  const text = str(f, "limit", 30).replace(/,/g, "");
  let limit: number | null = null;
  if (text) {
    limit = parseMoney(text, baseCurrency());
    if (limit === null || limit < 0 || limit > 1e13) return { error: `Type the limit in ${baseCurrency()}, e.g. 50000, or leave it blank for no limit` };
  }
  const onStop = f.get("onStop") === "on";
  await db.hqClient.update({ where: { id }, data: { creditLimitMinor: limit, onStop } });
  await hqAudit(h, "client.credit", { clientId: id, limit, onStop });
  revalidatePath(`/platform/clients/${id}`);
  return { ok: "Saved" };
}

/** A manager lets one draft order or invoice through over the credit limit, saying why. */
export async function approveCredit(f: FormData) {
  const h = await requireHq("credit.manage");
  const kind = str(f, "kind", 10), id = str(f, "id", 40);
  const path = kind === "order" ? `/platform/orders/${id}` : `/platform/invoices/${id}`;
  const note = str(f, "note", 300);
  if (!note) redirect(`${path}?error=${encodeURIComponent("Say why it's fine to go over the limit, e.g. paying on delivery")}`);
  const data = { creditOkById: h.userId, creditOkAt: new Date(), creditOkNote: note };
  if (kind === "order") await db.hqSalesOrder.updateMany({ where: { id, status: "DRAFT" }, data });
  else if (kind === "invoice") await db.hqInvoice.updateMany({ where: { id, status: "DRAFT" }, data });
  else return;
  await hqAudit(h, `${kind}.creditApproved`, { [`${kind}Id`]: id, note });
  revalidatePath(path);
}
