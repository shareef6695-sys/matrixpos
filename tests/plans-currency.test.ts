import { describe, expect, it } from "vitest";
import { billingCurrenciesFor, highlightsFor, planById, planPrice, PLANS } from "../src/lib/plans";

describe("plan prices by currency", () => {
  it("keeps pound prices in step with the plan list", () => {
    for (const p of PLANS) {
      expect(planPrice(p.id, "MONTHLY", "GBP")).toBe(p.monthlyPence);
      expect(planPrice(p.id, "YEARLY", "GBP")).toBe(p.yearlyPence);
    }
  });

  it("prices in riyals, dirhams and dollars", () => {
    expect(planPrice("BUSINESS", "MONTHLY", "SAR")).toBe(11900);
    expect(planPrice("BUSINESS", "YEARLY", "AED")).toBe(119000);
    expect(planPrice("STARTER", "MONTHLY", "USD")).toBe(1500);
  });

  it("falls back to pounds for a currency it doesn't bill in", () => {
    expect(planPrice("STARTER", "MONTHLY", "KWD")).toBe(1200);
  });

  it("offers the local currency first, then pounds and dollars", () => {
    expect(billingCurrenciesFor("SAR")).toEqual(["SAR", "GBP", "USD"]);
    expect(billingCurrenciesFor("AED")).toEqual(["AED", "GBP", "USD"]);
    expect(billingCurrenciesFor("GBP")).toEqual(["GBP", "USD"]);
    expect(billingCurrenciesFor("KWD")).toEqual(["GBP", "USD"]);
  });

  it("talks about the business's own VAT authority", () => {
    expect(highlightsFor(planById("STARTER"), "SA").join(" ")).toContain("ZATCA");
    expect(highlightsFor(planById("BUSINESS"), "AE").join(" ")).not.toContain("HMRC");
    expect(highlightsFor(planById("BUSINESS"), "GB")).toEqual(planById("BUSINESS").highlights);
  });
});
