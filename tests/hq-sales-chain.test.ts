import { describe, expect, it } from "vitest";
import { goodsOnInvoice, orderFitsQuote } from "../src/lib/hq/sales-chain";

const quote = {
  number: "MPQ-2026-AAAA",
  lines: [
    { itemId: "till", description: "Till terminal\nwith stand", quantity: "2", unitMinor: 50_000, discountPct: "0", taxPct: "15" },
    { itemId: null, description: "Installation", quantity: 1, unitMinor: 20_000, discountPct: 10, taxPct: 15 },
  ],
};
const line = (o: Partial<(typeof quote.lines)[number]>) => ({ ...quote.lines[0], ...o });

describe("an order keeps to its accepted quote", () => {
  it("takes the quote as it is", () => {
    expect(orderFitsQuote(quote, quote.lines)).toBeNull();
  });
  it("lets the client order part of it", () => {
    expect(orderFitsQuote(quote, [line({ quantity: 1 })])).toBeNull();
    expect(orderFitsQuote(quote, [line({ quantity: "1.5", description: "Till terminal" })])).toBeNull();
  });
  it("refuses more than was quoted, even split over two lines", () => {
    expect(orderFitsQuote(quote, [line({ quantity: 3 })])).toMatch(/has 2, so the order can't have more/);
    expect(orderFitsQuote(quote, [line({ quantity: 1 }), line({ quantity: "1.001" })])).toMatch(/can't have more/);
  });
  it("refuses a different price, discount or VAT", () => {
    expect(orderFitsQuote(quote, [line({ unitMinor: 49_999 })])).toMatch(/price, discount and VAT must stay/);
    expect(orderFitsQuote(quote, [line({ discountPct: 5 })])).toMatch(/must stay/);
    expect(orderFitsQuote(quote, [line({ taxPct: 0 })])).toMatch(/must stay/);
  });
  it("refuses anything that wasn't quoted", () => {
    expect(orderFitsQuote(quote, [line({ itemId: "printer", description: "Receipt printer" })])).toMatch(/isn't on quote MPQ-2026-AAAA/);
    expect(orderFitsQuote(quote, [{ ...quote.lines[1], description: "Training" }])).toMatch(/isn't on quote/);
  });
  it("matches a typed line by its first line, whatever the case", () => {
    expect(orderFitsQuote(quote, [{ ...quote.lines[1], description: "installation\nOn site" }])).toBeNull();
  });
});

describe("goods on a typed invoice", () => {
  it("are sent to their sales order", () => {
    expect(goodsOnInvoice([{ itemId: "till", description: "Till terminal" }], new Set(["till"]))).toMatch(/invoiced from its sales order once delivered/);
  });
  it("leave services and typed lines alone", () => {
    expect(goodsOnInvoice([{ itemId: "support", description: "Support" }, { itemId: null, description: "Call-out" }], new Set(["till"]))).toBeNull();
  });
});
