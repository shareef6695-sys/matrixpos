import Link from "next/link";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { PageHeader } from "@/components/admin";
import { Pill, Tabs } from "@/components/hq/ui";
import { myEmployee } from "@/lib/server/hq-hr";
import { CLAIM_STATUS } from "@/lib/hq/labels";
import { fmtBase } from "@/lib/hq/base";
import { fmtDate } from "@/lib/dates";
import type { HqClaimStatus } from "@prisma/client";

export const metadata = { title: "Expense claims" };

const TABS: [string, string][] = [["all", "All"], ["DRAFT", "Drafts"], ["SUBMITTED", "Waiting for approval"], ["APPROVED", "To pay"], ["PAID", "Paid"], ["REJECTED", "Rejected"]];

export default async function Claims({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const h = await requireHq("self.service");
  const { f = "all" } = await searchParams;
  const status = TABS.some(([k]) => k === f) && f !== "all" ? (f as HqClaimStatus) : undefined;
  const everyone = h.can("hr.view") || h.can("payroll.edit");
  const me = await myEmployee(h.userId);
  const claims = await db.hqExpenseClaim.findMany({
    where: { ...(status ? { status } : {}), ...(everyone ? {} : { employeeId: me?.id ?? "-" }) },
    orderBy: { createdAt: "desc" }, take: 500, include: { employee: { select: { name: true } } },
  });
  const owed = claims.filter((c) => c.status === "APPROVED").reduce((n, c) => n + c.totalMinor, 0);
  return (
    <div>
      <PageHeader title="Expense claims" sub="Claim back what you paid for the business. Once approved it goes in the books, and is paid with the next bank run."
        actions={<Link href="/platform/people/expenses/new" className="btn-primary">New claim</Link>} />
      {everyone && owed > 0 && <p className="mb-3 text-sm text-slate-600">Approved and still to pay: <b>{fmtBase(owed)}</b></p>}
      <Tabs base="/platform/people/expenses" current={status ?? "all"} tabs={TABS} />
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Number</th>{everyone && <th>Who</th>}<th>What</th><th>Made</th><th>Status</th><th className="text-end">Total</th></tr></thead>
          <tbody>
            {claims.map((c) => (
              <tr key={c.id}>
                <td><Link href={`/platform/people/expenses/${c.id}`} className="font-mono text-xs font-semibold text-violet-700">{c.number}</Link></td>
                {everyone && <td>{c.employee.name}</td>}
                <td>{c.title}</td><td>{fmtDate(c.createdAt)}</td><td><Pill s={c.status} map={CLAIM_STATUS} /></td>
                <td className="text-end tabular-nums">{fmtBase(c.totalMinor)}</td>
              </tr>
            ))}
            {!claims.length && <tr><td colSpan={6} className="text-center text-slate-500">No claims here.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
