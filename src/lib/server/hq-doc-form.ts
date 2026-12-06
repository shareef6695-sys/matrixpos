import "server-only";
import { chargesVatOn } from "@/lib/server/hq-vat";
import { db } from "@/lib/server/db";
import { documentRate } from "@/lib/server/hq";
import { parseLines } from "@/lib/hq/lines";
import { londonDate, londonDayStart, addDays } from "@/lib/dates";

export const str = (f: FormData, k: string, max = 500) => String(f.get(k) ?? "").trim().slice(0, max);
export const opt = (f: FormData, k: string, max = 500) => str(f, k, max) || null;
export const ymd = (s: string) => (/^\d{4}-\d{2}-\d{2}$/.test(s) ? londonDayStart(s) : null);

/** Catalogue items with a VATEX code (zero-rated, exempt or out of scope): their lines never carry VAT. */
export async function noVatItems(): Promise<Set<string>> {
  return new Set((await db.hqItem.findMany({ where: { vatCode: { not: null } }, select: { id: true } })).map((i) => i.id));
}

/** The parts every quote and invoice form shares, checked and with every amount worked out on the server. */
export async function readDocument(f: FormData, kind: "quote" | "invoice" | "order") {
  const client = await db.hqClient.findUnique({ where: { id: str(f, "clientId", 40) }, include: { contacts: true } });
  if (!client) return { error: "Choose a client" };
  const currency = str(f, "currency", 3).toUpperCase() || client.currency;
  const issueDate = ymd(str(f, "issueDate")) ?? londonDayStart(londonDate());
  const rate = await documentRate(currency, str(f, "perGbp", 30), issueDate);
  if (typeof rate === "string") return { error: rate };
  const parsed = parseLines(String(f.get("lines") ?? "[]"), currency, await chargesVatOn(issueDate), await noVatItems());
  if ("error" in parsed) return { error: parsed.error };
  const itemIds = parsed.lines.map((l) => l.itemId).filter((x): x is string => !!x);
  const known = new Set((await db.hqItem.findMany({ where: { id: { in: itemIds } }, select: { id: true } })).map((i) => i.id));
  const lines = parsed.lines.map((l) => ({ ...l, itemId: l.itemId && known.has(l.itemId) ? l.itemId : null }));
  const endKey = kind === "quote" ? "expiryDate" : kind === "order" ? "deliveryDate" : "dueDate";
  // An order's delivery date is optional; a quote's expiry and an invoice's due date default from the terms.
  const end = ymd(str(f, endKey)) ?? (kind === "order" ? null : londonDayStart(addDays(londonDate(issueDate), kind === "quote" ? 30 : client.paymentDays)));
  if (end && end < issueDate) return { error: kind === "quote" ? "The quote can't expire before it's issued" : kind === "order" ? "The delivery date can't be before the order date" : "The due date can't be before the invoice date" };
  return {
    client, currency, rate, issueDate, end, lines, totals: parsed.totals,
    title: opt(f, "title", 200), notes: opt(f, "notes", 4000), terms: opt(f, "terms", 4000),
  };
}

