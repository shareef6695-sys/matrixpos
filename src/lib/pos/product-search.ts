import { bestScore } from "@/lib/fuzzy";

interface Searchable { id: string; name: string; sku: string | null; plu: string | null; categoryId: string | null; quickKey: boolean; barcodes?: { code: string }[] }

/**
 * Till product search: forgiving of typos ("choclate"), word order and initials, and matches SKU, PLU, barcode starts
 * and category names too. Best match first. Runs on the till itself, so it works offline.
 */
export function searchProducts<T extends Searchable>(products: T[], query: string, categories: Record<string, string> = {}, max = 40): T[] {
  const q = query.trim();
  if (q.length < 2) return [];
  const code = q.replace(/\s+/g, "").toUpperCase();
  const scored: { p: T; s: number }[] = [];
  for (const p of products) {
    let s = bestScore(q, [[p.name, 1], [p.sku, 0.9], [p.categoryId ? categories[p.categoryId] : null, 0.45]]);
    if (p.plu && p.plu.toUpperCase() === code) s = Math.max(s, 0.99);
    if (code.length >= 4 && p.barcodes?.some((b) => b.code.startsWith(code))) s = Math.max(s, 0.8);
    if (s < 0.3) continue;
    if (p.quickKey) s += 0.01; // popular items first among equals
    scored.push({ p, s });
  }
  return scored.sort((a, b) => b.s - a.s || a.p.name.localeCompare(b.p.name)).slice(0, max).map((x) => x.p);
}
