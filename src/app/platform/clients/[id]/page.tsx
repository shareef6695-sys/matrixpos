import { partyBooks } from "@/lib/server/hq-mapping";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { hqPeople } from "@/lib/server/hq-people";
import { PageHeader } from "@/components/admin";
import { ActionForm } from "@/components/FormMessage";
import { ClientFields } from "@/components/hq/ClientFields";
import { Timeline } from "@/components/hq/Timeline";
import { FollowUps } from "@/components/hq/FollowUps";
import { ErrorBanner, Pill } from "@/components/hq/ui";
import { portalAccess } from "@/lib/server/actions/hq-portal";
import { saveClient, saveContact } from "@/lib/server/actions/hq-crm";
import { saveCredit } from "@/lib/server/actions/hq-credit";
import { creditPosition } from "@/lib/server/hq-credit";
import { headroom, used } from "@/lib/hq/credit";
import { currenciesFrom, formatMoney } from "@/lib/hq/money";
import { INVOICE_STATUS, ORDER_STATUS, QUOTE_STATUS, LEAD_STAGE_LABEL, PROJECT_STATUS, CONTRACT_STATUS } from "@/lib/hq/labels";
import { fmtDate } from "@/lib/dates";
import { baseCurrency, fmtBase } from "@/lib/hq/base";
import { minorToInput } from "@/lib/hq/money";

export const metadata = { title: "Client" };

export default async function ClientPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; ok?: string }> }) {
  const h = await requireHq("clients.view");
  const { id } = await params;
  const { error, ok: done } = await searchParams;
  const c = await db.hqClient.findUnique({
    where: { id },
    include: {
      contacts: { orderBy: [{ isPrimary: "desc" }, { name: "asc" }] },
      quotes: { orderBy: { issueDate: "desc" }, take: 50 },
      orders: { orderBy: { orderDate: "desc" }, take: 50 },
      invoices: { orderBy: { issueDate: "desc" }, take: 100 },
      leads: { orderBy: { createdAt: "desc" } },
      projects: { orderBy: { createdAt: "desc" }, take: 50 },
      contracts: { orderBy: [{ endDate: { sort: "asc", nulls: "last" } }], take: 50 },
      notesLog: { orderBy: { createdAt: "desc" }, take: 100 },
      followUps: { where: { doneAt: null } },
    },
  });
  if (!c) notFound();
  const people = await hqPeople();
  const credit = h.can("invoices.view") ? await creditPosition(c.id) : null;
  const room = credit ? headroom(credit) : null;
  const edit = h.can("clients.edit");
  const owed = new Map<string, number>();
  for (const i of c.invoices) if (i.status === "SENT" || i.status === "PARTIAL") owed.set(i.currency, (owed.get(i.currency) ?? 0) + i.totalMinor - i.paidMinor);
  return (
    <div>
      <PageHeader
        title={c.name}
        sub={[c.email, c.phone, c.archived ? "Archived" : null].filter(Boolean).join(" · ")}
        actions={<>
          {h.can("quotes.edit") && <Link href={`/platform/quotes/new?client=${c.id}`} className="btn-secondary">New quote</Link>}
          {h.can("invoices.edit") && <Link href={`/platform/invoices/new?client=${c.id}`} className="btn-primary">New invoice</Link>}
        </>}
      />
      <ErrorBanner error={error} />
      {done && <p className="mb-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">{done.slice(0, 200)}</p>}
      {owed.size > 0 && <p className="mb-4 text-sm">Owes you: <b>{[...owed].map(([cur, n]) => formatMoney(n, cur)).join(" + ")}</b></p>}
      <div className="grid gap-6 xl:grid-cols-[1fr_400px]">
        <div className="space-y-6">
          {h.can("invoices.view") && (
            <div className="card overflow-x-auto p-0">
              <h2 className="p-4 font-semibold">Invoices</h2>
              <table className="table">
                <thead><tr><th>Number</th><th>Date</th><th>Due</th><th>Status</th><th className="text-end">Total</th><th className="text-end">Left to pay</th></tr></thead>
                <tbody>
                  {c.invoices.map((i) => <tr key={i.id}><td><Link href={`/platform/invoices/${i.id}`} className="font-mono text-xs font-semibold text-violet-700">{i.number}</Link></td><td>{fmtDate(i.issueDate)}</td><td>{fmtDate(i.dueDate)}</td><td><Pill s={i.status} map={INVOICE_STATUS} /></td><td className="text-end tabular-nums">{formatMoney(i.totalMinor, i.currency)}</td><td className="text-end tabular-nums">{i.status === "VOID" ? "" : formatMoney(i.totalMinor - i.paidMinor, i.currency)}</td></tr>)}
                  {!c.invoices.length && <tr><td colSpan={6} className="text-center text-slate-500">No invoices yet.</td></tr>}
                </tbody>
              </table>
            </div>
          )}
          {h.can("quotes.view") && (
            <div className="card overflow-x-auto p-0">
              <h2 className="p-4 font-semibold">Quotes</h2>
              <table className="table">
                <thead><tr><th>Number</th><th>Title</th><th>Date</th><th>Status</th><th className="text-end">Total</th></tr></thead>
                <tbody>
                  {c.quotes.map((q) => <tr key={q.id}><td><Link href={`/platform/quotes/${q.id}`} className="font-mono text-xs font-semibold text-violet-700">{q.number}</Link></td><td>{q.title}</td><td>{fmtDate(q.issueDate)}</td><td><Pill s={q.status} map={QUOTE_STATUS} /></td><td className="text-end tabular-nums">{formatMoney(q.totalMinor, q.currency)}</td></tr>)}
                  {!c.quotes.length && <tr><td colSpan={5} className="text-center text-slate-500">No quotes yet.</td></tr>}
                </tbody>
              </table>
            </div>
          )}
          {h.can("orders.view") && c.orders.length > 0 && (
            <div className="card overflow-x-auto p-0">
              <h2 className="p-4 font-semibold">Sales orders</h2>
              <table className="table">
                <thead><tr><th>Number</th><th>Their ref</th><th>Date</th><th>Status</th><th className="text-end">Total</th></tr></thead>
                <tbody>
                  {c.orders.map((o) => <tr key={o.id}><td><Link href={`/platform/orders/${o.id}`} className="font-mono text-xs font-semibold text-violet-700">{o.number}</Link></td><td className="font-mono text-xs">{o.clientRef}</td><td>{fmtDate(o.orderDate)}</td><td><Pill s={o.status} map={ORDER_STATUS} /></td><td className="text-end tabular-nums">{formatMoney(o.totalMinor, o.currency)}</td></tr>)}
                </tbody>
              </table>
            </div>
          )}
          {(h.can("projects.view") || h.can("contracts.view")) && (
            <div className="card grid gap-4 text-sm sm:grid-cols-2">
              {h.can("projects.view") && (
                <div>
                  <div className="mb-2 flex items-center justify-between"><h2 className="font-semibold">Projects</h2>{h.can("projects.edit") && <Link href={`/platform/projects?client=${c.id}`} className="text-xs text-violet-700">New project</Link>}</div>
                  <ul className="space-y-1">{c.projects.map((p) => <li key={p.id}><Link className="font-semibold text-violet-700" href={`/platform/projects/${p.id}`}>{p.name}</Link> <Pill s={p.status} map={PROJECT_STATUS} /></li>)}{!c.projects.length && <li className="text-slate-500">None.</li>}</ul>
                </div>
              )}
              {h.can("contracts.view") && (
                <div>
                  <div className="mb-2 flex items-center justify-between"><h2 className="font-semibold">Contracts</h2>{h.can("contracts.edit") && <Link href={`/platform/contracts/new?client=${c.id}`} className="text-xs text-violet-700">New contract</Link>}</div>
                  <ul className="space-y-1">{c.contracts.map((x) => <li key={x.id}><Link className="font-semibold text-violet-700" href={`/platform/contracts/${x.id}`}>{x.title}</Link> <Pill s={x.status} map={CONTRACT_STATUS} />{x.endDate && <span className="text-xs text-slate-500"> ends {fmtDate(x.endDate)}</span>}</li>)}{!c.contracts.length && <li className="text-slate-500">None.</li>}</ul>
                </div>
              )}
            </div>
          )}
          {h.can("leads.view") && c.leads.length > 0 && (
            <div className="card">
              <h2 className="mb-2 font-semibold">Leads</h2>
              <ul className="text-sm">{c.leads.map((l) => <li key={l.id}><Link className="font-semibold text-violet-700" href={`/platform/leads/${l.id}`}>{l.title}</Link> · {LEAD_STAGE_LABEL[l.stage]}</li>)}</ul>
            </div>
          )}
          <FollowUps items={c.followUps} clientId={c.id} canEdit={edit} staff={people} names={Object.fromEntries(people.map((p) => [p.id, p.name]))} meId={h.userId} />
          <Timeline notes={c.notesLog} clientId={c.id} canEdit={edit} />
        </div>
        <div className="space-y-6">
          {credit && (credit.limit !== null || credit.onStop || h.can("credit.manage")) && (
            <div className="card text-sm">
              <div className="mb-2 flex items-center justify-between"><h2 className="font-semibold">Credit</h2>{credit.onStop && <span className="badge bg-red-100 text-red-800">On stop</span>}</div>
              <dl className="grid grid-cols-2 gap-y-1">
                <dt className="text-slate-500">Limit</dt><dd className="text-end tabular-nums">{credit.limit === null ? "None" : fmtBase(credit.limit)}</dd>
                <dt className="text-slate-500">Unpaid invoices</dt><dd className="text-end tabular-nums">{fmtBase(credit.owed)}</dd>
                <dt className="text-slate-500">On orders, not invoiced</dt><dd className="text-end tabular-nums">{fmtBase(credit.onOrder)}</dd>
                {room !== null && <><dt className="font-semibold">{room < 0 ? "Over the limit by" : "Still available"}</dt><dd className={`text-end font-semibold tabular-nums ${room < 0 ? "text-red-700" : ""}`}>{fmtBase(Math.abs(room))}</dd></>}
              </dl>
              {h.can("credit.manage") && (
                <details className="mt-3 border-t border-slate-100 pt-3">
                  <summary className="cursor-pointer text-violet-700">Change the limit</summary>
                  <ActionForm action={saveCredit} className="mt-2 space-y-2" submit="Save">
                    <input type="hidden" name="clientId" value={c.id} />
                    <div><label className="label">Credit limit in {baseCurrency()} (blank for none)</label><input name="limit" className="input" inputMode="decimal" defaultValue={credit.limit === null ? "" : minorToInput(credit.limit, baseCurrency())} /></div>
                    <label className="flex items-center gap-2"><input type="checkbox" name="onStop" defaultChecked={credit.onStop} /> On stop: no new orders or invoices</label>
                  </ActionForm>
                </details>
              )}
              {used(credit) > 0 && credit.limit === null && !h.can("credit.manage") && <p className="mt-2 text-xs text-slate-500">No credit limit set.</p>}
            </div>
          )}
          <div className="card">
            <h2 className="mb-3 font-semibold">Contacts</h2>
            <ul className="space-y-3 text-sm">
              {c.contacts.map((p) => (
                <li key={p.id}>
                  <details>
                    <summary className="cursor-pointer"><b>{p.name}</b>{p.isPrimary && <span className="badge ms-1 bg-violet-100 text-violet-800">Main</span>} <span className="text-slate-500">{p.jobTitle}</span><div className="text-xs text-slate-500">{[p.email, p.phone].filter(Boolean).join(" · ")}</div>{p.email && <div className="text-xs text-slate-500">{!p.portalEnabled ? "Portal: switched off" : p.portalLastSeenAt ? `Portal: last in ${fmtDate(p.portalLastSeenAt)}` : "Portal: not used yet"}</div>}</summary>
                    {edit && p.email && (
                      <form action={portalAccess} className="mt-2 flex flex-wrap gap-2">
                        <input type="hidden" name="contactId" value={p.id} />
                        <button name="op" value="invite" className="btn-secondary py-1 text-xs">{p.portalLastSeenAt ? "Email a portal link" : "Invite to the portal"}</button>
                        {p.portalEnabled ? <button name="op" value="off" className="py-1 text-xs text-red-600">Switch portal off</button> : <button name="op" value="on" className="py-1 text-xs text-violet-700">Switch portal on</button>}
                      </form>
                    )}
                    {edit && (
                      <form action={saveContact} className="mt-2 space-y-2">
                        <input type="hidden" name="clientId" value={c.id} /><input type="hidden" name="id" value={p.id} />
                        <input name="name" className="input" defaultValue={p.name} required />
                        <input name="jobTitle" className="input" defaultValue={p.jobTitle ?? ""} placeholder="Job title" />
                        <input name="email" type="email" className="input" defaultValue={p.email ?? ""} placeholder="Email" />
                        <input name="phone" className="input" defaultValue={p.phone ?? ""} placeholder="Phone" />
                        <label className="flex items-center gap-2"><input type="checkbox" name="isPrimary" defaultChecked={p.isPrimary} /> Main contact</label>
                        <div className="flex gap-2"><button className="btn-secondary">Save</button><button name="op" value="delete" className="text-xs text-red-600">Remove</button></div>
                      </form>
                    )}
                  </details>
                </li>
              ))}
              {!c.contacts.length && <li className="text-slate-500">No contacts yet.</li>}
            </ul>
            {edit && (
              <details className="mt-4 border-t border-slate-100 pt-3 text-sm">
                <summary className="cursor-pointer font-semibold text-violet-700">Add a contact</summary>
                <form action={saveContact} className="mt-2 space-y-2">
                  <input type="hidden" name="clientId" value={c.id} />
                  <input name="name" className="input" placeholder="Name" required />
                  <input name="jobTitle" className="input" placeholder="Job title" />
                  <input name="email" type="email" className="input" placeholder="Email" />
                  <input name="phone" className="input" placeholder="Phone" />
                  <label className="flex items-center gap-2"><input type="checkbox" name="isPrimary" /> Main contact</label>
                  <button className="btn-secondary">Add</button>
                </form>
              </details>
            )}
          </div>
          <div className="card">
            <h2 className="mb-3 font-semibold">Details</h2>
            {edit
              ? <ActionForm action={saveClient} className="space-y-3" submit="Save"><ClientFields c={c} list={currenciesFrom(baseCurrency())} staff={people} books={await partyBooks(h.can("accounts.edit"))} /></ActionForm>
              : <dl className="space-y-1 text-sm"><div>{[c.addressLine1, c.addressLine2, c.town, c.postcode, c.country].filter(Boolean).join(", ")}</div><div>Currency: {c.currency} · Terms: {c.paymentDays} days</div>{c.vatNumber && <div>VAT: {c.vatNumber}</div>}{c.notes && <div className="whitespace-pre-line text-slate-600">{c.notes}</div>}</dl>}
          </div>
        </div>
      </div>
    </div>
  );
}
