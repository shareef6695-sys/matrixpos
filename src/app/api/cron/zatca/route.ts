import { timingSafeEqual } from "node:crypto";
import { apiRoute } from "@/lib/server/errors";
import { sendPending } from "@/lib/server/zatca";

function matches(given: string | null, secret: string) {
  const a = Buffer.from(given ?? "");
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Sends Saudi e-invoices that weren't reported straight after the sale (offline tills, ZATCA outages).
 * Run it every 10 minutes or so (vercel.json); ZATCA wants simplified invoices within 24 hours.
 */
export const GET = apiRoute("GET /api/cron/zatca", async (req: Request) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || !matches(req.headers.get("authorization"), secret)) return new Response("Unauthorised", { status: 401 });
  return Response.json({ ok: true, ...(await sendPending(200)) });
});
