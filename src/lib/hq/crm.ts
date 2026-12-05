// CRM maths: win chance, weighted pipeline, win rates and follow-up due states. Pure, so it can be unit tested.
import { LEAD_STAGES } from "./labels";

export type LeadStage = (typeof LEAD_STAGES)[number];

/** The usual chance of winning a lead at each stage, used when the lead doesn't have its own. */
export const STAGE_CHANCE: Record<LeadStage, number> = { NEW: 10, CONTACTED: 20, QUALIFIED: 40, PROPOSAL: 60, WON: 100, LOST: 0 };

export const FOLLOW_UP_KINDS = ["CALL", "EMAIL", "WHATSAPP", "MEETING", "VISIT", "TASK"] as const;
export const FOLLOW_UP_LABEL: Record<(typeof FOLLOW_UP_KINDS)[number], string> = {
  CALL: "Call", EMAIL: "Email", WHATSAPP: "WhatsApp", MEETING: "Meeting", VISIT: "Site visit", TASK: "To do",
};

export const LOST_REASONS = ["Price too high", "Went with a competitor", "No budget", "No reply", "Not ready yet", "Didn't need it after all", "We couldn't supply it"];

/** A lead's chance of winning, 0 to 100: its own figure while it's open, else the stage's. Won is 100, lost 0. */
export function chanceOf(l: { stage: LeadStage; probability?: number | null }): number {
  if (l.stage === "WON" || l.stage === "LOST") return STAGE_CHANCE[l.stage];
  const p = l.probability;
  return p != null && Number.isFinite(p) ? Math.min(100, Math.max(0, Math.round(p))) : STAGE_CHANCE[l.stage];
}

/** Expected value times the chance of winning, rounded to whole minor units. */
export const weighted = (valueMinor: number, chance: number) => Math.round((valueMinor * chance) / 100);

export interface ClosedLead { stage: LeadStage; valueMinor: number; createdAt: Date; closedAt: Date | null }

export interface WinStats { won: number; lost: number; rate: number | null; wonValue: number; avgWon: number | null; avgDays: number | null }

/**
 * Win rate (won / (won + lost), by count), value won, average won deal and the average days from lead to win.
 * Leads still open are ignored. Values must already be in one currency.
 */
export function winStats(leads: ClosedLead[]): WinStats {
  const won = leads.filter((l) => l.stage === "WON");
  const lost = leads.filter((l) => l.stage === "LOST").length;
  const wonValue = won.reduce((n, l) => n + l.valueMinor, 0);
  const days = won.filter((l) => l.closedAt).map((l) => Math.max(0, Math.round((l.closedAt!.getTime() - l.createdAt.getTime()) / 86_400_000)));
  return {
    won: won.length, lost, rate: won.length + lost ? Math.round((won.length / (won.length + lost)) * 1000) / 10 : null,
    wonValue, avgWon: won.length ? Math.round(wonValue / won.length) : null,
    avgDays: days.length ? Math.round(days.reduce((a, b) => a + b, 0) / days.length) : null,
  };
}

/** Win stats per group (salesperson, source...), biggest won value first. Leads without a key go under "". */
export function winStatsBy<T extends ClosedLead>(leads: T[], key: (l: T) => string | null | undefined): { key: string; stats: WinStats }[] {
  const groups = new Map<string, T[]>();
  for (const l of leads) {
    const k = key(l) ?? "";
    groups.set(k, [...(groups.get(k) ?? []), l]);
  }
  return [...groups.entries()].map(([k, rows]) => ({ key: k, stats: winStats(rows) })).sort((a, b) => b.stats.wonValue - a.stats.wonValue || b.stats.won - a.stats.won || a.key.localeCompare(b.key));
}

export type DueState = "overdue" | "today" | "soon" | "later";

/** Where a follow-up due on `due` (YYYY-MM-DD) sits relative to `today`: soon is within the next 7 days. */
export function dueState(due: string, today: string): DueState {
  if (due < today) return "overdue";
  if (due === today) return "today";
  const days = (Date.parse(`${due}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000;
  return days <= 7 ? "soon" : "later";
}

/**
 * The weighted pipeline by the month each open lead is expected to close (YYYY-MM). Leads with no date, or a date
 * already past, go in the current month.
 */
export function forecastByMonth(leads: { stage: LeadStage; probability?: number | null; valueMinor: number; expectedClose: string | null }[], thisMonth: string, months = 6) {
  const keys = Array.from({ length: months }, (_, i) => {
    const [y, m] = thisMonth.split("-").map(Number);
    const d = new Date(Date.UTC(y, m - 1 + i, 1));
    return d.toISOString().slice(0, 7);
  });
  const out = keys.map((k) => ({ month: k, count: 0, value: 0, weighted: 0 }));
  let later = { count: 0, value: 0, weighted: 0 };
  for (const l of leads) {
    if (l.stage === "WON" || l.stage === "LOST") continue;
    const month = !l.expectedClose || l.expectedClose.slice(0, 7) < thisMonth ? thisMonth : l.expectedClose.slice(0, 7);
    const row = out.find((r) => r.month === month);
    const w = weighted(l.valueMinor, chanceOf(l));
    if (row) { row.count++; row.value += l.valueMinor; row.weighted += w; } else later = { count: later.count + 1, value: later.value + l.valueMinor, weighted: later.weighted + w };
  }
  return { months: out, later };
}

/** When a lead's stage changes: the close date to keep. Moving into won or lost stamps it; moving out clears it. */
export function closedAtFor(stage: LeadStage, before: { stage: LeadStage; closedAt: Date | null } | null, now = new Date()): Date | null {
  if (stage !== "WON" && stage !== "LOST") return null;
  return before && before.stage === stage && before.closedAt ? before.closedAt : now;
}
