// Customer portal helpers: statements and warranties. Pure, so they can be tested.

export interface StatementEntry { date: Date; kind: "invoice" | "payment" | "credit"; ref: string; debit: number; credit: number; href?: string; due?: Date }
export interface StatementRow extends StatementEntry { balance: number }

/**
 * A statement of account in one currency: what was owed before `from`, then each invoice (debit) and payment or credit
 * (credit) from `from` on, oldest first, with the running balance.
 */
export function buildStatement(entries: StatementEntry[], from: Date) {
  const sorted = [...entries].sort((a, b) => a.date.getTime() - b.date.getTime() || (a.kind === "invoice" ? -1 : 1));
  const opening = sorted.filter((e) => e.date < from).reduce((n, e) => n + e.debit - e.credit, 0);
  let balance = opening;
  const rows: StatementRow[] = sorted.filter((e) => e.date >= from).map((e) => ({ ...e, balance: (balance += e.debit - e.credit) }));
  return { opening, rows, closing: balance, invoiced: rows.reduce((n, r) => n + r.debit, 0), paid: rows.reduce((n, r) => n + r.credit, 0) };
}

/** The last day of cover: the delivery date plus the item's warranty months (same day of the month, or the month's end). */
export function warrantyEnd(delivered: Date, months: number | null | undefined): Date | null {
  if (!months || months <= 0) return null;
  const y = delivered.getUTCFullYear(), m = delivered.getUTCMonth() + months, d = delivered.getUTCDate();
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d, last)));
}

export const warrantyState = (end: Date | null, now = new Date()) =>
  end === null ? "unknown" as const : end.getTime() < now.getTime() ? "expired" as const : end.getTime() - now.getTime() < 60 * 86_400_000 ? "ending" as const : "covered" as const;

/** An email address as typed, tidied for matching: trimmed, lower case, or null if it doesn't look like one. */
export function portalEmail(s: string): string | null {
  const e = s.trim().toLowerCase();
  return /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/.test(e) && e.length <= 254 ? e : null;
}
