import { describe, expect, it } from "vitest";
import { SALES_VAT_CODES, salesBox, salesVatCode } from "@/lib/hq/saudi-vat";
import { hqZatcaInput, lineCategory } from "@/lib/hq/zatca-doc";
import { buildInvoice, FIRST_PIH } from "@/lib/zatca/invoice";
import { certificateExpiry } from "@/lib/zatca/csr";

const line = (vatCode?: string) => ({ description: "x", quantity: 1, amountMinor: 100_00, taxPct: 0, vatCode });

describe("items that carry no VAT (VATEX codes)", () => {
  it("every code is unique and belongs to Z, E or O", () => {
    expect(new Set(SALES_VAT_CODES.map((c) => c.code)).size).toBe(SALES_VAT_CODES.length);
    for (const c of SALES_VAT_CODES) expect(["Z", "E", "O"]).toContain(c.category);
  });
  it("puts the item's code on the e-invoice line, whatever the client's country", () => {
    expect(lineCategory(line("VATEX-SA-29"), "Saudi Arabia")).toEqual({ category: "E", rateBp: 0, exemption: ["VATEX-SA-29", "Financial services mentioned in Article 29 of the VAT Regulations"] });
    expect(lineCategory(line("VATEX-SA-35"), "UAE").category).toBe("Z");
    expect(lineCategory(line("VATEX-SA-OOS"), "Saudi Arabia").category).toBe("O");
    // VAT charged always wins; an unknown code falls back to the old rule.
    expect(lineCategory({ ...line("VATEX-SA-29"), taxPct: 15 }, "SA").category).toBe("S");
    expect(lineCategory(line("NOPE"), "Saudi Arabia").category).toBe("O");
  });
  it("sends each to its box on the VAT return", () => {
    expect(salesBox(0, "SA", "VATEX-SA-29")).toBe(5);
    expect(salesBox(0, "SA", "VATEX-SA-35")).toBe(3);
    expect(salesBox(0, "SA", "VATEX-SA-HEA")).toBe(2);
    expect(salesBox(0, "GB", "VATEX-SA-33")).toBe(4);
    expect(salesBox(0, "SA", "VATEX-SA-OOS")).toBeNull();
    expect(salesBox(15, "SA", "VATEX-SA-29")).toBe(1);
    expect(salesBox(0, "SA")).toBe(3);
    expect(salesVatCode("x")).toBeNull();
  });
  it("builds an invoice with one tax subtotal per category and reason, adding up", () => {
    const input = hqZatcaInput({
      kind: "INVOICE", number: "INV-1", uuid: "u", issuedAt: new Date("2026-12-06T08:00:00Z"), icv: 1, pih: FIRST_PIH,
      seller: { name: "S", vatNumber: "399999999900003", crn: "1", address: { street: "a", building: "1234", district: "d", city: "c", postalCode: "12345" } },
      client: { name: "Co", isCompany: true, vatNumber: "300000000000003", country: "SA", addressLine1: "a", buildingNo: "1234", district: "d", town: "c", postcode: "12345" },
      currency: "SAR", sarRate: 1, totalMinor: 115_00 + 200_00 + 50_00,
      lines: [{ description: "Build", quantity: 1, amountMinor: 100_00, taxPct: 15 }, { ...line("VATEX-SA-29"), amountMinor: 200_00 }, { ...line("VATEX-SA-OOS"), amountMinor: 50_00 }],
    });
    const doc = buildInvoice(input);
    expect(doc.totals.categories.map((c) => [c.category, c.taxable, c.vat])).toEqual([["S", 100_00, 15_00], ["E", 200_00, 0], ["O", 50_00, 0]]);
    expect(doc.totals.rounding).toBe(0);
    const xml = doc.render("", "");
    expect(xml).toContain("<cbc:TaxExemptionReasonCode>VATEX-SA-29</cbc:TaxExemptionReasonCode>");
    expect(xml).toContain("<cbc:TaxExemptionReasonCode>VATEX-SA-OOS</cbc:TaxExemptionReasonCode>");
  });
});

describe("ZATCA certificate expiry", () => {
  it("is null for something that isn't a certificate", () => {
    expect(certificateExpiry("bm90IGEgY2VydA==")).toBeNull();
  });
});

describe("ZATCA sandbox findings", () => {
  it("keeps a zone-less IssueDate+IssueTime stamp as it is in the QR (KSA-25)", async () => {
    const { zatcaTime } = await import("@/lib/zatca/qr");
    expect(zatcaTime("2026-12-06T06:25:32")).toBe("2026-12-06T06:25:32");
    expect(zatcaTime("2026-12-06T06:25:32.120Z")).toBe("2026-12-06T06:25:32Z");
  });

  it("gives one zero-rated breakdown for exports of goods and services together (BR-Z-08)", async () => {
    const { zatcaTotals } = await import("@/lib/zatca/invoice");
    const t = zatcaTotals({
      totalHalalas: 300000,
      lines: [
        { name: "a", quantity: 10.5, unit: "PCE", grossHalalas: 0, netHalalas: 200000, category: "Z", rateBp: 0, exemption: ["VATEX-SA-33", "Export of services"] },
        { name: "b", quantity: 2, unit: "PCE", grossHalalas: 0, netHalalas: 100000, category: "Z", rateBp: 0, exemption: ["VATEX-SA-32", "Export of goods"] },
      ],
    });
    expect(t.categories).toHaveLength(1);
    expect(t.categories[0].taxable).toBe(300000);
  });

  it("identifies a client abroad without a VAT number by its company number (BR-KSA-81)", async () => {
    const { hqZatcaInput } = await import("@/lib/hq/zatca-doc");
    const inv = hqZatcaInput({
      kind: "INVOICE", number: "HQ-1", uuid: "u", issuedAt: new Date(), icv: 1, pih: "p",
      seller: { name: "S", vatNumber: "399999999900003", crn: "1", address: { street: "s", building: "1234", district: "d", city: "c", postalCode: "12345" } },
      client: { name: "UK Ltd", isCompany: true, companyNo: "01234567", country: "United Kingdom", addressLine1: "1 High St", town: "London" },
      currency: "SAR", sarRate: 1, totalMinor: 100, lines: [{ description: "x", quantity: 1, amountMinor: 100, taxPct: 0 }],
    });
    expect(inv.buyer?.id).toEqual({ scheme: "OTH", value: "01234567" });
  });
});
