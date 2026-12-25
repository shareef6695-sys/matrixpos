import { db } from "@/lib/server/db";
import { getAdmin } from "@/lib/server/auth";
import { atLeast } from "@/lib/session";
import { localRange, localDate } from "@/lib/dates";
import { orgRegion } from "@/lib/server/region";
import { toDecimal } from "@/lib/region";
import { csv } from "@/lib/csv";
import { apiRoute } from "@/lib/server/errors";


export const GET = apiRoute("GET /api/admin/export", async (req: Request) => {
  const s = await getAdmin();
  if (!s || !atLeast(s.role, "MANAGER")) return new Response("Unauthorised", { status: 401 });
  const region = await orgRegion(s.orgId);
  // Amounts as plain decimals in the business's currency; VAT as the rate, which the product import reads back.
  const p = (n: number | null | undefined) => (n == null ? "" : toDecimal(n, region.currency));
  const VAT = (c: keyof typeof region.rates) => (c === "EXEMPT" ? "exempt" : String(region.rates[c] / 100));
  const url = new URL(req.url);
  const type = url.searchParams.get("type");
  let body = "", name = "export.csv";

  if (type === "products") {
    const products = await db.product.findMany({ where: { organizationId: s.orgId }, include: { barcodes: true, category: true, stockLevels: true }, orderBy: { name: "asc" } });
    body = csv([["name", "name_ar", "price", "barcode", "sku", "plu", "vat", "vat_reason", "unit", "category", "cost", "min_age", "stock", "reorder_level", "active"],
      ...products.map((x) => [x.name, x.nameAr, p(x.pricePence), x.barcodes[0]?.code, x.sku, x.plu, VAT(x.vatCode), x.vatReason, x.unit === "PER_KG" ? "kg" : "each", x.category?.name, p(x.costPence), x.minAge, x.stockLevels.reduce((a, l) => a + l.quantity, 0) / (x.unit === "PER_KG" ? 1000 : 1), x.reorderLevel, x.active])]);
    name = "products.csv";
  } else if (type === "sales") {
    const from = url.searchParams.get("from") ?? localDate(new Date(), region.timeZone);
    const to = url.searchParams.get("to") ?? from;
    const sales = await db.sale.findMany({ where: { organizationId: s.orgId, createdAt: localRange(from, to, region.timeZone) }, include: { store: true, user: true, payments: true }, orderBy: { createdAt: "asc" } });
    body = csv([["receipt", "date", "store", "cashier", "type", "status", "total", "vat", "discount", "payments"],
      ...sales.map((x) => [x.receiptNo, x.createdAt.toISOString(), x.store.name, x.user.name, x.kind, x.status, p(x.totalPence), p(x.vatPence), p(x.discountPence), x.payments.map((y) => `${y.method}:${p(y.amountPence)}`).join(" ")])]);
    name = `sales-${from}-to-${to}.csv`;
  } else return new Response("Unknown export", { status: 400 });

  return new Response("﻿" + body, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" } });
});
