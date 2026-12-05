import type { NextRequest } from "next/server";
import { apiRoute } from "@/lib/server/errors";
import { companyLogo } from "@/lib/server/company";
import { sniffLogo } from "@/lib/hq/logo";

export const dynamic = "force-dynamic";

/**
 * The HQ company logo. Public, because it is printed on the quotes and invoices clients open from their private
 * links. A link with ?v= (from companyDetails) names one version, so browsers may keep it.
 */
export const GET = apiRoute("GET /api/hq/logo", async (req: NextRequest) => {
  const logo = await companyLogo();
  const type = logo && sniffLogo(logo.bytes);
  if (!logo || !type) return new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
  return new Response(Buffer.from(logo.bytes), {
    headers: {
      "content-type": type,
      "content-length": String(logo.bytes.length),
      "cache-control": req.nextUrl.searchParams.has("v") ? "public, max-age=31536000, immutable" : "public, max-age=300",
      "content-security-policy": "default-src 'none'",
      "x-robots-tag": "noindex",
    },
  });
});
