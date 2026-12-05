import type { NextRequest } from "next/server";
import { db } from "@/lib/server/db";
import { hqSession } from "@/lib/server/hq";
import { apiRoute } from "@/lib/server/errors";
import { baseCurrency } from "@/lib/hq/base";
import { headerLabel, IMPORT_COLUMNS, itemToCells, MAX_IMPORT_ROWS } from "@/lib/hq/item-import";
import { writeXlsx } from "@/lib/xlsx";
import { londonDate } from "@/lib/dates";

export const dynamic = "force-dynamic";

const WIDTHS: Record<string, number> = { name: 32, nameAr: 32, description: 40, openingSerials: 30 };

/** The Excel template for the bulk upload of items, empty or (?current=1) filled with the items there now to change. */
export const GET = apiRoute("GET /api/hq/items/template", async (req: NextRequest) => {
  const h = await hqSession();
  if (!h || !h.can("catalogue.view")) return new Response("Not found", { status: 404 });
  const current = req.nextUrl.searchParams.get("current") === "1";
  const cur = baseCurrency();
  const header = IMPORT_COLUMNS.map(headerLabel);
  const items = current ? await db.hqItem.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }], take: MAX_IMPORT_ROWS }) : [];
  const rows = items.map((i) => itemToCells({
    id: i.id, name: i.name, nameAr: i.nameAr, sku: i.sku, kind: i.kind, unit: i.unit, currency: i.currency, priceMinor: i.priceMinor, costMinor: i.costMinor,
    trackStock: i.trackStock, serialized: i.serialized, reorderLevel: i.reorderLevel != null ? Number(i.reorderLevel) : null, description: i.description,
    active: i.active, onHand: Number(i.onHand),
  }));
  const sar = cur === "SAR";
  const example = [
    ["CAM-4MP", "4MP dome camera", "كاميرا قبة 4 ميجابكسل", "product", "each", sar ? "450.00" : "95.00", sar ? "300.00" : "60.00", "yes", "yes", "5", "2", "", "SN1001, SN1002", "", "yes"],
    ["CBL-CAT6", "Cat6 cable 305m", "كابل Cat6 305 متر", "product", "box", sar ? "520.00" : "110.00", sar ? "380.00" : "80.00", "yes", "no", "3", "10", "", "", "", "yes"],
    ["INST-HR", "Installation, per hour", "تركيب، بالساعة", "service", "hour", sar ? "150.00" : "45.00", "", "no", "", "", "", "", "", "", "yes"],
  ];
  const help = [
    ["Column / العمود", "What to put / ماذا تكتب"],
    ...IMPORT_COLUMNS.map((c) => [headerLabel(c), c.help]),
    [],
    ["Prices / الأسعار", `In ${cur}, before VAT. VAT is set on each quote, order or invoice line as now.`],
    ["Updating / التحديث", "A row whose code is already an item updates it. Blank cells leave what's there."],
    ["Opening stock", "Goes in as opening stock on one goods-received note dated as you choose on the upload page."],
    [],
    ["Examples (copy to the Items sheet if useful) / أمثلة"],
    header,
    ...example,
  ];
  const file = writeXlsx([
    { name: "Items", rows: [header, ...rows], widths: IMPORT_COLUMNS.map((c) => WIDTHS[c.key] ?? 18) },
    { name: "How to fill", rows: help, widths: [34, 90] },
  ]);
  const name = current ? `items-${londonDate()}.xlsx` : "items-template.xlsx";
  return new Response(new Uint8Array(file), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
});
