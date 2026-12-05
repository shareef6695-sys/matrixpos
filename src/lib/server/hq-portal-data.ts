import "server-only";
import { db } from "./db";
import type { StatementEntry } from "@/lib/hq/portal";

/** A client's statement entries per currency: invoices sent, and payments and credits against them. */
export async function statementEntries(clientId: string) {
  const invoices = await db.hqInvoice.findMany({
    where: { clientId, status: { in: ["SENT", "PARTIAL", "PAID"] } },
    select: { id: true, number: true, issueDate: true, dueDate: true, currency: true, totalMinor: true, publicToken: true,
      payments: { select: { date: true, amountMinor: true, method: true, reference: true, creditNote: { select: { number: true } } } } },
  });
  const byCurrency = new Map<string, StatementEntry[]>();
  for (const i of invoices) {
    const list = byCurrency.get(i.currency) ?? [];
    list.push({ date: i.issueDate, kind: "invoice", ref: i.number, debit: i.totalMinor, credit: 0, href: `/i/${i.publicToken}`, due: i.dueDate });
    for (const p of i.payments) {
      list.push(p.creditNote
        ? { date: p.date, kind: "credit", ref: `Credit note ${p.creditNote.number} against ${i.number}`, debit: 0, credit: p.amountMinor }
        : { date: p.date, kind: "payment", ref: `Payment for ${i.number}${p.reference ? ` (${p.reference})` : ""}`, debit: 0, credit: p.amountMinor });
    }
    byCurrency.set(i.currency, list);
  }
  return byCurrency;
}
