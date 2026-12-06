import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { PageHeader } from "@/components/admin";
import { addDays, fmtDateTime, londonDayStart } from "@/lib/dates";
import { hqTz } from "@/lib/hq/base";

export const metadata = { title: "Audit log" };

const PAGE = 200;

/** "journal.create" → "Journal create"; details as "key: value" pairs. */
const actionLabel = (a: string) => { const s = a.replace(/^hq\./, "").replace(/[._]/g, " "); return s.charAt(0).toUpperCase() + s.slice(1); };
function details(d: Prisma.JsonValue | null): [string, string][] {
  if (!d || typeof d !== "object" || Array.isArray(d)) return d == null ? [] : [["", JSON.stringify(d)]];
  return Object.entries(d).filter(([, v]) => v !== null && v !== undefined && v !== "").map(([k, v]) => [k, typeof v === "object" ? JSON.stringify(v) : String(v)]);
}

/**
 * Who did what in HQ, newest first: every change made through HQ's screens is recorded with who, when and the
 * details (journals with their lines, bills with their totals, approvals and overrides). Owner and managers.
 */
export default async function AuditLog({ searchParams }: { searchParams: Promise<{ who?: string; q?: string; from?: string; to?: string; page?: string }> }) {
  const h = await requireHq("audit.view");
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const from = /^\d{4}-\d{2}-\d{2}$/.test(sp.from ?? "") ? londonDayStart(sp.from!) : undefined;
  const to = /^\d{4}-\d{2}-\d{2}$/.test(sp.to ?? "") ? londonDayStart(addDays(sp.to!, 1)) : undefined;
  const q = (sp.q ?? "").trim().slice(0, 60);
  const where: Prisma.AuditLogWhereInput = {
    organizationId: h.orgId,
    action: q ? { startsWith: "hq.", contains: q.toLowerCase().replace(/\s+/g, ".") } : { startsWith: "hq." },
    ...(sp.who ? { userId: sp.who } : {}),
    ...(from || to ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lt: to } : {}) } } : {}),
  };
  const [rows, total, people] = await Promise.all([
    db.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE, take: PAGE, include: { user: { select: { name: true, email: true } } } }),
    db.auditLog.count({ where }),
    db.user.findMany({ where: { auditLogs: { some: { organizationId: h.orgId, action: { startsWith: "hq." } } } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const link = (p: number) => `/platform/audit?${new URLSearchParams({ ...(sp.who ? { who: sp.who } : {}), ...(q ? { q } : {}), ...(sp.from ? { from: sp.from } : {}), ...(sp.to ? { to: sp.to } : {}), page: String(p) })}`;
  return (
    <div>
      <PageHeader title="Audit log" sub="Every change made in HQ: who, when and what. Entries can't be changed or removed." />
      <form className="card mb-4 grid gap-3 sm:grid-cols-5" method="get">
        <div><label className="label">Who</label>
          <select name="who" className="input" defaultValue={sp.who ?? ""}><option value="">Everyone</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        </div>
        <div><label className="label">What</label><input name="q" className="input" defaultValue={q} placeholder="e.g. journal, bill, invoice" /></div>
        <div><label className="label">From</label><input type="date" name="from" className="input" defaultValue={sp.from ?? ""} /></div>
        <div><label className="label">To</label><input type="date" name="to" className="input" defaultValue={sp.to ?? ""} /></div>
        <div className="flex items-end"><button className="btn-primary w-full">Show</button></div>
      </form>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th className="w-44">When</th><th className="w-40">Who</th><th className="w-48">What</th><th>Details</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="align-top">
                <td className="whitespace-nowrap text-xs">{fmtDateTime(r.createdAt, hqTz())}</td>
                <td className="text-xs">{r.user?.name ?? "System"}</td>
                <td className="text-xs font-semibold">{actionLabel(r.action)}</td>
                <td className="text-xs text-slate-600">
                  {details(r.detail).map(([k, v]) => <div key={k}>{k && <span className="text-slate-400">{k}: </span>}<span className="break-all">{v}</span></div>)}
                </td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={4} className="text-center text-slate-500">Nothing recorded for this search.</td></tr>}
          </tbody>
        </table>
      </div>
      {total > PAGE && (
        <div className="mt-3 flex items-center gap-3 text-sm">
          {page > 1 && <Link href={link(page - 1)} className="text-violet-700">Newer</Link>}
          <span className="text-slate-500">Page {page} of {Math.ceil(total / PAGE)}</span>
          {page * PAGE < total && <Link href={link(page + 1)} className="text-violet-700">Older</Link>}
        </div>
      )}
    </div>
  );
}
