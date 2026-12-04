import { describe, it, expect } from "vitest";
import { addMonths, bookValue, budgetPeriods, budgetVsActual, depreciationFor, depreciationJournal, disposalJournal, lastMonth, monthlyCharge, monthsThrough, pairedDepAccount, spread } from "@/lib/hq/assets";
import { isBalanced } from "@/lib/hq/books";

const laptop = { costMinor: 360_000, residualMinor: 0, lifeMonths: 36, inService: "2026-12-10", chargedMinor: 0 };

describe("depreciation", () => {
  it("counts months", () => {
    expect(monthsThrough("2026-01", "2026-03")).toBe(3);
    expect(monthsThrough("2026-12", "2027-01")).toBe(2);
    expect(monthsThrough("2027-01", "2026-12")).toBe(0);
    expect(addMonths("2026-11", 3)).toBe("2027-02");
  });
  it("starts in the month it went into use", () => {
    expect(depreciationFor(laptop, "2026-11")).toBe(0);
    expect(depreciationFor(laptop, "2026-12")).toBe(10_000);
    expect(monthlyCharge(laptop)).toBe(10_000);
    expect(lastMonth(laptop)).toBe("2029-11");
  });
  it("catches up a missed month and stops at cost less residual", () => {
    expect(depreciationFor({ ...laptop, chargedMinor: 10_000 }, "2027-02")).toBe(20_000);
    expect(depreciationFor({ ...laptop, chargedMinor: 350_000 }, "2029-11")).toBe(10_000);
    expect(depreciationFor({ ...laptop, chargedMinor: 360_000 }, "2029-12")).toBe(0);
    expect(depreciationFor({ ...laptop, residualMinor: 60_000, chargedMinor: 295_000 }, "2030-06")).toBe(5_000);
  });
  it("puts the rounding in the last month", () => {
    const a = { costMinor: 100_000, residualMinor: 0, lifeMonths: 3, inService: "2026-01-01" };
    let charged = 0;
    const months = ["2026-01", "2026-02", "2026-03"].map((p) => { const d = depreciationFor({ ...a, chargedMinor: charged }, p); charged += d; return d; });
    expect(months).toEqual([33_333, 33_334, 33_333]);
    expect(charged).toBe(100_000);
  });
  it("takes account of depreciation charged before the register", () => {
    expect(depreciationFor({ ...laptop, inService: "2025-12-01", chargedMinor: 120_000 }, "2026-12")).toBe(10_000);
  });
  it("charges nothing from the month it's sold", () => {
    expect(depreciationFor({ ...laptop, disposedOn: "2027-03-05", chargedMinor: 30_000 }, "2027-03")).toBe(0);
  });
  it("posts balanced journals", () => {
    const j = depreciationJournal([{ depAccountId: "a", amountMinor: 100 }, { depAccountId: "a", amountMinor: 50 }, { depAccountId: "b", amountMinor: 25 }], "2026-12");
    expect(isBalanced(j)).toBe(true);
    expect(j).toHaveLength(3);
    expect(j[0]).toMatchObject({ account: { key: "DEPRECIATION" }, debit: 175 });
  });
  it("works out the profit or loss on disposal", () => {
    const sold = disposalJournal({ costAccountId: "c", depAccountId: "d", costMinor: 360_000, chargedMinor: 120_000, proceedsMinor: 200_000, bankId: "bank" });
    expect(isBalanced(sold)).toBe(true);
    expect(sold.find((l) => "key" in l.account)).toMatchObject({ debit: 40_000, credit: 0, description: "Loss on disposal" });
    const scrapped = disposalJournal({ costAccountId: "c", depAccountId: "d", costMinor: 360_000, chargedMinor: 360_000, proceedsMinor: 0 });
    expect(scrapped).toHaveLength(2);
    expect(isBalanced(scrapped)).toBe(true);
    expect(bookValue({ costMinor: 360_000, chargedMinor: 120_000 })).toBe(240_000);
  });
  it("pairs a cost account with its depreciation account", () => {
    const accts = [{ code: "0030", name: "Computer equipment" }, { code: "0031", name: "Computer equipment depreciation" }, { code: "0040", name: "Other" }];
    expect(pairedDepAccount(accts[0], accts)?.code).toBe("0031");
    expect(pairedDepAccount(accts[2], accts)).toBeUndefined();
  });
});

describe("budgets", () => {
  it("spreads a year evenly and exactly", () => {
    const s = spread(100_000);
    expect(s).toHaveLength(12);
    expect(s.reduce((a, b) => a + b, 0)).toBe(100_000);
    expect(budgetPeriods("2026-04")).toEqual(["2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12", "2027-01", "2027-02", "2027-03"]);
  });
  it("shows good variances as positive", () => {
    const r = budgetVsActual([
      { accountId: "s", code: "4000", name: "Sales", section: "INCOME", budget: 1000, actual: 1200 },
      { accountId: "c", code: "5000", name: "Costs", section: "COS", budget: 400, actual: 500 },
      { accountId: "o", code: "6100", name: "Rent", section: "OVERHEAD", budget: 300, actual: 250 },
    ]);
    expect(r.rows.map((x) => x.variance)).toEqual([200, -100, 50]);
    expect(r.rows[0].pct).toBe(20);
    expect(r.net).toEqual({ budget: 300, actual: 450 });
  });
});
