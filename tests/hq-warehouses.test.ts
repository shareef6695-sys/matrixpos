import { describe, expect, it } from "vitest";
import { restockSuggestions, transferProblem } from "@/lib/hq/warehouses";

const line = (o: Partial<Parameters<typeof transferProblem>[0][number]> = {}) => ({ name: "Router", itemId: "a", trackStock: true, qtyMilli: 2000, available: 5000, serialProblem: null, ...o });

describe("transferProblem", () => {
  it("accepts a good transfer", () => expect(transferProblem([line(), line({ itemId: "b", name: "Cable" })])).toBeNull());
  it("needs a line", () => expect(transferProblem([])).toMatch(/at least one/));
  it("refuses non-stock items", () => expect(transferProblem([line({ trackStock: false })])).toMatch(/isn't a stock item/));
  it("refuses the same item twice", () => expect(transferProblem([line(), line()])).toMatch(/twice/));
  it("refuses zero", () => expect(transferProblem([line({ qtyMilli: 0 })])).toMatch(/more than 0/));
  it("refuses more than is there", () => expect(transferProblem([line({ qtyMilli: 6000 })])).toBe("Router: only 5 there to send"));
  it("passes on serial problems", () => expect(transferProblem([line({ serialProblem: "Router: 2 serials needed" })])).toBe("Router: 2 serials needed"));
});

describe("restockSuggestions", () => {
  const places = [{ id: "main", isDefault: true }, { id: "van", isDefault: false }, { id: "jed", isDefault: false }];
  it("tops a van up from the default place first", () => {
    const out = restockSuggestions({ places, onHand: new Map([["main|x", 10_000], ["jed|x", 50_000], ["van|x", 1000]]), levels: new Map([["van|x", 4000]]) });
    expect(out).toEqual([{ itemId: "x", toId: "van", fromId: "main", qtyMilli: 3000 }]);
  });
  it("keeps what the sending place should keep", () => {
    const out = restockSuggestions({ places, onHand: new Map([["main|x", 5000], ["van|x", 0]]), levels: new Map([["van|x", 4000], ["main|x", 3000]]) });
    expect(out).toEqual([{ itemId: "x", toId: "van", fromId: "main", qtyMilli: 2000 }]);
  });
  it("suggests nothing when nobody has spare", () => {
    expect(restockSuggestions({ places, onHand: new Map([["van|x", 0]]), levels: new Map([["van|x", 4000]]) })).toEqual([]);
  });
  it("doesn't promise the same stock twice", () => {
    const out = restockSuggestions({ places, onHand: new Map([["main|x", 3000]]), levels: new Map([["van|x", 2000], ["jed|x", 2000]]) });
    expect(out.reduce((n, s) => n + s.qtyMilli, 0)).toBe(3000);
  });
});
