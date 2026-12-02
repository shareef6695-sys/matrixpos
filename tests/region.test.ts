import { describe, expect, it } from "vitest";
import { COUNTRIES, LAUNCHED_COUNTRIES, country, formatMoney, formatMoneyAr, parseMoney, regionFor, toDecimal, vatCodesFor, vatRatesFor } from "../src/lib/region";
import { priceBasket, cashSuggestions, type CartLine } from "../src/lib/pos/pricing";
import { checkSale, type ClaimedSale, type PricingData } from "../src/lib/pos/verify-sale";
import { localDate, localRange } from "../src/lib/dates";

describe("countries", () => {
  it("launches in the UK, Saudi Arabia and the UAE", () => {
    expect(LAUNCHED_COUNTRIES.map((c) => c.code)).toEqual(["GB", "SA", "AE"]);
  });

  it("applies each country's VAT rates", () => {
    expect(regionFor("GB").rates).toEqual({ STANDARD: 2000, REDUCED: 500, ZERO: 0, EXEMPT: 0 });
    expect(regionFor("SA").rates.STANDARD).toBe(1500);
    expect(regionFor("AE").rates.STANDARD).toBe(500);
    expect(regionFor("BH").rates.STANDARD).toBe(1000);
    expect(regionFor("OM").rates.STANDARD).toBe(500);
    expect(regionFor("QA").rates.STANDARD).toBe(0);
    expect(regionFor("KW").rates.STANDARD).toBe(0);
  });

  it("only offers VAT codes the country uses, and never undertaxes a stray code", () => {
    expect(vatCodesFor(COUNTRIES.SA)).toEqual(["STANDARD", "ZERO", "EXEMPT"]);
    expect(vatCodesFor(COUNTRIES.GB)).toContain("REDUCED");
    // A UK "reduced" product moved to Saudi Arabia is taxed at the standard 15%.
    expect(vatRatesFor(COUNTRIES.SA).REDUCED).toBe(1500);
  });

  it("sets currency and time zone from the country", () => {
    expect(regionFor("SA")).toMatchObject({ currency: "SAR", decimals: 2, timeZone: "Asia/Riyadh" });
    expect(regionFor("AE")).toMatchObject({ currency: "AED", decimals: 2, timeZone: "Asia/Dubai" });
    expect(regionFor("KW")).toMatchObject({ currency: "KWD", decimals: 3 });
    expect(regionFor(null)).toMatchObject({ country: "GB", currency: "GBP" });
    expect(country("xx").code).toBe("GB");
  });

  it("checks Saudi VAT numbers and UAE TRNs", () => {
    expect(COUNTRIES.SA.taxIdPattern.test("300000000000003")).toBe(true);
    expect(COUNTRIES.SA.taxIdPattern.test("123456789012345")).toBe(false);
    expect(COUNTRIES.AE.taxIdPattern.test("100000000000003")).toBe(true);
    expect(COUNTRIES.AE.taxIdPattern.test("10000000000000")).toBe(false);
  });
});

describe("money in any currency", () => {
  it("formats 2 and 3 decimal currencies", () => {
    expect(formatMoney(123456, "GBP")).toBe("£1,234.56");
    expect(formatMoney(123456, "SAR")).toBe("SAR 1,234.56");
    expect(formatMoney(-5, "AED")).toBe("-AED 0.05");
    expect(formatMoney(1234567, "KWD")).toBe("KWD 1,234.567");
    expect(formatMoneyAr(1150, "SAR")).toBe("11.50 ر.س");
    expect(toDecimal(1500, "SAR")).toBe("15.00");
    expect(toDecimal(-1500, "BHD")).toBe("-1.500");
  });

  it("parses amounts in the currency's minor units", () => {
    expect(parseMoney("12.5", "SAR")).toBe(1250);
    expect(parseMoney("SAR 1,234.50", "SAR")).toBe(123450);
    expect(parseMoney("1.25", "BHD")).toBe(1250);
    expect(parseMoney("1.2345", "BHD")).toBeNull();
    expect(parseMoney("99p", "GBP")).toBe(99);
    expect(parseMoney("99p", "SAR")).toBeNull();
  });

  it("suggests banknotes in the currency's main unit", () => {
    expect(cashSuggestions(1234)).toEqual([1234, 1500, 2000, 5000]);
    expect(cashSuggestions(1234, 3)).toEqual([1234, 5000, 10000, 20000]);
  });
});

describe("pricing a Saudi basket", () => {
  const sa = regionFor("SA");
  const line = (id: string, price: number, vatCode: CartLine["vatCode"] = "STANDARD", quantity = 1): CartLine => ({ lineId: id, productId: id, name: id, unit: "EACH", quantity, unitPricePence: price, vatCode });

  it("takes 15% VAT out of VAT-inclusive prices", () => {
    // Water SAR 11.50 inc. VAT is net 10.00 + VAT 1.50; a zero-rated line adds no VAT.
    const b = priceBasket([line("water", 1150), line("medicine", 2000, "ZERO")], [], new Date(), sa.rates);
    expect(b.totalPence).toBe(3150);
    expect(b.vatPence).toBe(150);
    expect(b.lines[0].vatRate).toBe(1500);
    expect(b.vat.map((v) => [v.vatCode, v.vatRate, v.netPence, v.vatPence])).toEqual([["STANDARD", 1500, 1000, 150], ["ZERO", 0, 2000, 0]]);
  });

  it("takes 5% VAT in the UAE", () => {
    const b = priceBasket([line("juice", 1050, "STANDARD", 2)], [], new Date(), regionFor("AE").rates);
    expect(b.vatPence).toBe(100);
  });

  it("the server re-checks a Saudi sale with the rates the till was given", () => {
    const pricing: PricingData = { products: { water: { name: "Water", price: 1150, vat: "STANDARD", unit: "EACH", plu: false } }, promotions: [], embeddedPrice: false, rates: sa.rates };
    const b = priceBasket([line("water", 1150)], [], new Date(), sa.rates);
    const sale: ClaimedSale = {
      kind: "SALE", createdAt: new Date().toISOString(), subtotalPence: b.subtotalPence, discountPence: 0, totalPence: b.totalPence, vatPence: b.vatPence, changePence: 0,
      lines: b.lines.map((l) => ({ productId: l.productId, name: "Water", quantity: 1, unit: "EACH", unitPricePence: 1150, grossPence: l.grossPence, discountPence: 0, netPence: l.netPence, vatCode: l.vatCode, vatRate: l.vatRate })),
      payments: [{ method: "CASH", amountPence: 1150 }],
    };
    const r = checkSale(sale, { pricing, canDiscount: false, canRefund: true });
    expect(r.vatPence).toBe(150);
    expect(r.lines[0].vatRate).toBe(1500);
    // The same sale priced at the UK's 20% would be refused.
    expect(() => checkSale(sale, { pricing: { ...pricing, rates: undefined }, canDiscount: false, canRefund: true })).toThrow();
  });
});

describe("shop-local days", () => {
  it("starts a Riyadh day at 21:00 UTC the evening before", () => {
    expect(localRange("2026-12-02", "2026-12-02", "Asia/Riyadh").gte.toISOString()).toBe("2026-12-01T21:00:00.000Z");
    expect(localRange("2026-12-02", "2026-12-02", "Asia/Dubai").lt.toISOString()).toBe("2026-12-02T20:00:00.000Z");
    expect(localDate(new Date("2026-12-01T22:30:00Z"), "Asia/Riyadh")).toBe("2026-12-02");
    expect(localDate(new Date("2026-12-01T22:30:00Z"))).toBe("2026-12-01");
  });
});
