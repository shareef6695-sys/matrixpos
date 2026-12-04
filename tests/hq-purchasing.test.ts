import { describe, expect, it } from "vitest";
import { approvalLimit, grniToClear, matchLine, needsApproval, parsePurchaseLines, poStatus, priceVarianceJournal, toBill, toReceive } from "../src/lib/hq/purchasing";
import { isBalanced, vatBoxes, type Balance } from "../src/lib/hq/books";

describe("approval", () => {
  it("defaults to SAR 5,000 for Horizon HQ and £1,000 for Matrix HQ, with VAT", () => {
    expect(approvalLimit("SAR", null)).toBe(500_000);
    expect(approvalLimit("GBP", undefined)).toBe(100_000);
    expect(approvalLimit("SAR", 1_000_000)).toBe(1_000_000);
  });
  it("needs the owner only over the limit", () => {
    expect(needsApproval(500_000, 500_000)).toBe(false);
    expect(needsApproval(500_001, 500_000)).toBe(true);
  });
});

describe("purchase lines", () => {
  it("works out each line and the totals on the server", () => {
    const r = parsePurchaseLines(JSON.stringify([
      { itemId: "nvr", description: "NVR", quantity: "2", unit: "1000", taxPct: "15" },
      { accountId: "acc", description: "Freight", quantity: 1, unit: "150.50", taxPct: "15" },
      { description: "", quantity: "1", unit: "" },
    ]), "SAR", true);
    expect("error" in r).toBe(false);
    if ("error" in r) return;
    expect(r.lines).toHaveLength(2);
    expect(r.netMinor).toBe(215_050);
    expect(r.taxMinor).toBe(30_000 + 2_258);
    expect(r.totalMinor).toBe(r.netMinor + r.taxMinor);
  });
  it("needs a catalogue item or a cost account on every line", () => {
    expect(parsePurchaseLines(JSON.stringify([{ description: "Cable", quantity: 1, unit: "10" }]), "SAR", true)).toEqual({ error: "Line 1: choose a catalogue item, or what the cost is for" });
  });
  it("drops VAT when VAT isn't charged", () => {
    const r = parsePurchaseLines(JSON.stringify([{ accountId: "a", description: "Thing", quantity: 1, unit: "100", taxPct: "20" }]), "GBP", false);
    expect("error" in r ? 1 : r.taxMinor).toBe(0);
  });
});

describe("purchase order status", () => {
  const l = (qty: number, received: number, billed: number) => ({ qty, received, billed });
  it("follows what's been received and billed", () => {
    expect(poStatus("DRAFT", [l(1000, 0, 0)])).toBe("DRAFT");
    expect(poStatus("APPROVED", [l(1000, 0, 0)])).toBe("APPROVED");
    expect(poStatus("SENT", [l(1000, 0, 0)])).toBe("SENT");
    expect(poStatus("SENT", [l(1000, 500, 0)])).toBe("PARTLY_RECEIVED");
    expect(poStatus("PARTLY_RECEIVED", [l(1000, 1000, 0), l(2000, 2000, 1000)])).toBe("RECEIVED");
    expect(poStatus("RECEIVED", [l(1000, 1000, 1000)])).toBe("CLOSED");
    // A bill or receipt undone on a closed order opens it again.
    expect(poStatus("CLOSED", [l(1000, 1000, 0)])).toBe("RECEIVED");
    expect(poStatus("CLOSED", [l(1000, 0, 0)])).toBe("SENT");
  });
  it("knows what's still to come and to bill", () => {
    expect(toReceive(l(5000, 2000, 0))).toBe(3000);
    expect(toBill(l(5000, 2000, 500))).toBe(1500);
  });
});

describe("the 3-way match", () => {
  const base = { name: "NVR", line: { qty: 5000, received: 3000, billed: 1000 }, poUnit: 100_000, tolerancePct: 0 };
  it("passes what's received, at the order's price or less", () => {
    expect(matchLine({ ...base, billQty: 2000, billUnit: 100_000 })).toEqual([]);
    expect(matchLine({ ...base, billQty: 1000, billUnit: 95_000 })).toEqual([]);
  });
  it("holds a bill for more than came in", () => {
    expect(matchLine({ ...base, billQty: 3000, billUnit: 100_000 })[0]).toMatch(/billed for 3, but only 2 received/);
  });
  it("holds a bill above the order's price, allowing the tolerance", () => {
    expect(matchLine({ ...base, billQty: 1000, billUnit: 101_000 })[0]).toMatch(/1.0% more than on the order/);
    expect(matchLine({ ...base, billQty: 1000, billUnit: 101_000, tolerancePct: 2 })).toEqual([]);
  });
});

describe("goods received not billed", () => {
  it("clears its share, and all of what's left on the last bill", () => {
    const l = { received: 3000, billed: 0, receivedBase: 300_001, billedBase: 0 };
    expect(grniToClear(l, 1000)).toBe(100_000);
    expect(grniToClear({ ...l, billed: 1000, billedBase: 100_000 }, 2000)).toBe(200_001);
    expect(grniToClear({ ...l, received: 0, receivedBase: 0 }, 1000)).toBe(0);
  });
  it("moves a price difference out of goods received not billed, both ways", () => {
    const up = priceVarianceJournal(500), down = priceVarianceJournal(-300);
    expect(isBalanced(up) && isBalanced(down)).toBe(true);
    expect(up.map((x) => ["key" in x.account ? x.account.key : "", x.debit, x.credit])).toEqual([["PRICE_VAR", 500, 0], ["GRNI", 0, 500]]);
    expect(down.map((x) => ["key" in x.account ? x.account.key : "", x.debit, x.credit])).toEqual([["GRNI", 300, 0], ["PRICE_VAR", 0, 300]]);
    expect(priceVarianceJournal(0)).toEqual([]);
  });
  it("counts the whole bill in UK VAT box 7, price difference or not", () => {
    const b = (code: string, key: string | null, type: Balance["type"], debit: number, credit: number): Balance =>
      ({ id: code, code, name: code, key, type, isBank: false, currency: "GBP", debit, credit, balance: type === "EXPENSE" ? debit - credit : credit - debit, foreign: 0 });
    // Goods booked at £1,000 billed at £1,050: the bill debits GRNI £1,050, the difference moves £50 to 5410.
    expect(vatBoxes([b("2150", "GRNI", "LIABILITY", 105_000, 5_000), b("5410", "PRICE_VAR", "EXPENSE", 5_000, 0)]).box7).toBe(1_050);
    // Billed at £980: GRNI debited £980 by the bill and £20 by the difference, 5410 credited £20.
    expect(vatBoxes([b("2150", "GRNI", "LIABILITY", 100_000, 0), b("5410", "PRICE_VAR", "EXPENSE", 0, 2_000)]).box7).toBe(980);
  });
});
