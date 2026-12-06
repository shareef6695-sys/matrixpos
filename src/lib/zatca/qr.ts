/**
 * ZATCA (Saudi e-invoicing, "Fatoora") QR code for simplified tax invoices, Phase 1.
 *
 * The QR holds five TLV fields, base64 encoded: 1 seller name, 2 seller VAT number, 3 time stamp (ISO 8601),
 * 4 invoice total including VAT, 5 VAT total. Phase 2 adds fields 6 to 9 (invoice hash, signature, public key
 * and the ZATCA stamp), which come from the signed XML invoice.
 *
 * Pure and browser-safe (no Buffer), because the till prints receipts offline.
 */

export interface ZatcaQrFields {
  sellerName: string;
  vatNumber: string;
  /** When the invoice was issued. */
  timestamp: Date | string;
  /** Amounts as decimal strings in SAR, e.g. "115.00". */
  total: string;
  vat: string;
  /** Phase 2 only: raw bytes for tags 6 to 9. */
  extra?: { tag: number; value: Uint8Array }[];
}

const utf8 = (s: string) => new TextEncoder().encode(s);

function tlv(tag: number, value: Uint8Array): Uint8Array {
  // Lengths over 255 bytes would need a multi-byte length; ZATCA fields never get there except the Phase 2
  // signature fields, whose lengths stay under 255 for ECDSA secp256k1 too.
  if (value.length > 255) throw new Error(`ZATCA QR field ${tag} is too long`);
  const out = new Uint8Array(value.length + 2);
  out[0] = tag;
  out[1] = value.length;
  out.set(value, 2);
  return out;
}

export function toBase64(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

/**
 * ISO 8601 in UTC without milliseconds, e.g. 2026-12-02T08:52:00Z. A string already in the invoice's own
 * IssueDate + IssueTime form (no zone, e.g. 2026-12-02T08:52:00) is kept as it is: ZATCA checks that a
 * Phase 2 QR's time stamp matches those two fields exactly (KSA-25).
 */
export const zatcaTime = (d: Date | string) =>
  typeof d === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(d) ? d : new Date(d).toISOString().replace(/\.\d{3}Z$/, "Z");

export function zatcaQr(f: ZatcaQrFields): string {
  const parts = [
    tlv(1, utf8(f.sellerName)),
    tlv(2, utf8(f.vatNumber)),
    tlv(3, utf8(zatcaTime(f.timestamp))),
    tlv(4, utf8(f.total)),
    tlv(5, utf8(f.vat)),
    ...(f.extra ?? []).map((e) => tlv(e.tag, e.value)),
  ];
  const all = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let i = 0;
  for (const p of parts) { all.set(p, i); i += p.length; }
  return toBase64(all);
}

/** Reads a ZATCA QR back into its fields (used by tests and to check a printed code). */
export function readZatcaQr(base64: string): Record<number, string> {
  const bin = atob(base64);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  const out: Record<number, string> = {};
  for (let i = 0; i < bytes.length; ) {
    const tag = bytes[i], len = bytes[i + 1];
    out[tag] = new TextDecoder().decode(bytes.slice(i + 2, i + 2 + len));
    i += 2 + len;
  }
  return out;
}
