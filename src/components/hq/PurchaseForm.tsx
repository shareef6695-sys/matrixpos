"use client";
import { useActionState, useMemo, useState } from "react";
import type { FormState } from "@/lib/server/actions/auth";
import { formatMoney, lineTotals, minorToInput, parseMoney } from "@/lib/hq/money";
import { Picker } from "./Picker";
import { VatSelect } from "./VatSelect";
import { linesCarryVat } from "@/lib/hq/saudi-vat";

export interface PurchaseItem { id: string; name: string; sku: string | null; trackStock: boolean; costMinor: number | null; currency: string; description: string | null; purchaseAccountId?: string | null }
export interface PurchaseAccount { id: string; code: string; name: string; type: string }
export interface PurchaseDefaults {
  id?: string; requestId?: string; title?: string; reason?: string; supplierId?: string; date?: string; neededBy?: string; expectedDate?: string;
  deliverTo?: string; currency?: string; perGbp?: string; notes?: string; terms?: string; vatTreatment?: string;
  lines?: { itemId: string | null; accountId: string | null; description: string; quantity: string; unit: string; taxPct: string }[];
}
interface Row { key: number; itemId: string; accountId: string; description: string; quantity: string; unit: string; taxPct: string }
let nextKey = 1;

/** The purchase request and purchase order editor. Totals here are a preview: the server works them out again. */
export function PurchaseForm({ kind, action, suppliers, items, accounts, defaultAccountId, currencies, rates, base, chargeVat, defaultTax, vatRates, vatTreatments, limitText, defaults }: {
  kind: "request" | "order"; action: (s: FormState, f: FormData) => Promise<FormState>;
  suppliers: { id: string; name: string; currency: string; expenseAccountId?: string | null }[]; items: PurchaseItem[]; accounts: PurchaseAccount[]; defaultAccountId?: string;
  currencies: string[]; rates: Record<string, number>; base: string; chargeVat: boolean; defaultTax: string; vatRates: number[];
  vatTreatments?: { value: string; label: string }[]; limitText: string; defaults: PurchaseDefaults;
}) {
  const [state, run, pending] = useActionState(action, undefined);
  const [supplierList, setSupplierList] = useState(suppliers);
  const [itemList, setItemList] = useState(items);
  // Account mapping: a new line starts on the supplier's usual cost account, else the company's purchases account.
  const costFor = (supplierId?: string) => supplierList.find((s) => s.id === supplierId)?.expenseAccountId || defaultAccountId || accounts.find((a) => a.code === "7000")?.id || "";
  const [generalId, setGeneralId] = useState(() => costFor(defaults.supplierId));
  const blank = (): Row => ({ key: nextKey++, itemId: "", accountId: generalId, description: "", quantity: "1", unit: "", taxPct: chargeVat ? defaultTax : "0" });
  const [currency, setCurrency] = useState(defaults.currency ?? base);
  const [vat, setVat] = useState(defaults.vatTreatment ?? "STANDARD");
  const [rows, setRows] = useState<Row[]>(() => defaults.lines?.length
    ? defaults.lines.map((l) => ({ key: nextKey++, itemId: l.itemId ?? "", accountId: l.accountId ?? generalId, description: l.description, quantity: l.quantity, unit: l.unit, taxPct: l.taxPct }))
    : [blank()]);
  const update = (key: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const pick = (key: number, id: string, made?: PurchaseItem) => {
    const it = made ?? itemList.find((i) => i.id === id);
    if (!it) return update(key, { itemId: "" });
    update(key, { itemId: it.id, description: it.name, unit: it.costMinor != null && it.currency === currency ? minorToInput(it.costMinor, currency) : "", ...(it.purchaseAccountId ? { accountId: it.purchaseAccountId } : {}) });
  };
  const taxable = chargeVat && linesCarryVat(vat);
  const totals = useMemo(() => rows.filter((r) => r.description.trim()).reduce((t, r) => {
    const x = lineTotals({ description: "x", quantity: Number(r.quantity) || 0, unitMinor: parseMoney(r.unit, currency) ?? 0, discountPct: 0, taxPct: taxable ? Number(r.taxPct) || 0 : 0 });
    return { net: t.net + x.amountMinor, tax: t.tax + x.taxMinor };
  }, { net: 0, tax: 0 }), [rows, currency, taxable]);
  const json = JSON.stringify(rows.map(({ itemId, accountId, description, quantity, unit, taxPct }) => ({ itemId: itemId || null, accountId: itemId && itemList.find((i) => i.id === itemId)?.trackStock ? null : accountId || null, description, quantity, unit, taxPct: taxable ? taxPct : "0" })));
  const needsRate = currency !== base;
  return (
    <form action={run} className="space-y-6">
      {defaults.id && <input type="hidden" name="id" value={defaults.id} />}
      {defaults.requestId && <input type="hidden" name="requestId" value={defaults.requestId} />}
      <input type="hidden" name="lines" value={json} />
      <div className="card grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {kind === "request" && <div className="sm:col-span-2"><label className="label">What's needed</label><input name="title" className="input" defaultValue={defaults.title} maxLength={200} required placeholder="e.g. CCTV kit for the Al Malqa site" /></div>}
        <div className={kind === "request" ? "" : "sm:col-span-2"}>
          <label className="label">{kind === "order" ? "Supplier" : "Supplier (if you know)"}</label>
          <Picker name="supplierId" create="supplier" base={base} ariaLabel="Supplier" defaultValue={defaults.supplierId ?? ""} required={kind === "order"}
            placeholder={kind === "order" ? "Choose a supplier…" : "Not decided"} emptyLabel={kind === "order" ? undefined : "Not decided"}
            options={supplierList.map((s) => ({ id: s.id, label: s.name }))}
            onChange={(id) => {
              const s = supplierList.find((x) => x.id === id);
              if (s && !defaults.id) setCurrency(s.currency);
              // Lines still on the old default move to this supplier's usual cost account.
              const next = costFor(id);
              setRows((rs) => rs.map((r) => (!r.itemId && r.accountId === generalId ? { ...r, accountId: next } : r)));
              setGeneralId(next);
            }}
            onCreated={(s) => { setSupplierList((l) => [...l, s]); if (!defaults.id) setCurrency(s.currency); }} />
        </div>
        {kind === "request"
          ? <div><label className="label">Needed by (optional)</label><input type="date" name="neededBy" className="input" defaultValue={defaults.neededBy} /></div>
          : <>
            <div><label className="label">Order date</label><input type="date" name="orderDate" className="input" defaultValue={defaults.date} required /></div>
            <div><label className="label">Expected (optional)</label><input type="date" name="expectedDate" className="input" defaultValue={defaults.expectedDate} /></div>
          </>}
        <div>
          <label className="label">Currency</label>
          <select name="currency" className="input" value={currency} onChange={(e) => setCurrency(e.target.value)}>{currencies.map((c) => <option key={c}>{c}</option>)}</select>
        </div>
        <div>
          <label className="label">{needsRate ? `${base === "GBP" ? "£1" : `1 ${base}`} = ? ${currency}` : "Exchange rate"}</label>
          {needsRate ? <input name="perGbp" className="input" inputMode="decimal" defaultValue={defaults.perGbp} placeholder={rates[currency] ? `${rates[currency]} (latest saved)` : "Type a rate"} /> : <input className="input bg-slate-50" value="Base currency" readOnly />}
        </div>
        {kind === "order" && vatTreatments && chargeVat && (
          <div className="sm:col-span-2"><label className="label">VAT on this purchase</label><select name="vatTreatment" className="input" value={vat} onChange={(e) => setVat(e.target.value)}>{vatTreatments.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select></div>
        )}
        {kind === "order" && <div className="sm:col-span-2"><label className="label">Deliver to</label><input name="deliverTo" className="input" defaultValue={defaults.deliverTo} maxLength={500} placeholder="Warehouse or site address" /></div>}
        {kind === "request" && <div className="sm:col-span-2 lg:col-span-4"><label className="label">Why (for whoever approves it)</label><textarea name="reason" className="input min-h-16" defaultValue={defaults.reason} maxLength={2000} /></div>}
      </div>

      <div className="card overflow-x-auto p-0">
        <table className="table min-w-[860px]">
          <thead><tr><th className="w-[42%]">Item and description</th><th className="w-20 text-end">Qty</th><th className="w-32 text-end">Price ({currency})</th>{taxable && <th className="w-24 text-end">VAT %</th>}<th className="w-28 text-end">Amount</th><th /></tr></thead>
          <tbody>
            {rows.map((r) => {
              const it = itemList.find((i) => i.id === r.itemId);
              const amount = lineTotals({ description: "x", quantity: Number(r.quantity) || 0, unitMinor: parseMoney(r.unit, currency) ?? 0, discountPct: 0, taxPct: 0 }).amountMinor;
              return (
                <tr key={r.key} className="align-top">
                  <td>
                    <Picker className="mb-1" small create="item" base={base} ariaLabel="Item" emptyLabel="Not a saved item"
                      options={itemList.map((i) => ({ id: i.id, label: i.name, hint: [i.sku, i.trackStock ? "stock" : ""].filter(Boolean).join(" · ") || undefined }))}
                      value={r.itemId} onChange={(id) => pick(r.key, id)}
                      onCreated={(i) => { setItemList((l) => [...l, i]); pick(r.key, i.id, i); }} />
                    <textarea className="input min-h-12" value={r.description} onChange={(e) => update(r.key, { description: e.target.value })} placeholder="Description" aria-label="Description" />
                    {it?.trackStock
                      ? <div className="mt-1 text-xs text-slate-500">Goes into stock when it's received</div>
                      : <select className="input mt-1 text-xs" value={r.accountId} onChange={(e) => update(r.key, { accountId: e.target.value })} aria-label="Cost account">
                        <option value="">What the cost is for…</option>
                        {accounts.map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}
                      </select>}
                  </td>
                  <td><input className="input text-end" inputMode="decimal" value={r.quantity} onChange={(e) => update(r.key, { quantity: e.target.value })} aria-label="Quantity" /></td>
                  <td><input className="input text-end" inputMode="decimal" value={r.unit} onChange={(e) => update(r.key, { unit: e.target.value })} placeholder="0.00" aria-label="Price" /></td>
                  {taxable && <td><VatSelect value={r.taxPct} rates={vatRates} onChange={(v) => update(r.key, { taxPct: v })} /></td>}
                  <td className="pt-4 text-end tabular-nums">{formatMoney(amount, currency)}</td>
                  <td className="pt-3"><button type="button" className="text-xs text-red-600" onClick={() => setRows((rs) => (rs.length > 1 ? rs.filter((x) => x.key !== r.key) : [blank()]))}>Remove</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="flex flex-wrap items-start justify-between gap-4 border-t border-slate-100 p-4">
          <button type="button" className="btn-secondary" onClick={() => setRows((rs) => [...rs, blank()])}>Add line</button>
          <table className="text-sm tabular-nums"><tbody>
            {totals.tax > 0 && <tr><td className="pe-6 text-end text-slate-500">VAT</td><td className="text-end">{formatMoney(totals.tax, currency)}</td></tr>}
            <tr className="text-base font-bold"><td className="pe-6 text-end">Total</td><td className="text-end">{formatMoney(totals.net + totals.tax, currency)}</td></tr>
          </tbody></table>
        </div>
      </div>
      {kind === "order" && (
        <div className="card grid gap-3 sm:grid-cols-2">
          <div><label className="label">Notes to the supplier</label><textarea name="notes" className="input min-h-20" defaultValue={defaults.notes} maxLength={2000} /></div>
          <div><label className="label">Terms</label><textarea name="terms" className="input min-h-20" defaultValue={defaults.terms} maxLength={2000} placeholder="Delivery, warranty, payment terms" /></div>
        </div>
      )}
      <p className="text-xs text-slate-500">{limitText}</p>
      {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
      <button className="btn-primary" disabled={pending}>{pending ? "Saving…" : defaults.id ? "Save changes" : kind === "request" ? "Save request" : "Save purchase order"}</button>
    </form>
  );
}
