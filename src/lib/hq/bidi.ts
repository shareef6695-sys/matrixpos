/**
 * Just enough right-to-left handling to print Arabic in a PDF.
 *
 * A line is cut into runs of Arabic and of everything else, put in the order they are seen on the page.
 * The font shapes each Arabic run (joined letters, right to left); numbers and Latin text inside an Arabic
 * line stay left to right, as they are read.
 */

const ARABIC = /[؀-ٟ٪-ۯۺ-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-ﻼ]/;
const LATIN = /[A-Za-zÀ-ɏ0-9٠-٩۰-۹]/;

export const hasArabic = (s: string) => ARABIC.test(s);

export interface Run { text: string; arabic: boolean }

/** The runs of a line in the order they are drawn, left to right. */
export function visualRuns(line: string): Run[] {
  if (!hasArabic(line)) return line ? [{ text: line, arabic: false }] : [];
  const chars = [...line];
  const strong = chars.map((c) => (ARABIC.test(c) ? "A" : LATIN.test(c) ? "L" : null));
  // The line reads right to left when its first letter is Arabic.
  const base = strong.find((x) => x) ?? "A";
  // Spaces and punctuation go with the letters on both sides when those agree, otherwise with the line.
  const cls = strong.map((x, i) => {
    if (x) return x;
    let before: string | null = null, after: string | null = null;
    for (let j = i - 1; j >= 0 && !before; j--) before = strong[j];
    for (let j = i + 1; j < chars.length && !after; j++) after = strong[j];
    return before && before === after ? before : base;
  });
  const runs: Run[] = [];
  chars.forEach((c, i) => {
    const arabic = cls[i] === "A";
    const last = runs.at(-1);
    if (last && last.arabic === arabic) last.text += c;
    else runs.push({ text: c, arabic });
  });
  return base === "A" ? runs.reverse() : runs;
}
