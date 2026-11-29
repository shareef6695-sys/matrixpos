import { db } from "@/lib/server/db";
import { inStoreBarcode } from "@/lib/pos/barcode-svg";

/**
 * Gives every listed product without a barcode its own in-store EAN-13 (starting 29).
 * Weighed (per kg) items are skipped: they are sold from scale labels or by PLU.
 * Returns how many barcodes were created.
 */
export async function ensureBarcodes(orgId: string, productIds: string[]): Promise<number> {
  if (!productIds.length) return 0;
  const missing = await db.product.findMany({
    where: { id: { in: [...new Set(productIds)] }, organizationId: orgId, unit: "EACH", barcodes: { none: {} } },
    select: { id: true },
  });
  let made = 0;
  for (const p of missing) {
    for (let attempt = 0; attempt < 20; attempt++) {
      const c = await db.counter.upsert({ where: { key: `barcode:${orgId}` }, create: { key: `barcode:${orgId}`, value: 1 }, update: { value: { increment: 1 } } });
      const code = inStoreBarcode(c.value);
      const taken = await db.barcode.findUnique({ where: { organizationId_code: { organizationId: orgId, code } } });
      if (taken) continue;
      await db.barcode.create({ data: { organizationId: orgId, productId: p.id, code } });
      made++;
      break;
    }
  }
  return made;
}
