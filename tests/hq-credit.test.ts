import { describe, expect, it } from "vitest";
import { creditCheck, headroom, uninvoicedValue } from "@/lib/hq/credit";

const fmt = (n: number) => (n / 100).toFixed(2);
const pos = (o = {}) => ({ limit: 100_000, onStop: false, owed: 40_000, onOrder: 20_000, ...o });

describe("credit limits", () => {
  it("lets an order within the limit through", () => expect(creditCheck(pos(), 40_000, fmt)).toEqual({ ok: true }));
  it("blocks one that would go over, saying by how much", () => {
    const v = creditCheck(pos(), 40_001, fmt);
    expect(v.ok).toBe(false);
    if (!v.ok) { expect(v.reason).toBe("limit"); expect(v.over).toBe(1); expect(v.message).toMatch(/over their credit limit of 1000.00 by 0.01/); }
  });
  it("has no limit when none is set", () => expect(creditCheck(pos({ limit: null }), 9_999_999, fmt).ok).toBe(true));
  it("blocks everything while on stop", () => {
    const v = creditCheck(pos({ limit: null, onStop: true }), 1, fmt);
    expect(v.ok || v.reason).toBe("stop");
  });
  it("works out headroom", () => { expect(headroom(pos())).toBe(40_000); expect(headroom(pos({ limit: null }))).toBeNull(); });
  it("counts what's left to invoice on an order line, with VAT", () => {
    expect(uninvoicedValue({ quantity: 4, invoicedQty: 1, amountMinor: 40_000, taxPct: 15 })).toBe(34_500);
    expect(uninvoicedValue({ quantity: 4, invoicedQty: 4, amountMinor: 40_000, taxPct: 20 })).toBe(0);
    expect(uninvoicedValue({ quantity: 0, invoicedQty: 0, amountMinor: 0, taxPct: 0 })).toBe(0);
  });
});
