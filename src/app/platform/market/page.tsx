import Link from "next/link";
import { db } from "@/lib/server/db";
import { requireHq, latestRates } from "@/lib/server/hq";
import { hqPeople } from "@/lib/server/hq-people";
import { PageHeader, Empty } from "@/components/admin";
import { Pill } from "@/components/hq/ui";
import { loadMarketStarter, setMarketStatus } from "@/lib/server/actions/hq-market";
import {
  filterMarket, LIVE_STAGES, MARKET_REGIONS, MARKET_SECTORS, MARKET_STAGE_LABEL, MARKET_STAGES, MARKET_STATUS, MARKET_STATUSES,
  MARKET_WINDOWS, shortMoney, WINDOW_LABEL, WINDOW_OF, type MarketFilter,
} from "@/lib/hq/market";
import { MARKET_STARTER } from "@/lib/hq/market-starter";
import { MARKET_STARTER_CONTACTS } from "@/lib/hq/market-starter-contacts";
import { baseCurrency, toBase } from "@/lib/hq/base";
import { fmtDate, londonDate } from "@/lib/dates";

export const metadata = { title: "Project tracker" };

const KEYS = ["q", "region", "sector", "stage", "window", "status", "who"] as const;

export default async function MarketProjects({ searchParams }: { searchParams: Promise<MarketFilter> }) {
  const h = await requireHq("market.view");
  const sp = await searchParams;
  const f: MarketFilter = Object.fromEntries(KEYS.map((k) => [k, typeof sp[k] === "string" ? sp[k]!.slice(0, 100) : ""]));
  if (f.who === "me") f.who = h.userId;
  const [all, people, rates] = await Promise.all([
    db.hqMarketProject.findMany({ orderBy: { updatedAt: "desc" }, take: 2000, include: { _count: { select: { contacts: true } } } }),
    hqPeople(),
    latestRates(),
  ]);
  const names = Object.fromEntries(people.map((p) => [p.id, p.name]));
  const edit = h.can("market.edit");
  const manager = h.role === "OWNER" || h.role === "MANAGER";
  const today = londonDate();
  const base = baseCurrency();
  const inBase = (v: bigint, c: string) => (c === base ? Number(v) : rates[c] ? toBase(Number(v), c, rates[c]) : 0);
  const rows = filterMarket(all, f).sort((a, b) => Number(inBase(b.valueMinor, b.currency) - inBase(a.valueMinor, a.currency)) || a.name.localeCompare(b.name));
  // The stage strip counts what the other filters leave, so clicking a stage narrows the same list.
  const forStrip = filterMarket(all, { ...f, stage: "" });
  const regions = [...new Set([...MARKET_REGIONS, ...all.map((p) => p.region).filter((r): r is string => !!r)])];
  const sectors = [...new Set([...MARKET_SECTORS, ...all.map((p) => p.sector).filter((s): s is string => !!s)])];
  const loaded = new Set(all.map((p) => p.ref).filter(Boolean));
  const starterLeft = MARKET_STARTER.filter((p) => !loaded.has(p.ref)).length;
  // Starter projects loaded before their researched contacts were: the same button adds them.
  const contactsLeft = all.filter((p) => p.ref && !p._count.contacts && MARKET_STARTER_CONTACTS[p.ref]?.length).length;
  const href = (k: string, v: string) => {
    const p = new URLSearchParams(Object.entries({ ...sp, [k]: v }).filter(([key, val]) => (KEYS as readonly string[]).includes(key) && typeof val === "string" && val) as [string, string][]);
    return `/platform/market${p.size ? `?${p}` : ""}`;
  };
  const missingRate = rows.some((p) => p.valueMinor > BigInt(0) && p.currency !== base && !rates[p.currency]);
  return (
    <div>
      <PageHeader
        title="Project tracker"
        sub="Construction projects in the market that may need what we sell: who owns them, who builds them, and our follow-up. The selling window follows the stage: get specified during design, quote at tender, sell to the contractor once it's awarded."
        actions={edit ? <Link href="/platform/market/new" className="btn-primary">Add a project</Link> : undefined}
      />
      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
        {LIVE_STAGES.map((s) => {
          const col = forStrip.filter((p) => p.stage === s);
          const total = col.reduce((n, p) => n + inBase(p.valueMinor, p.currency), 0);
          const on = f.stage === s;
          return (
            <Link key={s} href={href("stage", on ? "" : s)} className={`card p-3 text-sm ${on ? "ring-2 ring-violet-500" : ""}`}>
              <div className="flex justify-between font-semibold"><span>{MARKET_STAGE_LABEL[s]}</span><span className="text-slate-500">{col.length}</span></div>
              <div className="text-xs text-slate-500 tabular-nums">{shortMoney(total, base) || " "}</div>
              <div className="mt-1"><span className={`badge ${WINDOW_LABEL[WINDOW_OF[s]].cls}`}>{WINDOW_LABEL[WINDOW_OF[s]].label}</span></div>
            </Link>
          );
        })}
      </div>
      <form className="mb-4 flex flex-wrap gap-2 text-sm" action="/platform/market">
        <input name="q" className="input w-56" defaultValue={f.q} placeholder="Search project, company, city" aria-label="Search" />
        <select name="region" className="input w-auto" defaultValue={f.region} aria-label="Region"><option value="">Every region</option>{regions.map((r) => <option key={r} value={r}>{r}</option>)}</select>
        <select name="sector" className="input w-auto" defaultValue={f.sector} aria-label="Sector"><option value="">Every sector</option>{sectors.map((s) => <option key={s} value={s}>{s}</option>)}</select>
        <select name="stage" className="input w-auto" defaultValue={f.stage} aria-label="Stage"><option value="">Every stage</option>{MARKET_STAGES.map((s) => <option key={s} value={s}>{MARKET_STAGE_LABEL[s]}</option>)}</select>
        <select name="window" className="input w-auto" defaultValue={f.window} aria-label="Selling window"><option value="">Any window</option>{MARKET_WINDOWS.map((w) => <option key={w} value={w}>{WINDOW_LABEL[w].label}</option>)}</select>
        <select name="status" className="input w-auto" defaultValue={f.status} aria-label="Our status"><option value="">Any status</option>{MARKET_STATUSES.map((s) => <option key={s} value={s}>{MARKET_STATUS[s].label}</option>)}</select>
        <select name="who" className="input w-auto" defaultValue={sp.who ?? ""} aria-label="Looked after by">
          <option value="">Everyone</option><option value="me">Mine</option><option value="none">Nobody yet</option>
          {people.filter((p) => p.id !== h.userId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <button className="btn-secondary">Show</button>
        {KEYS.some((k) => sp[k]) && <Link href="/platform/market" className="btn-secondary">Clear</Link>}
      </form>
      {all.length === 0 ? (
        <Empty>
          No projects yet. Add one with &ldquo;Add a project&rdquo;.
          {manager && <form action={loadMarketStarter} className="mt-3"><button className="btn-primary">Load the researched list of {MARKET_STARTER.length} Saudi projects</button></form>}
        </Empty>
      ) : (
        <>
          <p className="mb-2 text-sm text-slate-500">{rows.length === all.length ? `${rows.length} projects` : `${rows.length} of ${all.length} projects`}, biggest first.</p>
          <div className="card overflow-x-auto p-0">
            <table className="table">
              <thead><tr><th>Project</th><th>Stage</th><th className="text-end">Value</th><th>Contractors</th><th>Next action</th><th>Our status</th></tr></thead>
              <tbody>
                {rows.map((p) => {
                  const w = WINDOW_LABEL[WINDOW_OF[p.stage]];
                  const late = p.nextActionAt && londonDate(p.nextActionAt) < today;
                  return (
                    <tr key={p.id}>
                      <td className="min-w-56">
                        <Link href={`/platform/market/${p.id}`} className="font-semibold text-violet-700">{p.name}</Link>
                        <div className="text-xs text-slate-500">{[p.city, p.region, p.sector].filter(Boolean).join(" · ")}</div>
                        {p._count.contacts > 0 && <span className="me-2 text-xs text-slate-500">{p._count.contacts === 1 ? "1 contact" : `${p._count.contacts} contacts`}</span>}
                        {p.leadId && (h.can("leads.view") ? <Link href={`/platform/leads/${p.leadId}`} className="text-xs text-violet-700">Lead made</Link> : <span className="text-xs text-slate-500">Lead made</span>)}
                      </td>
                      <td className="whitespace-nowrap">{MARKET_STAGE_LABEL[p.stage]}<div><span className={`badge ${w.cls}`}>{w.label}</span></div></td>
                      <td className="whitespace-nowrap text-end tabular-nums">{p.valueText ?? ""}</td>
                      <td className="min-w-48 text-xs">
                        {p.mainContractor && <div><span className="text-slate-500">Main:</span> {p.mainContractor}</div>}
                        {p.mepContractor && <div><span className="text-slate-500">MEP:</span> {p.mepContractor}</div>}
                      </td>
                      <td className="min-w-40 text-xs">
                        {p.nextAction && <div>{p.nextAction}</div>}
                        {p.nextActionAt && <div className={late ? "text-red-700" : "text-slate-500"}>{fmtDate(p.nextActionAt)}</div>}
                        {p.assignedToId && names[p.assignedToId] && <div className="text-slate-500">{names[p.assignedToId]}</div>}
                      </td>
                      <td className="whitespace-nowrap">
                        {edit ? (
                          <form action={setMarketStatus} className="flex gap-1">
                            <input type="hidden" name="id" value={p.id} />
                            <select name="status" className="input py-1 text-xs" defaultValue={p.status} aria-label="Our status">{MARKET_STATUSES.map((s) => <option key={s} value={s}>{MARKET_STATUS[s].label}</option>)}</select>
                            <button className="btn-secondary px-2 py-1 text-xs">Set</button>
                          </form>
                        ) : <Pill s={p.status} map={MARKET_STATUS} />}
                      </td>
                    </tr>
                  );
                })}
                {!rows.length && <tr><td colSpan={6} className="text-slate-500">No project matches these filters.</td></tr>}
              </tbody>
            </table>
          </div>
          {missingRate && <p className="mt-2 text-xs text-amber-700">Projects valued in a currency with no exchange rate are left out of the stage totals and sorting. Add the rate under Currencies.</p>}
          {manager && starterLeft > 0 && starterLeft < MARKET_STARTER.length && (
            <form action={loadMarketStarter} className="mt-4 text-sm"><button className="btn-secondary">Load the {starterLeft} researched projects not loaded yet</button></form>
          )}
          {manager && !(starterLeft > 0 && starterLeft < MARKET_STARTER.length) && contactsLeft > 0 && (
            <form action={loadMarketStarter} className="mt-4 text-sm"><button className="btn-secondary">Add the researched public contacts to {contactsLeft} projects</button></form>
          )}
        </>
      )}
    </div>
  );
}
