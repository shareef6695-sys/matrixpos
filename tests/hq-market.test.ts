import { describe, expect, it } from "vitest";
import { can, ROLE_PERMISSIONS, STAFF_ROLES } from "@/lib/hq/roles";
import { MARKET_STARTER } from "@/lib/hq/market-starter";
import { MARKET_STARTER_CONTACTS } from "@/lib/hq/market-starter-contacts";
import { filterMarket, leadCompanyFor, parseValueText, shortMoney, WINDOW_OF, type MarketRow } from "@/lib/hq/market";

describe("reading published values", () => {
  it("reads Saudi riyal amounts written in the usual ways", () => {
    expect(parseValueText("SR2.7bn")).toEqual({ currency: "SAR", minor: 270_000_000_000 });
    expect(parseValueText("SAR 463.1m")).toEqual({ currency: "SAR", minor: 46_310_000_000 });
    expect(parseValueText("Est. SR730m")).toEqual({ currency: "SAR", minor: 73_000_000_000 });
    expect(parseValueText("MEP subcontract SR352.6m")).toEqual({ currency: "SAR", minor: 35_260_000_000 });
    expect(parseValueText("SAR 148.45m")).toEqual({ currency: "SAR", minor: 14_845_000_000 });
    expect(parseValueText("SAR 41m")).toEqual({ currency: "SAR", minor: 4_100_000_000 });
  });
  it("reads dollars, and the low end of a range", () => {
    expect(parseValueText("$400m")).toEqual({ currency: "USD", minor: 40_000_000_000 });
    expect(parseValueText("Est. $500m–$600m")).toEqual({ currency: "USD", minor: 50_000_000_000 });
    expect(parseValueText("Over $1bn (project)")).toEqual({ currency: "USD", minor: 100_000_000_000 });
    expect(parseValueText("$3.465bn")).toEqual({ currency: "USD", minor: 346_500_000_000 });
  });
  it("handles very large programmes without losing precision", () => {
    expect(parseValueText("SR115bn (programme)").minor).toBe(11_500_000_000_000);
  });
  it("uses the fallback currency when none is written, and 0 when there is no number", () => {
    expect(parseValueText("1,250,000", "GBP")).toEqual({ currency: "GBP", minor: 125_000_000 });
    expect(parseValueText("Not disclosed")).toEqual({ currency: "SAR", minor: 0 });
    expect(parseValueText("")).toEqual({ currency: "SAR", minor: 0 });
    expect(parseValueText(null)).toEqual({ currency: "SAR", minor: 0 });
  });
});

describe("short money", () => {
  it("writes billions, millions and smaller amounts", () => {
    expect(shortMoney(270_000_000_000, "SAR")).toBe("SAR 2.7bn");
    expect(shortMoney(11_500_000_000_000, "SAR")).toBe("SAR 115bn");
    expect(shortMoney(35_260_000_000, "SAR")).toBe("SAR 353m");
    expect(shortMoney(4_100_000, "SAR")).toBe("SAR 41,000");
    expect(shortMoney(0, "SAR")).toBe("");
  });
});

describe("selling window", () => {
  it("follows the stage", () => {
    expect(WINDOW_OF.DESIGN).toBe("SPEC");
    expect(WINDOW_OF.TENDER).toBe("QUOTE");
    expect(WINDOW_OF.CONSTRUCTION).toBe("BUY");
    expect(WINDOW_OF.ON_HOLD).toBe("CLOSED");
  });
});

describe("filters", () => {
  const rows: (MarketRow & { id: string })[] = [
    { id: "a", name: "Almoosa Specialist Hospital", city: "Al Khobar", region: "Eastern", sector: "Healthcare", stage: "CONSTRUCTION", status: "NOT_STARTED", mepContractor: "BEC Arabia", assignedToId: "u1" },
    { id: "b", name: "Expo 2030 Convention Centre", city: "Riyadh", region: "Central", sector: "Commercial & mixed-use", stage: "TENDER", status: "QUOTED", assignedToId: null },
    { id: "c", name: "Masar Package A", city: "Makkah", region: "Western", sector: "Hospitality", stage: "CONSTRUCTION", status: "CONTACTED", mainContractor: "Mobco Group", assignedToId: "u2" },
  ];
  const ids = (f: Parameters<typeof filterMarket>[1]) => filterMarket(rows, f).map((r) => r.id);
  it("filters by region, stage, window, status and person", () => {
    expect(ids({ region: "Western" })).toEqual(["c"]);
    expect(ids({ stage: "TENDER" })).toEqual(["b"]);
    expect(ids({ window: "BUY" })).toEqual(["a", "c"]);
    expect(ids({ status: "QUOTED" })).toEqual(["b"]);
    expect(ids({ who: "u1" })).toEqual(["a"]);
    expect(ids({ who: "none" })).toEqual(["b"]);
  });
  it("searches every word across names and companies", () => {
    expect(ids({ q: "bec khobar" })).toEqual(["a"]);
    expect(ids({ q: "mobco" })).toEqual(["c"]);
    expect(ids({ q: "nothing like it" })).toEqual([]);
  });
});

describe("who a lead is with", () => {
  it("prefers the MEP contractor, then the main contractor, then the owner", () => {
    expect(leadCompanyFor({ mepContractor: "Elegancia Arabia", mainContractor: "FCC / Nesma", owner: "Qiddiya" })).toBe("Elegancia Arabia");
    expect(leadCompanyFor({ mepContractor: "", mainContractor: "Mobco Group", owner: "Umm Al Qura" })).toBe("Mobco Group");
    expect(leadCompanyFor({ owner: "Expo 2030 Riyadh Company" })).toBe("Expo 2030 Riyadh Company");
    expect(leadCompanyFor({})).toBeNull();
  });
  it("skips placeholders that aren't a company", () => {
    expect(leadCompanyFor({ mepContractor: "In main contractor's scope", mainContractor: "Urbacon Saudi Company" })).toBe("Urbacon Saudi Company");
    expect(leadCompanyFor({ mepContractor: "In JV scope", mainContractor: "Bidders: Taqa, ACWA", owner: "Petrokemya" })).toBe("Petrokemya");
  });
});

describe("who can use the tracker", () => {
  it("gives the Project tracker role the tracker and their own leave and expenses, nothing else", () => {
    expect(ROLE_PERMISSIONS.TRACKER).toEqual(["market.view", "market.edit", "self.service"]);
    expect(can("TRACKER", "leads.view")).toBe(false);
    expect(can("TRACKER", "clients.view")).toBe(false);
    expect(can("TRACKER", "dashboard.view")).toBe(false);
    expect(STAFF_ROLES).toContain("TRACKER");
  });
  it("keeps the tracker for sales, managers and the owner; read-only staff can look", () => {
    for (const r of ["OWNER", "MANAGER", "SALES"] as const) expect(can(r, "market.edit"), r).toBe(true);
    expect(can("VIEWER", "market.view")).toBe(true);
    expect(can("VIEWER", "market.edit")).toBe(false);
    expect(can("ACCOUNTS", "market.view")).toBe(false);
  });
});

describe("starter contacts", () => {
  it("belong to starter projects and each has a way to reach the company", () => {
    const refs = new Set(MARKET_STARTER.map((p) => p.ref));
    for (const [ref, list] of Object.entries(MARKET_STARTER_CONTACTS)) {
      expect(refs.has(ref), ref).toBe(true);
      for (const c of list) {
        expect(c.company.trim(), ref).not.toBe("");
        expect(Boolean(c.phone || c.email || c.website), `${ref} ${c.company}`).toBe(true);
        for (const u of [c.website, c.vendorUrl, c.sourceUrl]) if (u) expect(u, `${ref} ${c.company}`).toMatch(/^https?:\/\//);
      }
    }
  });
});
