import { describe, expect, it } from "vitest";
import { datesUntil, lineCost, marginBy, totalsOf, weeklyForecast, type SaleLine } from "@/lib/hq/management";
import { addPeriod } from "@/lib/hq/bill-lines";

const line = (o: Partial<SaleLine>): SaleLine => ({ clientId: "c1", clientName: "Al Noor", itemId: "i1", itemName: "Router", personId: "u1", revenue: 10_000, cost: 6_000, ...o });

describe("profit by", () => {
  const lines = [line({}), line({ clientId: "c2", clientName: "Beta", revenue: 5_000, cost: 1_000 }), line({ itemId: null, itemName: "Install", revenue: 3_000, cost: null }), line({ revenue: -2_000, cost: null })];
  it("adds up by client, most profitable first", () => {
    const rows = marginBy(lines, (l) => ({ id: l.clientId, label: l.clientName }));
    expect(rows.map((r) => [r.label, r.revenue, r.cost, r.profit, r.noCost])).toEqual([["Al Noor", 11_000, 6_000, 5_000, 1], ["Beta", 5_000, 1_000, 4_000, 0]]);
    expect(rows[1].margin).toBeCloseTo(0.8);
  });
  it("totals", () => {
    const t = totalsOf(marginBy(lines, (l) => ({ id: l.itemId ?? `x:${l.itemName}`, label: l.itemName })));
    expect(t).toMatchObject({ revenue: 16_000, cost: 7_000, profit: 9_000, noCost: 1 });
  });
});

describe("line cost", () => {
  it("uses what went out on deliveries", () => expect(lineCost({ quantity: 2, delivered: [{ quantity: 1, unitCost: 100 }, { quantity: 3, unitCost: 200 }], avgCost: 999, trackStock: true })).toBe(350));
  it("else the stock average", () => expect(lineCost({ quantity: 2, avgCost: 150, trackStock: true })).toBe(300));
  it("else the item's cost", () => expect(lineCost({ quantity: 1.5, itemCost: 1000 })).toBe(1500));
  it("else unknown", () => expect(lineCost({ quantity: 1 })).toBeNull());
});

describe("cash-flow forecast", () => {
  it("puts overdue money in the first week and runs the balance on", () => {
    const f = weeklyForecast(1000, [
      { date: "2026-11-01", amount: 500, kind: "invoice", label: "late" },
      { date: "2026-12-06", amount: -300, kind: "bill", label: "b" },
      { date: "2026-12-12", amount: 200, kind: "invoice", label: "next week" },
      { date: "2027-12-01", amount: 9999, kind: "invoice", label: "too far" },
    ], "2026-12-05", 2);
    expect(f.weeks.map((w) => [w.start, w.in, w.out, w.closing])).toEqual([["2026-12-05", 500, 300, 1200], ["2026-12-12", 200, 0, 1400]]);
    expect(f.overdue).toEqual({ in: 500, out: 0 });
    expect(f.lowest.start).toBe("2026-12-05");
  });
  it("lists schedule dates", () => {
    expect(datesUntil("2026-12-31", "2027-03-31", (d) => addPeriod(d, "MONTHLY"))).toEqual(["2026-12-31", "2027-01-31", "2027-02-28", "2027-03-28"]);
    expect(datesUntil("2026-12-01", "2027-12-01", (d) => addPeriod(d, "MONTHLY"), "2027-01-15")).toEqual(["2026-12-01", "2027-01-01"]);
  });
});
