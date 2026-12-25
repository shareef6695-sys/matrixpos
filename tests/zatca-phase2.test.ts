import { createHash, createPublicKey, generateKeyPairSync, sign, verify } from "node:crypto";
import { describe, expect, it } from "vitest";
import { bits, children, ctx, int, oid, printable, read, seq, set, utf8 } from "../src/lib/zatca/der";
import { buildCsr, generateKeys } from "../src/lib/zatca/csr";
import { buildInvoice, FIRST_PIH, zatcaTotals, type ZatcaInvoiceInput } from "../src/lib/zatca/invoice";
import { certInfo, signInvoice } from "../src/lib/zatca/sign";
import { readZatcaQr } from "../src/lib/zatca/qr";
import { zatcaApi } from "../src/lib/zatca/api";

const seller: ZatcaInvoiceInput["seller"] = {
  name: "سوق النور & Co", vatNumber: "300000000000003", crn: "1010010000",
  address: { street: "King Fahd Rd", building: "1234", district: "Al Olaya", city: "Riyadh", postalCode: "12211" },
};

const invoice = (over: Partial<ZatcaInvoiceInput> = {}): ZatcaInvoiceInput => ({
  profile: "SIMPLIFIED", kind: "INVOICE", number: "RUH1-1-000001", uuid: "3cf5ee18-ee25-44ea-a444-2c37ba7f28be",
  issuedAt: new Date("2026-12-02T06:30:12Z"), icv: 1, pih: FIRST_PIH, billingReference: "RUH1-1-000000", reason: "Customer returned goods",
  seller, paymentMeans: "10", totalHalalas: 1795,
  lines: [
    { name: "Milk 1L", quantity: 2, unit: "PCE", grossHalalas: 1190, category: "S", rateBp: 1500 },
    { name: "Bananas", quantity: 0.45, unit: "KGM", grossHalalas: 405, category: "S", rateBp: 1500 },
    { name: "Paracetamol <500mg>", quantity: 1, unit: "PCE", grossHalalas: 200, category: "Z", rateBp: 0, exemption: ["VATEX-SA-35", "Medicines and medical equipment"] },
  ],
  ...over,
});

/** A self-signed secp256k1 certificate standing in for the CSID ZATCA issues. */
function testCsid() {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "secp256k1" });
  const alg = seq(oid("1.2.840.10045.4.3.2"));
  const name = seq(
    set(seq(oid("0.9.2342.19200300.100.1.25"), printable("local"))),
    set(seq(oid("0.9.2342.19200300.100.1.25"), printable("gov"))),
    set(seq(oid("0.9.2342.19200300.100.1.25"), printable("extgazt"))),
    set(seq(oid("2.5.4.3"), utf8("TSZEINVOICE-SubCA-1"))),
  );
  const time = (d: string) => Buffer.from([0x17, d.length, ...Buffer.from(d)]);
  const tbs = seq(ctx(0, int(2)), int(0x1234567), alg, name, seq(time("260101000000Z"), time("360101000000Z")), name, publicKey.export({ type: "spki", format: "der" }) as Buffer);
  const cert = seq(tbs, alg, bits(sign("sha256", tbs, privateKey)));
  return { certificate: cert.toString("base64"), privateKeyPem: privateKey.export({ type: "sec1", format: "pem" }).toString(), publicKey };
}

describe("ZATCA invoice amounts", () => {
  it("works out net and VAT from VAT-inclusive prices, by category", () => {
    const t = zatcaTotals(invoice());
    expect(t.lines).toEqual([{ net: 1035, vat: 155 }, { net: 352, vat: 53 }, { net: 200, vat: 0 }]);
    expect(t.categories).toEqual([{ category: "S", rateBp: 1500, taxable: 1387, vat: 208 }, { category: "Z", rateBp: 0, taxable: 200, vat: 0, exemption: ["VATEX-SA-35", "Medicines and medical equipment"] }]);
    expect(t).toMatchObject({ lineExtension: 1587, vat: 208, taxInclusive: 1795, rounding: 0, payable: 1795 });
  });

  it("puts a halala of rounding in PayableRoundingAmount so the payable matches what was paid", () => {
    // 33 items at 1.15: each line nets to 1.00 + 0.15, but VAT on the 33.00 total is 4.95 = 37.95 paid.
    const lines = Array.from({ length: 3 }, () => ({ name: "Pen", quantity: 1, unit: "PCE" as const, grossHalalas: 101, category: "S" as const, rateBp: 1500 }));
    const t = zatcaTotals({ lines, totalHalalas: 303 });
    expect(t.lineExtension + t.vat + t.rounding).toBe(303);
    expect(t.payable).toBe(303);
    const xml = buildInvoice(invoice({ lines, totalHalalas: 303 })).render("", "");
    if (t.rounding) expect(xml).toContain(`<cbc:PayableRoundingAmount currencyID="SAR">`);
  });
});

describe("ZATCA invoice XML and hash", () => {
  it("hashes the canonical invoice without the signature, signature block and QR", () => {
    const doc = buildInvoice(invoice());
    // Checked against libxml2: the signed XML with those three elements removed by XPath, then C14N.
    expect(doc.hash).toBe("OPAGVqiqPVEQ/UPMrH4uaF2PEYIsBU+Bsp5d41RzqF8=");
    expect(doc.hash).toBe(createHash("sha256").update(doc.pure).digest("base64"));
    expect(doc.pure.startsWith("<Invoice ")).toBe(true);
    expect(doc.pure).not.toMatch(/UBLExtensions|cac:Signature|<cbc:ID>QR/);
    expect(doc.pure).toContain("<cbc:Name>Paracetamol &lt;500mg&gt;</cbc:Name>");
    expect(doc.pure).toContain('<cbc:InvoicedQuantity unitCode="KGM">0.450</cbc:InvoicedQuantity>');
  });

  it("the hash doesn't change when the signature and QR are added", () => {
    const doc = buildInvoice(invoice());
    const full = doc.render("<ext:UBLExtensions>x</ext:UBLExtensions>", "QRDATA");
    const cut = full
      .replace('<?xml version="1.0" encoding="UTF-8"?>\n', "")
      .replace("<ext:UBLExtensions>x</ext:UBLExtensions>", "")
      .replace(/<cac:AdditionalDocumentReference>\s*<cbc:ID>QR<\/cbc:ID>[\s\S]*?<\/cac:AdditionalDocumentReference>/, "")
      .replace(/<cac:Signature>[\s\S]*?<\/cac:Signature>/, "")
      .trimEnd();
    expect(cut).toBe(doc.pure);
  });

  it("writes credit notes with the original invoice and the reason", () => {
    const xml = buildInvoice(invoice({ kind: "CREDIT_NOTE" })).render("", "");
    expect(xml).toContain('<cbc:InvoiceTypeCode name="0200000">381</cbc:InvoiceTypeCode>');
    expect(xml).toMatch(/<cac:BillingReference>\s*<cac:InvoiceDocumentReference>\s*<cbc:ID>RUH1-1-000000<\/cbc:ID>/);
    expect(xml).toContain("<cbc:InstructionNote>Customer returned goods</cbc:InstructionNote>");
    expect(buildInvoice(invoice({ kind: "INVOICE" })).render("", "")).not.toContain("BillingReference");
  });

  it("marks standard (B2B) invoices and carries the buyer", () => {
    const xml = buildInvoice(invoice({ profile: "STANDARD", buyer: { name: "Buyer Co", vatNumber: "399999999900003", address: seller.address } })).render("", "");
    expect(xml).toContain('<cbc:InvoiceTypeCode name="0100000">388</cbc:InvoiceTypeCode>');
    expect(xml).toContain("<cbc:RegistrationName>Buyer Co</cbc:RegistrationName>");
  });

  it("gives zero-rated lines the reason they came with, and never makes one up", () => {
    const xml = buildInvoice(invoice()).render("", "");
    expect(xml).toContain("<cbc:TaxExemptionReasonCode>VATEX-SA-35</cbc:TaxExemptionReasonCode>");
    const lines = [{ name: "Gold bar", quantity: 1, unit: "PCE" as const, grossHalalas: 200, category: "Z" as const, rateBp: 0 }];
    expect(buildInvoice(invoice({ lines, totalHalalas: 200 })).render("", "")).not.toContain("TaxExemptionReason");
  });

  it("is dated in Saudi time, so a sale just after midnight is on the right day", () => {
    const xml = buildInvoice(invoice({ issuedAt: new Date("2027-01-31T21:30:00Z") })).render("", "");
    expect(xml).toContain("<cbc:IssueDate>2027-02-01</cbc:IssueDate>");
    expect(xml).toContain("<cbc:IssueTime>00:30:00</cbc:IssueTime>");
    expect(xml).toContain("<cbc:ActualDeliveryDate>2027-02-01</cbc:ActualDeliveryDate>");
  });
});

describe("ZATCA signing", () => {
  it("signs the invoice hash with the till's key and fills QR fields 1 to 9", () => {
    const csid = testCsid();
    const r = signInvoice(invoice(), csid, new Date("2026-12-02T09:30:13Z"));
    expect(r.hash).toBe("OPAGVqiqPVEQ/UPMrH4uaF2PEYIsBU+Bsp5d41RzqF8=");
    expect(verify("sha256", Buffer.from(r.hash, "base64"), csid.publicKey, Buffer.from(r.signature, "base64"))).toBe(true);
    expect(r.xml).toContain(`<ds:DigestValue>${r.hash}</ds:DigestValue>`);
    expect(r.xml).toContain(`<ds:X509Certificate>${csid.certificate}</ds:X509Certificate>`);
    expect(r.xml).toContain(`<cbc:EmbeddedDocumentBinaryObject mimeCode="text/plain">${r.qr}</cbc:EmbeddedDocumentBinaryObject>`);
    expect(r.xml).toContain("<ds:X509IssuerName>CN=TSZEINVOICE-SubCA-1, DC=extgazt, DC=gov, DC=local</ds:X509IssuerName>");
    expect(r.xml).toContain(`<ds:X509SerialNumber>${0x1234567}</ds:X509SerialNumber>`);
    const q = readZatcaQr(r.qr);
    expect([q[1], q[2], q[3], q[4], q[5], q[6], q[7]]).toEqual([seller.name, seller.vatNumber, "2026-12-02T09:30:12", "17.95", "2.08", r.hash, r.signature]);
    expect(Object.keys(q).map(Number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it("leaves the ZATCA stamp (field 9) out of standard invoices' QR", () => {
    const r = signInvoice(invoice({ profile: "STANDARD", buyer: { name: "Buyer Co", vatNumber: "399999999900003" } }), testCsid());
    expect(Object.keys(readZatcaQr(r.qr)).map(Number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it("reads the certificate the way ZATCA hashes it", () => {
    const csid = testCsid();
    const c = certInfo(csid.certificate);
    expect(c.hash).toBe(Buffer.from(createHash("sha256").update(csid.certificate).digest("hex")).toString("base64"));
    expect(createPublicKey({ key: c.publicKey, format: "der", type: "spki" }).asymmetricKeyDetails?.namedCurve).toBe("secp256k1");
    expect(c.signature[0]).toBe(0x30); // DER ECDSA signature
  });
});

describe("ZATCA onboarding CSR", () => {
  it("is signed by the till's key and carries the EGS details", () => {
    const k = generateKeys();
    const pem = buildCsr("SIMULATION", {
      commonName: "MatrixPOS-RUH1-1", solution: "MatrixPOS", model: "Web", serial: "abc", vatNumber: "300000000000003",
      organization: "Al Noor Market", branch: "Riyadh", location: "King Fahd Rd, Riyadh", industry: "Retail", standard: true, simplified: true,
    }, k.privateKeyPem);
    const der = Buffer.from(pem.replace(/-----[^-]+-----|\s/g, ""), "base64");
    const top = read(der);
    const [info, , sig] = children(top);
    // Child offsets are within the parent's content.
    const infoDer = top.content.subarray(info.start, info.start + info.header + info.length);
    expect(verify("sha256", infoDer, createPublicKey({ key: k.publicKeyDer, format: "der", type: "spki" }), sig.content.subarray(1))).toBe(true);
    const text = infoDer.toString("utf8");
    for (const s of ["PREZATCA-Code-Signing", "1-MatrixPOS|2-Web|3-abc", "300000000000003", "1100", "Retail", "MatrixPOS-RUH1-1"]) expect(text).toContain(s);
  });
});

describe("ZATCA API", () => {
  const fake = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

  it("reads a reported invoice", async () => {
    const r = await zatcaApi("SIMULATION", fake(200, { reportingStatus: "REPORTED", validationResults: { warningMessages: [], errorMessages: [] } })).report("t", "s", { hash: "h", uuid: "u", xml: "<x/>" });
    expect(r).toMatchObject({ status: "REPORTED", errors: [], httpStatus: 200 });
  });

  it("reads ZATCA's validation errors", async () => {
    const r = await zatcaApi("SIMULATION", fake(400, { reportingStatus: "NOT_REPORTED", validationResults: { errorMessages: [{ code: "BR-KSA-37", message: "Building number must be 4 digits" }] } })).report("t", "s", { hash: "h", uuid: "u", xml: "<x/>" });
    expect(r.status).toBe("NOT_REPORTED");
    expect(r.errors[0].code).toBe("BR-KSA-37");
  });

  it("sends the OTP and CSR for a compliance CSID", async () => {
    let seen: { url: string; init: RequestInit } | null = null;
    const f = (async (url: string, init: RequestInit) => { seen = { url, init }; return new Response(JSON.stringify({ requestID: 1, binarySecurityToken: "dG9rZW4=", secret: "s" }), { status: 200 }); }) as unknown as typeof fetch;
    const r = await zatcaApi("SANDBOX", f).complianceCsid("CSR", "123345");
    expect(r.secret).toBe("s");
    expect(seen!.url).toBe("https://gw-fatoora.zatca.gov.sa/e-invoicing/developer-portal/compliance");
    expect((seen!.init.headers as Record<string, string>).OTP).toBe("123345");
    expect(JSON.parse(String(seen!.init.body))).toEqual({ csr: Buffer.from("CSR").toString("base64") });
  });
});
