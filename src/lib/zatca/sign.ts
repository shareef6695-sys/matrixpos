/**
 * Signs a ZATCA invoice with the till's private key and ZATCA-issued certificate (its CSID): XAdES enveloped
 * signature in the UBL extension, and the Phase 2 QR code (fields 1 to 9).
 *
 * ZATCA's quirks, followed exactly because its validator checks them:
 * - the ECDSA signature is over the invoice hash bytes (not over ds:SignedInfo);
 * - the certificate digest is base64 of the hex SHA-256 of the certificate's base64 text;
 * - the signed properties digest is base64 of the hex SHA-256 of the block written as below.
 */
import { createHash, createPrivateKey, sign, X509Certificate } from "node:crypto";
import { children, read } from "./der";
import { buildInvoice, issueParts, type ZatcaDocument, type ZatcaInvoiceInput } from "./invoice";
import { zatcaQr } from "./qr";

export interface Csid {
  /** The certificate ZATCA issued, as base64 DER (the decoded binarySecurityToken). */
  certificate: string;
  privateKeyPem: string;
}

export interface CertInfo { hash: string; issuer: string; serial: string; publicKey: Buffer; signature: Buffer }

export function certInfo(certBase64: string): CertInfo {
  const der = Buffer.from(certBase64, "base64");
  const x = new X509Certificate(der);
  // Certificate ::= SEQUENCE { tbsCertificate, signatureAlgorithm, signatureValue BIT STRING }
  const [, , sig] = children(read(der));
  return {
    hash: Buffer.from(createHash("sha256").update(certBase64).digest("hex")).toString("base64"),
    issuer: x.issuer.split("\n").reverse().join(", "),
    serial: BigInt(`0x${x.serialNumber}`).toString(10),
    publicKey: x.publicKey.export({ type: "spki", format: "der" }) as Buffer,
    signature: sig.content.subarray(1),
  };
}

const sha256hex64 = (s: string) => Buffer.from(createHash("sha256").update(s, "utf8").digest("hex")).toString("base64");

/** The signed properties exactly as ZATCA hashes them. */
function signedPropertiesForDigest(at: string, c: CertInfo) {
  const p = (n: number) => " ".repeat(n);
  return `<xades:SignedProperties xmlns:xades="http://uri.etsi.org/01903/v1.3.2#" Id="xadesSignedProperties">
${p(36)}<xades:SignedSignatureProperties>
${p(40)}<xades:SigningTime>${at}</xades:SigningTime>
${p(40)}<xades:SigningCertificate>
${p(44)}<xades:Cert>
${p(48)}<xades:CertDigest>
${p(52)}<ds:DigestMethod xmlns:ds="http://www.w3.org/2000/09/xmldsig#" Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"/>
${p(52)}<ds:DigestValue xmlns:ds="http://www.w3.org/2000/09/xmldsig#">${c.hash}</ds:DigestValue>
${p(48)}</xades:CertDigest>
${p(48)}<xades:IssuerSerial>
${p(52)}<ds:X509IssuerName xmlns:ds="http://www.w3.org/2000/09/xmldsig#">${xml(c.issuer)}</ds:X509IssuerName>
${p(52)}<ds:X509SerialNumber xmlns:ds="http://www.w3.org/2000/09/xmldsig#">${c.serial}</ds:X509SerialNumber>
${p(48)}</xades:IssuerSerial>
${p(44)}</xades:Cert>
${p(40)}</xades:SigningCertificate>
${p(36)}</xades:SignedSignatureProperties>
${p(32)}</xades:SignedProperties>`;
}

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function ublExtensions(o: { invoiceHash: string; propsHash: string; signature: string; certificate: string; at: string; cert: CertInfo }) {
  const p = (n: number) => " ".repeat(n);
  return `<ext:UBLExtensions>
${p(8)}<ext:UBLExtension>
${p(12)}<ext:ExtensionURI>urn:oasis:names:specification:ubl:dsig:enveloped:xades</ext:ExtensionURI>
${p(12)}<ext:ExtensionContent>
${p(16)}<sig:UBLDocumentSignatures xmlns:sac="urn:oasis:names:specification:ubl:schema:xsd:SignatureAggregateComponents-2" xmlns:sbc="urn:oasis:names:specification:ubl:schema:xsd:SignatureBasicComponents-2" xmlns:sig="urn:oasis:names:specification:ubl:schema:xsd:CommonSignatureComponents-2">
${p(20)}<sac:SignatureInformation>
${p(24)}<cbc:ID>urn:oasis:names:specification:ubl:signature:1</cbc:ID>
${p(24)}<sbc:ReferencedSignatureID>urn:oasis:names:specification:ubl:signature:Invoice</sbc:ReferencedSignatureID>
${p(24)}<ds:Signature xmlns:ds="http://www.w3.org/2000/09/xmldsig#" Id="signature">
${p(28)}<ds:SignedInfo>
${p(32)}<ds:CanonicalizationMethod Algorithm="http://www.w3.org/2006/12/xml-c14n11"></ds:CanonicalizationMethod>
${p(32)}<ds:SignatureMethod Algorithm="http://www.w3.org/2001/04/xmldsig-more#ecdsa-sha256"></ds:SignatureMethod>
${p(32)}<ds:Reference Id="invoiceSignedData" URI="">
${p(36)}<ds:Transforms>
${p(40)}<ds:Transform Algorithm="http://www.w3.org/TR/1999/REC-xpath-19991116">
${p(44)}<ds:XPath>not(//ancestor-or-self::ext:UBLExtensions)</ds:XPath>
${p(40)}</ds:Transform>
${p(40)}<ds:Transform Algorithm="http://www.w3.org/TR/1999/REC-xpath-19991116">
${p(44)}<ds:XPath>not(//ancestor-or-self::cac:Signature)</ds:XPath>
${p(40)}</ds:Transform>
${p(40)}<ds:Transform Algorithm="http://www.w3.org/TR/1999/REC-xpath-19991116">
${p(44)}<ds:XPath>not(//ancestor-or-self::cac:AdditionalDocumentReference[cbc:ID='QR'])</ds:XPath>
${p(40)}</ds:Transform>
${p(40)}<ds:Transform Algorithm="http://www.w3.org/2006/12/xml-c14n11"></ds:Transform>
${p(36)}</ds:Transforms>
${p(36)}<ds:DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"></ds:DigestMethod>
${p(36)}<ds:DigestValue>${o.invoiceHash}</ds:DigestValue>
${p(32)}</ds:Reference>
${p(32)}<ds:Reference Type="http://www.w3.org/2000/09/xmldsig#SignatureProperties" URI="#xadesSignedProperties">
${p(36)}<ds:DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"></ds:DigestMethod>
${p(36)}<ds:DigestValue>${o.propsHash}</ds:DigestValue>
${p(32)}</ds:Reference>
${p(28)}</ds:SignedInfo>
${p(28)}<ds:SignatureValue>${o.signature}</ds:SignatureValue>
${p(28)}<ds:KeyInfo>
${p(32)}<ds:X509Data>
${p(36)}<ds:X509Certificate>${o.certificate}</ds:X509Certificate>
${p(32)}</ds:X509Data>
${p(28)}</ds:KeyInfo>
${p(28)}<ds:Object>
${p(28)}<xades:QualifyingProperties xmlns:xades="http://uri.etsi.org/01903/v1.3.2#" Target="signature">
${p(32)}<xades:SignedProperties Id="xadesSignedProperties">
${p(36)}<xades:SignedSignatureProperties>
${p(40)}<xades:SigningTime>${o.at}</xades:SigningTime>
${p(40)}<xades:SigningCertificate>
${p(44)}<xades:Cert>
${p(48)}<xades:CertDigest>
${p(52)}<ds:DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"></ds:DigestMethod>
${p(52)}<ds:DigestValue>${o.cert.hash}</ds:DigestValue>
${p(48)}</xades:CertDigest>
${p(48)}<xades:IssuerSerial>
${p(52)}<ds:X509IssuerName>${xml(o.cert.issuer)}</ds:X509IssuerName>
${p(52)}<ds:X509SerialNumber>${o.cert.serial}</ds:X509SerialNumber>
${p(48)}</xades:IssuerSerial>
${p(44)}</xades:Cert>
${p(40)}</xades:SigningCertificate>
${p(36)}</xades:SignedSignatureProperties>
${p(32)}</xades:SignedProperties>
${p(28)}</xades:QualifyingProperties>
${p(28)}</ds:Object>
${p(24)}</ds:Signature>
${p(20)}</sac:SignatureInformation>
${p(16)}</sig:UBLDocumentSignatures>
${p(12)}</ext:ExtensionContent>
${p(8)}</ext:UBLExtension>
${p(4)}</ext:UBLExtensions>`;
}

export interface SignedInvoice {
  xml: string;
  hash: string;
  qr: string;
  signature: string;
  doc: ZatcaDocument;
}

export function signInvoice(inv: ZatcaInvoiceInput, csid: Csid, signedAt = new Date()): SignedInvoice {
  const doc = buildInvoice(inv);
  const cert = certInfo(csid.certificate);
  const signature = sign("sha256", Buffer.from(doc.hash, "base64"), createPrivateKey(csid.privateKeyPem)).toString("base64");
  const at = signedAt.toISOString().replace(/\.\d{3}Z$/, "Z");
  const propsHash = sha256hex64(signedPropertiesForDigest(at, cert));
  const { date, time } = issueParts(inv.issuedAt);
  const qr = zatcaQr({
    sellerName: inv.seller.name, vatNumber: inv.seller.vatNumber, timestamp: `${date}T${time}Z`,
    total: money(doc.totals.taxInclusive), vat: money(doc.totals.vat),
    extra: [
      { tag: 6, value: Buffer.from(doc.hash) },
      { tag: 7, value: Buffer.from(signature) },
      { tag: 8, value: cert.publicKey },
      // The ZATCA stamp (the certificate's own signature) is only in simplified invoices' QR codes.
      ...(inv.profile === "SIMPLIFIED" ? [{ tag: 9, value: cert.signature }] : []),
    ],
  });
  const ubl = ublExtensions({ invoiceHash: doc.hash, propsHash, signature, certificate: csid.certificate, at, cert });
  return { xml: doc.render(ubl, qr), hash: doc.hash, qr, signature, doc };
}

const money = (h: number) => `${h < 0 ? "-" : ""}${Math.floor(Math.abs(h) / 100)}.${String(Math.abs(h) % 100).padStart(2, "0")}`;
