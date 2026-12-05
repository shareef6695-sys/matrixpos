import Link from "next/link";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { accountOptions } from "@/lib/server/hq-forms";
import { PageHeader } from "@/components/admin";
import { ActionForm } from "@/components/FormMessage";
import { AccountSelect } from "@/components/hq/BooksForms";
import { bankRuleAction, saveBankRule } from "@/lib/server/actions/hq-bank";
import { fmtDate } from "@/lib/dates";
import { baseCurrency, isSaudiHq } from "@/lib/hq/base";

export const metadata = { title: "Bank rules" };

const DIR: Record<string, string> = { IN: "Money in", OUT: "Money out", ANY: "In or out" };

export default async function BankRules() {
  const h = await requireHq("accounts.view");
  const edit = h.can("accounts.edit");
  const [rules, opts] = await Promise.all([
    db.hqBankRule.findMany({ include: { targetAccount: true }, orderBy: [{ active: "desc" }, { contains: "asc" }] }),
    accountOptions(),
  ]);
  const banks = Object.fromEntries(opts.banks.map((b) => [b.id, b.name]));
  return (
    <div>
      <Link href="/platform/bank" className="text-sm text-slate-500">← Bank</Link>
      <PageHeader title="Bank rules" sub="Statement lines whose text contains these words go straight to an account when a statement is uploaded or you press Auto-match. The longest match wins. Undo any line from the bank account's Reconciled tab." />
      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="card overflow-x-auto p-0">
          <table className="table">
            <thead><tr><th>Text contains</th><th>Which lines</th><th>Goes to</th><th>Used</th><th></th></tr></thead>
            <tbody>
              {rules.map((r) => (
                <tr key={r.id} className={r.active ? "" : "opacity-50"}>
                  <td className="font-semibold">{r.contains}{r.description ? <div className="text-xs font-normal text-slate-500">Written as: {r.description}</div> : null}</td>
                  <td>{DIR[r.direction] ?? r.direction}{r.bankAccountId ? ` · ${banks[r.bankAccountId] ?? "one account"}` : ""}</td>
                  <td>{r.targetAccount.code} {r.targetAccount.name}</td>
                  <td className="text-xs text-slate-500">{r.timesUsed}×{r.lastUsedAt ? `, last ${fmtDate(r.lastUsedAt)}` : ""}</td>
                  <td className="whitespace-nowrap text-end">
                    {edit && (
                      <span className="flex justify-end gap-2">
                        <form action={bankRuleAction}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="op" value="toggle" /><button className="text-xs text-violet-700">{r.active ? "Pause" : "Turn on"}</button></form>
                        <form action={bankRuleAction}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="op" value="delete" /><button className="text-xs text-red-600">Delete</button></form>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
              {!rules.length && <tr><td colSpan={5} className="text-center text-slate-500">No rules yet. Add one here, or tick &quot;Always do this&quot; when you add a statement line to the books.</td></tr>}
            </tbody>
          </table>
        </div>
        {edit && (
          <div className="card h-fit">
            <h2 className="mb-3 font-semibold">Add a rule</h2>
            <ActionForm action={saveBankRule} className="space-y-3" submit="Add rule" reset>
              <div><label className="label">Text contains</label><input name="contains" className="input" placeholder={isSaudiHq() ? "e.g. STC, GOSI, SADAD, رسوم" : "e.g. GITHUB, BT GROUP, HMRC"} required /></div>
              <div className="grid grid-cols-2 gap-2">
                <div><label className="label">Which lines</label><select name="direction" className="input" defaultValue="OUT"><option value="OUT">Money out</option><option value="IN">Money in</option><option value="ANY">Either</option></select></div>
                <div><label className="label">On</label><select name="bankAccountId" className="input" defaultValue=""><option value="">Any bank account</option>{opts.banks.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
              </div>
              <div><label className="label">Goes to</label><AccountSelect base={baseCurrency()} accounts={opts.all} name="targetAccountId" required /></div>
              <div><label className="label">Write in the books as (optional)</label><input name="description" className="input" placeholder="Blank uses the statement's text" /></div>
            </ActionForm>
          </div>
        )}
      </div>
    </div>
  );
}
