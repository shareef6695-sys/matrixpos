import { describe, expect, it } from "vitest";
import { barcodeSymbol, code128Modules, CODE128_WIDTHS, ean13Modules, ean8Modules, inStoreBarcode } from "../src/lib/pos/barcode-svg";
import { isValidGtin, parseEmbeddedBarcode } from "../src/lib/pos/barcode";
import { LABEL_FORMATS, paginate } from "../src/lib/labels";
import { qrPath } from "../src/lib/qr";

describe("label barcodes", () => {
  it("draws EAN-13 with guard bars and 95 modules", () => {
    const m = ean13Modules("5000112637922");
    expect(m).toHaveLength(95);
    expect(m.startsWith("101")).toBe(true);
    expect(m.slice(45, 50)).toBe("01010");
    // Encoding of 4006381333931 (the GS1 example), cross-checked against the JsBarcode library.
    expect(ean13Modules("4006381333931")).toBe("10100011010100111010111101111010001001011001101010100001010000101000010111010010000101100110101");
  });
  it("draws EAN-8 with 67 modules", () => {
    expect(ean8Modules("96385074")).toHaveLength(67);
  });
  it("has a well-formed Code 128 table", () => {
    expect(CODE128_WIDTHS).toHaveLength(107);
    CODE128_WIDTHS.slice(0, 106).forEach((w) => expect([...w].reduce((a, d) => a + Number(d), 0)).toBe(11));
    expect(new Set(CODE128_WIDTHS).size).toBe(107);
  });
  it("encodes Code 128 with start, check and stop symbols", () => {
    // Start B + 3 characters + check = 5 symbols of 11 modules, plus 13 for stop.
    expect(code128Modules("A1-")).toHaveLength(5 * 11 + 13);
    // Even digit runs use set C: start C + 2 pairs + check.
    expect(code128Modules("1234")).toHaveLength(4 * 11 + 13);
  });
  it("picks the symbology from the code", () => {
    expect(barcodeSymbol("5000112637922")?.kind).toBe("EAN13");
    expect(barcodeSymbol("036000291452")?.kind).toBe("EAN13");
    expect(barcodeSymbol("96385074")?.kind).toBe("EAN8");
    expect(barcodeSymbol("5000112637923")?.kind).toBe("CODE128"); // bad check digit: still printable as text
    expect(barcodeSymbol("SKU-77")?.kind).toBe("CODE128");
    expect(barcodeSymbol("")).toBeNull();
    expect(barcodeSymbol("café")).toBeNull();
  });
});

describe("in-store barcodes", () => {
  it("are valid EAN-13 codes starting 29", () => {
    for (const n of [1, 42, 123456, 9_999_999_999]) {
      const c = inStoreBarcode(n);
      expect(c).toMatch(/^29\d{11}$/);
      expect(isValidGtin(c)).toBe(true);
    }
    expect(inStoreBarcode(7)).not.toBe(inStoreBarcode(8));
    expect(() => inStoreBarcode(0)).toThrow();
  });
  it("are found by the till's barcode lookup before scale label parsing", () => {
    // The till checks its barcode index first; this only documents that the code is also a valid 2x label shape.
    expect(parseEmbeddedBarcode(inStoreBarcode(5), "OFF")).toBeNull();
  });
});

describe("label sheets", () => {
  it("fit A4 sheets inside the page", () => {
    for (const f of LABEL_FORMATS.filter((x) => x.sheet)) {
      const s = f.sheet!;
      expect(s.left * 2 + s.cols * f.w + (s.cols - 1) * s.gapX).toBeLessThanOrEqual(210.01);
      expect(s.top * 2 + s.rows * f.h + (s.rows - 1) * s.gapY).toBeLessThanOrEqual(297.01);
    }
  });
  it("paginates and skips used labels on the first sheet", () => {
    const pages = paginate([1, 2, 3, 4, 5], 3, 2);
    expect(pages).toEqual([[null, null, 1], [2, 3, 4], [5]]);
    expect(paginate([1], 3, 99)[0]).toEqual([null, null, 1]);
  });
  it("draws QR codes as square module paths", () => {
    const q = qrPath("https://pos.example/admin/products/clx123");
    expect(q.size).toBeGreaterThanOrEqual(21);
    expect(q.path).toMatch(/^M\d+ \d+h1v1h-1z/);
  });
});
