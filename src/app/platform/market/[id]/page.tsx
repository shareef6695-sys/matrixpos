import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { hqPeople } from "@/lib/server/hq-people";
import { PageHeader } from "@/components/admin";
import { ActionForm } from "@/components/FormMessage";
import { MarketFields } from "@/components/hq/MarketFields";
import { Pill } from "@/components/hq/ui";
import { addMarketNote, deleteMarketProject, leadFromMarket, saveMarketProject } from "@/lib/server/actions/hq-market";
import { leadCompanyFor, MARKET_STAGE_LABEL, MARKET_STATUS, WINDOW_LABEL, WINDOW_OF } from "@/lib/hq/market";
import { LEAD_STAGE_LABEL } from "@/lib/hq/labels";
import { fmtDate, fmtDateTime } from "@/lib/dates";

export const metadata = { title: "Project" };

const KIND: Record<string, string> = { NOTE: "Note", CALL: "Call", EMAIL: "Email", MEETING: "Meeting" };

export default async function MarketProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const h = await requireHq("leads.view");
  const { id } = await params;
  const p = await db.hqMarketProject.findUnique({ where: { id }, include: { lead: true, notesLog: { orderBy: { createdAt: "desc" }, take: 100 } } });
  if (!p) notFound();
  const people = await hqPeople();
  const names = Object.fromEntries(people.map((x) => [x.id, x.name]));
  const edit = h.can("leads.edit");
  const manager = h.role === "OWNER" || h.role === "MANAGER";
  const w = WINDOW_LABEL[WINDOW_OF[p.stage]];
  // Who a lead could be with: the companies named on the project, MEP contractor first.
  const companies = [...new Set([leadCompanyFor(p), p.mepContractor, p.mainContractor, p.owner].map((c) => c?.trim()).filter((c): c is string => !!c))];
  return (
    <div>
      <PageHeader
        title={p.name}
        sub={[MARKET_STAGE_LABEL[p.stage], p.valueText, [p.city, p.region].filter(Boolean).join(", "), p.sector].filter(Boolean).join(" · ")}
        actions={<Link href="/platform/market" className="btn-secondary">Back to the tracker</Link>}
      />
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        <span className={`badge ${w.cls}`}>{w.label}</span><span className="text-slate-600">{w.hint}</span>
        <Pill s={p.status} map={MARKET_STATUS} />
      </div>
      <div className="grid gap-6 xl:grid-cols-[1fr_440px]">
        <div className="space-y-6">
          <div className="card text-sm">
            <h2 className="mb-2 font-semibold">Lead</h2>
            {p.lead ? (
              <p>Lead: <Link href={`/platform/leads/${p.lead.id}`} className="font-semibold text-violet-700">{p.lead.title}</Link>{p.lead.company ? ` · ${p.lead.company}` : ""} · {LEAD_STAGE_LABEL[p.lead.stage]}</p>
            ) : edit ? (
              <>
                <p className="mb-2 text-slate-600">Ready to sell to this project? Make a lead for the contractor. Its follow-ups, quotes and win rate then work like any other lead.</p>
                <form action={leadFromMarket} className="flex flex-wrap gap-2">
                  <input type="hidden" name="id" value={p.id} />
                  {companies.length > 1 && <select name="company" className="input w-auto" defaultValue={companies[0]} aria-label="Lead with">{companies.map((c) => <option key={c} value={c}>{c}</option>)}</select>}
                  {companies.length === 1 && <input type="hidden" name="company" value={companies[0]} />}
                  <button className="btn-primary">{companies.length === 1 ? `Make a lead for ${companies[0]}` : "Make a lead"}</button>
                </form>
              </>
            ) : <p className="text-slate-500">No lead made yet.</p>}
          </div>
          <div className="card text-sm">
            <h2 className="mb-2 font-semibold">Who&apos;s involved</h2>
            <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[10rem_1fr]">
              <dt className="text-slate-500">Owner</dt><dd>{p.owner ?? "Not known"}</dd>
              <dt className="text-slate-500">Consultant</dt><dd>{p.consultant ?? "Not known"}</dd>
              <dt className="text-slate-500">Main contractor</dt><dd>{p.mainContractor ?? "Not known"}</dd>
              <dt className="text-slate-500">MEP contractor</dt><dd>{p.mepContractor ?? "Not known"}</dd>
              <dt className="text-slate-500">Key date</dt><dd>{p.keyDate ?? "Not known"}</dd>
              <dt className="text-slate-500">May buy</dt><dd>{p.products.length ? p.products.join(", ") : "Not set"}</dd>
              {p.nextAction && <><dt className="text-slate-500">Next action</dt><dd>{p.nextAction}{p.nextActionAt ? `, ${fmtDate(p.nextActionAt)}` : ""}{p.assignedToId && names[p.assignedToId] ? ` (${names[p.assignedToId]})` : ""}</dd></>}
              {p.sourceUrl && <><dt className="text-slate-500">Source</dt><dd><a href={p.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-violet-700">{p.sourceUrl}</a></dd></>}
            </dl>
            {p.scope && <p className="mt-3 whitespace-pre-line text-slate-700">{p.scope}</p>}
            <p className="mt-3 text-xs text-slate-500">Published figures and dates change: check the source before quoting.</p>
          </div>
          <div className="card">
            <h2 className="mb-3 font-semibold">Notes and activity</h2>
            {edit && (
              <form action={addMarketNote} className="mb-4 space-y-2">
                <input type="hidden" name="marketProjectId" value={p.id} />
                <textarea name="body" className="input min-h-16" placeholder="What happened? e.g. Sent the vendor registration form to their procurement team" required />
                <div className="flex gap-2">
                  <select name="kind" className="input w-auto">{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                  <button className="btn-secondary">Add</button>
                </div>
              </form>
            )}
            <ul className="space-y-3 text-sm">
              {p.notesLog.map((n) => (
                <li key={n.id} className="border-s-2 border-violet-200 ps-3">
                  <div className="text-xs text-slate-500">{KIND[n.kind] ?? n.kind} · {fmtDateTime(n.createdAt)}{n.userName ? ` · ${n.userName}` : ""}</div>
                  <div className="whitespace-pre-line">{n.body}</div>
                </li>
              ))}
              {!p.notesLog.length && <li className="text-slate-500">Nothing yet.</li>}
            </ul>
          </div>
        </div>
        {edit && (
          <div className="space-y-4">
            <div className="card h-fit">
              <h2 className="mb-3 font-semibold">Details</h2>
              <ActionForm action={saveMarketProject} className="space-y-3" submit="Save"><MarketFields p={p} staff={people} /></ActionForm>
            </div>
            {manager && (
              <form action={deleteMarketProject} className="text-sm">
                <input type="hidden" name="id" value={p.id} />
                <button className="text-red-700 underline">Delete this project</button>
                <span className="ms-2 text-xs text-slate-500">Removes it and its notes. A lead made from it stays.</span>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
