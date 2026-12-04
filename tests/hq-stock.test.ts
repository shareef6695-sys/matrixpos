import { describe, expect, it } from "vitest";
import {
  adjustmentJournal, available, averageCost, deliverable, deliveryJournal, invoiceable, milli, needsDelivery, needsReorder, orderStatus, parseSerials,
  receiptJournal, serialProblem, stockValue,
} from "../src/lib/hq/stock";
import { HQ_CHART, HQ_CHART_SA, COST_OF_SALES_CODES, isBalanced, vatBoxes, type Balance } from "../src/lib/hq/books";

describe("stock valuation", () => {
  it("averages the cost of what's on hand with what comes in", () => {
    // 10 at 100.00 plus 10 at 120.00 = 110.00 each
    expect(averageCost(10_000, 10_000, 10_000, 12_000)).toBe(11_000);
    // 3 at 10.00 plus 1 at 20.00 = 12.50
    expect(averageCost(3_000, 1_000, 1_000, 2_000)).toBe(1_250);
  });
  it("starts again at the new cost once stock has run out", () => {
    expect(averageCost(0, 9_999, 5_000, 1_500)).toBe(1_500);
    expect(averageCost(-1_000, 9_999, 5_000, 1_500)).toBe(1_500);
  });
  it("values part quantities to the minor unit", () => {
    expect(stockValue(2_500, 1_000)).toBe(2_500); // 2.5 m of cable at 10.00
    expect(stockValue(1_333, 100)).toBe(133);
    expect(milli("1.234")).toBe(1_234);
  });
});

describe("serial numbers", () => {
  it("reads one per line or comma separated", () => {
    expect(parseSerials(" SN-1\nSN-2, SN/3 \n\n")).toEqual({ serials: ["SN-1", "SN-2", "SN/3"] });
  });
  it("refuses the same serial twice, whatever the case", () => {
    expect(parseSerials("ab12\nAB12")).toEqual({ error: "Serial number AB12 is listed twice" });
  });
  it("refuses odd characters", () => {
    expect("error" in parseSerials("has space")).toBe(true);
    expect("error" in parseSerials("x".repeat(61))).toBe(true);
    expect(parseSerials("")).toEqual({ serials: [] });
  });
  it("needs one serial per unit, in whole units", () => {
    expect(serialProblem("Router", true, 2_000, ["A", "B"])).toBeNull();
    expect(serialProblem("Router", true, 2_000, ["A"])).toMatch(/enter 2 serial numbers/);
    expect(serialProblem("Router", true, 1_500, ["A"])).toMatch(/whole number/);
    expect(serialProblem("Cable", false, 1_000, ["A"])).toMatch(/doesn't have serial numbers/);
    expect(serialProblem("Cable", false, 1_000, [])).toBeNull();
  });
});

describe("sales orders", () => {
  const goods = { qty: 5_000, delivered: 0, invoiced: 0, needsDelivery: true };
  const service = { qty: 1_000, delivered: 0, invoiced: 0, needsDelivery: false };
  it("delivers goods, not services", () => {
    expect(needsDelivery({ trackStock: true, kind: "SERVICE" })).toBe(true);
    expect(needsDelivery({ trackStock: false, kind: "PRODUCT" })).toBe(true);
    expect(needsDelivery({ trackStock: false, kind: "SERVICE" })).toBe(false);
    expect(needsDelivery(null)).toBe(false);
    expect(deliverable(goods)).toBe(5_000);
    expect(deliverable(service)).toBe(0);
  });
  it("invoices goods once delivered and services straight away", () => {
    expect(invoiceable(goods)).toBe(0);
    expect(invoiceable({ ...goods, delivered: 3_000 })).toBe(3_000);
    expect(invoiceable({ ...goods, delivered: 3_000, invoiced: 3_000 })).toBe(0);
    expect(invoiceable(service)).toBe(1_000);
  });
  it("moves through its statuses as goods go out and invoices go in", () => {
    expect(orderStatus("DRAFT", [goods])).toBe("DRAFT");
    expect(orderStatus("CONFIRMED", [goods, service])).toBe("CONFIRMED");
    expect(orderStatus("CONFIRMED", [{ ...goods, delivered: 2_000 }, service])).toBe("PARTLY_DELIVERED");
    expect(orderStatus("PARTLY_DELIVERED", [{ ...goods, delivered: 5_000 }, service])).toBe("DELIVERED");
    expect(orderStatus("DELIVERED", [{ ...goods, delivered: 5_000, invoiced: 5_000 }, { ...service, invoiced: 1_000 }])).toBe("CLOSED");
    // A services-only order closes once invoiced.
    expect(orderStatus("CONFIRMED", [{ ...service, invoiced: 1_000 }])).toBe("CLOSED");
    expect(orderStatus("CANCELLED", [goods])).toBe("CANCELLED");
  });
  it("counts what's promised to orders against what's free", () => {
    expect(available(10_000, 4_000)).toBe(6_000);
    expect(needsReorder(6_000, "6")).toBe(true);
    expect(needsReorder(6_001, 6)).toBe(false);
    expect(needsReorder(0, null)).toBe(false);
  });
});

describe("stock in the books", () => {
  const keys = (ls: ReturnType<typeof receiptJournal>) => ls.map((l) => ["key" in l.account ? l.account.key : "?", l.debit, l.credit]);
  it("puts goods received against goods received not billed, and opening stock against retained earnings", () => {
    expect(keys(receiptJournal(50_000, "PURCHASE"))).toEqual([["STOCK", 50_000, 0], ["GRNI", 0, 50_000]]);
    expect(keys(receiptJournal(50_000, "OPENING"))).toEqual([["STOCK", 50_000, 0], ["RETAINED", 0, 50_000]]);
  });
  it("moves the cost of goods delivered to cost of sales, and adjustments both ways", () => {
    expect(keys(deliveryJournal(12_000))).toEqual([["COGS", 12_000, 0], ["STOCK", 0, 12_000]]);
    expect(keys(adjustmentJournal(-3_000))).toEqual([["STOCK", 0, 3_000], ["STOCK_ADJ", 3_000, 0]]);
    expect(deliveryJournal(0)).toEqual([]);
    for (const j of [receiptJournal(1, "PURCHASE"), deliveryJournal(7), adjustmentJournal(9), adjustmentJournal(-9)]) expect(isBalanced(j)).toBe(true);
  });
  it("has the stock accounts in both charts, with cost of sales on the P&L", () => {
    for (const chart of [HQ_CHART, HQ_CHART_SA]) {
      for (const k of ["STOCK", "GRNI", "COGS", "STOCK_ADJ"]) expect(chart.filter((a) => a.key === k)).toHaveLength(1);
      expect(new Set(chart.map((a) => a.code)).size).toBe(chart.length);
    }
    expect(COST_OF_SALES_CODES.has("5300")).toBe(true);
    expect(COST_OF_SALES_CODES.has("5400")).toBe(true);
  });
  it("counts stock in UK VAT box 7 when it is billed, not when it is sold", () => {
    const b = (code: string, key: string | null, type: Balance["type"], debit: number, credit: number): Balance =>
      ({ id: code, code, name: code, key, type, isBank: false, currency: "GBP", debit, credit, balance: type === "EXPENSE" || type === "ASSET" ? debit - credit : credit - debit, foreign: 0 });
    const boxes = vatBoxes([
      b("2150", "GRNI", "LIABILITY", 100_000, 0), // billed £1,000 of stock (the stock journals are left out)
      b("5300", "COGS", "EXPENSE", 60_000, 0), // sold some of it
      b("5400", "STOCK_ADJ", "EXPENSE", 5_000, 0),
      b("6100", null, "EXPENSE", 20_000, 0),
    ]);
    expect(boxes.box7).toBe(1_200);
  });
});
