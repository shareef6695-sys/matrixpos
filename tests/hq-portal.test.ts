import { describe, expect, it } from "vitest";
import { buildStatement, portalEmail, warrantyEnd, warrantyState } from "@/lib/hq/portal";

const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe("statement", () => {
  const entries = [
    { date: d("2026-09-10"), kind: "invoice" as const, ref: "INV-1", debit: 10_000, credit: 0 },
    { date: d("2026-10-01"), kind: "payment" as const, ref: "Payment", debit: 0, credit: 4_000 },
    { date: d("2026-11-05"), kind: "invoice" as const, ref: "INV-2", debit: 5_000, credit: 0 },
    { date: d("2026-11-05"), kind: "payment" as const, ref: "Payment", debit: 0, credit: 1_000 },
  ];
  it("carries what was owed before the period as the opening balance", () => {
    const s = buildStatement(entries, d("2026-10-15"));
    expect(s.opening).toBe(6_000);
    expect(s.rows.map((r) => [r.ref, r.balance])).toEqual([["INV-2", 11_000], ["Payment", 10_000]]);
    expect(s).toMatchObject({ closing: 10_000, invoiced: 5_000, paid: 1_000 });
  });
  it("starts from nothing with no earlier entries", () => expect(buildStatement(entries, d("2026-01-01")).opening).toBe(0));
});

describe("warranty", () => {
  it("adds months, keeping to the month's end", () => {
    expect(warrantyEnd(d("2026-01-31"), 1)?.toISOString().slice(0, 10)).toBe("2026-02-28");
    expect(warrantyEnd(d("2026-03-15"), 24)?.toISOString().slice(0, 10)).toBe("2028-03-15");
    expect(warrantyEnd(d("2026-03-15"), null)).toBeNull();
  });
  it("says whether it's still covered", () => {
    const now = d("2026-12-05");
    expect(warrantyState(d("2026-12-01"), now)).toBe("expired");
    expect(warrantyState(d("2027-01-10"), now)).toBe("ending");
    expect(warrantyState(d("2027-06-01"), now)).toBe("covered");
    expect(warrantyState(null, now)).toBe("unknown");
  });
});

describe("portal email", () => {
  it("tidies and checks", () => {
    expect(portalEmail("  Ali@Example.COM ")).toBe("ali@example.com");
    expect(portalEmail("nope")).toBeNull();
    expect(portalEmail("a b@c.com")).toBeNull();
  });
});
