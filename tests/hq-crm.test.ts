import { describe, expect, it } from "vitest";
import { chanceOf, closedAtFor, dueState, forecastByMonth, weighted, winStats, winStatsBy } from "@/lib/hq/crm";

const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe("win chance", () => {
  it("uses the stage's usual chance unless the lead has its own", () => {
    expect(chanceOf({ stage: "QUALIFIED" })).toBe(40);
    expect(chanceOf({ stage: "QUALIFIED", probability: 75 })).toBe(75);
    expect(chanceOf({ stage: "PROPOSAL", probability: 130 })).toBe(100);
  });
  it("is 100 once won and 0 once lost, whatever was typed", () => {
    expect(chanceOf({ stage: "WON", probability: 20 })).toBe(100);
    expect(chanceOf({ stage: "LOST", probability: 90 })).toBe(0);
  });
  it("weights the value", () => expect(weighted(1_000_00, 35)).toBe(35_000));
});

describe("win rate", () => {
  const leads = [
    { stage: "WON" as const, valueMinor: 500_00, createdAt: d("2026-01-01"), closedAt: d("2026-01-11"), owner: "a" },
    { stage: "WON" as const, valueMinor: 300_00, createdAt: d("2026-01-01"), closedAt: d("2026-01-21"), owner: "b" },
    { stage: "LOST" as const, valueMinor: 900_00, createdAt: d("2026-01-01"), closedAt: d("2026-01-05"), owner: "a" },
    { stage: "PROPOSAL" as const, valueMinor: 100_00, createdAt: d("2026-01-01"), closedAt: null, owner: "a" },
  ];
  it("counts won against won plus lost, ignoring open leads", () => {
    const s = winStats(leads);
    expect(s).toMatchObject({ won: 2, lost: 1, rate: 66.7, wonValue: 800_00, avgWon: 400_00, avgDays: 15 });
  });
  it("has no rate when nothing has closed", () => expect(winStats([leads[3]]).rate).toBeNull());
  it("groups by salesperson, biggest won value first", () => {
    const g = winStatsBy(leads, (l) => l.owner);
    expect(g.map((x) => [x.key, x.stats.rate])).toEqual([["a", 50], ["b", 100]]);
  });
});

describe("follow-ups", () => {
  it("sorts due dates into overdue, today, the next 7 days and later", () => {
    expect(dueState("2026-12-04", "2026-12-05")).toBe("overdue");
    expect(dueState("2026-12-05", "2026-12-05")).toBe("today");
    expect(dueState("2026-12-12", "2026-12-05")).toBe("soon");
    expect(dueState("2026-12-13", "2026-12-05")).toBe("later");
  });
});

describe("forecast", () => {
  it("puts weighted value in the month each lead should close, overdue and undated in this month", () => {
    const f = forecastByMonth([
      { stage: "PROPOSAL", valueMinor: 1000, expectedClose: "2026-12-20" },
      { stage: "NEW", valueMinor: 1000, expectedClose: null },
      { stage: "QUALIFIED", valueMinor: 1000, expectedClose: "2026-10-01" },
      { stage: "QUALIFIED", probability: 50, valueMinor: 1000, expectedClose: "2027-02-01" },
      { stage: "QUALIFIED", valueMinor: 1000, expectedClose: "2028-01-01" },
      { stage: "WON", valueMinor: 1000, expectedClose: "2026-12-01" },
    ], "2026-12", 3);
    expect(f.months).toEqual([
      { month: "2026-12", count: 3, value: 3000, weighted: 600 + 100 + 400 },
      { month: "2027-01", count: 0, value: 0, weighted: 0 },
      { month: "2027-02", count: 1, value: 1000, weighted: 500 },
    ]);
    expect(f.later).toEqual({ count: 1, value: 1000, weighted: 400 });
  });
});

describe("close date", () => {
  const now = d("2026-12-05");
  it("stamps won and lost, keeps an existing stamp, clears it when reopened", () => {
    expect(closedAtFor("WON", { stage: "PROPOSAL", closedAt: null }, now)).toEqual(now);
    expect(closedAtFor("WON", { stage: "WON", closedAt: d("2026-11-01") }, now)).toEqual(d("2026-11-01"));
    expect(closedAtFor("LOST", { stage: "WON", closedAt: d("2026-11-01") }, now)).toEqual(now);
    expect(closedAtFor("QUALIFIED", { stage: "WON", closedAt: d("2026-11-01") }, now)).toBeNull();
  });
});
