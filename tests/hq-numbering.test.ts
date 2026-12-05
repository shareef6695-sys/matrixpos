import { describe, it, expect } from "vitest";
import { DEFAULT_SERIES, formatNumber, nextNumberProblem, periodKey, seriesProblem, yearMonth, type NumberSeries } from "@/lib/hq/numbering";

const dec = { y: "2026", m: "12" };

describe("number ranges", () => {
  it("formats the defaults", () => {
    expect(formatNumber(DEFAULT_SERIES.INVOICE, 1, dec)).toBe("INV-2026-00001");
    expect(formatNumber(DEFAULT_SERIES.CREDIT_NOTE, 42, dec)).toBe("CN-2026-00042");
    expect(formatNumber(DEFAULT_SERIES.GOODS_RECEIVED, 7, dec)).toBe("GRN-2026-00007");
    expect(formatNumber(DEFAULT_SERIES.EMPLOYEE, 12, dec)).toBe("E0012");
    expect(formatNumber(DEFAULT_SERIES.ASSET, 3, dec)).toBe("FA-0003");
  });
  it("formats other layouts", () => {
    const s: NumberSeries = { prefix: "PO", separator: "/", yearFormat: "YY", withMonth: true, digits: 4, reset: "MONTHLY" };
    expect(formatNumber(s, 42, dec)).toBe("PO/2612/0042");
    expect(formatNumber({ ...s, prefix: "", separator: "" }, 5, dec)).toBe("26120005");
    expect(formatNumber({ ...s, digits: 2 }, 123, dec)).toBe("PO/2612/123");
  });
  it("keeps a counter per period", () => {
    expect(periodKey({ reset: "YEARLY" }, dec)).toBe("2026");
    expect(periodKey({ reset: "MONTHLY" }, dec)).toBe("2026-12");
    expect(periodKey({ reset: "NEVER" }, dec)).toBe("");
  });
  it("dates by the HQ's time zone", () => {
    const newYearRiyadh = new Date("2026-12-31T21:30:00Z");
    expect(yearMonth(newYearRiyadh, "Asia/Riyadh")).toEqual({ y: "2027", m: "01" });
    expect(yearMonth(newYearRiyadh, "Europe/London")).toEqual({ y: "2026", m: "12" });
  });
  it("won't restart a count that can't tell the periods apart", () => {
    expect(seriesProblem(DEFAULT_SERIES.INVOICE)).toBeNull();
    expect(seriesProblem({ ...DEFAULT_SERIES.INVOICE, yearFormat: "NONE" })).toMatch(/year/);
    expect(seriesProblem({ ...DEFAULT_SERIES.INVOICE, reset: "MONTHLY" })).toMatch(/month/);
    expect(seriesProblem({ ...DEFAULT_SERIES.INVOICE, withMonth: true, yearFormat: "NONE", reset: "NEVER" })).toMatch(/year/);
    expect(seriesProblem({ ...DEFAULT_SERIES.INVOICE, prefix: "IN V" })).toMatch(/letters/);
    expect(seriesProblem({ ...DEFAULT_SERIES.INVOICE, digits: 0 })).toMatch(/Digits/);
  });
  it("never moves the next number below one used", () => {
    expect(nextNumberProblem("QUOTE", 10, 9, 5)).toMatch(/can't go below 10/);
    expect(nextNumberProblem("QUOTE", 10, 9, 50)).toBeNull();
    expect(nextNumberProblem("QUOTE", 10, 9, 0)).toMatch(/whole number/);
    expect(nextNumberProblem("QUOTE", 500, 0, 100)).toBeNull(); // a start set but nothing numbered yet
  });
  it("keeps invoices and credit notes free of gaps", () => {
    expect(nextNumberProblem("INVOICE", 1, 0, 1001)).toBeNull(); // where to start, before the first of the period
    expect(nextNumberProblem("INVOICE", 1001, 0, 2001)).toBeNull(); // and changed again before any is issued
    expect(nextNumberProblem("INVOICE", 43, 42, 50)).toMatch(/no gaps/);
    expect(nextNumberProblem("CREDIT_NOTE", 2, 1, 3)).toMatch(/no gaps/);
    expect(nextNumberProblem("INVOICE", 43, 42, 43)).toBeNull();
  });
});
