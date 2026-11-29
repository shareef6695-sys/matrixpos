import type { NextRequest } from "next/server";
import { getAdmin, orgAllowed } from "@/lib/server/auth";
import { apiRoute } from "@/lib/server/errors";
import { searchShop } from "@/lib/server/shop-search";

export const dynamic = "force-dynamic";

/** The back office search: /api/admin/search?q=milk. Owners and managers only, and only their own business. */
export const GET = apiRoute("GET /api/admin/search", async (req: NextRequest) => {
  const s = await getAdmin();
  if (!s || (s.role !== "OWNER" && s.role !== "MANAGER")) return new Response("Not found", { status: 404 });
  // A locked account (trial over, suspended) can only reach billing, so search finds nothing until it's sorted.
  if (!(await orgAllowed(s.orgId))) return Response.json({ q: "", hits: [] }, { headers: { "Cache-Control": "private, no-store" } });
  const q = (req.nextUrl.searchParams.get("q") ?? "").slice(0, 100);
  const hits = await searchShop(s, q);
  return Response.json({ q, hits }, { headers: { "Cache-Control": "private, no-store" } });
});
