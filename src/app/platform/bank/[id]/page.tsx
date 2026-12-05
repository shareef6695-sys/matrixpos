import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { matchSuggestions, openDocs, openDocumentsFor, reconciliationFor } from "@/lib/server/hq-bank";
import { accountOptions } from "@/lib/server/hq-forms";
import { PageHeader } from "@/components/admin";
import { ErrorBanner, Tabs } from "@/components/hq/ui";
import { ActionForm } from "@/components/FormMessage";
import { AccountSelect } from "@/components/hq/BooksForms";
import { createFromTxn, ignoreTxn, importStatement, matchTxn, payFromTxn, receiveTxn, runAutoMatch, saveStatementBalance, unmatchTxn } from "@/lib/server/actions/hq-bank";
import { formatMoney } from "@/lib/hq/money";
import { SOURCE_LABEL } from "@/lib/hq/labels";
import { reconcile, suggestDoc } from "@/lib/hq/bank-match";
import { fmtDate, londonDate } from "@/lib/dates";
import { baseCurrency, isSaudiHq, oneBase } from "@/lib/hq/base";

export const metadata = { title: "Bank account" };

const TABS: [string, string][] = [["all", "To reconcile"], ["MATCHED", "Reconciled"], ["IGNORED", "Ignored"]];
const HOW: Record<string, string> = { AUTO: "auto-matched", RULE: "by a bank rule", SUGGESTED: "auto-matched payment", USER: "" };

function Hidden({ txnId }: { txnId: string }) {
  return <input type="hidden" name="txnId" value={txnId} />;
}

/** A short, likely-repeating bit of a line's text for a rule: its first two words without numbers. */
const ruleGuess = (d: string) => d.split(/[·\s]+/).filter((w) => w && !/\d/.test(w)).slice(0, 2).join(" ").slice(0, 40);

export default async function BankAccount({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ f?: string; error?: string; done?: string }> }) {
  const h = await requireHq("accounts.view");
  const edit = h.can("accounts.edit");
  const { id } = await params;
  const { f = "all", error, done } = await searchParams;
  const a = await db.hqAccount.findFirst({ where: { id, isBank: true } });
  if (!a) notFound();
  const status = f === "MATCHED" || f === "IGNORED" ? f : "UNMATCHED";
  const [txns, book, counts, opts, rec, statements] = await Promise.all([
    db.hqBankTxn.findMany({ where: { accountId: id, status }, orderBy: { date: status === "UNMATCHED" ? "asc" : "desc" }, take: status === "UNMATCHED" ? 30 : 200, include: { journal: true } }),
    db.hqJournalLine.aggregate({ where: { accountId: id }, _sum: { foreignMinor: true } }),
    db.hqBankTxn.groupBy({ by: ["status"], where: { accountId: id }, _count: true }),
    accountOptions(),
    reconciliationFor(id),
    db.hqBankStatement.findMany({ where: { accountId: id }, orderBy: { createdAt: "desc" }, take: 5 }),
  ]);
  const count = (s: string) => counts.find((c) => c.status === s)?._count ?? 0;
  // For each line waiting: entries already in the books that look the same, and open invoices or bills it may be paying.
  const [inDocs, outDocs] = status === "UNMATCHED" && edit ? await Promise.all([openDocs("IN"), openDocs("OUT")]) : [[], []];
  const extra = status === "UNMATCHED" && edit
    ? await Promise.all(txns.map(async (t) => ({
      suggestions: await matchSuggestions(t), docs: await openDocumentsFor(t.amountMinor, a.currency),
      doc: suggestDoc(t, t.amountMinor > 0 ? inDocs : outDocs, a.currency),
    })))
    : [];
  const others = opts.all.filter((x) => x.id !== a.id && (!x.isBank || x.currency === a.currency));
  const r = rec ? reconcile(rec) : null;
  const m = (n: number) => formatMoney(n, a.currency);
  return (
    <div>
      <Link href="/platform/bank" className="text-sm text-slate-500">← Bank</Link>
      <PageHeader title={`${a.code} ${a.name}`} sub={`${a.currency} · In the books: ${m(book._sum.foreignMinor ?? 0)}`}
        actions={<><Link href="/platform/bank/rules" className="btn-secondary">Bank rules</Link><Link href={`/platform/accounts/ledger/${a.id}`} className="btn-secondary">Ledger</Link></>} />
      <ErrorBanner error={error} />
      {done && <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{done.slice(0, 300)}.</div>}
      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <div>
          <Tabs base={`/platform/bank/${a.id}`} current={f === "MATCHED" || f === "IGNORED" ? f : "all"} tabs={TABS.map(([k, l]) => [k, `${l} (${count(k === "all" ? "UNMATCHED" : k)})`])} />
          <div className="space-y-3">
            {txns.map((t, i) => {
              const x = extra[i];
              const picked = x?.doc?.id ?? "";
              return (
                <div key={t.id} className="card text-sm">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div><b>{fmtDate(t.date)}</b> · {t.description}{t.reference && !t.description.includes(t.reference) ? <span className="text-slate-500"> · {t.reference}</span> : null}</div>
                    <div className={`text-base font-bold tabular-nums ${t.amountMinor < 0 ? "text-slate-800" : "text-emerald-700"}`}>{t.amountMinor > 0 ? "+" : ""}{m(t.amountMinor)}</div>
                  </div>
                  {t.status === "MATCHED" && (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                      <span>Matched{t.matchedBy && HOW[t.matchedBy] ? ` (${HOW[t.matchedBy]})` : ""} to {t.journal ? `${SOURCE_LABEL[t.journal.source] ?? t.journal.source}: ${t.journal.memo ?? ""} ${t.journal.reference ?? ""}` : "an entry"}</span>
                      {edit && <form action={unmatchTxn}><Hidden txnId={t.id} /><button className="text-red-600">Undo</button></form>}
                    </div>
                  )}
                  {t.status === "IGNORED" && edit && <form action={ignoreTxn} className="mt-2"><Hidden txnId={t.id} /><button className="text-xs text-violet-700">Bring back</button></form>}
                  {x && (
                    <div className="mt-3 space-y-3 border-t border-slate-100 pt-3">
                      {x.suggestions.map((s) => (
                        <form key={s.journalId} action={matchTxn} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-50 p-2">
                          <Hidden txnId={t.id} /><input type="hidden" name="journalId" value={s.journalId} />
                          <span>Already in the books: {SOURCE_LABEL[s.source] ?? s.source} on {fmtDate(s.date)} · {s.memo} {s.reference}</span>
                          <button className="btn-primary py-1 text-xs">Match</button>
                        </form>
                      ))}
                      {t.amountMinor > 0 && x.docs.invoices.length > 0 && (
                        <form action={receiveTxn} className={`flex flex-wrap gap-2 ${x.doc?.confident ? "rounded-lg bg-emerald-50 p-2" : ""}`}>
                          <Hidden txnId={t.id} />
                          <select name="invoiceId" className="input min-w-0 flex-1" required defaultValue={picked}>
                            <option value="">Payment for an invoice…</option>
                            {x.docs.invoices.map((v) => <option key={v.id} value={v.id}>{v.number} · {v.billToName} · {formatMoney(v.totalMinor - v.paidMinor, v.currency)} left</option>)}
                          </select>
                          <button className={x.doc?.confident ? "btn-primary" : "btn-secondary"}>Receive</button>
                        </form>
                      )}
                      {t.amountMinor < 0 && x.docs.bills.length > 0 && (
                        <form action={payFromTxn} className={`flex flex-wrap gap-2 ${x.doc?.confident ? "rounded-lg bg-emerald-50 p-2" : ""}`}>
                          <Hidden txnId={t.id} />
                          <select name="billId" className="input min-w-0 flex-1" required defaultValue={picked}>
                            <option value="">Paying a bill…</option>
                            {x.docs.bills.map((v) => <option key={v.id} value={v.id}>{v.payee}{v.reference ? ` ${v.reference}` : ""} · {formatMoney(v.totalMinor - v.paidMinor, v.currency)} left</option>)}
                          </select>
                          <button className={x.doc?.confident ? "btn-primary" : "btn-secondary"}>Pay</button>
                        </form>
                      )}
                      <form action={createFromTxn} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
                        <Hidden txnId={t.id} />
                        <AccountSelect base={baseCurrency()} accounts={others} name="accountId" required />
                        <input name="description" className="input" defaultValue={t.description} aria-label="Description" />
                        <button className="btn-secondary">Add to books</button>
                        {a.currency !== baseCurrency() && <input name="perGbp" className="input sm:col-span-3" inputMode="decimal" placeholder={`${oneBase()} = ? ${a.currency} (blank = saved rate)`} />}
                        <label className="flex flex-wrap items-center gap-2 text-xs text-slate-600 sm:col-span-3">
                          <input type="checkbox" name="remember" /> Always do this for {t.amountMinor > 0 ? "money in" : "money out"} containing
                          <input name="ruleText" className="input w-40 py-1 text-xs" defaultValue={ruleGuess(t.description)} aria-label="Text the line contains" />
                        </label>
                      </form>
                      <form action={ignoreTxn}><Hidden txnId={t.id} /><button className="text-xs text-slate-500">Ignore this line (a duplicate, or already covered)</button></form>
                    </div>
                  )}
                </div>
              );
            })}
            {!txns.length && <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">{status === "UNMATCHED" ? "Nothing to reconcile. Upload a statement to start." : "Nothing here."}</p>}
            {status === "UNMATCHED" && count("UNMATCHED") > txns.length && <p className="text-center text-xs text-slate-500">Showing the oldest {txns.length}. The rest appear as you go.</p>}
          </div>
        </div>
        <div className="space-y-6">
          <div className="card h-fit text-sm">
            <h2 className="mb-2 font-semibold">Reconciliation</h2>
            {rec && r ? (
              <>
                <table className="w-full">
                  <tbody>
                    <tr><td className="py-1">Bank statement on {fmtDate(rec.statement.closingDate!)}</td><td className="text-end tabular-nums">{m(rec.statementMinor)}</td></tr>
                    <tr><td className="py-1">Take off lines not yet in the books ({rec.notInBooksCount})</td><td className="text-end tabular-nums">{m(-rec.notInBooksMinor)}</td></tr>
                    <tr><td className="py-1"><Link href={`/platform/bank/${a.id}/outstanding`} className="text-violet-700">Add entries not yet on the statement ({rec.notOnStatementCount})</Link></td><td className="text-end tabular-nums">{m(rec.notOnStatementMinor)}</td></tr>
                    <tr className="border-t border-slate-200 font-semibold"><td className="py-1">Should be in the books</td><td className="text-end tabular-nums">{m(r.expected)}</td></tr>
                    <tr><td className="py-1">In the books on that day</td><td className="text-end tabular-nums">{m(rec.booksMinor)}</td></tr>
                  </tbody>
                </table>
                <p className={`mt-2 rounded-lg p-2 font-semibold ${r.difference === 0 ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>
                  {r.difference === 0 ? "Reconciled: the statement and the books agree." : `Out by ${m(r.difference)}. Look for a line matched to the wrong entry, an entry on the wrong date or account, or an opening balance that's off.`}
                </p>
              </>
            ) : <p className="text-slate-500">Upload a statement with a balance column (or an MT940 file), or type the statement&apos;s closing balance below, to see whether the books agree with the bank.</p>}
            {edit && (
              <details className="mt-3">
                <summary className="cursor-pointer text-xs font-semibold text-violet-700">Type a statement balance</summary>
                <ActionForm action={saveStatementBalance} className="mt-2 space-y-2" submit="Save balance">
                  <input type="hidden" name="accountId" value={a.id} />
                  <div className="grid grid-cols-2 gap-2">
                    <input type="date" name="date" className="input" defaultValue={londonDate()} required aria-label="Statement date" />
                    <input name="balance" className="input" inputMode="decimal" placeholder={`Balance (${a.currency})`} required aria-label="Balance" />
                  </div>
                </ActionForm>
              </details>
            )}
          </div>
          {edit && count("UNMATCHED") > 0 && (
            <form action={runAutoMatch} className="card h-fit space-y-2 text-sm">
              <input type="hidden" name="accountId" value={a.id} />
              <h2 className="font-semibold">Auto-match</h2>
              <p className="text-xs text-slate-500">Matches lines that are clearly an entry already in the books (same amount, within 3 days) and lines your bank rules cover.</p>
              {h.can("payments.edit") && <label className="flex items-start gap-2 text-xs"><input type="checkbox" name="payments" defaultChecked className="mt-0.5" /> Also record payments that clearly pay one invoice or bill: its number in the text and exactly what&apos;s left to pay</label>}
              <button className="btn-primary">Auto-match</button>
            </form>
          )}
          {edit && (
            <div className="card h-fit">
              <h2 className="mb-2 font-semibold">Upload a statement</h2>
              <p className="mb-3 text-xs text-slate-500">
                {isSaudiHq()
                  ? "In Al Rajhi, SNB, Riyad Bank, SAB or Alinma online banking, open the account statement and export it as Excel or CSV (English or Arabic), or ask the bank for MT940. "
                  : "In Lloyds (or any bank's) online banking, open the account, choose Export or Download transactions and pick CSV, Excel or MT940. "}
                Lines already uploaded are skipped, and clear matches are made straight away.
              </p>
              <ActionForm action={importStatement} className="space-y-3" submit="Upload" reset>
                <input type="hidden" name="accountId" value={a.id} />
                <input type="file" name="file" accept=".csv,.txt,.xlsx,.sta,.mt940,.940,text/csv" className="input" required />
                <details className="text-xs">
                  <summary className="cursor-pointer font-semibold text-violet-700">Columns (only if the file isn&apos;t recognised)</summary>
                  <p className="my-2 text-slate-500">Type each column&apos;s heading exactly as in the file, or its number (1 for the first). Use Amount for one signed column, or Money in and Money out.</p>
                  <div className="grid grid-cols-2 gap-2">
                    <input name="colDate" className="input" placeholder="Date" />
                    <input name="colDescription" className="input" placeholder="Description" />
                    <input name="colAmount" className="input" placeholder="Amount" />
                    <input name="colBalance" className="input" placeholder="Balance" />
                    <input name="colIn" className="input" placeholder="Money in" />
                    <input name="colOut" className="input" placeholder="Money out" />
                    <select name="dateOrder" className="input col-span-2" defaultValue="DMY" aria-label="Date order">
                      <option value="DMY">Dates are day/month/year</option><option value="MDY">Dates are month/day/year</option><option value="YMD">Dates are year/month/day</option>
                    </select>
                  </div>
                </details>
              </ActionForm>
              {statements.length > 0 && (
                <ul className="mt-4 space-y-1 border-t border-slate-100 pt-3 text-xs text-slate-500">
                  {statements.map((s) => (
                    <li key={s.id}>{fmtDate(s.createdAt)} · {s.format === "MANUAL" ? "Balance typed in" : `${s.fileName ?? s.format}: ${s.added} new of ${s.lineCount}${s.autoMatched ? `, ${s.autoMatched} matched` : ""}`}{s.closingMinor !== null && s.closingDate ? ` · ${m(s.closingMinor)} on ${fmtDate(s.closingDate)}` : ""}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
