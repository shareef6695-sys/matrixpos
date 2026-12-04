import type { NextRequest } from "next/server";
import { apiRoute } from "@/lib/server/errors";
import { pdfResponse } from "@/lib/server/hq-pdf";
import { sheetPdf, signedOk, type SheetKind } from "@/lib/server/hq-sheets";

export const dynamic = "force-dynamic";

/** A sales order, delivery note or purchase order as a PDF, from the signed link sent by WhatsApp. Drafts are never shown. */
export const GET = apiRoute("GET /api/share", async (req: NextRequest, ctx: { params: Promise<{ kind: string; id: string; sig: string }> }) => {
  const { kind, id, sig } = await ctx.params;
  const no = () => new Response("Not found", { status: 404 });
  if (!["order", "delivery", "po"].includes(kind) || !/^[a-z0-9]{10,40}$/.test(id) || !/^[\w-]{32}$/.test(sig) || !signedOk(kind as SheetKind, id, sig)) return no();
  const out = await sheetPdf(kind as SheetKind, id);
  if (!out || !out.ready) return no();
  return pdfResponse(out.bytes, out.name, req.nextUrl.searchParams.has("download"));
});
