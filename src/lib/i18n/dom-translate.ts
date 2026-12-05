// Arabic for HQ and the customer portal. HQ screens are written in English; with Arabic chosen, each piece of text on
// the page is looked up in the dictionary as it appears and swapped for its Arabic. Text with no translation stays
// in English. Pure (no DOM), so the matching can be tested.

const ENTITIES: Record<string, string> = { "&apos;": "'", "&quot;": '"', "&amp;": "&", "&lt;": "<", "&gt;": ">", "&rsquo;": "’", "&lsquo;": "‘", "&ldquo;": "“", "&rdquo;": "”", "&nbsp;": " " };
export const normKey = (s: string) => s.replace(/&[a-z]+;/g, (e) => ENTITIES[e] ?? e).replace(/\s+/g, " ").trim();

const MONTHS: [RegExp, string][] = [
  ["Jan", "يناير"], ["Feb", "فبراير"], ["Mar", "مارس"], ["Apr", "أبريل"], ["May", "مايو"], ["Jun", "يونيو"],
  ["Jul", "يوليو"], ["Aug", "أغسطس"], ["Sep", "سبتمبر"], ["Oct", "أكتوبر"], ["Nov", "نوفمبر"], ["Dec", "ديسمبر"],
].map(([en, ar]) => [new RegExp(`(\\d{1,2} )${en}( \\d{4})`, "g"), `$1${ar}$2`]);

export interface Dictionary { exact: Map<string, string>; patterns: { re: RegExp; ar: string; names: string[] }[] }

/** Builds the lookup from English → Arabic entries. Keys with {placeholders} match any text in their place. */
export function compile(...dicts: Record<string, string>[]): Dictionary {
  const exact = new Map<string, string>();
  const patterns: Dictionary["patterns"] = [];
  for (const d of dicts) {
    for (const [en, ar] of Object.entries(d)) {
      const k = normKey(en);
      if (!k || exact.has(k)) continue;
      exact.set(k, ar);
      if (/\{[a-z]\w*\}/.test(k)) {
        const names: string[] = [];
        const src = k.split(/(\{[a-z]\w*\})/).map((part) => {
          const m = /^\{([a-z]\w*)\}$/.exec(part);
          // Lazy and possibly empty: `line{b}` is "line" as well as "lines".
          if (m) { names.push(m[1]); return "(.*?)"; }
          return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        }).join("");
        // A key that is only placeholders would match anything.
        if (/\S/.test(k.replace(/\{[a-z]\w*\}/g, ""))) patterns.push({ re: new RegExp(`^${src}$`), ar, names });
      }
    }
  }
  // The most specific (longest fixed text) first.
  patterns.sort((a, b) => b.re.source.replace(/\(\.\*\?\)/g, "").length - a.re.source.replace(/\(\.\*\?\)/g, "").length);
  return { exact, patterns };
}

const hasLatin = /[A-Za-z]{2}/;

/** Arabic for one piece of text, or null to leave it as it is. Keeps the text's own leading and trailing spaces. */
export function translateText(dict: Dictionary, text: string, depth = 0): string | null {
  if (!hasLatin.test(text) || text.length > 600) return null;
  const lead = /^\s*/.exec(text)![0], trail = /\s*$/.exec(text)![0];
  const k = normKey(text);
  let out = dict.exact.get(k) ?? null;
  if (out === null && depth < 2) {
    for (const p of dict.patterns) {
      const m = p.re.exec(k);
      if (!m) continue;
      out = p.names.reduce((s, name, i) => s.split(`{${name}}`).join(translateText(dict, m[i + 1], depth + 1)?.trim() ?? m[i + 1]), p.ar);
      break;
    }
  }
  if (out === null && depth === 0) {
    // Dates like "05 Dec 2026" on their own or inside a phrase that has no translation.
    const dated = MONTHS.reduce((s, [re, ar]) => s.replace(re, ar), k);
    if (dated !== k) out = dated;
  } else if (out !== null) out = MONTHS.reduce((s, [re, ar]) => s.replace(re, ar), out);
  return out === null ? null : lead + out + trail;
}
