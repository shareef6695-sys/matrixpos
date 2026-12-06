import { describe, expect, it } from "vitest";
import { billNeedsApproval, billPayBlock, billWaiting } from "../src/lib/hq/purchasing";
import { can } from "../src/lib/hq/roles";

const me = { userId: "u1", owner: false };
const bill = (b: Partial<{ matchStatus: string | null; createdById: string | null; isExpense: boolean }> = {}) => ({ matchStatus: null, createdById: "u2", isExpense: false, ...b });

describe("bills: approval limit and two people", () => {
  it("needs the owner over the limit, unless the owner entered it", () => {
    expect(billNeedsApproval(500_001, 500_000, false)).toBe(true);
    expect(billNeedsApproval(500_000, 500_000, false)).toBe(false);
    expect(billNeedsApproval(9_000_000, 500_000, true)).toBe(false);
  });
  it("can't pay a bill waiting on the owner", () => {
    expect(billPayBlock(bill({ matchStatus: "HELD" }), me, true)).toMatch(/on hold/);
    expect(billPayBlock(bill({ matchStatus: "APPROVAL" }), me, true)).toMatch(/approval limit/);
    expect(billPayBlock(bill({ matchStatus: "APPROVAL" }), { userId: "o", owner: true }, true)).toMatch(/approval limit/);
    expect(billWaiting("APPROVAL")).toBe(true);
    expect(billWaiting("RELEASED")).toBe(false);
  });
  it("whoever entered a bill can't record paying it, except the owner or with the rule off", () => {
    expect(billPayBlock(bill({ createdById: "u1" }), me, true)).toMatch(/someone else/);
    expect(billPayBlock(bill({ createdById: "u1" }), me, false)).toBeNull();
    expect(billPayBlock(bill({ createdById: "u1" }), { userId: "u1", owner: true }, true)).toBeNull();
    expect(billPayBlock(bill({ createdById: "u2" }), me, true)).toBeNull();
    expect(billPayBlock(bill({ matchStatus: "RELEASED", createdById: "u2" }), me, true)).toBeNull();
  });
  it("an expense is paid as it's saved, so the two-people rule doesn't apply to it", () => {
    expect(billPayBlock(bill({ createdById: "u1", isExpense: true }), me, true)).toBeNull();
  });
});

describe("audit log access", () => {
  it("is for the owner and managers only", () => {
    expect(can("OWNER", "audit.view")).toBe(true);
    expect(can("MANAGER", "audit.view")).toBe(true);
    for (const r of ["ACCOUNTS", "SALES", "PROJECTS", "VIEWER"] as const) expect(can(r, "audit.view")).toBe(false);
  });
});
