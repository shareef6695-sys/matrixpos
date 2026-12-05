import { controlAccountIds } from "@/lib/server/hq-mapping";
import Link from "next/link";
import { LEGAL } from "@/lib/legal";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { catchUpBooks, hqBalances, lockDate } from "@/lib/server/hq-books";
import { companyYear, hqSettings, taxDeadlines, tradingBalances } from "@/lib/server/hq-vat";
import { seller } from "@/lib/legal";
import { PageHeader, Stat } from "@/components/admin";
import { BooksNav } from "@/components/hq/BooksNav";
import { profitAndLoss } from "@/lib/hq/books";
import { formatMoney } from "@/lib/hq/money";
import { fmtDate, londonDate, londonDayStart } from "@/lib/dates";
import { fmtBase, baseCurrency, isSaudiHq } from "@/lib/hq/base";

export const metadata = { title: "Books" };

/** UK company year assumed to run with the calendar year unless set otherwise; the reports page takes any range. */
export default async function Books() {
  await requireHq("accounts.view");
  // Anything sent or paid before the books existed (or while a period was locked) is brought in here.
  await catchUpBooks();
  const today = londonDate();
  const fy = await companyYear(today);
  const yearStart = londonDayStart(fy.start);
  const [all, year, lock, unmatched, billsDue, deadlines, settings, control] = await Promise.all([
    hqBalances(),
    tradingBalances({ gte: yearStart }),
    lockDate(),
    db.hqBankTxn.count({ where: { status: "UNMATCHED" } }),
    db.hqBill.count({ where: { status: { in: ["OPEN", "PARTIAL"] } } }),
    taxDeadlines(today),
    hqSettings(),
    controlAccountIds(),
  ]);
  const yearLabel = fy.end.slice(5) === "12-31" ? fy.end.slice(0, 4) : `to ${fmtDate(fy.end)}`;
  const pl = profitAndLoss(year);
  // Clients and suppliers with their own receivable or payable account count too (Account mapping).
  const sumOf = (ids: Set<string>) => all.filter((a) => ids.has(a.id)).reduce((n, a) => n + a.balance, 0);
  const banks = all.filter((a) => a.isBank && (a.debit || a.credit));
  return (
    <div>
      <PageHeader title="Books" sub={`${LEGAL.company}'s own accounts, in ${baseCurrency()}. Invoices, payments, bills and bank lines post here automatically.`} />
      <BooksNav current="/platform/accounts" />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Clients owe you" value={fmtBase(sumOf(control.receivable))} />
        <Stat label="You owe suppliers" value={fmtBase(sumOf(control.payable))} sub={billsDue ? `${billsDue} unpaid bill${billsDue === 1 ? "" : "s"}` : undefined} />
        <Stat label={`Income ${yearLabel}`} value={fmtBase(pl.totalIncome)} />
        <Stat label={`Profit ${yearLabel} (before ${isSaudiHq() ? "Zakat" : "tax"})`} value={fmtBase(pl.netProfit + (year.find((a) => a.key === "CT_EXPENSE")?.balance ?? 0))} />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card">
          <h2 className="mb-3 font-semibold">Bank balances</h2>
          <ul className="space-y-2 text-sm">
            {banks.map((b) => (
              <li key={b.id} className="flex justify-between gap-3">
                <Link href={`/platform/bank/${b.id}`} className="text-violet-700">{b.code} {b.name}</Link>
                <span className="tabular-nums">{b.currency === baseCurrency() ? fmtBase(b.balance) : <>{formatMoney(b.foreign, b.currency)} <span className="text-xs text-slate-500">({fmtBase(b.balance)})</span></>}</span>
              </li>
            ))}
            {!banks.length && <li className="text-slate-500">Nothing in the bank accounts yet. Record a payment, or add opening balances as a journal.</li>}
          </ul>
          {unmatched > 0 && <p className="mt-3 text-sm"><Link href="/platform/bank" className="font-semibold text-amber-700">{unmatched} bank line{unmatched === 1 ? "" : "s"} to reconcile →</Link></p>}
        </div>
        <div className="card text-sm">
          <h2 className="mb-3 font-semibold">Getting started</h2>
          <ol className="list-decimal space-y-1 ps-5 text-slate-600">
            <li>Check the <Link href="/platform/accounts/chart" className="text-violet-700">chart of accounts</Link> and add any bank accounts you have (with their currency).</li>
            <li>Enter what was in each account on your start date as a <Link href="/platform/accounts/journals" className="text-violet-700">journal</Link> (your opening balances).</li>
            <li>Upload bank statements under <Link href="/platform/bank" className="text-violet-700">Bank</Link> and tick each line off.</li>
            <li>Add costs under <Link href="/platform/bills" className="text-violet-700">Bills &amp; expenses</Link>.</li>
            <li>When a month or year is final, set the <Link href="/platform/accounts/settings" className="text-violet-700">lock date</Link>.</li>
          </ol>
          <p className="mt-3 text-xs text-slate-500">{lock ? `Locked up to ${fmtDate(lock)}.` : "No lock date set."} {settings?.vatRegisteredFrom ? `VAT registered from ${fmtDate(settings.vatRegisteredFrom)}${seller().chargeVat ? "" : " (VAT not switched on yet)"}.` : "Not VAT registered, so no VAT is recorded."}</p>
        </div>
        <div className="card text-sm lg:col-span-2">
          <h2 className="mb-3 font-semibold">Tax deadlines</h2>
          <ul className="space-y-2">
            {deadlines.map((d) => (
              <li key={d.what} className="flex flex-wrap justify-between gap-3">
                <Link href={d.href} className="text-violet-700">{d.what}</Link>
                <span className={d.due < today ? "font-semibold text-red-700" : "text-slate-600"}>{d.due < today ? "Was due " : "Due "}{fmtDate(d.due)}</span>
              </li>
            ))}
            {!deadlines.length && <li className="text-slate-500">Nothing yet. Set your <Link href="/platform/accounts/year-end" className="text-violet-700">year end</Link> and, once registered, your <Link href="/platform/accounts/vat" className="text-violet-700">VAT quarters</Link>.</li>}
          </ul>
        </div>
      </div>
    </div>
  );
}
