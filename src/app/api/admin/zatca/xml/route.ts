import { getAdmin } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { apiRoute } from "@/lib/server/errors";

/** Downloads a sale's signed ZATCA e-invoice XML. */
export const GET = apiRoute("GET /api/admin/zatca/xml", async (req: Request) => {
  const s = await getAdmin();
  if (!s) return new Response("Sign in first", { status: 401 });
  const saleId = new URL(req.url).searchParams.get("sale") ?? "";
  const inv = await db.zatcaInvoice.findFirst({ where: { saleId, organizationId: s.orgId }, select: { xml: true, sale: { select: { receiptNo: true } } } });
  if (!inv) return new Response("Not found", { status: 404 });
  return new Response(inv.xml, {
    headers: { "Content-Type": "application/xml; charset=utf-8", "Content-Disposition": `attachment; filename="${inv.sale.receiptNo.replace(/[^\w-]/g, "_")}.xml"`, "Cache-Control": "no-store" },
  });
});
