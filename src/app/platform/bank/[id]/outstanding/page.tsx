import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { entriesNotOnStatement, reconciliationFor } from "@/lib/server/hq-bank";
import { PageHeader } from "@/components/admin";
import { formatMoney } from "@/lib/hq/money";
import { SOURCE_LABEL } from "@/lib/hq/labels";
import { addDays, fmtDate, londonDate, londonDayStart } from "@/lib/dates";

export const metadata = { title: "Not on the statement yet" };

export default async function Outstanding({ params }: { params: Promise<{ id: string }> }) {
  await requireHq("accounts.view");
  const { id } = await params;
  const a = await db.hqAccount.findFirst({ where: { id, isBank: true } });
  if (!a) notFound();
  const rec = await reconciliationFor(id);
  const first = await db.hqBankTxn.findFirst({ where: { accountId: id }, orderBy: { date: "asc" }, select: { date: true } });
  const end = londonDayStart(addDays(rec?.statement.closingDate ? londonDate(rec.statement.closingDate) : londonDate(), 1));
  const rows = await entriesNotOnStatement(id, first?.date ?? null, end);
  return (
    <div>
      <Link href={`/platform/bank/${a.id}`} className="text-sm text-slate-500">← {a.name}</Link>
      <PageHeader title="In the books, not on the statement yet" sub={`Entries on ${a.code} ${a.name}${first ? ` since the first statement line (${fmtDate(first.date)})` : ""}${rec?.statement.closingDate ? ` up to ${fmtDate(rec.statement.closingDate)}` : ""} that no statement line has been matched to: cheques not yet cleared, transfers in transit, or entries typed in twice.`} />
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Date</th><th>What</th><th>Reference</th><th className="text-end">Amount</th></tr></thead>
          <tbody>
            {rows.map((l) => (
              <tr key={l.id}><td>{fmtDate(l.journal.date)}</td><td>{SOURCE_LABEL[l.journal.source] ?? l.journal.source}: {l.journal.memo}</td><td>{l.journal.reference}</td><td className="text-end tabular-nums">{formatMoney(l.foreignMinor ?? 0, a.currency)}</td></tr>
            ))}
            {!rows.length && <tr><td colSpan={4} className="text-center text-slate-500">Everything in the books is on a statement.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
