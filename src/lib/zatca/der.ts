/**
 * The little bit of ASN.1 DER that ZATCA onboarding needs: building the certificate signing request (CSR)
 * and reading the signature out of the certificate ZATCA issues. Server only (uses Buffer).
 */

export type Der = Buffer;

function len(n: number): Buffer {
  if (n < 0x80) return Buffer.from([n]);
  const bytes: number[] = [];
  for (let v = n; v > 0; v >>= 8) bytes.unshift(v & 0xff);
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}

export const tlv = (tag: number, ...content: Buffer[]): Der => {
  const body = Buffer.concat(content);
  return Buffer.concat([Buffer.from([tag]), len(body.length), body]);
};

export const seq = (...c: Der[]) => tlv(0x30, ...c);
export const set = (...c: Der[]) => tlv(0x31, ...c);
export const utf8 = (s: string) => tlv(0x0c, Buffer.from(s, "utf8"));
export const printable = (s: string) => tlv(0x13, Buffer.from(s, "ascii"));
export const octets = (b: Buffer) => tlv(0x04, b);
export const bits = (b: Buffer) => tlv(0x03, Buffer.from([0]), b);
/** Context-specific constructed tag [n], e.g. [0] for CSR attributes. */
export const ctx = (n: number, ...c: Der[]) => tlv(0xa0 + n, ...c);

export function int(n: number): Der {
  const bytes: number[] = [];
  let v = n;
  do { bytes.unshift(v & 0xff); v >>= 8; } while (v > 0);
  if (bytes[0] & 0x80) bytes.unshift(0);
  return tlv(0x02, Buffer.from(bytes));
}

export function oid(dotted: string): Der {
  const p = dotted.split(".").map(Number);
  const out = [40 * p[0] + p[1]];
  for (const n of p.slice(2)) {
    const b: number[] = [];
    let v = n;
    do { b.unshift(v & 0x7f); v = Math.floor(v / 128); } while (v > 0);
    for (let i = 0; i < b.length - 1; i++) b[i] |= 0x80;
    out.push(...b);
  }
  return tlv(0x06, Buffer.from(out));
}

export interface Node { tag: number; start: number; header: number; length: number; content: Buffer }

/** Reads the DER element at `at` (one level). */
export function read(buf: Buffer, at = 0): Node {
  const tag = buf[at];
  let length = buf[at + 1];
  let header = 2;
  if (length & 0x80) {
    const n = length & 0x7f;
    length = 0;
    for (let i = 0; i < n; i++) length = length * 256 + buf[at + 2 + i];
    header += n;
  }
  return { tag, start: at, header, length, content: buf.subarray(at + header, at + header + length) };
}

/** The children of a constructed element. */
export function children(node: Node): Node[] {
  const out: Node[] = [];
  for (let i = 0; i < node.content.length; ) {
    const c = read(node.content, i);
    out.push(c);
    i += c.header + c.length;
  }
  return out;
}
