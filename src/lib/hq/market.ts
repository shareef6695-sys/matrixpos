// Project tracker (like a MEED Projects list): construction projects in the market that may need what HQ sells.
// Pure helpers, tested in tests/hq-market.test.ts. Server code is in src/lib/server/actions/hq-market.ts.

export const MARKET_STAGES = ["PLANNING", "DESIGN", "TENDER", "AWARDED", "CONSTRUCTION", "COMPLETED", "ON_HOLD"] as const;
export type MarketStage = (typeof MARKET_STAGES)[number];
/** The stages shown as the pipeline strip, in order. */
export const LIVE_STAGES = ["PLANNING", "DESIGN", "TENDER", "AWARDED", "CONSTRUCTION"] as const satisfies readonly MarketStage[];

export const MARKET_STAGE_LABEL: Record<MarketStage, string> = {
  PLANNING: "Planning", DESIGN: "Design", TENDER: "Tender", AWARDED: "Awarded", CONSTRUCTION: "Construction", COMPLETED: "Completed", ON_HOLD: "On hold",
};

/**
 * When and how to sell into a project, from its stage: get the products specified while it's designed, price the
 * bidders while it's out to tender, and sell to the contractor once it's awarded and being built.
 */
export type MarketWindow = "SPEC" | "QUOTE" | "BUY" | "CLOSED";
export const WINDOW_OF: Record<MarketStage, MarketWindow> = {
  PLANNING: "SPEC", DESIGN: "SPEC", TENDER: "QUOTE", AWARDED: "BUY", CONSTRUCTION: "BUY", COMPLETED: "CLOSED", ON_HOLD: "CLOSED",
};
export const WINDOW_LABEL: Record<MarketWindow, { label: string; cls: string; hint: string }> = {
  SPEC: { label: "Get specified", cls: "bg-sky-100 text-sky-800", hint: "Planning and design: get your products on the consultant's approved list." },
  QUOTE: { label: "Quote soon", cls: "bg-amber-100 text-amber-800", hint: "Out to tender: price the contractors who are bidding." },
  BUY: { label: "Buying now", cls: "bg-emerald-100 text-emerald-800", hint: "Awarded or being built: sell to the MEP or main contractor." },
  CLOSED: { label: "Closed", cls: "bg-slate-100 text-slate-600", hint: "Completed or on hold." },
};
export const MARKET_WINDOWS = ["SPEC", "QUOTE", "BUY", "CLOSED"] as const;

export const MARKET_STATUSES = ["NOT_STARTED", "RESEARCHING", "CONTACTED", "APPROVED", "QUOTED", "SUPPLYING", "LOST", "NOT_RELEVANT"] as const;
export type MarketStatus = (typeof MARKET_STATUSES)[number];
export const MARKET_STATUS: Record<MarketStatus, { label: string; cls: string }> = {
  NOT_STARTED: { label: "Not started", cls: "bg-slate-100 text-slate-700" },
  RESEARCHING: { label: "Researching", cls: "bg-slate-100 text-slate-700" },
  CONTACTED: { label: "Contacted", cls: "bg-sky-100 text-sky-800" },
  APPROVED: { label: "Registered / approved", cls: "bg-violet-100 text-violet-800" },
  QUOTED: { label: "Quoted", cls: "bg-amber-100 text-amber-800" },
  SUPPLYING: { label: "Supplying", cls: "bg-emerald-100 text-emerald-800" },
  LOST: { label: "Lost", cls: "bg-red-100 text-red-800" },
  NOT_RELEVANT: { label: "Not relevant", cls: "bg-slate-100 text-slate-500" },
};

export const MARKET_REGIONS = ["Western", "Central", "Eastern", "Northern", "Southern"];
export const MARKET_SECTORS = [
  "Residential", "Commercial & mixed-use", "Hospitality", "Healthcare", "Education", "Infrastructure & utilities",
  "Industrial", "Transport", "Sports & entertainment", "Religious & government",
];
/** What the project may buy from us. Free to extend: products are stored as text. */
export const MARKET_PRODUCTS = ["Fire piping", "CS pipes", "GI pipes", "HDPE fire mains", "Grooved"];

const UNIT: Record<string, number> = { k: 1e3, thousand: 1e3, m: 1e6, mn: 1e6, mln: 1e6, million: 1e6, b: 1e9, bn: 1e9, billion: 1e9 };
const CURRENCY: [RegExp, string][] = [
  [/\bsar\b|\bsr\s?\d|\bsr\b|ر\.?س/i, "SAR"],
  [/us\$|\$|\busd\b/i, "USD"],
  [/£|\bgbp\b/i, "GBP"],
  [/€|\beur\b/i, "EUR"],
  [/\baed\b|\bdhs?\b/i, "AED"],
];

/**
 * Reads a value as it's published ("SR2.7bn", "$94m", "Est. SAR 3.8bn", "Over $1bn") as an amount in minor units
 * (2 decimals) and its currency. The first number counts; a range ("$500m–$600m") takes its low end. Text with no
 * number gives 0. Without a currency sign it's taken to be in `fallback`.
 */
export function parseValueText(text: string | null | undefined, fallback = "SAR"): { currency: string; minor: number } {
  const s = (text ?? "").replace(/,/g, "");
  const m = s.match(/(\d+(?:\.\d+)?)\s*(billion|million|thousand|bn|mln|mn|b|m|k)?\b/i);
  if (!m) return { currency: fallback, minor: 0 };
  const unit = UNIT[(m[2] ?? "").toLowerCase()] ?? 1;
  const before = s.slice(0, (m.index ?? 0) + m[0].length);
  const currency = CURRENCY.find(([re]) => re.test(before))?.[1] ?? CURRENCY.find(([re]) => re.test(s))?.[1] ?? fallback;
  return { currency, minor: Math.round(Number(m[1]) * unit * 100) };
}

/** Value written short for a tight column: "SAR 2.7bn", "SAR 352m", "SAR 41,000". */
export function shortMoney(minor: number, currency: string): string {
  const major = minor / 100;
  if (!major) return "";
  if (major >= 1e9) return `${currency} ${(major / 1e9).toFixed(major >= 1e10 ? 0 : 1)}bn`;
  if (major >= 1e6) return `${currency} ${Math.round(major / 1e6)}m`;
  return `${currency} ${Math.round(major).toLocaleString("en-GB")}`;
}

export interface MarketFilter { q?: string; region?: string; sector?: string; stage?: string; window?: string; status?: string; who?: string }
export interface MarketRow {
  name: string; city?: string | null; region?: string | null; sector?: string | null; stage: MarketStage; status: MarketStatus;
  owner?: string | null; mainContractor?: string | null; mepContractor?: string | null; consultant?: string | null; scope?: string | null; assignedToId?: string | null;
}

/** The projects matching the filters. `who` is a person's id, or "none" for projects nobody looks after. */
export function filterMarket<T extends MarketRow>(rows: T[], f: MarketFilter): T[] {
  const words = (f.q ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter((r) => {
    if (f.region && r.region !== f.region) return false;
    if (f.sector && r.sector !== f.sector) return false;
    if (f.stage && r.stage !== f.stage) return false;
    if (f.window && WINDOW_OF[r.stage] !== f.window) return false;
    if (f.status && r.status !== f.status) return false;
    if (f.who && (f.who === "none" ? r.assignedToId : r.assignedToId !== f.who)) return false;
    if (words.length) {
      const hay = [r.name, r.city, r.region, r.owner, r.mainContractor, r.mepContractor, r.consultant, r.scope].filter(Boolean).join(" ").toLowerCase();
      if (!words.every((w) => hay.includes(w))) return false;
    }
    return true;
  });
}

/** Who a lead made from a project would be with: the MEP contractor if known, else the main contractor, else the owner. */
export function leadCompanyFor(p: { mepContractor?: string | null; mainContractor?: string | null; owner?: string | null }): string | null {
  const clean = (s?: string | null) => {
    const t = (s ?? "").trim();
    return t && !/^(in (the )?(main contractor'?s?|jv) scope|bidders?:)/i.test(t) ? t : null;
  };
  return clean(p.mepContractor) ?? clean(p.mainContractor) ?? clean(p.owner);
}
