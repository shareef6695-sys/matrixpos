/**
 * The HQ company logo. The browser turns whatever image is picked into a PNG (or a JPEG for large photos) no bigger
 * than LOGO_MAX_PX, so it embeds in PDFs; the server only accepts PNG or JPEG data, checked by its first bytes.
 */
export const LOGO_MAX_BYTES = 512 * 1024;
export const LOGO_MAX_PX = 800;
export type LogoType = "image/png" | "image/jpeg";

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG = [0xff, 0xd8, 0xff];

/** What the bytes really are, whatever they claim to be. */
export function sniffLogo(b: Uint8Array): LogoType | null {
  const starts = (sig: number[]) => b.length > sig.length && sig.every((v, i) => b[i] === v);
  return starts(PNG) ? "image/png" : starts(JPEG) ? "image/jpeg" : null;
}

/** A `data:image/png;base64,...` string from the upload form, checked. */
export function parseLogo(dataUrl: string): { bytes: Uint8Array; type: LogoType } | { error: string } {
  const m = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
  if (!m) return { error: "Choose a PNG, JPEG, WebP or SVG image for the logo." };
  if (m[2].length > Math.ceil(LOGO_MAX_BYTES / 3) * 4) return { error: "The logo is too big. Use an image under 512 KB." };
  const bytes = Uint8Array.from(Buffer.from(m[2], "base64"));
  const type = sniffLogo(bytes);
  if (!type || type !== `image/${m[1]}`) return { error: "That file isn't a PNG or JPEG image." };
  return { bytes, type };
}

/** Fits a w × h logo in a box, never enlarging it. */
export function fitLogo(w: number, h: number, maxW: number, maxH: number) {
  const k = Math.min(1, maxW / w, maxH / h);
  return { width: w * k, height: h * k };
}
