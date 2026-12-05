// Management reports: profit by client, item and salesperson, and the cash-flow forecast. Pure, so it can be tested.

export interface SaleLine {
  clientId: string; clientName: string;
  itemId: string | null; itemName: string; // itemName is the line's description when it has no catalogue item
  personId: string | null;
  revenue: number; // before VAT, in the books' currency; negative on a credit note
  cost: number | null; // null when nothing is known about its cost
}

export interface MarginRow { id: string; label: string; revenue: number; cost: number; profit: number; margin: number | null; lines: number; noCost: number }

/** Adds sales lines up by client, item or salesperson; most profitable first. */
export function marginBy(lines: SaleLine[], key: (l: SaleLine) => { id: string; label: string }): MarginRow[] {
  const rows = new Map<string, MarginRow>();
  for (const l of lines) {
    const k = key(l);
    const r = rows.get(k.id) ?? { id: k.id, label: k.label, revenue: 0, cost: 0, profit: 0, margin: null, lines: 0, noCost: 0 };
    r.revenue += l.revenue;
    r.cost += l.cost ?? 0;
    r.lines++;
    if (l.cost === null && l.revenue > 0) r.noCost++;
    rows.set(k.id, r);
  }
  return [...rows.values()].map((r) => ({ ...r, profit: r.revenue - r.cost, margin: r.revenue > 0 ? (r.revenue - r.cost) / r.revenue : null }))
    .sort((a, b) => b.profit - a.profit || a.label.localeCompare(b.label));
}

export const totalsOf = (rows: MarginRow[]) => {
  const revenue = rows.reduce((n, r) => n + r.revenue, 0), cost = rows.reduce((n, r) => n + r.cost, 0);
  return { revenue, cost, profit: revenue - cost, margin: revenue > 0 ? (revenue - cost) / revenue : null, noCost: rows.reduce((n, r) => n + r.noCost, 0) };
};

/** Cost of an invoice line: what went out on delivery notes for its order line, else the item's cost now. */
export function lineCost(p: { quantity: number; delivered?: { quantity: number; unitCost: number }[]; avgCost?: number | null; trackStock?: boolean; itemCost?: number | null }): number | null {
  const d = (p.delivered ?? []).filter((x) => x.quantity > 0);
  const q = d.reduce((n, x) => n + x.quantity, 0);
  if (q > 0) return Math.round((d.reduce((n, x) => n + x.quantity * x.unitCost, 0) / q) * p.quantity);
  if (p.trackStock && p.avgCost != null) return Math.round(p.avgCost * p.quantity);
  if (p.itemCost != null) return Math.round(p.itemCost * p.quantity);
  return null;
}

// ---------------- Cash-flow forecast ----------------

export type FlowKind = "invoice" | "order" | "recurring" | "bill" | "po" | "payroll";
export const FLOW_LABEL: Record<FlowKind, string> = {
  invoice: "Invoices due", order: "Orders not yet invoiced", recurring: "Repeating invoices", bill: "Bills due", po: "Purchase orders not yet billed", payroll: "Salaries",
};
export interface Flow { date: string; amount: number; kind: FlowKind; label: string; href?: string } // amount: + money in, - money out

export interface ForecastWeek { start: string; end: string; in: number; out: number; net: number; closing: number; byKind: Partial<Record<FlowKind, number>>; flows: Flow[] }

const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/**
 * Cash week by week from today. Anything overdue is counted in the first week (it's what you're chasing now).
 * Flows past the last week are left out.
 */
export function weeklyForecast(opening: number, flows: Flow[], today: string, weeks = 13) {
  const out: ForecastWeek[] = [];
  let cash = opening;
  const overdue = { in: 0, out: 0 };
  for (const f of flows) if (f.date < today) { if (f.amount > 0) overdue.in += f.amount; else overdue.out -= f.amount; }
  for (let w = 0; w < weeks; w++) {
    const start = addDays(today, w * 7), end = addDays(start, 6);
    const these = flows.filter((f) => (w === 0 ? f.date <= end : f.date >= start && f.date <= end));
    const inflow = these.filter((f) => f.amount > 0).reduce((n, f) => n + f.amount, 0);
    const outflow = these.filter((f) => f.amount < 0).reduce((n, f) => n - f.amount, 0);
    const byKind: Partial<Record<FlowKind, number>> = {};
    for (const f of these) byKind[f.kind] = (byKind[f.kind] ?? 0) + f.amount;
    cash += inflow - outflow;
    out.push({ start, end, in: inflow, out: outflow, net: inflow - outflow, closing: cash, byKind, flows: these });
  }
  const lowest = out.reduce((m, w) => (w.closing < m.closing ? w : m), out[0]);
  return { weeks: out, overdue, lowest };
}

/** The dates a schedule falls on from `from` up to `until`, stepping with `next`. At most 60. */
export function datesUntil(from: string, until: string, next: (ymd: string) => string, end?: string | null) {
  const out: string[] = [];
  for (let d = from; d <= until && out.length < 60; d = next(d)) { if (end && d > end) break; out.push(d); }
  return out;
}
