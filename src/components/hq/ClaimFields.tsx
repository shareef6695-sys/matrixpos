import type { HqExpenseClaim, HqExpenseLine } from "@prisma/client";
import { minorToInput } from "@/lib/hq/money";
import { baseCurrency } from "@/lib/hq/base";
import { londonDate } from "@/lib/dates";

/** An expense claim's lines: up to ten receipts, each with what was paid (VAT included). */
export function ClaimFields({ claim, accounts, staff, vatRates, defaultAccount }: {
  claim?: (HqExpenseClaim & { lines: HqExpenseLine[] }) | null;
  accounts: { id: string; code: string; name: string }[];
  staff?: { id: string; name: string }[] | null;
  vatRates: number[];
  defaultAccount?: string;
}) {
  const cur = baseCurrency();
  const rows = Math.min(10, Math.max(5, (claim?.lines.length ?? 0) + 2));
  return (
    <>
      {claim && <input type="hidden" name="id" value={claim.id} />}
      <div className="card grid gap-3 sm:grid-cols-2">
        <div><label className="label">Title</label><input name="title" className="input" required maxLength={200} defaultValue={claim?.title} placeholder="e.g. Jeddah site visit, November" /></div>
        {staff && !claim && (
          <div><label className="label">Who it&apos;s for</label>
            <select name="employeeId" className="input"><option value="">Me</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          </div>
        )}
      </div>
      <div className="card mt-4 overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Date</th><th>What</th><th>What for</th><th>Paid ({cur}, with VAT)</th>{vatRates.length > 1 && <th>VAT</th>}<th>Receipt no.</th></tr></thead>
          <tbody>
            {Array.from({ length: rows }, (_, i) => {
              const l = claim?.lines[i];
              return (
                <tr key={i}>
                  <td><input name={`l${i}_date`} type="date" className="input w-36" defaultValue={l ? londonDate(l.date) : ""} /></td>
                  <td><input name={`l${i}_description`} className="input min-w-48" maxLength={300} defaultValue={l?.description} /></td>
                  <td>
                    <select name={`l${i}_account`} className="input w-56" defaultValue={l?.accountId ?? defaultAccount}>
                      {accounts.map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}
                    </select>
                  </td>
                  <td><input name={`l${i}_amount`} className="input w-28" inputMode="decimal" defaultValue={l ? minorToInput(l.netMinor + l.taxMinor, cur) : ""} /></td>
                  {vatRates.length > 1 && (
                    <td>
                      <select name={`l${i}_vat`} className="input w-24" defaultValue={l ? String(Number(l.taxPct)) : String(vatRates.at(-1))}>
                        {vatRates.map((r) => <option key={r} value={r}>{r}%</option>)}
                      </select>
                    </td>
                  )}
                  <td><input name={`l${i}_receipt`} className="input w-32" maxLength={120} defaultValue={l?.receiptRef ?? ""} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mb-4 mt-2 text-xs text-slate-500">Keep the receipts: VAT can only be reclaimed with one. Blank rows are left out.</p>
    </>
  );
}
