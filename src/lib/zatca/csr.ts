/**
 * ZATCA onboarding: a fresh secp256k1 key pair per till (an "EGS unit" in ZATCA's terms) and the certificate
 * signing request ZATCA's Fatoora portal expects, with the EGS details in the subject alternative name.
 * Follows "E-Invoicing Detailed Guidelines" and the "Security Features Implementation Standards".
 */
import { X509Certificate, createPrivateKey, createPublicKey, generateKeyPairSync, sign } from "node:crypto";
import { bits, ctx, int, octets, oid, printable, seq, set, utf8, type Der } from "./der";

export type ZatcaEnv = "SANDBOX" | "SIMULATION" | "PRODUCTION";

/** Certificate template name ZATCA uses for each environment. */
const TEMPLATE: Record<ZatcaEnv, string> = {
  SANDBOX: "TSTZATCA-Code-Signing",
  SIMULATION: "PREZATCA-Code-Signing",
  PRODUCTION: "ZATCA-Code-Signing",
};

export interface EgsDetails {
  /** Free text the taxpayer picks for the device, e.g. "MatrixPOS-LDN1-1". */
  commonName: string;
  /** Solution name, model and serial number, printed as 1-...|2-...|3-... */
  solution: string; model: string; serial: string;
  /** 15 digit VAT number, starting and ending with 3. */
  vatNumber: string;
  /** Seller name and branch. */
  organization: string; branch: string;
  /** Branch address (or website) and industry. */
  location: string; industry: string;
  /** Which invoices the device issues: standard (B2B) and simplified (B2C). */
  standard: boolean; simplified: boolean;
}

const rdn = (type: string, value: Der) => set(seq(oid(type), value));

export function generateKeys() {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "secp256k1" });
  return {
    privateKeyPem: privateKey.export({ type: "sec1", format: "pem" }).toString(),
    publicKeyDer: publicKey.export({ type: "spki", format: "der" }) as Buffer,
  };
}

/** Builds the CSR and returns it as PEM text (ZATCA's API takes that text, base64 encoded). */
export function buildCsr(env: ZatcaEnv, egs: EgsDetails, privateKeyPem: string): string {
  const key = createPrivateKey(privateKeyPem);
  const spki = createPublicKey(key).export({ type: "spki", format: "der" }) as Buffer;
  const subject = seq(
    rdn("2.5.4.6", printable("SA")),
    rdn("2.5.4.10", utf8(egs.organization)),
    rdn("2.5.4.11", utf8(egs.branch)),
    rdn("2.5.4.3", utf8(egs.commonName)),
  );
  const title = `${egs.standard ? 1 : 0}${egs.simplified ? 1 : 0}00`;
  const dirName = seq(
    rdn("2.5.4.4", utf8(`1-${egs.solution}|2-${egs.model}|3-${egs.serial}`)), // SN
    rdn("0.9.2342.19200300.100.1.1", utf8(egs.vatNumber)), // UID
    rdn("2.5.4.12", utf8(title)), // title: invoice types
    rdn("2.5.4.26", utf8(egs.location)), // registeredAddress
    rdn("2.5.4.15", utf8(egs.industry)), // businessCategory
  );
  const extensions = seq(
    seq(oid("1.3.6.1.4.1.311.20.2"), octets(utf8(TEMPLATE[env]))),
    seq(oid("2.5.29.17"), octets(seq(ctx(4, dirName)))),
  );
  const info = seq(int(0), subject, spki, ctx(0, seq(oid("1.2.840.113549.1.9.14"), set(extensions))));
  const signature = sign("sha256", info, key);
  const csr = seq(info, seq(oid("1.2.840.10045.4.3.2")), bits(signature));
  const b64 = csr.toString("base64").replace(/.{64}/g, "$&\n").trim();
  return `-----BEGIN CERTIFICATE REQUEST-----\n${b64}\n-----END CERTIFICATE REQUEST-----\n`;
}

/** When a ZATCA certificate (base64 DER) stops being valid, or null if it can't be read. */
export function certificateExpiry(certBase64: string): Date | null {
  try {
    return new Date(new X509Certificate(Buffer.from(certBase64, "base64")).validTo);
  } catch {
    return null;
  }
}
