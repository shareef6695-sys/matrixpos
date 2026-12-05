import Link from "next/link";
import { db } from "@/lib/server/db";
import { requireHq, latestRates } from "@/lib/server/hq";
import { hqPeople } from "@/lib/server/hq-people";
import { PageHeader } from "@/components/admin";
import { ActionForm } from "@/components/FormMessage";
import { LeadFields } from "@/components/hq/LeadFields";
import { DUE_CLASS } from "@/components/hq/FollowUps";
import { saveLead, moveLead } from "@/lib/server/actions/hq-crm";
import { currenciesFrom, formatMoney } from "@/lib/hq/money";
import { LEAD_STAGES, LEAD_STAGE_LABEL } from "@/lib/hq/labels";
import { chanceOf, dueState, weighted } from "@/lib/hq/crm";
import { fmtDate, londonDate } from "@/lib/dates";
import { baseCurrency, fmtBase, toBase } from "@/lib/hq/base";

export const metadata = { title: "Leads" };

export default async function Leads({ searchParams }: { searchParams: Promise<{ closed?: string; who?: string; source?: string }> }) {
  const h = await requireHq("leads.view");
  const { closed, who = "all", source = "" } = await searchParams;
  const showClosed = closed === "1";
  const ownerFilter = who === "me" ? h.userId : who !== "all" ? who : null;
  const [leads, people, sources, rates] = await Promise.all([
    db.hqLead.findMany({
      where: {
        ...(showClosed ? {} : { OR: [{ stage: { notIn: ["WON", "LOST"] } }, { updatedAt: { gte: new Date(Date.now() - 30 * 86_400_000) } }] }),
        ...(ownerFilter ? { ownerId: ownerFilter } : {}), ...(source ? { source } : {}),
      },
      include: { followUps: { where: { doneAt: null }, orderBy: { dueAt: "asc" }, take: 1 } },
      orderBy: { updatedAt: "desc" }, take: 500,
    }),
    hqPeople(),
    db.hqLead.findMany({ where: { source: { not: null } }, distinct: ["source"], select: { source: true }, orderBy: { source: "asc" } }),
    latestRates(),
  ]);
  const names = Object.fromEntries(people.map((p) => [p.id, p.name]));
  const edit = h.can("leads.edit");
  const today = londonDate();
  const inBase = (v: number, c: string) => (rates[c] ? toBase(v, c, rates[c]) : 0);
  const filterHref = (k: string, v: string) => {
    const p = new URLSearchParams({ ...(showClosed ? { closed: "1" } : {}), ...(who !== "all" ? { who } : {}), ...(source ? { source } : {}), [k]: v });
    if (!v || v === "all") p.delete(k);
    return `/platform/leads${p.size ? `?${p}` : ""}`;
  };
  return (
    <div>
      <PageHeader
        title="Leads"
        sub="Enquiries on their way to becoming clients. Weighted values multiply each lead by its chance of winning. Won and lost leads drop off the board after 30 days."
        actions={<>
          <Link href="/platform/leads/follow-ups" className="btn-secondary">Follow-ups</Link>
          <Link href="/platform/leads/report" className="btn-secondary">Win rate</Link>
          <Link href={filterHref("closed", showClosed ? "" : "1")} className="btn-secondary">{showClosed ? "Hide old won and lost" : "Show all won and lost"}</Link>
        </>}
      />
      <form className="mb-4 flex flex-wrap gap-2 text-sm" action="/platform/leads">
        {showClosed && <input type="hidden" name="closed" value="1" />}
        <select name="who" className="input w-auto" defaultValue={who} aria-label="Salesperson">
          <option value="all">Everyone&apos;s leads</option><option value="me">My leads</option>
          {people.filter((p) => p.id !== h.userId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <select name="source" className="input w-auto" defaultValue={source} aria-label="Came from">
          <option value="">Any source</option>{sources.map((s) => <option key={s.source} value={s.source!}>{s.source}</option>)}
        </select>
        <button className="btn-secondary">Show</button>
      </form>
      <div className="mb-6 flex gap-3 overflow-x-auto pb-2">
        {LEAD_STAGES.map((s) => {
          const col = leads.filter((l) => l.stage === s);
          const total = col.reduce((n, l) => n + inBase(l.valueMinor, l.currency), 0);
          const w = col.reduce((n, l) => n + weighted(inBase(l.valueMinor, l.currency), chanceOf(l)), 0);
          return (
            <div key={s} className="w-64 shrink-0">
              <div className="mb-2 text-sm">
                <div className="flex justify-between font-semibold"><span>{LEAD_STAGE_LABEL[s]}</span><span className="text-slate-500">{col.length}</span></div>
                {total > 0 && <div className="text-xs text-slate-500 tabular-nums">{fmtBase(total)}{s !== "WON" && s !== "LOST" ? ` · ${fmtBase(w)} weighted` : ""}</div>}
              </div>
              <div className="space-y-2">
                {col.map((l) => {
                  const next = l.followUps[0];
                  const open = l.stage !== "WON" && l.stage !== "LOST";
                  const state = next ? dueState(londonDate(next.dueAt), today) : null;
                  return (
                    <div key={l.id} className="card p-3 text-sm">
                      <Link href={`/platform/leads/${l.id}`} className="font-semibold text-violet-700">{l.title}</Link>
                      <div className="text-xs text-slate-500">{[l.company, l.contactName].filter(Boolean).join(" · ")}</div>
                      <div className="mt-1 flex justify-between text-xs"><span className="tabular-nums">{l.valueMinor ? formatMoney(l.valueMinor, l.currency) : ""}{open && l.valueMinor ? ` · ${chanceOf(l)}%` : ""}</span><span className="text-slate-500">{l.expectedClose ? fmtDate(l.expectedClose) : ""}</span></div>
                      {l.ownerId && names[l.ownerId] && <div className="text-xs text-slate-500">{names[l.ownerId]}</div>}
                      {open && (next
                        ? <div className={`mt-1 text-xs ${DUE_CLASS[state!]}`}>Next: {next.subject} · {state === "today" ? "today" : fmtDate(next.dueAt)}</div>
                        : <div className="mt-1 text-xs text-amber-700">No next step booked</div>)}
                      {edit && (
                        <form action={moveLead} className="mt-2 flex gap-1">
                          <input type="hidden" name="id" value={l.id} />
                          <select name="stage" className="input py-1 text-xs" defaultValue={l.stage} aria-label="Move to stage">{LEAD_STAGES.map((x) => <option key={x} value={x}>{LEAD_STAGE_LABEL[x]}</option>)}</select>
                          <button className="btn-secondary px-2 py-1 text-xs">Move</button>
                        </form>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      {Object.keys(rates).length > 0 && leads.some((l) => !rates[l.currency]) && <p className="mb-4 text-xs text-amber-700">Leads in a currency with no exchange rate are left out of the column totals.</p>}
      {edit && (
        <div id="new" className="card max-w-2xl scroll-mt-20">
          <h2 className="mb-3 font-semibold">Add a lead</h2>
          <ActionForm action={saveLead} className="space-y-3" submit="Add lead" reset><LeadFields list={currenciesFrom(baseCurrency())} staff={people} /></ActionForm>
        </div>
      )}
    </div>
  );
}
