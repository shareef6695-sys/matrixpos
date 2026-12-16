import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { hqPeople } from "@/lib/server/hq-people";
import { PageHeader } from "@/components/admin";
import { ActionForm } from "@/components/FormMessage";
import { MarketFields } from "@/components/hq/MarketFields";
import { Pill } from "@/components/hq/ui";
import { addMarketContact, addMarketNote, deleteMarketContact, deleteMarketProject, leadFromMarket, saveMarketProject } from "@/lib/server/actions/hq-market";
import { leadCompanyFor, MARKET_STAGE_LABEL, MARKET_STATUS, WINDOW_LABEL, WINDOW_OF } from "@/lib/hq/market";
import { LEAD_STAGE_LABEL } from "@/lib/hq/labels";
import { fmtDate, fmtDateTime } from "@/lib/dates";

export const metadata = { title: "Project" };

const KIND: Record<string, string> = { NOTE: "Note", CALL: "Call", EMAIL: "Email", MEETING: "Meeting" };
const CONTACT_ROLE: Record<string, string> = { MEP: "MEP contractor", MAIN: "Main contractor", OWNER: "Owner", CONSULTANT: "Consultant", OTHER: "Other" };

export default async function MarketProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const h = await requireHq("market.view");
  const { id } = await params;
  const p = await db.hqMarketProject.findUnique({ where: { id }, include: { lead: true, contacts: { orderBy: { createdAt: "asc" } }, notesLog: { orderBy: { createdAt: "desc" }, take: 100 } } });
  if (!p) notFound();
  const people = await hqPeople();
  const names = Object.fromEntries(people.map((x) => [x.id, x.name]));
  const edit = h.can("market.edit");
  const makeLead = h.can("leads.edit");
  const manager = h.role === "OWNER" || h.role === "MANAGER";
  const w = WINDOW_LABEL[WINDOW_OF[p.stage]];
  // Who a lead could be with: a contact (its phone and email go on the lead), MEP and main contractors first, then
  // any company named on the project without a contact.
  const order = ["MEP", "MAIN", "OWNER", "CONSULTANT", "OTHER"];
  const sorted = [...p.contacts].sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role));
  const named = [...new Set([leadCompanyFor(p), p.mepContractor, p.mainContractor, p.owner].map((c) => c?.trim()).filter((c): c is string => !!c))]
    .filter((c) => !p.contacts.some((k) => k.company === c));
  const picks: [string, string][] = [
    ...sorted.map((c): [string, string] => [`contact:${c.id}`, `${c.company} (${CONTACT_ROLE[c.role] ?? "Other"}${c.phone || c.email ? ", with contact details" : ""})`]),
    ...named.map((c): [string, string] => [`company:${c}`, c]),
  ];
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
              <p>Lead: {h.can("leads.view") ? <Link href={`/platform/leads/${p.lead.id}`} className="font-semibold text-violet-700">{p.lead.title}</Link> : <span className="font-semibold">{p.lead.title}</span>}{p.lead.company ? ` · ${p.lead.company}` : ""} · {LEAD_STAGE_LABEL[p.lead.stage]}</p>
            ) : makeLead ? (
              <>
                <p className="mb-2 text-slate-600">Ready to sell to this project? Make a lead for the contractor. Its follow-ups, quotes and win rate then work like any other lead.</p>
                <form action={leadFromMarket} className="flex flex-wrap gap-2">
                  <input type="hidden" name="id" value={p.id} />
                  {picks.length > 0 && <select name="pick" className="input w-auto max-w-full" defaultValue={picks[0][0]} aria-label="Lead with">{picks.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}
                  <button className="btn-primary">Make a lead</button>
                </form>
              </>
            ) : <p className="text-slate-500">No lead made yet. Sales, a manager or the owner makes the lead when it&apos;s ready.</p>}
          </div>
          <div className="card text-sm">
            <h2 className="mb-2 font-semibold">Contacts</h2>
            {p.contacts.length ? (
              <ul className="space-y-3">
                {sorted.map((c) => (
                  <li key={c.id} className="border-s-2 border-violet-200 ps-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-semibold">{c.company} <span className="text-xs font-normal text-slate-500">{CONTACT_ROLE[c.role] ?? "Other"}</span></span>
                      {edit && <form action={deleteMarketContact}><input type="hidden" name="id" value={c.id} /><button className="text-xs text-red-700 underline">Remove</button></form>}
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1">
                      {c.phone && <a href={`tel:${c.phone.replace(/[^+\d]/g, "")}`} className="text-violet-700" dir="ltr">{c.phone}</a>}
                      {c.email && <a href={`mailto:${c.email}`} className="text-violet-700">{c.email}</a>}
                      {c.website && <a href={c.website} target="_blank" rel="noopener noreferrer nofollow" className="text-violet-700">Website</a>}
                      {c.vendorUrl && <a href={c.vendorUrl} target="_blank" rel="noopener noreferrer nofollow" className="text-violet-700">Supplier registration</a>}
                      {c.sourceUrl && <a href={c.sourceUrl} target="_blank" rel="noopener noreferrer nofollow" className="text-xs text-slate-500">Found here</a>}
                    </div>
                  </li>
                ))}
              </ul>
            ) : <p className="text-slate-500">No contacts yet.</p>}
            {edit && (
              <details className="mt-3">
                <summary className="cursor-pointer text-violet-700">Add a contact</summary>
                <ActionForm action={addMarketContact} className="mt-2 grid gap-2 sm:grid-cols-2" submit="Add contact" reset>
                  <input type="hidden" name="projectId" value={p.id} />
                  <div><label className="label">Company</label><input name="company" className="input" list="project-companies" required />
                    <datalist id="project-companies">{[p.mepContractor, p.mainContractor, p.owner, p.consultant].filter(Boolean).map((c) => <option key={c} value={c!} />)}</datalist></div>
                  <div><label className="label">Their part</label><select name="role" className="input" defaultValue="MEP">{Object.entries(CONTACT_ROLE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
                  <div><label className="label">Phone</label><input name="phone" className="input" dir="ltr" /></div>
                  <div><label className="label">Email</label><input name="email" type="email" className="input" /></div>
                  <div><label className="label">Website</label><input name="website" type="url" className="input" placeholder="https://" /></div>
                  <div><label className="label">Supplier registration page</label><input name="vendorUrl" type="url" className="input" placeholder="https://" /></div>
                  <div className="sm:col-span-2"><label className="label">Where you found it</label><input name="sourceUrl" type="url" className="input" placeholder="https://" /></div>
                </ActionForm>
                <p className="mt-1 text-xs text-slate-500">Company contacts only: switchboard, general or sales email, website. Not people&apos;s own mobiles or emails unless they gave them to you.</p>
              </details>
            )}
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
