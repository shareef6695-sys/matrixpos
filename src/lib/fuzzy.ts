// Forgiving text matching for search boxes: word starts, initials, small typos and letters in order.
// Pure, so the till can use it offline as well as HQ and the back office on the server. Tested in tests/search.test.ts.

/** Lower case, no accents, single spaces. */
export function normalise(s: string): string {
  return String(s ?? "").normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^\p{L}\p{N}@.+#&'-]+/gu, " ").trim();
}

/** Fewest single-letter edits from a to b, stopping early once over max. */
function editsWithin(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, cur[j]);
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

/** How well one typed word matches one piece of text, 0 to 1. */
function wordScore(word: string, text: string, words: string[]): number {
  if (!word) return 1;
  if (text === word) return 1;
  if (text.startsWith(word)) return 0.92;
  if (words.some((w) => w.startsWith(word))) return 0.85;
  if (text.includes(word)) return 0.7;
  // Initials: "abs" finds "Alpha Beta Solutions".
  if (word.length >= 2 && words.length >= word.length && words.map((w) => w[0]).join("").startsWith(word)) return 0.65;
  // Numbers (codes, amounts, phone digits) must match as typed: 1250 is not 1150.
  if (/^\d+$/.test(word)) return 0;
  // A typo or two: "acmee", "plumbng".
  if (word.length >= 4) {
    const allowed = word.length >= 7 ? 2 : 1;
    for (const w of words) {
      const d = Math.min(editsWithin(word, w, allowed), w.length > word.length ? editsWithin(word, w.slice(0, word.length), allowed) : allowed + 1);
      if (d <= allowed) return d === 1 ? 0.55 : 0.45;
    }
  }
  // The letters in order: "lgal" finds "Legal fees".
  if (word.length >= 3) {
    let i = 0;
    for (const ch of text) if (ch === word[i]) i++;
    if (i === word.length) return 0.3;
  }
  return 0;
}

/**
 * How well the query matches the text, 0 (no match) to 1 (exact). Every word typed has to match
 * somewhere; whole-text and start-of-text matches score highest.
 */
export function fuzzyScore(query: string, text: string | null | undefined): number {
  const q = normalise(query);
  const t = normalise(text ?? "");
  if (!q) return 1;
  if (!t) return 0;
  if (t === q) return 1;
  if (t.startsWith(q)) return 0.95;
  const words = t.split(" ");
  const parts = q.split(" ");
  let total = 0;
  for (const p of parts) {
    const s = wordScore(p, t, words);
    if (!s) return 0;
    total += s;
  }
  return Math.min(0.94, total / parts.length);
}

/** The best score over several fields, each with a weight (the name counts more than an email). */
export function bestScore(query: string, fields: [string | null | undefined, number][]): number {
  let best = 0;
  for (const [text, weight] of fields) {
    if (!text) continue;
    const s = fuzzyScore(query, text) * weight;
    if (s > best) best = s;
  }
  // Every word matched, but in different fields: "acme plumbing" against name "Acme" and town "Plumbing".
  if (!best) {
    const all = fields.map(([t]) => t ?? "").join(" ");
    best = fuzzyScore(query, all) * 0.6;
  }
  return best;
}

/** Digits only, for matching phone numbers typed any way: "07700 900123" finds "+44 7700 900123". */
export const digits = (s: string | null | undefined) => String(s ?? "").replace(/\D/g, "").replace(/^44/, "0");
