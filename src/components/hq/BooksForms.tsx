"use client";
import { useActionState, useState } from "react";
import type { FormState } from "@/lib/server/actions/auth";
import { formatMoney, parseMoney } from "@/lib/hq/money";
import { Picker } from "./Picker";
import { VatSelect } from "./VatSelect";
import { linesCarryVat } from "@/lib/hq/saudi-vat";

export interface AccountOption { id: string; code: string; name: string; type: string; isBank: boolean; currency: string }

function AccountSelect({ accounts, value, onChange, name, required, base = "GBP" }: { accounts: AccountOption[]; value?: string; onChange?: (v: string) => void; name?: string; required?: boolean; base?: string }) {
  const groups = [["EXPENSE", "Costs"], ["ASSET", "Things you own"], ["LIABILITY", "Things you owe"], ["EQUITY", "Capital"], ["INCOME", "Income"]] as const;
  return (
    <select className="input" name={name} value={value} onChange={onChange ? (e) => onChange(e.target.value) : undefined} required={required} aria-label="Account">
      <option value="">Choose…</option>
      {groups.map(([t, label]) => {
        const list = accounts.filter((a) => a.type === t);
        return list.length ? <optgroup key={t} label={label}>{list.map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}{a.isBank && a.currency !== base ? ` (${a.currency})` : ""}</option>)}</optgroup> : null;
      })}
    </select>
  );
}
export { AccountSelect };

let k = 1;

// ---------------- Bill or expense ----------------

interface BillRow { key: number; description: string; accountId: string; amount: string; taxPct: string }
export interface BillDefaults {
  id?: string; isExpense: boolean; supplierId?: string; payee?: string; reference?: string; date: string; dueDate?: string;
  currency?: string; perGbp?: string; notes?: string; bankAccountId?: string; projectId?: string; vatTreatment?: string;
  lines?: { description: string; accountId: string; amount: string; taxPct: string }[];
}

export function BillForm({ action, defaults, suppliers, accounts, banks, currencies, chargeVat, defaultTax, vatRates, projects = [], base = "GBP", vatTreatments, defaultAccountId = "" }: {
  base?: string;
  /** The rate new lines start with (15 for Horizon HQ, 20 for Matrix HQ), and the rates to choose from. */
  defaultTax: string; vatRates: number[];
  /** Horizon HQ: which box of the Saudi VAT return the bill goes in. */
  vatTreatments?: { value: string; label: string }[];
  projects?: { id: string; name: string }[];
  action: (s: FormState, f: FormData) => Promise<FormState>;
  defaults: BillDefaults;
  suppliers: { id: string; name: string; currency: string; expenseAccountId?: string | null }[];
  accounts: AccountOption[]; banks: AccountOption[]; currencies: string[]; chargeVat: boolean;
  /** Account mapping: where a line starts when the supplier has no usual cost account. */
  defaultAccountId?: string;
}) {
  const [state, run, pending] = useActionState(action, undefined);
  const [currency, setCurrency] = useState(defaults.currency ?? base);
  const [supplierList, setSupplierList] = useState(suppliers);
  const [treatment, setTreatment] = useState(defaults.vatTreatment ?? "STANDARD");
  // Zero-rated, exempt, reverse charge and out of scope bills have no VAT on their lines.
  const taxable = chargeVat && (!vatTreatments || linesCarryVat(treatment));
  const newTax = chargeVat ? defaultTax : "0";
  // A new line starts on the supplier's usual cost account, else the company's purchases account (Account mapping).
  const costFor = (id?: string) => supplierList.find((s) => s.id === id)?.expenseAccountId || defaultAccountId;
  const [rows, setRows] = useState<BillRow[]>(() => (defaults.lines?.length ? defaults.lines : [{ description: "", accountId: costFor(defaults.supplierId), amount: "", taxPct: newTax }]).map((l) => ({ ...l, key: k++ })));
  const set = (key: number, p: Partial<BillRow>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...p } : r)));
  const net = rows.reduce((n, r) => n + (parseMoney(r.amount, currency) ?? 0), 0);
  const tax = taxable ? rows.reduce((n, r) => n + Math.round(((parseMoney(r.amount, currency) ?? 0) * (Number(r.taxPct) || 0)) / 100), 0) : 0;
  const e = defaults.isExpense;
  return (
    <form action={run} className="space-y-6">
      {defaults.id && <input type="hidden" name="id" value={defaults.id} />}
      <input type="hidden" name="isExpense" value={String(e)} />
      <input type="hidden" name="lines" value={JSON.stringify(rows.map(({ description, accountId, amount, taxPct }) => ({ description, accountId, amount, taxPct: taxable ? taxPct : "0" })))} />
      <div className="card grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="sm:col-span-2">
          <label className="label">Supplier</label>
          <Picker name="supplierId" create="supplier" base={base} ariaLabel="Supplier" defaultValue={defaults.supplierId ?? ""}
            placeholder={e ? "None (type who below)" : "Choose or type below…"} emptyLabel={e ? "None (type who below)" : "None"}
            options={supplierList.map((s) => ({ id: s.id, label: s.name }))}
            onChange={(id) => {
              const s = supplierList.find((x) => x.id === id);
              if (s && !defaults.id) setCurrency(s.currency);
              const next = s?.expenseAccountId;
              if (next) setRows((rs) => rs.map((r) => (!r.accountId || r.accountId === defaultAccountId ? { ...r, accountId: next } : r)));
            }}
            onCreated={(s) => { setSupplierList((l) => [...l, s]); if (!defaults.id) setCurrency(s.currency); }} />
        </div>
        <div className="sm:col-span-2"><label className="label">Paid to (as on the {e ? "receipt" : "bill"})</label><input name="payee" className="input" defaultValue={defaults.payee} placeholder="e.g. GitHub, Amazon Web Services" /></div>
        <div><label className="label">{e ? "Date paid" : "Bill date"}</label><input type="date" name="date" className="input" defaultValue={defaults.date} required /></div>
        {!e && <div><label className="label">Due date</label><input type="date" name="dueDate" className="input" defaultValue={defaults.dueDate} /></div>}
        <div><label className="label">Their reference</label><input name="reference" className="input" defaultValue={defaults.reference} placeholder="Invoice or receipt number" /></div>
        <div><label className="label">Currency</label><select name="currency" className="input" value={currency} onChange={(ev) => setCurrency(ev.target.value)}>{currencies.map((c) => <option key={c}>{c}</option>)}</select></div>
        {currency !== base && <div><label className="label">{base === "GBP" ? "£1" : `1 ${base}`} = ? {currency}</label><input name="perGbp" className="input" inputMode="decimal" defaultValue={defaults.perGbp} placeholder="Blank = saved rate" /></div>}
        {vatTreatments && chargeVat && (
          <div className="sm:col-span-2">
            <label className="label">VAT</label>
            <select name="vatTreatment" className="input" value={treatment} onChange={(ev) => setTreatment(ev.target.value)}>{vatTreatments.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select>
          </div>
        )}
        {projects.length > 0 && (
          <div className="sm:col-span-2">
            <label className="label">For a project (optional)</label>
            <select name="projectId" className="input" defaultValue={defaults.projectId ?? ""}><option value="">None</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          </div>
        )}
        {e && (
          <div className="sm:col-span-2">
            <label className="label">Paid from</label>
            <select name="bankAccountId" className="input" defaultValue={defaults.bankAccountId ?? banks[0]?.id}>{banks.map((b) => <option key={b.id} value={b.id}>{b.code} {b.name} ({b.currency})</option>)}</select>
          </div>
        )}
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="table min-w-[640px]">
          <thead><tr><th>Description</th><th className="w-72">What it was for</th><th className="w-32 text-end">Amount{taxable ? " (before VAT)" : ""}</th>{taxable && <th className="w-24 text-end">VAT %</th>}<th /></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <td><input className="input" value={r.description} onChange={(ev) => set(r.key, { description: ev.target.value })} placeholder="e.g. Team plan, November" aria-label="Description" /></td>
                <td><AccountSelect base={base} accounts={accounts} value={r.accountId} onChange={(v) => set(r.key, { accountId: v })} /></td>
                <td><input className="input text-end" inputMode="decimal" value={r.amount} onChange={(ev) => set(r.key, { amount: ev.target.value })} placeholder="0.00" aria-label="Amount" /></td>
                {taxable && <td><VatSelect value={r.taxPct} rates={vatRates} onChange={(v) => set(r.key, { taxPct: v })} /></td>}
                <td><button type="button" className="text-xs text-red-600" onClick={() => setRows((rs) => (rs.length > 1 ? rs.filter((x) => x.key !== r.key) : rs))}>Remove</button></td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 p-4">
          <button type="button" className="btn-secondary" onClick={() => setRows((rs) => [...rs, { key: k++, description: "", accountId: rs.at(-1)?.accountId ?? "", amount: "", taxPct: newTax }])}>Add line</button>
          <div className="text-end text-sm tabular-nums">
            {tax > 0 && <div className="text-slate-500">VAT {formatMoney(tax, currency)}</div>}
            <div className="text-base font-bold">Total {formatMoney(net + tax, currency)}</div>
          </div>
        </div>
      </div>
      <div className="card"><label className="label">Notes (only you see these)</label><textarea name="notes" className="input min-h-16" defaultValue={defaults.notes} /></div>
      {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
      <button className="btn-primary" disabled={pending}>{pending ? "Saving…" : defaults.id ? "Save changes" : e ? "Save expense" : "Save bill"}</button>
    </form>
  );
}

// ---------------- Manual journal ----------------

interface JRow { key: number; accountId: string; debit: string; credit: string; description: string }

export function JournalForm({ action, accounts, today, base = "GBP", owner = false }: { action: (s: FormState, f: FormData) => Promise<FormState>; accounts: AccountOption[]; today: string; base?: string; owner?: boolean }) {
  const [state, run, pending] = useActionState(action, undefined);
  const blank = (): JRow => ({ key: k++, accountId: "", debit: "", credit: "", description: "" });
  const [rows, setRows] = useState<JRow[]>(() => [blank(), blank()]);
  const set = (key: number, p: Partial<JRow>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...p } : r)));
  const d = rows.reduce((n, r) => n + (parseMoney(r.debit, base) ?? 0), 0);
  const c = rows.reduce((n, r) => n + (parseMoney(r.credit, base) ?? 0), 0);
  // Cleared after a successful post, ready for the next one.
  const [done, setDone] = useState<string | undefined>();
  if (state?.ok && state.ok !== done) { setDone(state.ok); setRows([blank(), blank()]); }
  return (
    <form action={run} className="space-y-4">
      <input type="hidden" name="lines" value={JSON.stringify(rows.map(({ accountId, debit, credit, description }) => ({ accountId, debit, credit, description })))} />
      <div className="grid gap-3 sm:grid-cols-3">
        <div><label className="label">Date</label><input type="date" name="date" className="input" defaultValue={today} required /></div>
        <div><label className="label">Reference</label><input name="reference" className="input" placeholder="Optional" /></div>
        <div><label className="label">What it's for</label><input name="memo" className="input" placeholder="e.g. Opening balances" /></div>
      </div>
      <div className="overflow-x-auto">
        <table className="table min-w-[640px]">
          <thead><tr><th className="w-72">Account</th><th>Description</th><th className="w-32 text-end">Debit {base === "GBP" ? "£" : base}</th><th className="w-32 text-end">Credit {base === "GBP" ? "£" : base}</th><th /></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <td><AccountSelect base={base} accounts={accounts.filter((a) => !a.isBank || a.currency === base)} value={r.accountId} onChange={(v) => set(r.key, { accountId: v })} /></td>
                <td><input className="input" value={r.description} onChange={(e) => set(r.key, { description: e.target.value })} aria-label="Description" /></td>
                <td><input className="input text-end" inputMode="decimal" value={r.debit} onChange={(e) => set(r.key, { debit: e.target.value, credit: e.target.value ? "" : r.credit })} aria-label="Debit" /></td>
                <td><input className="input text-end" inputMode="decimal" value={r.credit} onChange={(e) => set(r.key, { credit: e.target.value, debit: e.target.value ? "" : r.debit })} aria-label="Credit" /></td>
                <td><button type="button" className="text-xs text-red-600" onClick={() => setRows((rs) => (rs.length > 2 ? rs.filter((x) => x.key !== r.key) : rs))}>Remove</button></td>
              </tr>
            ))}
            <tr className="font-semibold">
              <td><button type="button" className="btn-secondary" onClick={() => setRows((rs) => [...rs, blank()])}>Add line</button></td>
              <td className="text-end">{d === c ? (d ? "Balanced" : "") : <span className="text-red-700">Out by {formatMoney(Math.abs(d - c), base)}</span>}</td>
              <td className="text-end tabular-nums">{formatMoney(d, base)}</td><td className="text-end tabular-nums">{formatMoney(c, base)}</td><td />
            </tr>
          </tbody>
        </table>
      </div>
      {owner && (
        <div><label className="label">Owner override</label><input name="overrideReason" className="input" maxLength={300} placeholder="Only for clients', suppliers', stock or VAT accounts: why, e.g. Opening balances at 1 Jan 2027" /></div>
      )}
      {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
      {state?.ok && <p className="text-sm text-emerald-700">{state.ok}</p>}
      <button className="btn-primary" disabled={pending || d !== c || !d}>{pending ? "Posting…" : "Post journal"}</button>
    </form>
  );
}
