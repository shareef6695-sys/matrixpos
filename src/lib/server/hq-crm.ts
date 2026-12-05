import "server-only";
import { db } from "./db";
import { addDays, londonDayStart } from "@/lib/dates";

/**
 * Keeps a quote's lead in step with the quote: accepted, ordered or invoiced wins the lead; declined adds a note to
 * its timeline (the lead stays open, as a new quote may follow). Leads already won or lost are left alone.
 */
export async function quoteOutcome(quoteId: string, outcome: "won" | "declined", who?: { userId?: string | null; name?: string | null }) {
  const q = await db.hqQuote.findUnique({ where: { id: quoteId }, select: { number: true, leadId: true, clientId: true, totalMinor: true, currency: true } });
  if (!q?.leadId) return;
  const lead = await db.hqLead.findUnique({ where: { id: q.leadId } });
  if (!lead || lead.stage === "WON" || lead.stage === "LOST") return;
  if (outcome === "won") {
    await db.hqLead.update({ where: { id: lead.id }, data: { stage: "WON", closedAt: new Date(), clientId: lead.clientId ?? q.clientId, ...(lead.valueMinor ? {} : { valueMinor: q.totalMinor, currency: q.currency }) } });
  }
  await db.hqNote.create({
    data: {
      leadId: lead.id, kind: "NOTE", userId: who?.userId ?? null, userName: who?.name ?? null,
      body: outcome === "won" ? `Quote ${q.number} accepted. Lead marked as won.` : `Quote ${q.number} declined.`,
    },
  });
}

/** Open follow-ups due on or before a day, for one person or everyone. */
export function dueFollowUps(today: string, assignedToId?: string) {
  return db.hqFollowUp.findMany({
    where: { doneAt: null, dueAt: { lt: londonDayStart(addDays(today, 1)) }, ...(assignedToId ? { assignedToId } : {}) },
    include: { lead: { select: { id: true, title: true, company: true } }, client: { select: { id: true, name: true } } },
    orderBy: { dueAt: "asc" }, take: 50,
  });
}

