import { gtinCheckDigit, isValidGtin } from "./barcode";

/**
 * Barcode symbols for printed labels, drawn as a string of modules ("1" = bar, "0" = space).
 * EAN-13, EAN-8 and UPC-A (as EAN-13) for retail codes, Code 128 for anything else (SKUs, PLUs).
 * Pure functions with no dependencies, so labels render the same on the server and in the browser.
 */

const L = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
const R = L.map((p) => p.replace(/./g, (c) => (c === "0" ? "1" : "0")));
const G = R.map((p) => p.split("").reverse().join(""));
const PARITY = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];

export function ean13Modules(code: string): string {
  if (!/^\d{13}$/.test(code)) throw new Error("EAN-13 needs 13 digits");
  const d = code.split("").map(Number);
  const parity = PARITY[d[0]];
  let s = "101";
  for (let i = 1; i <= 6; i++) s += (parity[i - 1] === "L" ? L : G)[d[i]];
  s += "01010";
  for (let i = 7; i <= 12; i++) s += R[d[i]];
  return s + "101";
}

export function ean8Modules(code: string): string {
  if (!/^\d{8}$/.test(code)) throw new Error("EAN-8 needs 8 digits");
  const d = code.split("").map(Number);
  let s = "101";
  for (let i = 0; i < 4; i++) s += L[d[i]];
  s += "01010";
  for (let i = 4; i < 8; i++) s += R[d[i]];
  return s + "101";
}

/** Code 128 bar/space widths for symbol values 0-106 (106 is the stop pattern). */
export const CODE128_WIDTHS = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312", "132212", "221213",
  "221312", "231212", "112232", "122132", "122231", "113222", "123122", "123221", "223211", "221132",
  "221231", "213212", "223112", "312131", "311222", "321122", "321221", "312212", "322112", "322211",
  "212123", "212321", "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121", "313121", "211331",
  "231131", "213113", "213311", "213131", "311123", "311321", "331121", "312113", "312311", "332111",
  "314111", "221411", "431111", "111224", "111422", "121124", "121421", "141122", "141221", "112214",
  "112412", "122114", "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112", "421211", "212141",
  "214121", "412121", "111143", "111341", "131141", "114113", "114311", "411113", "411311", "113141",
  "114131", "311141", "411131", "211412", "211214", "211232", "2331112",
];

function widthsToModules(w: string): string {
  let s = "";
  for (let i = 0; i < w.length; i++) s += (i % 2 === 0 ? "1" : "0").repeat(Number(w[i]));
  return s;
}

/** Code 128: set C for even runs of digits, set B for printable ASCII. */
export function code128Modules(text: string): string {
  if (!text || !/^[\x20-\x7e]+$/.test(text)) throw new Error("Code 128 label text must be printable ASCII");
  const values: number[] = [];
  const allDigits = /^\d+$/.test(text) && text.length % 2 === 0 && text.length >= 4;
  if (allDigits) {
    values.push(105);
    for (let i = 0; i < text.length; i += 2) values.push(Number(text.slice(i, i + 2)));
  } else {
    values.push(104);
    for (const ch of text) values.push(ch.charCodeAt(0) - 32);
  }
  const check = values.reduce((a, v, i) => a + v * (i === 0 ? 1 : i), 0) % 103;
  return [...values, check, 106].map((v) => widthsToModules(CODE128_WIDTHS[v])).join("");
}

export type BarcodeSymbol = { kind: "EAN13" | "EAN8" | "CODE128"; modules: string; text: string; quietLeft: number; quietRight: number };

/** Picks the right symbology for a code: valid GTINs print as EAN, anything else as Code 128. */
export function barcodeSymbol(code: string): BarcodeSymbol | null {
  const c = code.trim();
  if (!c) return null;
  if (/^\d{13}$/.test(c) && isValidGtin(c)) return { kind: "EAN13", modules: ean13Modules(c), text: c, quietLeft: 11, quietRight: 7 };
  if (/^\d{12}$/.test(c) && isValidGtin(c)) return { kind: "EAN13", modules: ean13Modules(`0${c}`), text: c, quietLeft: 11, quietRight: 7 };
  if (/^\d{8}$/.test(c) && isValidGtin(c)) return { kind: "EAN8", modules: ean8Modules(c), text: c, quietLeft: 7, quietRight: 7 };
  if (!/^[\x20-\x7e]+$/.test(c)) return null;
  return { kind: "CODE128", modules: code128Modules(c), text: c, quietLeft: 10, quietRight: 10 };
}

/**
 * In-store barcode for products that arrive without one: EAN-13 starting "29" (GS1 restricted
 * circulation, for use inside the business) followed by a 10-digit running number and the check digit.
 * The till looks barcodes up before it tries to read deli scale labels, so these always scan as the product.
 */
export function inStoreBarcode(n: number): string {
  if (!Number.isInteger(n) || n < 1 || n > 9_999_999_999) throw new Error("Barcode number out of range");
  const body = `29${String(n).padStart(10, "0")}`;
  return body + gtinCheckDigit(body);
}
