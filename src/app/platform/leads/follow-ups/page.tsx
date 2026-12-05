import Link from "next/link";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { hqPeople } from "@/lib/server/hq-people";
import { PageHeader } from "@/components/admin";
import { DueDate, FollowUpDone } from "@/components/hq/FollowUps";
import { dueState, FOLLOW_UP_LABEL, type DueState } from "@/lib/hq/crm";
import { fmtDateTime, londonDate } from "@/lib/dates";

export const metadata = { title: "Follow-ups" };
export const dynamic = "force-dynamic";

const GROUPS: [DueState, string][] = [["overdue", "Overdue"], ["today", "Today"], ["soon", "Next 7 days"], ["later", "Later"]];

export default async function FollowUpsPage({ searchParams }: { searchParams: Promise<{ who?: string }> }) {
  const h = await requireHq("leads.view");
  const { who = "me" } = await searchParams;
  const mine = who !== "all";
  const today = londonDate();
  const include = { lead: { select: { id: true, title: true, company: true } }, client: { select: { id: true, name: true } } } as const;
  const [open, done, people] = await Promise.all([
    db.hqFollowUp.findMany({ where: { doneAt: null, ...(mine ? { assignedToId: h.userId } : {}) }, include, orderBy: { dueAt: "asc" }, take: 300 }),
    db.hqFollowUp.findMany({ where: { doneAt: { gte: new Date(Date.now() - 7 * 86_400_000) }, ...(mine ? { assignedToId: h.userId } : {}) }, include, orderBy: { doneAt: "desc" }, take: 50 }),
    hqPeople(),
  ]);
  const names = Object.fromEntries(people.map((p) => [p.id, p.name]));
  const canEdit = (f: (typeof open)[number]) => (f.leadId ? h.can("leads.edit") : h.can("clients.edit"));
  const what = (f: (typeof open)[number]) => f.lead
    ? <Link href={`/platform/leads/${f.lead.id}`} className="font-semibold text-violet-700">{f.lead.title}{f.lead.company ? ` (${f.lead.company})` : ""}</Link>
    : f.client ? <Link href={`/platform/clients/${f.client.id}`} className="font-semibold text-violet-700">{f.client.name}</Link> : null;
  return (
    <div>
      <PageHeader title="Follow-ups" sub="Calls, visits and other next steps on leads and clients. Mark one done to write what happened on the timeline and book the next."
        actions={<><Link href={mine ? "/platform/leads/follow-ups?who=all" : "/platform/leads/follow-ups"} className="btn-secondary">{mine ? "Everyone's" : "Just mine"}</Link><Link href="/platform/leads" className="btn-secondary">Leads</Link></>} />
      <div className="grid gap-6 lg:grid-cols-2">
        {GROUPS.map(([state, label]) => {
          const rows = open.filter((f) => dueState(londonDate(f.dueAt), today) === state);
          if (!rows.length && (state === "later" || state === "soon")) return null;
          return (
            <div key={state} className="card">
              <h2 className="mb-3 font-semibold">{label} <span className="text-slate-500">({rows.length})</span></h2>
              <ul className="space-y-3 text-sm">
                {rows.map((f) => (
                  <li key={f.id} className="border-s-2 border-violet-200 ps-3">
                    <div className="flex flex-wrap justify-between gap-2"><span>{what(f)}</span><DueDate at={f.dueAt} today={today} /></div>
                    <div><b>{FOLLOW_UP_LABEL[f.kind]}</b>: {f.subject}{!mine && f.assignedToId && names[f.assignedToId] ? <span className="text-slate-500"> · {names[f.assignedToId]}</span> : null}</div>
                    {canEdit(f) && <FollowUpDone f={f} today={today} />}
                  </li>
                ))}
                {!rows.length && <li className="text-slate-500">Nothing {state === "overdue" ? "overdue" : "due today"}.</li>}
              </ul>
            </div>
          );
        })}
        <div className="card lg:col-span-2">
          <h2 className="mb-3 font-semibold">Done in the last 7 days</h2>
          <ul className="space-y-2 text-sm">
            {done.map((f) => (
              <li key={f.id}><span className="text-xs text-slate-500">{fmtDateTime(f.doneAt!)}</span> · {what(f)} · {f.subject}{f.outcome ? <span className="text-slate-600">: {f.outcome}</span> : null}</li>
            ))}
            {!done.length && <li className="text-slate-500">Nothing yet.</li>}
          </ul>
        </div>
      </div>
    </div>
  );
}
