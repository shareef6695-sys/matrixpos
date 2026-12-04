import type { NextRequest } from "next/server";
import { hqSession } from "@/lib/server/hq";
import { apiRoute } from "@/lib/server/errors";
import { db } from "@/lib/server/db";
import { docPdf, loadDoc, pdfName, pdfResponse, type DocKind } from "@/lib/server/hq-pdf";
import { sheetPdf, type SheetKind } from "@/lib/server/hq-sheets";
import type { HqPermission } from "@/lib/hq/roles";

export const dynamic = "force-dynamic";

const PERM: Record<string, HqPermission> = {
  quote: "quotes.view", invoice: "invoices.view", credit: "invoices.view",
  order: "orders.view", delivery: "orders.view", po: "purchasing.view", payslip: "self.service",
};

/** An HQ document as a PDF for HQ staff (drafts included). ?download=1 saves it instead of showing it. */
export const GET = apiRoute("GET /api/hq/pdf", async (req: NextRequest, ctx: { params: Promise<{ kind: string; id: string }> }) => {
  const { kind, id: raw } = await ctx.params;
  const id = raw.slice(0, 40);
  const h = await hqSession();
  const no = () => new Response("Not found", { status: 404 });
  if (!h || !PERM[kind] || !h.can(PERM[kind])) return no();
  const download = req.nextUrl.searchParams.has("download");
  if (kind === "quote" || kind === "invoice" || kind === "credit") {
    const doc = await loadDoc(kind as DocKind, { id });
    return doc ? pdfResponse(await docPdf(doc.d), pdfName(doc.d), download) : no();
  }
  if (kind === "payslip" && !h.can("payroll.edit")) {
    // Everyone else sees only their own, once it's in the books.
    const p = await db.hqPayslip.findUnique({ where: { id }, select: { employee: { select: { userId: true } }, run: { select: { status: true } } } });
    if (!p || p.employee?.userId !== h.userId || p.run.status === "DRAFT") return no();
  }
  const out = await sheetPdf(kind as SheetKind, id);
  return out ? pdfResponse(out.bytes, out.name, download) : no();
});
