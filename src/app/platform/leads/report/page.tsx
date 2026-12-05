import Link from "next/link";
import { db } from "@/lib/server/db";
import { requireHq, latestRates } from "@/lib/server/hq";
import { hqPeople } from "@/lib/server/hq-people";
import { PageHeader, Stat } from "@/components/admin";
import { chanceOf, forecastByMonth, winStats, winStatsBy, type WinStats } from "@/lib/hq/crm";
import { addDays, londonDate, londonDayStart } from "@/lib/dates";
import { fmtBase, toBase } from "@/lib/hq/base";

export const metadata = { title: "Win rate" };
export const dynamic = "force-dynamic";

const PERIODS: [string, string, number][] = [["90", "Last 90 days", 90], ["365", "Last 12 months", 365], ["ytd", "This year", 0], ["all", "All time", -1]];

const pct = (n: number | null) => (n === null ? "-" : `${n}%`);

function Table({ title, rows }: { title: string; rows: { key: string; stats: WinStats }[] }) {
  return (
    <div className="card overflow-x-auto p-0">
      <h2 className="p-4 font-semibold">{title}</h2>
      <table className="table">
        <thead><tr><th></th><th className="text-end">Won</th><th className="text-end">Lost</th><th className="text-end">Win rate</th><th className="text-end">Value won</th><th className="text-end">Average deal</th><th className="text-end">Days to win</th></tr></thead>
        <tbody>
          {rows.map(({ key, stats: s }) => (
            <tr key={key}><td>{key}</td><td className="text-end">{s.won}</td><td className="text-end">{s.lost}</td><td className="text-end font-semibold">{pct(s.rate)}</td><td className="text-end tabular-nums">{fmtBase(s.wonValue)}</td><td className="text-end tabular-nums">{s.avgWon === null ? "-" : fmtBase(s.avgWon)}</td><td className="text-end">{s.avgDays ?? "-"}</td></tr>
          ))}
          {!rows.length && <tr><td colSpan={7} className="text-center text-slate-500">No leads won or lost in this period.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

export default async function WinRate({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  await requireHq("leads.view");
  const { p = "365" } = await searchParams;
  const period = PERIODS.find((x) => x[0] === p) ?? PERIODS[1];
  const today = londonDate();
  const from = period[2] > 0 ? londonDayStart(addDays(today, -period[2])) : period[2] === 0 ? londonDayStart(`${today.slice(0, 4)}-01-01`) : null;
  const [closed, open, people, rates] = await Promise.all([
    db.hqLead.findMany({ where: { stage: { in: ["WON", "LOST"] }, ...(from ? { closedAt: { gte: from } } : {}) } }),
    db.hqLead.findMany({ where: { stage: { notIn: ["WON", "LOST"] } } }),
    hqPeople(),
    latestRates(),
  ]);
  const names = Object.fromEntries(people.map((x) => [x.id, x.name]));
  const base = <T extends { valueMinor: number; currency: string }>(l: T) => ({ ...l, valueMinor: rates[l.currency] ? toBase(l.valueMinor, l.currency, rates[l.currency]) : 0 });
  const rows = closed.map(base);
  const all = winStats(rows);
  const byOwner = winStatsBy(rows, (l) => (l.ownerId ? names[l.ownerId] ?? "Former staff" : "Nobody")) ;
  const bySource = winStatsBy(rows, (l) => l.source ?? "Not recorded");
  const reasons = new Map<string, number>();
  for (const l of rows) if (l.stage === "LOST") reasons.set(l.lostReason ?? "No reason given", (reasons.get(l.lostReason ?? "No reason given") ?? 0) + 1);
  const openBase = open.map(base);
  const forecast = forecastByMonth(openBase.map((l) => ({ ...l, expectedClose: l.expectedClose ? londonDate(l.expectedClose) : null })), today.slice(0, 7));
  const pipeline = openBase.reduce((n, l) => n + l.valueMinor, 0);
  const weightedTotal = openBase.reduce((n, l) => n + Math.round((l.valueMinor * chanceOf(l)) / 100), 0);
  const missing = [...new Set([...closed, ...open].map((l) => l.currency).filter((c) => !rates[c]))];
  return (
    <div>
      <PageHeader title="Win rate" sub="Leads won against leads won or lost, by the day they closed. Values in the base currency at today's exchange rates." actions={<Link href="/platform/leads" className="btn-secondary">Leads</Link>} />
      <div className="mb-4 flex flex-wrap gap-2">
        {PERIODS.map(([k, label]) => <Link key={k} href={`/platform/leads/report?p=${k}`} className={`badge px-3 py-1.5 text-sm ${period[0] === k ? "bg-violet-700 text-white" : "bg-white ring-1 ring-slate-200"}`}>{label}</Link>)}
      </div>
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Win rate" value={pct(all.rate)} sub={`${all.won} won, ${all.lost} lost`} />
        <Stat label="Value won" value={fmtBase(all.wonValue)} sub={all.avgWon === null ? undefined : `Average deal ${fmtBase(all.avgWon)}`} />
        <Stat label="Days to win" value={all.avgDays === null ? "-" : String(all.avgDays)} sub="From lead to won, on average" />
        <Stat label="Open pipeline" value={fmtBase(pipeline)} sub={`${fmtBase(weightedTotal)} weighted, ${open.length} lead${open.length === 1 ? "" : "s"}`} />
      </div>
      <div className="space-y-6">
        <Table title="By salesperson" rows={byOwner} />
        <Table title="By where the lead came from" rows={bySource} />
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="card overflow-x-auto p-0">
            <h2 className="p-4 font-semibold">Expected to close</h2>
            <table className="table">
              <thead><tr><th>Month</th><th className="text-end">Leads</th><th className="text-end">Value</th><th className="text-end">Weighted</th></tr></thead>
              <tbody>
                {forecast.months.map((m) => (
                  <tr key={m.month}><td>{new Date(`${m.month}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })}</td><td className="text-end">{m.count}</td><td className="text-end tabular-nums">{fmtBase(m.value)}</td><td className="text-end tabular-nums font-semibold">{fmtBase(m.weighted)}</td></tr>
                ))}
                {forecast.later.count > 0 && <tr><td>Later</td><td className="text-end">{forecast.later.count}</td><td className="text-end tabular-nums">{fmtBase(forecast.later.value)}</td><td className="text-end tabular-nums font-semibold">{fmtBase(forecast.later.weighted)}</td></tr>}
              </tbody>
            </table>
            <p className="p-4 pt-2 text-xs text-slate-500">Leads with no expected close date, or one already past, count in this month.</p>
          </div>
          <div className="card">
            <h2 className="mb-3 font-semibold">Why leads were lost</h2>
            <ul className="space-y-1 text-sm">
              {[...reasons.entries()].sort((a, b) => b[1] - a[1]).map(([r, n]) => <li key={r} className="flex justify-between"><span>{r}</span><span className="text-slate-500">{n}</span></li>)}
              {!reasons.size && <li className="text-slate-500">None lost in this period.</li>}
            </ul>
          </div>
        </div>
        {missing.length > 0 && <p className="text-xs text-amber-700">Leads in {missing.join(", ")} count as zero until you add an exchange rate.</p>}
      </div>
    </div>
  );
}
