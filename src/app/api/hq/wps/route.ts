import type { NextRequest } from "next/server";
import { db } from "@/lib/server/db";
import { hqSession } from "@/lib/server/hq";
import { apiRoute } from "@/lib/server/errors";
import { companyDetails } from "@/lib/server/company";
import { wpsCsv, wpsProblems } from "@/lib/hq/hr";
import { londonDate } from "@/lib/dates";

export const dynamic = "force-dynamic";

/** A Saudi pay run's WPS wage file, for the bank's salary upload and Mudad. */
export const GET = apiRoute("GET /api/hq/wps", async (req: NextRequest) => {
  const h = await hqSession();
  if (!h || !h.can("payroll.edit")) return new Response("Not found", { status: 404 });
  const run = await db.hqPayRun.findUnique({ where: { id: req.nextUrl.searchParams.get("run") ?? "" }, include: { payslips: { orderBy: { name: "asc" } } } });
  if (!run || run.kind !== "SAUDI") return new Response("Not found", { status: 404 });
  const problems = wpsProblems(run.payslips);
  if (problems.length) return new Response(`Fix these first:\n${problems.join("\n")}`, { status: 422, headers: { "content-type": "text/plain; charset=utf-8" } });
  const company = await companyDetails();
  const body = wpsCsv({ establishment: { name: company.name }, payDate: londonDate(run.payDate), period: run.period, slips: run.payslips });
  return new Response(body, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="wps-${run.period}.csv"`, "cache-control": "no-store" } });
});
