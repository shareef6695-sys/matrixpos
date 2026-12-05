// Credit limits: what a client owes and has on order, and whether a new order or invoice may go ahead. Pure.

/** What's left to invoice on a sales order line, with its VAT, in the order's currency. */
export function uninvoicedValue(l: { quantity: number; invoicedQty: number; amountMinor: number; taxPct: number }) {
  if (!(l.quantity > 0)) return 0;
  const share = Math.max(0, l.quantity - l.invoicedQty) / l.quantity;
  return Math.round(l.amountMinor * share * (1 + l.taxPct / 100));
}

export interface CreditPosition {
  limit: number | null; // null: no limit set
  onStop: boolean;
  owed: number; // unpaid invoices
  onOrder: number; // confirmed orders not yet invoiced
}

export const used = (p: CreditPosition) => p.owed + p.onOrder;
export const headroom = (p: CreditPosition) => (p.limit === null ? null : p.limit - used(p));

export type CreditVerdict = { ok: true } | { ok: false; reason: "stop" | "limit"; over: number; message: string };

/**
 * May a new order or invoice of `amount` (in the books' currency) go ahead? `fmt` formats money for the message.
 * A client on stop gets nothing new; otherwise what they'd then owe and have on order must stay within the limit.
 */
export function creditCheck(p: CreditPosition, amount: number, fmt: (n: number) => string): CreditVerdict {
  if (p.onStop) return { ok: false, reason: "stop", over: amount, message: "This client is on stop, so nothing new can go out to them until a manager approves it." };
  if (p.limit === null || amount <= 0) return { ok: true };
  const after = used(p) + amount;
  if (after <= p.limit) return { ok: true };
  return {
    ok: false, reason: "limit", over: after - p.limit,
    message: `This would take the client to ${fmt(after)} (${fmt(p.owed)} unpaid, ${fmt(p.onOrder)} on orders, ${fmt(amount)} this one), over their credit limit of ${fmt(p.limit)} by ${fmt(after - p.limit)}. A manager can approve it.`,
  };
}
