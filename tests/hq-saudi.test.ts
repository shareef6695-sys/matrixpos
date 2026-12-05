import { generateKeyPairSync, sign } from "node:crypto";
import { describe, expect, it } from "vitest";
import { hqBaseFrom } from "@/lib/hq/base";
import { toBaseMinor, currenciesFrom } from "@/lib/hq/money";
import { HQ_CHART, HQ_CHART_SA, chartFor, invoiceJournal, isBalanced, receiptJournal, reverseChargeJournal } from "@/lib/hq/books";
import {
  isSaudi, linesCarryVat, purchaseBox, reverseChargeVat, salesBox, saudiVatPeriods, saudiVatReturn, zakatDeadline, zakatEstimate, type SaVatEntry,
} from "@/lib/hq/saudi-vat";
import { buyerProblems, countryCode, hqZatcaInput, lineCategory } from "@/lib/hq/zatca-doc";
import { buildInvoice, FIRST_PIH, zatcaTotals } from "@/lib/zatca/invoice";
import { signInvoice } from "@/lib/zatca/sign";
import { readZatcaQr } from "@/lib/zatca/qr";
import { bits, ctx, int, oid, printable, seq, set, utf8 } from "@/lib/zatca/der";

describe("HQ base currency", () => {
  it("is SAR on Riyadh time for Horizon HQ and GBP on London time for Matrix HQ", () => {
    expect(hqBaseFrom({ SELLER_COUNTRY: "SA" })).toMatchObject({ currency: "SAR", timeZone: "Asia/Riyadh", taxAuthority: "ZATCA" });
    expect(hqBaseFrom({ MATRIXPOS_REGION: "GCC" }).currency).toBe("SAR");
    expect(hqBaseFrom({}).currency).toBe("GBP");
    expect(hqBaseFrom({ MATRIXPOS_REGION: "GCC", SELLER_COUNTRY: "GB" }).currency).toBe("GBP");
  });
  it("starts VAT on new lines at the country's standard rate", () => {
    expect(hqBaseFrom({ SELLER_COUNTRY: "SA" })).toMatchObject({ vatRate: 15, vatRates: [15, 0] });
    expect(hqBaseFrom({ MATRIXPOS_REGION: "GCC" }).vatRate).toBe(15);
    expect(hqBaseFrom({})).toMatchObject({ vatRate: 20, vatRates: [20, 5, 0] });
  });
  it("keeps VAT off the lines of zero-rated, exempt, out of scope and reverse charge bills", () => {
    expect(linesCarryVat("STANDARD")).toBe(true);
    expect(linesCarryVat("IMPORT")).toBe(true);
    expect(linesCarryVat(undefined)).toBe(true);
    for (const t of ["ZERO", "EXEMPT", "OUT_OF_SCOPE", "REVERSE_CHARGE"]) expect(linesCarryVat(t)).toBe(false);
  });
  it("converts to the base currency's minor units", () => {
    expect(toBaseMinor(10_000, "USD", 0.2667, "SAR")).toBe(37_495); // $100 at 1 SAR = 0.2667 USD
    expect(toBaseMinor(1000, "KWD", 0.0819, "SAR")).toBe(1221); // 1.000 KWD has three decimals
    expect(toBaseMinor(500, "SAR", 1, "SAR")).toBe(500);
    expect(currenciesFrom("SAR")[0]).toBe("SAR");
  });
  it("posts a USD invoice and its payment in SAR, with the exchange difference", () => {
    const inv = invoiceJournal({ base: "SAR", currency: "USD", perGbp: 0.2667, totalMinor: 11_500, taxMinor: 1500, lines: [{ account: { key: "SALES" }, amountMinor: 10_000 }] });
    expect(isBalanced(inv)).toBe(true);
    expect(inv[0]).toMatchObject({ debit: 43_120 });
    const pay = receiptJournal({ base: "SAR", amountMinor: 11_500, currency: "USD", invoicePerGbp: 0.2667, gbpPence: 43_000, bank: { key: "BANK" }, bankForeignMinor: 43_000 });
    expect(isBalanced(pay)).toBe(true);
  });
});

describe("Saudi chart of accounts", () => {
  it("has every automatic account the UK chart has, bar each country's own payroll accounts", () => {
    // UK pensions are only in the UK books; allowances and end-of-service benefit only in the Saudi ones.
    const own = new Set(["PENSION_EXP", "PENSION_OWED", "ALLOWANCES", "EOSB", "EOSB_EXP"]);
    const keys = (c: typeof HQ_CHART) => c.map((a) => a.key).filter((k) => k && !own.has(k)).sort();
    expect(keys(HQ_CHART_SA)).toEqual(keys(HQ_CHART));
    expect(HQ_CHART.filter((a) => a.key && own.has(a.key)).map((a) => a.key).sort()).toEqual(["PENSION_EXP", "PENSION_OWED"]);
    expect(HQ_CHART_SA.filter((a) => a.key && own.has(a.key)).map((a) => a.key).sort()).toEqual(["ALLOWANCES", "EOSB", "EOSB_EXP"]);
    expect(new Set(HQ_CHART_SA.map((a) => a.code)).size).toBe(HQ_CHART_SA.length);
    expect(chartFor("SA").find((a) => a.key === "CT_EXPENSE")?.name).toBe("Zakat");
  });
  it("posts the reverse charge both ways", () => {
    const j = reverseChargeJournal(1500);
    expect(isBalanced(j)).toBe(true);
    expect(j).toHaveLength(2);
  });
});

describe("Saudi VAT return", () => {
  it("puts sales and purchases in ZATCA's boxes", () => {
    expect(salesBox(15, "Saudi Arabia")).toBe(1);
    expect(salesBox(0, "KSA")).toBe(3);
    expect(salesBox(0, "United Arab Emirates")).toBe(4);
    expect(purchaseBox("STANDARD", 15)).toBe(7);
    expect(purchaseBox("STANDARD", 0)).toBeNull();
    expect(purchaseBox("REVERSE_CHARGE", 0)).toBe(9);
    expect(purchaseBox("IMPORT", 15)).toBe(8);
    expect(purchaseBox("OUT_OF_SCOPE", 15)).toBeNull();
    expect(isSaudi("المملكة العربية السعودية")).toBe(true);
    expect(reverseChargeVat(10_000)).toBe(1500);
  });
  it("works out boxes 6, 12, 13 and 16, with the reverse charge netting off", () => {
    const e: SaVatEntry[] = [
      { side: "SALE", box: 1, net: 100_000, vat: 15_000 },
      { side: "SALE", box: 1, net: -10_000, vat: -1500 }, // a credit note
      { side: "SALE", box: 4, net: 50_000, vat: 0 },
      { side: "PURCHASE", box: 7, net: 20_000, vat: 3000 },
      { side: "PURCHASE", box: 9, net: 10_000, vat: 1500 },
    ];
    const r = saudiVatReturn(e, { corrections: 200, carriedForward: 1000 });
    expect(r.totalSales).toEqual({ amount: 140_000, vat: 13_500 });
    expect(r.totalPurchases).toEqual({ amount: 30_000, vat: 4500 });
    expect(r.reverseChargeDue).toBe(1500);
    expect(r.vatDue).toBe(10_500); // 13,500 + 1,500 owed - 4,500 reclaimed
    expect(r.net).toBe(9700);
    expect(saudiVatReturn([], { corrections: 900_000 }).corrections).toBe(500_000);
  });
  it("lists quarterly and monthly periods, due at the end of the next month", () => {
    const q = saudiVatPeriods("2026-02-10", 3, "2026-08-01");
    expect(q).toEqual([
      { start: "2026-02-10", end: "2026-03-31", due: "2026-04-30" },
      { start: "2026-04-01", end: "2026-06-30", due: "2026-07-31" },
      { start: "2026-07-01", end: "2026-09-30", due: "2026-10-31" },
    ]);
    const m = saudiVatPeriods("2026-11-01", 1, "2027-01-05");
    expect(m.map((p) => p.due)).toEqual(["2026-12-31", "2027-01-31", "2027-02-28"]);
  });
});

describe("Zakat", () => {
  it("is 2.5% of the Zakat base, scaled for a Gregorian year, never on less than the profit", () => {
    const z = zakatEstimate({ equity: 100_000_00, longTermLiabilities: 20_000_00, fixedAssets: 30_000_00, profit: 10_000_00, days: 365 });
    expect(z.base).toBe(90_000_00);
    expect(z.zakat).toBe(Math.round(90_000_00 * 0.025 * (365 / 354)));
    expect(zakatEstimate({ equity: 0, longTermLiabilities: 0, fixedAssets: 50_000_00, profit: 40_000_00 }).base).toBe(40_000_00);
    expect(zakatEstimate({ equity: -5, longTermLiabilities: 0, fixedAssets: 0, profit: -10 }).zakat).toBe(0);
  });
  it("is due 120 days after the year end", () => {
    expect(zakatDeadline("2026-12-31")).toBe("2027-04-30");
  });
});

/** A self-signed secp256k1 certificate standing in for ZATCA's CSID. */
function testCsid() {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "secp256k1" });
  const alg = seq(oid("1.2.840.10045.4.3.2"));
  const name = seq(set(seq(oid("2.5.4.3"), utf8("TSZEINVOICE-SubCA-1"))), set(seq(oid("2.5.4.6"), printable("SA"))));
  const time = (d: string) => Buffer.from([0x17, d.length, ...Buffer.from(d)]);
  const tbs = seq(ctx(0, int(2)), int(0x7654321), alg, name, seq(time("260101000000Z"), time("360101000000Z")), name, publicKey.export({ type: "spki", format: "der" }) as Buffer);
  return { certificate: seq(tbs, alg, bits(sign("sha256", tbs, privateKey))).toString("base64"), privateKeyPem: privateKey.export({ type: "sec1", format: "pem" }).toString() };
}

describe("ZATCA e-invoices for HQ documents", () => {
  const seller = { name: "مؤسسة الأفق لحلول الأعمال", vatNumber: "300000000000003", crn: "1010999999", address: { street: "Olaya St", building: "1234", district: "Al Olaya", city: "Riyadh", postalCode: "12211" } };
  const client = { name: "Al Noor Trading", isCompany: true, vatNumber: "311111111111113", country: "Saudi Arabia", addressLine1: "King Fahd Rd", buildingNo: "4321", district: "Al Malaz", town: "Riyadh", postcode: "12345" };

  it("tells countries apart", () => {
    expect(countryCode("Saudi Arabia")).toBe("SA");
    expect(countryCode("United Arab Emirates")).toBe("AE");
    expect(countryCode("UK")).toBe("GB");
    expect(countryCode("United Kingdom")).toBe("GB");
    expect(countryCode("")).toBeNull();
  });
  it("lists what a B2B client is missing", () => {
    expect(buyerProblems(client)).toEqual([]);
    expect(buyerProblems({ ...client, buildingNo: "12", district: "" })).toEqual(["the client's 4-digit building number", "the client's district"]);
    expect(buyerProblems({ name: "Walk-in", isCompany: false })).toEqual([]);
  });
  it("chooses the VAT category: standard, export or not subject", () => {
    expect(lineCategory({ description: "x", quantity: 1, amountMinor: 1, taxPct: 15 }, "SA")).toEqual({ category: "S", rateBp: 1500 });
    expect(lineCategory({ description: "x", quantity: 1, amountMinor: 1, taxPct: 0 }, "UAE").exemption?.[0]).toBe("VATEX-SA-33");
    expect(lineCategory({ description: "x", quantity: 1, amountMinor: 1, taxPct: 0, goods: true }, "Oman").exemption?.[0]).toBe("VATEX-SA-32");
    expect(lineCategory({ description: "x", quantity: 1, amountMinor: 1, taxPct: 0 }, "Saudi Arabia").category).toBe("O");
  });
  it("makes a standard invoice from net prices that ZATCA's totals agree with", () => {
    const input = hqZatcaInput({
      kind: "INVOICE", number: "MPI-2026-K7Q3M", uuid: "9b8f1a10-1111-4222-8333-444455556666", issuedAt: new Date("2026-12-04T10:00:00Z"), icv: 7, pih: FIRST_PIH,
      seller, client, currency: "SAR", sarRate: 1, totalMinor: 230_000,
      lines: [{ description: "POS setup", quantity: 1, amountMinor: 150_000, taxPct: 15 }, { description: "Training (hours)", quantity: 2.5, amountMinor: 50_000, taxPct: 15 }],
    });
    expect(input.profile).toBe("STANDARD");
    const t = zatcaTotals(input);
    expect(t).toMatchObject({ lineExtension: 200_000, vat: 30_000, taxInclusive: 230_000, rounding: 0 });
    const xml = buildInvoice(input).render("", "");
    expect(xml).toContain('<cbc:InvoiceTypeCode name="0100000">388</cbc:InvoiceTypeCode>');
    expect(xml).toContain("<cbc:BuildingNumber>4321</cbc:BuildingNumber>");
    expect(xml).toContain("<cbc:CompanyID>311111111111113</cbc:CompanyID>");
    const signed = signInvoice(input, testCsid());
    const qr = readZatcaQr(signed.qr);
    expect(qr[4]).toBe("2300.00");
    expect(qr[5]).toBe("300.00");
  });
  it("makes a credit note against the invoice, and exports in another currency with the VAT total in SAR", () => {
    const cn = hqZatcaInput({
      kind: "CREDIT_NOTE", number: "MPC-2026-ABCDE", uuid: "u", issuedAt: new Date(), icv: 8, pih: FIRST_PIH, seller, client, currency: "SAR", sarRate: 1,
      totalMinor: 11_500, billingReference: "MPI-2026-K7Q3M", reason: "Discount agreed", lines: [{ description: "Credit", quantity: 1, amountMinor: 10_000, taxPct: 15 }],
    });
    expect(cn).toMatchObject({ kind: "CREDIT_NOTE", billingReference: "MPI-2026-K7Q3M", reason: "Discount agreed" });
    const exp = hqZatcaInput({
      kind: "INVOICE", number: "MPI-2026-USD01", uuid: "u2", issuedAt: new Date(), icv: 9, pih: FIRST_PIH, seller,
      client: { name: "Gulf Co", isCompany: true, country: "United Arab Emirates", addressLine1: "Sheikh Zayed Rd", town: "Dubai" },
      currency: "USD", sarRate: 3.75, totalMinor: 100_000, lines: [{ description: "Licence", quantity: 1, amountMinor: 100_000, taxPct: 0 }],
    });
    const xml = buildInvoice(exp).render("", "");
    expect(xml).toContain("<cbc:DocumentCurrencyCode>USD</cbc:DocumentCurrencyCode>");
    expect(xml).toContain("<cbc:TaxExemptionReasonCode>VATEX-SA-33</cbc:TaxExemptionReasonCode>");
    expect(xml).toContain('<cbc:LineExtensionAmount currencyID="USD">1000.00</cbc:LineExtensionAmount>');
    expect(xml).toContain("<cbc:IdentificationCode>AE</cbc:IdentificationCode>");
  });
  it("gives a simplified invoice to a person without a VAT number", () => {
    const i = hqZatcaInput({ kind: "INVOICE", number: "n", uuid: "u", issuedAt: new Date(), icv: 1, pih: FIRST_PIH, seller, client: { name: "Ahmed", isCompany: false, country: "SA" }, currency: "SAR", sarRate: 1, totalMinor: 1150, lines: [{ description: "Repair", quantity: 1, amountMinor: 1000, taxPct: 15 }] });
    expect(i.profile).toBe("SIMPLIFIED");
    expect(buildInvoice(i).render("", "")).toContain('name="0200000"');
  });
});
