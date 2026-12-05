// Bank reconciliation rules: which statement lines match which entries, rules and documents, and whether the
// statement and the books agree. Pure, so it can be unit tested.
import { normalizeDigits } from "./bank-csv";

/** Letters and digits only, upper case: "INV-2026-00012" and "inv 2026 00012" both become "INV202600012". */
export const normRef = (s: string) => normalizeDigits(s).toUpperCase().replace(/[^A-Z0-9؀-ۿ]/g, "");

/** Lower case, single spaces, Western digits: for "description contains" rules. */
export const normText = (s: string) => normalizeDigits(s).toLowerCase().replace(/\s+/g, " ").trim();

/** Whether a document number or reference appears in a statement line's text (ignoring spaces, dashes and case). */
export function refIn(text: string, ref: string | null | undefined): boolean {
  if (!ref) return false;
  const r = normRef(ref);
  return r.length >= 4 && normRef(text).includes(r);
}

export type Direction = "IN" | "OUT" | "ANY";
export interface BankRule { id: string; contains: string; direction: Direction; bankAccountId: string | null; active: boolean }

export function ruleMatches(rule: BankRule, line: { accountId: string; description: string; amountMinor: number }): boolean {
  if (!rule.active || !rule.contains.trim()) return false;
  if (rule.bankAccountId && rule.bankAccountId !== line.accountId) return false;
  if (rule.direction === "IN" && line.amountMinor <= 0) return false;
  if (rule.direction === "OUT" && line.amountMinor >= 0) return false;
  return normText(line.description).includes(normText(rule.contains));
}

/** The rule for a line: the most specific (longest text) one that fits. */
export function ruleFor<R extends BankRule>(rules: R[], line: { accountId: string; description: string; amountMinor: number }): R | null {
  return rules.filter((r) => ruleMatches(r, line)).sort((a, b) => b.contains.length - a.contains.length)[0] ?? null;
}

const dayDiff = (a: string, b: string) => Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000;

/**
 * An entry already in the books that is clearly this statement line: the same amount on the same bank account,
 * within `days` days, not taken by another line. If several fit, only one on the very same day counts; otherwise
 * it's left for a person to choose.
 */
export function uniqueEntry(line: { date: string; amountMinor: number }, entries: { id: string; date: string; amountMinor: number }[], taken: Set<string>, days = 3): string | null {
  const fits = entries.filter((e) => !taken.has(e.id) && e.amountMinor === line.amountMinor && dayDiff(e.date, line.date) <= days);
  if (fits.length === 1) return fits[0].id;
  const sameDay = fits.filter((e) => e.date === line.date);
  return sameDay.length === 1 ? sameDay[0].id : null;
}

export interface OpenDoc { id: string; refs: (string | null | undefined)[]; name: string; leftMinor: number; currency: string }

/**
 * The invoice (money in) or bill (money out) a line is probably paying. Confident when its number or reference is in
 * the line's text and the amount left to pay is exactly the line's amount, or, with no number, when it is the only one
 * of that exact amount whose client or supplier name is in the text.
 */
export function suggestDoc(line: { description: string; amountMinor: number }, docs: OpenDoc[], currency: string): { id: string; confident: boolean } | null {
  const amount = Math.abs(line.amountMinor);
  const sameCcy = docs.filter((d) => d.currency === currency);
  const byRef = docs.filter((d) => d.refs.some((r) => refIn(line.description, r)));
  if (byRef.length === 1) return { id: byRef[0].id, confident: byRef[0].currency === currency && byRef[0].leftMinor === amount };
  if (byRef.length > 1) {
    const exact = byRef.filter((d) => d.currency === currency && d.leftMinor === amount);
    return exact.length === 1 ? { id: exact[0].id, confident: true } : { id: byRef[0].id, confident: false };
  }
  const text = normText(line.description);
  const named = sameCcy.filter((d) => d.leftMinor === amount && d.name.trim().length >= 3 && text.includes(normText(d.name)));
  if (named.length === 1) return { id: named[0].id, confident: true };
  const exact = sameCcy.filter((d) => d.leftMinor === amount);
  return exact.length === 1 ? { id: exact[0].id, confident: false } : null;
}

/**
 * The bank reconciliation on a statement date: the statement's balance, less lines on the statement that aren't in
 * the books yet, plus entries in the books that aren't on the statement yet, should equal the books' balance.
 */
export function reconcile(p: { statementMinor: number; notInBooksMinor: number; notOnStatementMinor: number; booksMinor: number }) {
  const expected = p.statementMinor - p.notInBooksMinor + p.notOnStatementMinor;
  return { expected, difference: p.booksMinor - expected };
}
