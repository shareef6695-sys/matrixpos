"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/server/db";
import { requireAdmin } from "@/lib/server/auth";
import { nextCounter } from "@/lib/server/till";
import { ensureBarcodes } from "@/lib/server/labels";
import type { FormState } from "./auth";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

/** Moves several products from one store to another in one go, under one transfer number (TR-000001). */
export async function transferStock(_: FormState, f: FormData): Promise<FormState> {
  const s = await requireAdmin();
  const [from, to] = await Promise.all([
    db.store.findFirst({ where: { id: str(f, "fromStoreId"), organizationId: s.orgId } }),
    db.store.findFirst({ where: { id: str(f, "toStoreId"), organizationId: s.orgId } }),
  ]);
  if (!from || !to) return { error: "Choose the store sending the stock and the store receiving it" };
  if (from.id === to.id) return { error: "Choose two different stores" };

  const wanted = new Map<string, number>();
  const ids = f.getAll("productId").map(String);
  const qtys = f.getAll("quantity").map(String);
  ids.forEach((id, i) => {
    const q = parseFloat(qtys[i] ?? "");
    if (id && Number.isFinite(q) && q > 0 && q <= 1_000_000) wanted.set(id, (wanted.get(id) ?? 0) + q);
  });
  if (!wanted.size) return { error: "Add at least one product with a quantity" };
  const products = await db.product.findMany({ where: { id: { in: [...wanted.keys()] }, organizationId: s.orgId } });
  if (!products.length) return { error: "Add at least one product with a quantity" };
  const note = str(f, "note") || null;

  const ref = await db.$transaction(async (tx) => {
    const n = await nextCounter(tx, `transfer:${s.orgId}`);
    const ref = `TR-${String(n).padStart(6, "0")}`;
    for (const p of products) {
      const raw = wanted.get(p.id)!;
      const units = p.unit === "PER_KG" ? Math.round(raw * 1000) : Math.round(raw);
      if (units <= 0) continue;
      await tx.stockLevel.upsert({ where: { storeId_productId: { storeId: from.id, productId: p.id } }, create: { storeId: from.id, productId: p.id, quantity: -units }, update: { quantity: { increment: -units } } });
      await tx.stockMovement.create({ data: { storeId: from.id, productId: p.id, type: "TRANSFER_OUT", quantity: -units, note, userId: s.userId, reference: `${ref} to ${to.name}` } });
      await tx.stockLevel.upsert({ where: { storeId_productId: { storeId: to.id, productId: p.id } }, create: { storeId: to.id, productId: p.id, quantity: units }, update: { quantity: { increment: units } } });
      await tx.stockMovement.create({ data: { storeId: to.id, productId: p.id, type: "TRANSFER_IN", quantity: units, note, userId: s.userId, reference: `${ref} from ${from.name}` } });
    }
    return ref;
  });
  await ensureBarcodes(s.orgId, products.map((p) => p.id));
  revalidatePath("/admin/stock");
  redirect(`/admin/labels?transfer=${ref}`);
}

/** Creates in-store barcodes for the products on a label sheet that have none, then reopens the sheet. */
export async function createMissingBarcodes(f: FormData) {
  const s = await requireAdmin();
  await ensureBarcodes(s.orgId, f.getAll("productId").map(String));
  const back = str(f, "back");
  redirect(back.startsWith("/admin/labels") ? back : "/admin/labels");
}
