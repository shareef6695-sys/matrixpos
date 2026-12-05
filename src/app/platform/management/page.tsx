import Link from "next/link";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { PageHeader, Stat } from "@/components/admin";
import { PrintButton } from "@/components/PrintButton";
import { salesLines, cashNow, expectedFlows } from "@/lib/server/hq-management";
import { creditPositions } from "@/lib/server/hq-credit";
import { FLOW_LABEL, marginBy, totalsOf, weeklyForecast, type FlowKind, type MarginRow, type SaleLine } from "@/lib/hq/management";
import { headroom } from "@/lib/hq/credit";
import { fmtBase, toBase, baseCurrency } from "@/lib/hq/base";
import { addDays, fmtDate, londonDate, londonDayStart } from "@/lib/dates";

export const metadata = { title: "Management reports" };

const TABS = [["clients", "Profit by client"], ["items", "Profit by item"], ["people", "Profit by salesperson"], ["forecast", "Cash-flow forecast"], ["debtors", "Aged debtors and credit"]] as const;
type Tab = (typeof TABS)[number][0];
const ok = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : undefined);
const pct = (m: number | null) => (m === null ? "" : `${(m * 100).toFixed(1)}%`);
const DAY = 86_400_000;

function MarginTable({ rows, label, href }: { rows: MarginRow[]; label: string; href?: (r: MarginRow) => string | null }) {
  const t = totalsOf(rows);
  return (
    <>
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <Stat label="Sales (before VAT)" value={fmtBase(t.revenue)} />
        <Stat label="Cost" value={fmtBase(t.cost)} />
        <Stat label="Gross profit" value={fmtBase(t.profit)} />
        <Stat label="Margin" value={pct(t.margin) || "—"} sub={t.noCost ? `${t.noCost} line${t.noCost === 1 ? "" : "s"} with no cost known` : undefined} />
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>{label}</th><th className="text-end">Sales</th><th className="text-end">Cost</th><th className="text-end">Gross profit</th><th className="text-end">Margin</th><th className="text-end">Share of profit</th></tr></thead>
          <tbody>
            {rows.map((r) => {
              const to = href?.(r);
              return (
                <tr key={r.id}>
                  <td>{to ? <Link href={to} className="text-violet-700">{r.label}</Link> : r.label}{r.noCost > 0 && <span className="ms-2 text-xs text-amber-700" title="Lines with no catalogue item or cost: counted at no cost">{r.noCost} without cost</span>}</td>
                  <td className="text-end tabular-nums">{fmtBase(r.revenue)}</td>
                  <td className="text-end tabular-nums">{fmtBase(r.cost)}</td>
                  <td className={`text-end font-semibold tabular-nums ${r.profit < 0 ? "text-red-700" : ""}`}>{fmtBase(r.profit)}</td>
                  <td className="text-end tabular-nums">{pct(r.margin)}</td>
                  <td className="text-end tabular-nums">{t.profit > 0 ? pct(r.profit / t.profit) : ""}</td>
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan={6} className="text-center text-slate-500">No invoices in this period.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-slate-500">From invoices sent in the period, less credit notes, before VAT. Cost is what the goods cost when they went out on delivery notes, else the item&apos;s average stock cost now, else the cost price on the item. Lines with neither (most services) count at no cost.</p>
    </>
  );
}

async function Forecast({ weeks }: { weeks: number }) {
  const today = londonDate();
  const until = addDays(today, weeks * 7 - 1);
  const [opening, flows] = await Promise.all([cashNow(), expectedFlows(until)]);
  const f = weeklyForecast(opening, flows, today, weeks);
  const kinds = (Object.keys(FLOW_LABEL) as FlowKind[]).filter((k) => f.weeks.some((w) => w.byKind[k]));
  return (
    <>
      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        <Stat label="In the bank now" value={fmtBase(opening)} />
        <Stat label={`In ${weeks} weeks`} value={fmtBase(f.weeks.at(-1)!.closing)} />
        <Stat label="Lowest point" value={fmtBase(f.lowest.closing)} sub={`week of ${fmtDate(londonDayStart(f.lowest.start))}`} />
        <Stat label="Overdue, counted this week" value={fmtBase(f.overdue.in - f.overdue.out)} sub={`${fmtBase(f.overdue.in)} to collect, ${fmtBase(f.overdue.out)} to pay`} />
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="table text-sm">
          <thead><tr><th>Week from</th>{kinds.map((k) => <th key={k} className="text-end">{FLOW_LABEL[k]}</th>)}<th className="text-end">Net</th><th className="text-end">Bank at the end</th></tr></thead>
          <tbody>
            {f.weeks.map((w) => (
              <tr key={w.start}>
                <td className="whitespace-nowrap">{fmtDate(londonDayStart(w.start))}</td>
                {kinds.map((k) => <td key={k} className={`text-end tabular-nums ${(w.byKind[k] ?? 0) < 0 ? "text-red-700" : ""}`}>{w.byKind[k] ? fmtBase(w.byKind[k]!) : ""}</td>)}
                <td className={`text-end tabular-nums ${w.net < 0 ? "text-red-700" : ""}`}>{fmtBase(w.net)}</td>
                <td className={`text-end font-semibold tabular-nums ${w.closing < 0 ? "text-red-700" : ""}`}>{fmtBase(w.closing)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <details className="card mt-4 text-sm">
        <summary className="cursor-pointer font-semibold">What&apos;s counted ({flows.filter((x) => x.date <= until).length} items)</summary>
        <table className="table mt-2">
          <tbody>
            {flows.filter((x) => x.date <= until).sort((a, b) => a.date.localeCompare(b.date)).map((x, i) => (
              <tr key={i}><td className="whitespace-nowrap">{fmtDate(londonDayStart(x.date))}{x.date < today && <span className="ms-1 text-xs text-red-700">overdue</span>}</td><td>{FLOW_LABEL[x.kind]}</td><td>{x.href ? <Link href={x.href} className="text-violet-700">{x.label}</Link> : x.label}</td><td className={`text-end tabular-nums ${x.amount < 0 ? "text-red-700" : ""}`}>{fmtBase(x.amount)}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
      <p className="mt-3 text-xs text-slate-500">Money in: unpaid invoices on their due dates, orders not yet invoiced (on their delivery date plus the client&apos;s payment days), and repeating invoices. Money out: unpaid bills on their due dates, purchase orders with no bill yet (30 days after they&apos;re expected), and salaries like the last pay run. VAT, Zakat and other payments not on a bill aren&apos;t included.</p>
    </>
  );
}

async function Debtors() {
  const now = Date.now();
  const invoices = await db.hqInvoice.findMany({ where: { status: { in: ["SENT", "PARTIAL"] } }, select: { clientId: true, dueDate: true, totalMinor: true, paidMinor: true, currency: true, perGbp: true, client: { select: { name: true } } } });
  const limited = await db.hqClient.findMany({ where: { OR: [{ creditLimitMinor: { not: null } }, { onStop: true }], archived: false }, select: { id: true, name: true } });
  const names = new Map<string, string>([...invoices.map((i) => [i.clientId, i.client.name] as const), ...limited.map((c) => [c.id, c.name] as const)]);
  const credit = await creditPositions([...names.keys()]);
  const cols = ["Not due", "1–30 days", "31–60 days", "61–90 days", "Over 90"] as const;
  const bucket = (due: Date) => { const late = Math.floor((now - due.getTime()) / DAY); return late <= 0 ? 0 : late <= 30 ? 1 : late <= 60 ? 2 : late <= 90 ? 3 : 4; };
  const aged = new Map<string, number[]>();
  for (const i of invoices) {
    const row = aged.get(i.clientId) ?? [0, 0, 0, 0, 0];
    row[bucket(i.dueDate)] += toBase(i.totalMinor - i.paidMinor, i.currency, Number(i.perGbp));
    aged.set(i.clientId, row);
  }
  const rows = [...names].map(([id, name]) => {
    const p = credit.get(id)!;
    return { id, name, aged: aged.get(id) ?? [0, 0, 0, 0, 0], p, room: headroom(p) };
  }).sort((a, b) => (a.room ?? Infinity) - (b.room ?? Infinity) || b.p.owed - a.p.owed);
  const totals = cols.map((_, i) => rows.reduce((n, r) => n + r.aged[i], 0));
  const over = rows.filter((r) => (r.room !== null && r.room < 0) || r.p.onStop).length;
  return (
    <>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Stat label="Owed to you" value={fmtBase(totals.reduce((a, b) => a + b, 0))} />
        <Stat label="Overdue" value={fmtBase(totals.slice(1).reduce((a, b) => a + b, 0))} sub={`${fmtBase(totals[4])} over 90 days`} />
        <Stat label="Over their limit or on stop" value={String(over)} sub="new orders and invoices need a manager" />
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="table text-sm">
          <thead><tr><th>Client</th>{cols.map((c) => <th key={c} className="text-end">{c}</th>)}<th className="text-end">On orders</th><th className="text-end">Credit limit</th><th className="text-end">Available</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td><Link href={`/platform/clients/${r.id}`} className="text-violet-700">{r.name}</Link>{r.p.onStop && <span className="badge ms-2 bg-red-100 text-xs text-red-800">On stop</span>}</td>
                {r.aged.map((n, i) => <td key={i} className={`text-end tabular-nums ${i >= 3 && n ? "text-red-700" : ""}`}>{n ? fmtBase(n) : ""}</td>)}
                <td className="text-end tabular-nums">{r.p.onOrder ? fmtBase(r.p.onOrder) : ""}</td>
                <td className="text-end tabular-nums">{r.p.limit === null ? "" : fmtBase(r.p.limit)}</td>
                <td className={`text-end font-semibold tabular-nums ${r.room !== null && r.room < 0 ? "text-red-700" : ""}`}>{r.room === null ? "" : fmtBase(r.room)}</td>
              </tr>
            ))}
            <tr className="font-bold"><td>Total</td>{totals.map((n, i) => <td key={i} className="text-end tabular-nums">{fmtBase(n)}</td>)}<td className="text-end tabular-nums">{fmtBase(rows.reduce((n, r) => n + r.p.onOrder, 0))}</td><td /><td /></tr>
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-slate-500">Credit used is unpaid invoices plus confirmed orders not yet invoiced, with VAT. Set a client&apos;s limit, or put them on stop, on their client page.</p>
    </>
  );
}

export default async function Management({ searchParams }: { searchParams: Promise<{ t?: string; from?: string; to?: string; weeks?: string }> }) {
  await requireHq("reports.management");
  const sp = await searchParams;
  const tab: Tab = TABS.some(([k]) => k === sp.t) ? (sp.t as Tab) : "clients";
  const today = londonDate();
  const from = ok(sp.from) ?? `${today.slice(0, 4)}-01-01`;
  const to = ok(sp.to) ?? today;
  const weeks = [4, 8, 13, 26].includes(Number(sp.weeks)) ? Number(sp.weeks) : 13;
  const profit = tab === "clients" || tab === "items" || tab === "people";
  let body: React.ReactNode;
  if (profit) {
    const lines = await salesLines({ gte: londonDayStart(from), lt: londonDayStart(addDays(to, 1)) });
    if (tab === "clients") body = <MarginTable rows={marginBy(lines, (l) => ({ id: l.clientId, label: l.clientName }))} label="Client" href={(r) => `/platform/clients/${r.id}`} />;
    else if (tab === "items") body = <MarginTable rows={marginBy(lines, (l: SaleLine) => ({ id: l.itemId ?? `text:${l.itemName}`, label: l.itemName }))} label="Item or service" href={(r) => (r.id.startsWith("text:") ? null : `/platform/catalogue#${r.id}`)} />;
    else {
      const ids = [...new Set(lines.map((l) => l.personId).filter((x): x is string => !!x))];
      const names = new Map((await db.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map((u) => [u.id, u.name ?? "Unnamed"]));
      body = <MarginTable rows={marginBy(lines, (l) => ({ id: l.personId ?? "none", label: l.personId ? names.get(l.personId) ?? "Former staff" : "Nobody set" }))} label="Salesperson" />;
    }
  } else if (tab === "forecast") body = <Forecast weeks={weeks} />;
  else body = <Debtors />;
  const q = (t: string) => `/platform/management?t=${t}&from=${from}&to=${to}`;
  return (
    <div>
      <PageHeader title="Management reports" sub={`All amounts in ${baseCurrency()}.${tab === "people" ? " A sale counts for the person looking after the client, else whoever made the invoice." : ""}`} actions={<PrintButton />} />
      <div className="mb-4 flex flex-wrap gap-2 print:hidden">
        {TABS.map(([k, label]) => <Link key={k} href={q(k)} className={`badge px-3 py-1.5 text-sm ${tab === k ? "bg-slate-800 text-white" : "bg-white ring-1 ring-slate-200"}`}>{label}</Link>)}
      </div>
      {profit && (
        <form className="mb-4 flex flex-wrap items-end gap-2 text-sm print:hidden">
          <input type="hidden" name="t" value={tab} />
          <div><label className="label">From</label><input type="date" name="from" className="input" defaultValue={from} /></div>
          <div><label className="label">To</label><input type="date" name="to" className="input" defaultValue={to} /></div>
          <button className="btn-secondary">Show</button>
        </form>
      )}
      {tab === "forecast" && (
        <div className="mb-4 flex gap-2 text-sm print:hidden">
          {[4, 8, 13, 26].map((w) => <Link key={w} href={`/platform/management?t=forecast&weeks=${w}`} className={`badge px-3 py-1.5 ${weeks === w ? "bg-violet-700 text-white" : "bg-white ring-1 ring-slate-200"}`}>{w} weeks</Link>)}
        </div>
      )}
      <p className="mb-3 hidden text-sm print:block">{TABS.find(([k]) => k === tab)![1]} · {profit ? `${fmtDate(londonDayStart(from))} to ${fmtDate(londonDayStart(to))}` : `as at ${fmtDate(new Date())}`}</p>
      {body}
    </div>
  );
}
