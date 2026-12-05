// Smart search: the pure parts (query parsing, ranking, pages and actions) shared by Matrix HQ, the shop back
// office and their search palette. Fuzzy text matching is in ./fuzzy. Unit tested in tests/search.test.ts.
import { bestScore } from "@/lib/fuzzy";

export { bestScore, digits, fuzzyScore, normalise } from "@/lib/fuzzy";

export const HQ_KINDS = [
  "client", "contact", "lead", "quote", "invoice", "credit", "payment", "recurring",
  "bill", "supplier", "account", "bank", "project", "task", "contract", "item", "shop",
] as const;
export const SHOP_KINDS = ["product", "customer", "sale", "posSupplier", "order", "offer", "posBill", "ledger", "staff", "store"] as const;
export type HqKind = (typeof HQ_KINDS)[number];
export type ShopKind = (typeof SHOP_KINDS)[number];
export type SearchKind = HqKind | ShopKind;

export const KIND_LABEL: Record<SearchKind, string> = {
  client: "Clients", contact: "Contacts", lead: "Leads", quote: "Quotes", invoice: "Invoices", credit: "Credit notes",
  payment: "Payments", recurring: "Repeating invoices", bill: "Bills & expenses", supplier: "Suppliers",
  account: "Accounts", bank: "Bank lines", project: "Projects", task: "Tasks", contract: "Contracts",
  item: "Catalogue", shop: "POS customers",
  product: "Products", customer: "Customers", sale: "Sales and refunds", posSupplier: "Suppliers", order: "Purchase orders",
  offer: "Offers", posBill: "Bills & expenses", ledger: "Accounts", staff: "Staff", store: "Stores",
};
/** One word for the badge beside each result. */
export const KIND_BADGE: Record<SearchKind, string> = {
  client: "Client", contact: "Contact", lead: "Lead", quote: "Quote", invoice: "Invoice", credit: "Credit", payment: "Payment",
  recurring: "Repeat", bill: "Bill", supplier: "Supplier", account: "Account", bank: "Bank", project: "Project", task: "Task",
  contract: "Contract", item: "Item", shop: "Shop",
  product: "Product", customer: "Customer", sale: "Sale", posSupplier: "Supplier", order: "Order", offer: "Offer",
  posBill: "Bill", ledger: "Account", staff: "Staff", store: "Store",
};

export type Scopes = Record<string, SearchKind[]>;
/** Words that, typed before a colon, search only that kind in HQ: "inv: acme", "bill: 120". */
export const HQ_SCOPES: Scopes = {
  client: ["client", "contact"], clients: ["client", "contact"], contact: ["contact"], contacts: ["contact"],
  lead: ["lead"], leads: ["lead"],
  quote: ["quote"], quotes: ["quote"], q: ["quote"],
  invoice: ["invoice"], invoices: ["invoice"], inv: ["invoice"], i: ["invoice"],
  credit: ["credit"], cn: ["credit"],
  payment: ["payment"], payments: ["payment"], pay: ["payment"],
  repeat: ["recurring"], recurring: ["recurring"],
  bill: ["bill"], bills: ["bill"], expense: ["bill"], expenses: ["bill"],
  supplier: ["supplier"], suppliers: ["supplier"],
  account: ["account"], accounts: ["account"], acc: ["account"],
  bank: ["bank"], txn: ["bank"],
  project: ["project"], projects: ["project"], p: ["project"],
  task: ["task"], tasks: ["task"], t: ["task"],
  contract: ["contract"], contracts: ["contract"],
  item: ["item"], items: ["item"], catalogue: ["item"],
  shop: ["shop"], shops: ["shop"],
};
export const HQ_SCOPE_HINTS = ["inv:", "quote:", "bill:", "client:", "project:", "task:", "bank:", "account:"];

/** The same in a shop's back office: "p: milk", "sale: 4.50", "c: 07700". */
export const SHOP_SCOPES: Scopes = {
  product: ["product"], products: ["product"], p: ["product"], item: ["product"], barcode: ["product"],
  customer: ["customer"], customers: ["customer"], c: ["customer"], loyalty: ["customer"],
  sale: ["sale"], sales: ["sale"], receipt: ["sale"], r: ["sale"], refund: ["sale"],
  supplier: ["posSupplier"], suppliers: ["posSupplier"],
  order: ["order"], orders: ["order"], po: ["order"],
  offer: ["offer"], offers: ["offer"], deal: ["offer"], promo: ["offer"],
  bill: ["posBill"], bills: ["posBill"], expense: ["posBill"],
  account: ["ledger"], accounts: ["ledger"],
  staff: ["staff"], user: ["staff"],
  store: ["store"], stores: ["store"],
};
export const SHOP_SCOPE_HINTS = ["p:", "sale:", "c:", "supplier:", "po:", "offer:", "bill:", "staff:"];

export interface ParsedQuery {
  /** What was typed, without the scope. */
  text: string;
  /** Only these kinds, when the query starts with a scope like "inv:". */
  scope: SearchKind[] | null;
  /** The amount in pence (or cents...), when the text reads as money: "1250", "£1,250.50", "-45.99". */
  amountMinor: number | null;
  /** Upper-case text that could be part of a document number: "MPI-2026-K7Q3M", "K7Q3", "INV-2026-00042". */
  docNumber: string | null;
}

export function parseQuery(raw: string, scopes: Scopes = HQ_SCOPES): ParsedQuery {
  let text = String(raw ?? "").replace(/\s+/g, " ").trim().slice(0, 100);
  let scope: SearchKind[] | null = null;
  const m = text.match(/^([a-z]+)\s*:\s*(.*)$/i);
  if (m && Object.hasOwn(scopes, m[1].toLowerCase())) {
    scope = scopes[m[1].toLowerCase()];
    text = m[2].trim();
  }
  let amountMinor: number | null = null;
  const money = text.match(/^(-)?\s*[£$€]?\s*(-)?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?$/);
  if (money) {
    const pounds = parseInt(money[3].replace(/,/g, ""), 10);
    const pence = parseInt((money[4] ?? "").padEnd(2, "0") || "0", 10);
    const v = pounds * 100 + pence;
    if (Number.isSafeInteger(v) && v > 0 && v < 1e13) amountMinor = money[1] || money[2] ? -v : v;
  }
  const up = text.toUpperCase().replace(/\s+/g, "");
  // Old random numbers (MPI-2026-K7Q3M), and numbers from the number ranges (INV-2026-00042, PO/2612/0042, E0042).
  const docNumber = /^(MP[IQC]-?)?(\d{4}-?)?[2-9A-HJKMNP-Z]{3,5}$/.test(up) || /^MP[IQC](-\d{0,4})?$/.test(up)
    || (up.length <= 30 && /^[A-Z0-9]+([-/][A-Z0-9]+)*[-/]?$/.test(up) && /\d/.test(up)) ? up : null;
  return { text, scope, amountMinor, docNumber };
}

export interface SearchHit {
  kind: SearchKind;
  id: string;
  title: string;
  subtitle?: string;
  /** An amount or status shown on the right. */
  meta?: string;
  href: string;
  score: number;
  /** Shortcuts for the hit, like "New invoice" for a client. */
  actions?: { label: string; href: string }[];
}

/** Best first; at most `perKind` of each kind and `max` in all, so one busy kind can't push out the rest. */
export function rankHits(hits: SearchHit[], perKind = 5, max = 40): SearchHit[] {
  const seen = new Set<string>();
  const counts: Partial<Record<SearchKind, number>> = {};
  const out: SearchHit[] = [];
  for (const h of [...hits].filter((x) => x.score > 0).sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))) {
    const key = `${h.kind}:${h.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const n = counts[h.kind] ?? 0;
    if (n >= perKind) continue;
    counts[h.kind] = n + 1;
    out.push(h);
    if (out.length >= max) break;
  }
  return out;
}

/** Groups ranked hits by kind, keeping the order of each kind's best hit. */
export function groupHits(hits: SearchHit[]): { kind: SearchKind; hits: SearchHit[] }[] {
  const groups: { kind: SearchKind; hits: SearchHit[] }[] = [];
  for (const h of hits) {
    const g = groups.find((x) => x.kind === h.kind);
    if (g) g.hits.push(h);
    else groups.push({ kind: h.kind, hits: [h] });
  }
  return groups;
}

export interface Command { label: string; href: string; section: "Pages" | "Actions"; keywords?: string }

/** Pages and actions that match the query, best first. */
export function matchCommands(query: string, commands: Command[], max = 6): (Command & { score: number })[] {
  const q = query.trim();
  if (!q) return [];
  return commands
    .map((c) => ({ ...c, score: bestScore(q, [[c.label, 1], [c.keywords, 0.8]]) }))
    .filter((c) => c.score >= 0.3)
    .sort((a, b) => b.score - a.score || (a.section === "Actions" ? -1 : 1))
    .slice(0, max);
}
