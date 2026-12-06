// The sales chain: accepted quote → sales order → delivery note → invoice. The pure rules, unit tested.
import { milli, fromMilli } from "./stock";

export interface ChainLine { itemId: string | null; description: string; quantity: unknown; unitMinor: number; discountPct: unknown; taxPct: unknown }

const pct = (p: unknown) => Math.round(Number(p ?? 0) * 100);
const firstLine = (s: string) => s.split("\n")[0].trim().slice(0, 80);
/** Lines are the same quote line when they're the same catalogue item (or, for a typed line, the same first line) at the same price, discount and VAT. */
const sameLine = (q: ChainLine, o: ChainLine) =>
  (q.itemId ? q.itemId === o.itemId : !o.itemId && firstLine(q.description).toLowerCase() === firstLine(o.description).toLowerCase())
  && q.unitMinor === o.unitMinor && pct(q.discountPct) === pct(o.discountPct) && pct(q.taxPct) === pct(o.taxPct);

/**
 * Does an order keep to the quote it came from? Each order line must be on the quote at the quoted price, discount and
 * VAT, and no more of it than was quoted. Fewer lines, or smaller quantities, are fine: the client may order part of it.
 * Returns what's wrong, or null.
 */
export function orderFitsQuote(quote: { number: string; lines: ChainLine[] }, order: ChainLine[]): string | null {
  const left = quote.lines.map((l) => milli(l.quantity));
  for (const o of order) {
    const name = firstLine(o.description) || "A line";
    const matches = quote.lines.map((q, i) => (sameLine(q, o) ? i : -1)).filter((i) => i >= 0);
    if (!matches.length) {
      const sameItem = quote.lines.find((q) => (q.itemId ? q.itemId === o.itemId : firstLine(q.description).toLowerCase() === firstLine(o.description).toLowerCase()));
      return sameItem
        ? `${name}: the price, discount and VAT must stay as on quote ${quote.number}. For a new price, reopen the quote, change it and have it accepted again.`
        : `${name} isn't on quote ${quote.number}. An order can only have what the client accepted: add it to a new quote.`;
    }
    let want = milli(o.quantity);
    for (const i of matches) {
      const take = Math.min(want, left[i]);
      left[i] -= take;
      want -= take;
    }
    if (want > 0) {
      const quoted = matches.reduce((n, i) => n + milli(quote.lines[i].quantity), 0);
      return `${name}: quote ${quote.number} has ${fromMilli(quoted)}, so the order can't have more`;
    }
  }
  return null;
}

/** Lines that are goods and so must go out on a delivery note (and be invoiced from their order) when sales follow the quote. */
export function goodsOnInvoice(lines: { itemId: string | null; description: string }[], goods: ReadonlySet<string>): string | null {
  const g = lines.find((l) => l.itemId && goods.has(l.itemId));
  return g
    ? `${firstLine(g.description)} is goods, so it's invoiced from its sales order once delivered: accept a quote, turn it into a sales order, deliver it, then invoice the order. (An owner can switch this off under Sales orders.)`
    : null;
}
