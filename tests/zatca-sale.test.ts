import { describe, expect, it } from "vitest";
import { saleInvoiceInput, validVatReason, vatReasonsFor, type SaleForInvoice } from "@/lib/zatca/sale";
import { buildInvoice, FIRST_PIH } from "@/lib/zatca/invoice";

const seller = { name: "S", vatNumber: "300000000000003", crn: "1", address: { street: "a", building: "1234", district: "d", city: "c", postalCode: "12345" } };
const chain = { uuid: "u", icv: 1, pih: FIRST_PIH, seller };
const line = { name: "Gold bar", quantity: 1, unit: "EACH" as const, netPence: 100_00, vatCode: "ZERO", vatRate: 0 };
const sale = (over: Partial<SaleForInvoice> = {}): SaleForInvoice => ({
  id: "s", receiptNo: "RUH1-1-000001", kind: "SALE", createdAt: new Date("2026-12-25T09:00:00Z"), totalPence: 100_00,
  lines: [{ ...line, vatReason: "VATEX-SA-36" }], payments: [{ method: "CASH", amountPence: 100_00 }], ...over,
});

describe("a till sale as a ZATCA invoice", () => {
  it("gives the product's own reason for charging no VAT", () => {
    const xml = buildInvoice(saleInvoiceInput(sale(), chain)).render("", "");
    expect(xml).toContain("<cbc:TaxExemptionReasonCode>VATEX-SA-36</cbc:TaxExemptionReasonCode>");
    expect(xml).toContain("<cbc:TaxExemptionReason>Qualifying metals</cbc:TaxExemptionReason>");
    expect(xml).not.toContain("Medicines");
  });

  it("leaves out a reason that's missing or belongs to another VAT code", () => {
    for (const vatReason of [null, "VATEX-SA-29", "nonsense"]) expect(saleInvoiceInput(sale({ lines: [{ ...line, vatReason }] }), chain).lines[0].exemption).toBeUndefined();
    expect(saleInvoiceInput(sale({ lines: [{ ...line, vatCode: "STANDARD", vatRate: 1500, vatReason: "VATEX-SA-36" }] }), chain).lines[0].exemption).toBeUndefined();
  });

  it("turns a refund into a credit note with positive amounts", () => {
    const i = saleInvoiceInput(sale({ kind: "REFUND", totalPence: -100_00, originalReceiptNo: "RUH1-1-000000", lines: [{ ...line, quantity: -1, netPence: -100_00, vatReason: "VATEX-SA-36" }] }), chain);
    expect(i).toMatchObject({ kind: "CREDIT_NOTE", billingReference: "RUH1-1-000000", totalHalalas: 100_00 });
    expect(i.lines[0]).toMatchObject({ quantity: 1, grossHalalas: 100_00 });
  });
});

describe("reasons for charging no VAT", () => {
  it("offers only the ones that fit the VAT code", () => {
    expect(vatReasonsFor("STANDARD")).toEqual([]);
    expect(vatReasonsFor("ZERO").every((r) => r.category === "Z")).toBe(true);
    expect(vatReasonsFor("EXEMPT").every((r) => r.category === "E")).toBe(true);
    expect(validVatReason("ZERO", " vatex-sa-35 ")).toBe("VATEX-SA-35");
    expect(validVatReason("EXEMPT", "VATEX-SA-35")).toBeNull();
  });

  it("leaves out education and healthcare, which ZATCA rejects without the buyer's national ID", () => {
    for (const code of ["VATEX-SA-EDU", "VATEX-SA-HEA"]) expect(validVatReason("ZERO", code)).toBeNull();
  });
});
