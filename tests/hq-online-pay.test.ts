import { describe, expect, it } from "vitest";
import { chargeAmount, gatewayMinor, minPart, payable, payLink } from "@/lib/hq/online-pay";
import { shareText } from "@/lib/hq/share";

describe("invoice payment links", () => {
  it("only sent invoices with something left can be paid", () => {
    expect(payable("SENT", 1000, 0)).toBe(true);
    expect(payable("PARTIAL", 1000, 400)).toBe(true);
    expect(payable("PAID", 1000, 1000)).toBe(false);
    expect(payable("PARTIAL", 1000, 1000)).toBe(false);
    expect(payable("DRAFT", 1000, 0)).toBe(false);
    expect(payable("VOID", 1000, 0)).toBe(false);
  });

  it("charges everything left unless part payments are on", () => {
    expect(chargeAmount({ left: 12050, currency: "GBP", allowPart: false })).toBe(12050);
    // A typed amount is ignored when part payments are off.
    expect(chargeAmount({ left: 12050, currency: "GBP", allowPart: false, typed: "10" })).toBe(12050);
    expect(chargeAmount({ left: 0, currency: "GBP", allowPart: false })).toMatch(/Nothing is left/);
  });

  it("takes a part payment within what's left", () => {
    expect(chargeAmount({ left: 500000, currency: "SAR", allowPart: true, typed: "1,000.50" })).toBe(100050);
    expect(chargeAmount({ left: 500000, currency: "SAR", allowPart: true, typed: "" })).toBe(500000);
    expect(chargeAmount({ left: 50000, currency: "SAR", allowPart: true, typed: "600" })).toMatch(/more than is left/);
    expect(chargeAmount({ left: 50000, currency: "SAR", allowPart: true, typed: "abc" })).toMatch(/Enter the amount/);
    expect(chargeAmount({ left: 50000, currency: "SAR", allowPart: true, typed: "0.50" })).toMatch(/too small/);
    // Less than 1 left: that is the smallest part.
    expect(minPart(40, "GBP")).toBe(40);
  });

  it("rounds 3-decimal currencies down to whole tens of fils", () => {
    expect(gatewayMinor(12345, "KWD")).toBe(12340);
    expect(gatewayMinor(12345, "GBP")).toBe(12345);
    expect(chargeAmount({ left: 5, currency: "BHD", allowPart: false })).toMatch(/too small/);
  });

  it("builds the link from the site address and the invoice's secret", () => {
    expect(payLink("https://hq.example.com/", "abc")).toBe("https://hq.example.com/pay/abc");
  });

  it("puts the payment link in WhatsApp messages for unpaid invoices only", () => {
    const base = { kind: "invoice" as const, number: "INV-1", to: "Sam", amount: "£10.00", from: "Matrix", link: "https://x/i/t" };
    expect(shareText({ ...base, payLink: "https://x/pay/t" })).toContain("Pay online by card: https://x/pay/t");
    expect(shareText({ ...base, paid: true, payLink: "https://x/pay/t" })).not.toContain("/pay/");
    expect(shareText(base)).not.toContain("Pay online");
  });
});
