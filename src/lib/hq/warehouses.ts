// Places stock is kept, and the checks on moving it between them. Pure, so it can be unit tested.
import { fromMilli } from "./stock";

export const WAREHOUSE_KIND_LABEL: Record<string, string> = { WAREHOUSE: "Warehouse", BRANCH: "Branch", VAN: "Van", TRANSIT: "In transit" };

export const TRANSFER_STATUS: Record<string, { label: string; cls: string }> = {
  DRAFT: { label: "Draft", cls: "bg-slate-100 text-slate-700" },
  IN_TRANSIT: { label: "On its way", cls: "bg-amber-100 text-amber-800" },
  RECEIVED: { label: "Received", cls: "bg-emerald-100 text-emerald-800" },
  CANCELLED: { label: "Cancelled", cls: "bg-slate-100 text-slate-500 line-through" },
};

export interface TransferLineCheck { name: string; itemId: string; trackStock: boolean; qtyMilli: number; available: number; serialProblem: string | null }

/** The first problem with a transfer's lines, or null: stock items only, each once, more than 0, no more than is there. */
export function transferProblem(lines: TransferLineCheck[]): string | null {
  if (!lines.length) return "Add at least one item";
  const seen = new Set<string>();
  for (const l of lines) {
    if (!l.trackStock) return `${l.name} isn't a stock item`;
    if (seen.has(l.itemId)) return `${l.name} is on the transfer twice. Put it on one line.`;
    seen.add(l.itemId);
    if (!(l.qtyMilli > 0) || l.qtyMilli > 1_000_000_000) return `${l.name}: the quantity must be more than 0, with up to 3 decimals`;
    if (l.qtyMilli > l.available) return `${l.name}: only ${fromMilli(Math.max(0, l.available))} there to send`;
    if (l.serialProblem) return l.serialProblem;
  }
  return null;
}

/**
 * What to send to bring each place up to its reorder level, from the place with the most to spare: the van and branch
 * restock list. `levels` and `onHand` are per place and item, in thousandths.
 */
export function restockSuggestions(p: { places: { id: string; isDefault: boolean }[]; onHand: Map<string, number>; levels: Map<string, number> }) {
  const key = (w: string, i: string) => `${w}|${i}`;
  const out: { itemId: string; toId: string; fromId: string; qtyMilli: number }[] = [];
  const spare = new Map(p.onHand);
  for (const [k, level] of p.levels) {
    const [toId, itemId] = k.split("|");
    const short = level - (p.onHand.get(k) ?? 0);
    if (short <= 0) continue;
    const from = p.places.filter((w) => w.id !== toId).map((w) => ({ w, has: spare.get(key(w.id, itemId)) ?? 0, keep: p.levels.get(key(w.id, itemId)) ?? 0 }))
      .map((x) => ({ ...x, free: x.has - x.keep })).filter((x) => x.free > 0)
      .sort((a, b) => Number(b.w.isDefault) - Number(a.w.isDefault) || b.free - a.free)[0];
    if (!from) continue;
    const qty = Math.min(short, from.free);
    spare.set(key(from.w.id, itemId), from.has - qty);
    out.push({ itemId, toId, fromId: from.w.id, qtyMilli: qty });
  }
  return out;
}
