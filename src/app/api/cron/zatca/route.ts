import { timingSafeEqual } from "node:crypto";
import { apiRoute } from "@/lib/server/errors";
import { sendPending } from "@/lib/server/zatca";
import { sendPendingHq } from "@/lib/server/hq-zatca";

function matches(given: string | null, secret: string) {
  const a = Buffer.from(given ?? "");
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Sends Saudi e-invoices that weren't reported straight after the sale (offline tills, ZATCA outages).
 * ZATCA wants simplified invoices within 24 hours. The Riyadh server (deploy/gcc/cron.sh) calls it every 5 minutes.
 * vercel.json runs it once a day, all the Vercel Hobby plan allows, so Saudi shops belong on the Riyadh server;
 * on a paid Vercel plan, set it to every 5 minutes. Each new sale also sends whatever is overdue.
 */
export const GET = apiRoute("GET /api/cron/zatca", async (req: Request) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || !matches(req.headers.get("authorization"), secret)) return new Response("Unauthorised", { status: 401 });
  return Response.json({ ok: true, ...(await sendPending()), ...(await sendPendingHq(200)) });
});
