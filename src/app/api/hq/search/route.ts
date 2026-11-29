import type { NextRequest } from "next/server";
import { hqSession } from "@/lib/server/hq";
import { apiRoute } from "@/lib/server/errors";
import { searchHq } from "@/lib/server/hq-search";

export const dynamic = "force-dynamic";

/** HQ's smart search: /api/hq/search?q=acme. Only finds what the signed-in role may open; anyone else gets a 404. */
export const GET = apiRoute("GET /api/hq/search", async (req: NextRequest) => {
  const h = await hqSession();
  if (!h) return new Response("Not found", { status: 404 });
  const q = (req.nextUrl.searchParams.get("q") ?? "").slice(0, 100);
  const hits = await searchHq(h, q);
  return Response.json({ q, hits }, { headers: { "Cache-Control": "private, no-store" } });
});
