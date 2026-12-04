import { minorToInput } from "./money";

/** Purchase request or order lines as the editor shows them. */
export const purchaseLinesForForm = (lines: { itemId: string | null; accountId: string | null; description: string; quantity: unknown; unitMinor: number; taxPct: unknown }[], currency: string) =>
  lines.map((l) => ({
    itemId: l.itemId, accountId: l.accountId, description: l.description, quantity: String(Number(l.quantity)),
    unit: minorToInput(l.unitMinor, currency), taxPct: Number(l.taxPct) ? String(Number(l.taxPct)) : "",
  }));
