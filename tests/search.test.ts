import { describe, expect, it } from "vitest";
import { bestScore, fuzzyScore, groupHits, matchCommands, parseQuery, rankHits, SHOP_SCOPES, type SearchHit } from "../src/lib/search";
import { searchProducts } from "../src/lib/pos/product-search";
import { kindsFor, roleSeesMoney } from "../src/lib/hq/search-access";
import { HQ_ACTIONS } from "../src/lib/hq/commands";
import { shopCommands } from "../src/lib/shop-commands";

describe("fuzzy matching", () => {
  it("ranks exact, then start, then word start, then inside", () => {
    const exact = fuzzyScore("acme", "Acme");
    const start = fuzzyScore("acme", "Acme Plumbing Ltd");
    const word = fuzzyScore("plumb", "Acme Plumbing Ltd");
    const inside = fuzzyScore("lumb", "Acme Plumbing Ltd");
    expect(exact).toBe(1);
    expect(start).toBeGreaterThan(word);
    expect(word).toBeGreaterThan(inside);
    expect(inside).toBeGreaterThan(0);
  });
  it("forgives small typos, accents and case", () => {
    expect(fuzzyScore("plumbng", "Acme Plumbing")).toBeGreaterThan(0);
    expect(fuzzyScore("choclate", "Dairy Milk Chocolate 45g")).toBeGreaterThan(0);
    expect(fuzzyScore("cafe", "Café Nero")).toBeGreaterThan(0.9);
    expect(fuzzyScore("ACME", "acme")).toBe(1);
  });
  it("finds initials and words in any order", () => {
    expect(fuzzyScore("abs", "Alpha Beta Solutions")).toBeGreaterThan(0);
    expect(fuzzyScore("plumbing acme", "Acme Plumbing")).toBeGreaterThan(0.5);
  });
  it("needs every word to match", () => {
    expect(fuzzyScore("acme bakery", "Acme Plumbing")).toBe(0);
    expect(fuzzyScore("zzz", "Acme Plumbing")).toBe(0);
  });
  it("numbers match only as typed", () => {
    expect(fuzzyScore("1250", "1150 Prepayments")).toBe(0);
    expect(fuzzyScore("1250", "1250 Stripe")).toBeGreaterThan(0.9);
  });
  it("short words don't fuzz into nonsense", () => {
    expect(fuzzyScore("ab", "Cd Ef")).toBe(0);
  });
  it("takes the best weighted field", () => {
    expect(bestScore("jo@acme.co.uk", [["Acme", 1], ["jo@acme.co.uk", 0.8]])).toBeCloseTo(0.8);
    expect(bestScore("", [["x", 1]])).toBe(1);
  });
});

describe("reading a query", () => {
  it("spots amounts typed any way", () => {
    expect(parseQuery("1250").amountMinor).toBe(125000);
    expect(parseQuery("£1,250.50").amountMinor).toBe(125050);
    expect(parseQuery("4.5").amountMinor).toBe(450);
    expect(parseQuery("-45.99").amountMinor).toBe(-4599);
    expect(parseQuery("acme").amountMinor).toBeNull();
    expect(parseQuery("1.234").amountMinor).toBeNull();
  });
  it("spots document numbers", () => {
    expect(parseQuery("MPI-2026-K7Q3M").docNumber).toBe("MPI-2026-K7Q3M");
    expect(parseQuery("mpi-2026").docNumber).toBe("MPI-2026");
    expect(parseQuery("k7q3m").docNumber).toBe("K7Q3M");
    expect(parseQuery("hello world").docNumber).toBeNull();
    expect(parseQuery("inv-2026-00042").docNumber).toBe("INV-2026-00042");
    expect(parseQuery("PO/2612/0042").docNumber).toBe("PO/2612/0042");
    expect(parseQuery("e0042").docNumber).toBe("E0042");
    expect(parseQuery("invoice").docNumber).toBeNull();
  });
  it("reads a scope before a colon", () => {
    expect(parseQuery("inv: acme")).toMatchObject({ scope: ["invoice"], text: "acme" });
    expect(parseQuery("bill:120")).toMatchObject({ scope: ["bill"], amountMinor: 12000 });
    expect(parseQuery("p: milk", SHOP_SCOPES)).toMatchObject({ scope: ["product"], text: "milk" });
    expect(parseQuery("nope: acme")).toMatchObject({ scope: null, text: "nope: acme" });
    expect(parseQuery("constructor: x").scope).toBeNull();
  });
  it("trims and caps what's typed", () => {
    expect(parseQuery("  a   b ").text).toBe("a b");
    expect(parseQuery("x".repeat(500)).text).toHaveLength(100);
  });
});

describe("ranking results", () => {
  const hit = (kind: SearchHit["kind"], id: string, score: number): SearchHit => ({ kind, id, title: id, href: `/${id}`, score });
  it("puts the best first, drops duplicates and caps each kind", () => {
    const hits = [hit("client", "a", 0.5), hit("invoice", "b", 0.9), hit("client", "a", 0.4), ...Array.from({ length: 9 }, (_, i) => hit("task", `t${i}`, 0.3))];
    const out = rankHits(hits, 5);
    expect(out[0].id).toBe("b");
    expect(out.filter((h) => h.id === "a")).toHaveLength(1);
    expect(out.filter((h) => h.kind === "task")).toHaveLength(5);
    expect(groupHits(out).map((g) => g.kind)).toEqual(["invoice", "client", "task"]);
  });
  it("drops non-matches", () => {
    expect(rankHits([hit("client", "a", 0)])).toEqual([]);
  });
});

describe("pages and actions", () => {
  const cmds = [...HQ_ACTIONS];
  it("finds actions by name or by what people call them", () => {
    expect(matchCommands("new inv", cmds)[0].label).toBe("New invoice");
    expect(matchCommands("mtd", cmds)[0].label).toBe("Work out a VAT return");
    expect(matchCommands("p&l", cmds)[0].label).toBe("Profit and loss");
    expect(matchCommands("who owes", cmds)[0].label).toMatch(/debtors/);
    expect(matchCommands("", cmds)).toEqual([]);
  });
  it("only gives shop owners the owner pages", () => {
    expect(shopCommands("MANAGER").some((c) => c.href === "/admin/billing")).toBe(false);
    expect(shopCommands("OWNER").some((c) => c.href === "/admin/billing")).toBe(true);
  });
});

describe("HQ search follows the roles", () => {
  it("project staff never search invoices, quotes, bills or the bank, and see no amounts", () => {
    const k = kindsFor("PROJECTS");
    for (const x of ["invoice", "quote", "credit", "payment", "bill", "bank", "account", "lead", "shop"] as const) expect(k).not.toContain(x);
    expect(k).toEqual(expect.arrayContaining(["client", "project", "task", "contract", "item"]));
    expect(roleSeesMoney("PROJECTS")).toBe(false);
  });
  it("only the owner searches POS shop customers", () => {
    expect(kindsFor("OWNER")).toContain("shop");
    for (const r of ["MANAGER", "SALES", "ACCOUNTS", "VIEWER"] as const) expect(kindsFor(r)).not.toContain("shop");
  });
  it("sales staff don't search the books", () => {
    expect(kindsFor("SALES")).not.toContain("bank");
    expect(kindsFor("SALES")).toContain("invoice");
    expect(roleSeesMoney("SALES")).toBe(true);
  });
});

describe("till product search", () => {
  const products = [
    { id: "1", name: "Dairy Milk Chocolate 45g", sku: "CAD45", plu: null, categoryId: "c1", quickKey: false, barcodes: [{ code: "7622210449283" }] },
    { id: "2", name: "Semi Skimmed Milk 2L", sku: null, plu: "101", categoryId: "c2", quickKey: true, barcodes: [] },
    { id: "3", name: "Bananas", sku: null, plu: "4011", categoryId: "c3", quickKey: false, barcodes: [] },
  ];
  const cats = { c1: "Confectionery", c2: "Dairy", c3: "Fruit & veg" };
  it("matches with typos and ranks the best first", () => {
    expect(searchProducts(products, "choclate", cats).map((p) => p.id)).toEqual(["1"]);
    expect(searchProducts(products, "milk", cats)[0].id).toBe("2");
    expect(searchProducts(products, "banan", cats)[0].id).toBe("3");
  });
  it("matches SKU, PLU, barcode starts and category", () => {
    expect(searchProducts(products, "cad45", cats)[0].id).toBe("1");
    expect(searchProducts(products, "4011", cats)[0].id).toBe("3");
    expect(searchProducts(products, "76222104", cats)[0].id).toBe("1");
    expect(searchProducts(products, "fruit", cats)[0].id).toBe("3");
  });
  it("needs two letters", () => {
    expect(searchProducts(products, "m", cats)).toEqual([]);
  });
});
