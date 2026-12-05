import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { hqPeople } from "@/lib/server/hq-people";
import { PageHeader } from "@/components/admin";
import { ActionForm } from "@/components/FormMessage";
import { LeadFields } from "@/components/hq/LeadFields";
import { Timeline } from "@/components/hq/Timeline";
import { FollowUps } from "@/components/hq/FollowUps";
import { Pill } from "@/components/hq/ui";
import { saveLead, convertLead } from "@/lib/server/actions/hq-crm";
import { currenciesFrom, formatMoney } from "@/lib/hq/money";
import { LEAD_STAGE_LABEL, QUOTE_STATUS } from "@/lib/hq/labels";
import { chanceOf, weighted } from "@/lib/hq/crm";
import { fmtDate } from "@/lib/dates";
import { baseCurrency } from "@/lib/hq/base";

export const metadata = { title: "Lead" };

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const h = await requireHq("leads.view");
  const { id } = await params;
  const l = await db.hqLead.findUnique({
    where: { id },
    include: { client: true, notesLog: { orderBy: { createdAt: "desc" }, take: 100 }, followUps: { where: { doneAt: null } }, quotes: { orderBy: { issueDate: "desc" } } },
  });
  if (!l) notFound();
  const [people, clients] = await Promise.all([hqPeople(), db.hqClient.findMany({ where: { archived: false }, select: { id: true, name: true }, orderBy: { name: "asc" } })]);
  const names = Object.fromEntries(people.map((p) => [p.id, p.name]));
  const edit = h.can("leads.edit");
  const chance = chanceOf(l);
  const closed = l.stage === "WON" || l.stage === "LOST";
  return (
    <div>
      <PageHeader
        title={l.title}
        sub={[LEAD_STAGE_LABEL[l.stage], l.valueMinor ? formatMoney(l.valueMinor, l.currency) : null, !closed && l.valueMinor ? `${chance}% chance, ${formatMoney(weighted(l.valueMinor, chance), l.currency)} weighted` : null, l.company, l.closedAt ? `${l.stage === "WON" ? "Won" : "Lost"} ${fmtDate(l.closedAt)}` : null].filter(Boolean).join(" · ")}
        actions={<Link href="/platform/leads" className="btn-secondary">Back to leads</Link>}
      />
      {l.stage === "LOST" && l.lostReason && <p className="mb-4 rounded-lg bg-slate-100 p-3 text-sm">Lost because: {l.lostReason}</p>}
      <div className="grid gap-6 xl:grid-cols-[1fr_420px]">
        <div className="space-y-6">
          {edit && h.can("clients.edit") && (
            <div className="card">
              {l.client ? (
                <p className="text-sm">Client: <Link href={`/platform/clients/${l.client.id}`} className="font-semibold text-violet-700">{l.client.name}</Link></p>
              ) : <p className="mb-2 text-sm text-slate-600">Ready to quote? Make them a client (or link an existing one) and start a quote.</p>}
              <form action={convertLead} className="mt-2 flex flex-wrap gap-2">
                <input type="hidden" name="id" value={l.id} />
                {!l.client && <select name="clientId" className="input w-auto" defaultValue=""><option value="">Create a new client from this lead</option>{clients.map((c) => <option key={c.id} value={c.id}>Link to {c.name}</option>)}</select>}
                <button className="btn-primary">{l.client ? (l.quotes.length ? "Start another quote" : "Start a quote") : "Make client and start a quote"}</button>
              </form>
            </div>
          )}
          {l.quotes.length > 0 && (
            <div className="card overflow-x-auto p-0">
              <h2 className="p-4 font-semibold">Quotes</h2>
              <table className="table">
                <tbody>
                  {l.quotes.map((q) => (
                    <tr key={q.id}><td><Link href={`/platform/quotes/${q.id}`} className="font-mono text-xs font-semibold text-violet-700">{q.number}</Link></td><td>{fmtDate(q.issueDate)}</td><td><Pill s={q.status} map={QUOTE_STATUS} /></td><td className="text-end tabular-nums">{formatMoney(q.totalMinor, q.currency)}</td></tr>
                  ))}
                </tbody>
              </table>
              <p className="p-4 pt-2 text-xs text-slate-500">When a quote is accepted, or turned into an order or invoice, this lead is marked as won.</p>
            </div>
          )}
          {!closed && <FollowUps items={l.followUps} leadId={l.id} canEdit={edit} staff={people} names={names} meId={h.userId} />}
          <Timeline notes={l.notesLog} leadId={l.id} canEdit={edit} />
        </div>
        <div className="card h-fit">
          <h2 className="mb-3 font-semibold">Details</h2>
          {edit
            ? <ActionForm action={saveLead} className="space-y-3" submit="Save"><LeadFields l={l} list={currenciesFrom(baseCurrency())} staff={people} /></ActionForm>
            : <dl className="space-y-1 text-sm"><div>{[l.contactName, l.email, l.phone].filter(Boolean).join(" · ")}</div><div>Came from: {l.source ?? "not recorded"}</div>{l.ownerId && names[l.ownerId] && <div>Looked after by {names[l.ownerId]}</div>}{l.notes && <div className="whitespace-pre-line text-slate-600">{l.notes}</div>}</dl>}
        </div>
      </div>
    </div>
  );
}
