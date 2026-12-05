import Link from "next/link";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { hqBalances } from "@/lib/server/hq-books";
import { reconciliationFor } from "@/lib/server/hq-bank";
import { reconcile } from "@/lib/hq/bank-match";
import { fmtDate } from "@/lib/dates";
import { PageHeader } from "@/components/admin";
import { formatMoney } from "@/lib/hq/money";
import { fmtBase, baseCurrency } from "@/lib/hq/base";

export const metadata = { title: "Bank" };

export default async function Bank() {
  await requireHq("accounts.view");
  const [balances, counts] = await Promise.all([
    hqBalances(),
    db.hqBankTxn.groupBy({ by: ["accountId"], where: { status: "UNMATCHED" }, _count: true }),
  ]);
  const unmatched = new Map(counts.map((c) => [c.accountId, c._count]));
  const banks = balances.filter((b) => b.isBank);
  const recs = new Map(await Promise.all(banks.map(async (b) => [b.id, await reconciliationFor(b.id)] as const)));
  return (
    <div>
      <PageHeader title="Bank" sub="Upload statements (CSV, Excel or MT940, in English or Arabic), let auto-match and your bank rules do the clear ones, then tick the rest off against invoices, bills and costs." actions={<><Link href="/platform/bank/rules" className="btn-secondary">Bank rules</Link><Link href="/platform/accounts/chart" className="btn-secondary">Add a bank account</Link></>} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {banks.map((b) => (
          <Link key={b.id} href={`/platform/bank/${b.id}`} className="card block hover:ring-violet-300">
            <div className="text-xs text-slate-500">{b.code} · {b.currency}</div>
            <div className="font-semibold">{b.name}</div>
            <div className="mt-2 text-2xl font-bold tabular-nums">{b.currency === baseCurrency() ? fmtBase(b.balance) : formatMoney(b.foreign, b.currency)}</div>
            <div className="text-xs text-slate-500">In the books{b.currency !== baseCurrency() ? ` (${fmtBase(b.balance)})` : ""}</div>
            {unmatched.get(b.id) ? <div className="mt-2 text-sm font-semibold text-amber-700">{unmatched.get(b.id)} to reconcile</div> : null}
            {(() => {
              const rec = recs.get(b.id);
              if (!rec) return null;
              const d = reconcile(rec).difference;
              return <div className={`mt-1 text-xs ${d === 0 ? "text-emerald-700" : "text-amber-700"}`}>{d === 0 ? `Reconciled to ${fmtDate(rec.statement.closingDate!)}` : `Out by ${formatMoney(d, b.currency)} on ${fmtDate(rec.statement.closingDate!)}`}</div>;
            })()}
          </Link>
        ))}
      </div>
    </div>
  );
}
