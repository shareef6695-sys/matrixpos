import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { StandardFonts, type Color, type PDFDocument, type PDFFont, type PDFPage } from "pdf-lib";
import { visualRuns } from "@/lib/hq/bidi";

// Helvetica covers Western European characters; Arabic is drawn in Noto Naskh Arabic (SIL Open Font License,
// src/assets/fonts). Anything neither covers is shown as "?".
const OK = /[\n\r\x20-\x7e\xa0-\xff€‘’“”–—•…]/;
export const clean = (s: string) => [...s.replace(/\t/g, "  ").replace(/[\u2028\u2029]/g, " ")].map((c) => (OK.test(c) ? c : "?")).join("");

const fontFile = (name: string) => readFile(path.join(process.cwd(), "src", "assets", "fonts", name));
let arabicBytes: Promise<[Buffer, Buffer]> | null = null;

export interface TextKit {
  reg: PDFFont; bold: PDFFont;
  width(t: string, size: number, bold?: boolean): number;
  /** Draws a line of text with its left edge at x. */
  draw(page: PDFPage, t: string, x: number, y: number, size: number, bold: boolean, color: Color): void;
  /** Splits text into lines no wider than `width`, keeping the line breaks typed. */
  wrap(t: string, size: number, width: number, bold?: boolean): string[];
}

/** The fonts for a PDF, with Arabic shaped and drawn right to left. */
export async function textKit(pdf: PDFDocument): Promise<TextKit> {
  pdf.registerFontkit(fontkit);
  const reg = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  arabicBytes ??= Promise.all([fontFile("NotoNaskhArabic-Regular.ttf"), fontFile("NotoNaskhArabic-Bold.ttf")]);
  // Only the letters used go into the file, so an English-only document stays small.
  const [arReg, arBold] = await arabicBytes.catch((e) => { arabicBytes = null; throw e; });
  const arR = await pdf.embedFont(arReg, { subset: true });
  const arB = await pdf.embedFont(arBold, { subset: true });
  const arFont = (b: boolean) => (b ? arB : arR);

  const runs = (t: string) => visualRuns(t).map((r) => ({ ...r, text: r.arabic ? r.text : clean(r.text) }));
  const width = (t: string, size: number, b = false) =>
    runs(t).reduce((n, r) => n + (r.arabic ? arFont(b) : b ? bold : reg).widthOfTextAtSize(r.text, size), 0);
  const draw: TextKit["draw"] = (page, t, x, y, size, b, color) => {
    for (const r of runs(t)) {
      const font = r.arabic ? arFont(b) : b ? bold : reg;
      // Naskh sits a little high next to Helvetica; nudge it down to share the baseline by eye.
      page.drawText(r.text, { x, y: r.arabic ? y - size * 0.08 : y, size, font, color });
      x += font.widthOfTextAtSize(r.text, size);
    }
  };
  const wrap: TextKit["wrap"] = (t, size, w, b = false) => {
    const out: string[] = [];
    for (const para of t.replace(/\t/g, "  ").split(/\r?\n/)) {
      let line = "";
      for (const word of para.split(" ")) {
        const next = line ? `${line} ${word}` : word;
        if (width(next, size, b) <= w) { line = next; continue; }
        if (line) out.push(line);
        // A single word longer than the line is cut.
        let rest = word;
        while (width(rest, size, b) > w && rest.length > 1) {
          let n = rest.length - 1;
          while (n > 1 && width(rest.slice(0, n), size, b) > w) n--;
          out.push(rest.slice(0, n));
          rest = rest.slice(n);
        }
        line = rest;
      }
      out.push(line);
    }
    return out;
  };
  return { reg, bold, width, draw, wrap };
}
