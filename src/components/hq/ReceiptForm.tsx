"use client";
import { useActionState, useMemo, useState } from "react";
import type { FormState } from "@/lib/server/actions/auth";
import { formatMoney, minorToInput, parseMoney } from "@/lib/hq/money";
import { Picker } from "./Picker";
import { PlaceSelect, type PlaceOption } from "./PlaceSelect";

interface Item { id: string; name: string; sku: string | null; serialized: boolean; costMinor: number | null; currency: string; avgCostMinor: number }
interface Row { key: number; itemId: string; quantity: string; unitCost: string; serials: string }
let nextKey = 1;
const blank = (): Row => ({ key: nextKey++, itemId: "", quantity: "1", unitCost: "", serials: "" });

/** Goods received (or opening stock): items, quantities, the cost of one unit, and serial numbers. */
export function ReceiptForm({ action, items, suppliers, currencies, base, rates, opening, date, places, place }: {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  items: Item[]; suppliers: { id: string; name: string; currency: string }[]; currencies: string[]; base: string; rates: Record<string, number>; opening: boolean; date: string; places: PlaceOption[]; place?: string;
}) {
  const [state, run, pending] = useActionState(action, undefined);
  const [currency, setCurrency] = useState(base);
  const [rows, setRows] = useState<Row[]>([blank()]);
  const [itemList, setItemList] = useState(items);
  const [supplierList, setSupplierList] = useState(suppliers);
  const update = (key: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const pick = (key: number, id: string, made?: Item) => {
    const it = made ?? itemList.find((i) => i.id === id);
    const cost = it ? (it.costMinor != null && it.currency === currency ? it.costMinor : currency === base ? it.avgCostMinor : null) : null;
    update(key, { itemId: id, unitCost: cost ? minorToInput(cost, currency) : "" });
  };
  const total = useMemo(() => rows.reduce((n, r) => n + Math.round((Number(r.quantity) || 0) * (parseMoney(r.unitCost, currency) ?? 0)), 0), [rows, currency]);
  const json = JSON.stringify(rows.map(({ itemId, quantity, unitCost, serials }) => ({ itemId, quantity, unitCost, serials })));
  return (
    <form action={run} className="space-y-4">
      <input type="hidden" name="kind" value={opening ? "OPENING" : "PURCHASE"} />
      <input type="hidden" name="lines" value={json} />
      <div className="card grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <PlaceSelect places={places} value={place} label={opening ? "Where it is" : "Received into"} />
        <div><label className="label">{opening ? "Date of the count" : "Date received"}</label><input type="date" name="date" className="input" defaultValue={date} required /></div>
        {!opening && <>
          <div>
            <label className="label">Supplier</label>
            <Picker name="supplierId" create="supplier" base={base} ariaLabel="Supplier" defaultValue="" placeholder="Not saved as a supplier" emptyLabel="Not saved as a supplier"
              options={supplierList.map((s) => ({ id: s.id, label: s.name }))}
              onChange={(id) => { const s = supplierList.find((x) => x.id === id); if (s) setCurrency(s.currency); }}
              onCreated={(s) => { setSupplierList((l) => [...l, s]); setCurrency(s.currency); }} />
          </div>
          <div><label className="label">Their delivery note number</label><input name="reference" className="input" maxLength={80} /></div>
          <div className="grid grid-cols-2 gap-2">
            <div><label className="label">Currency</label><select name="currency" className="input" value={currency} onChange={(e) => setCurrency(e.target.value)}>{currencies.map((c) => <option key={c}>{c}</option>)}</select></div>
            <div><label className="label">{currency === base ? "Rate" : `1 ${base} = ? ${currency}`}</label>{currency === base ? <input className="input bg-slate-50" value="—" readOnly /> : <input name="perGbp" className="input" inputMode="decimal" placeholder={rates[currency] ? String(rates[currency]) : "Type a rate"} />}</div>
          </div>
        </>}
        <div className="sm:col-span-2 lg:col-span-4"><label className="label">Notes (optional)</label><input name="notes" className="input" maxLength={2000} /></div>
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="table min-w-[720px]">
          <thead><tr><th className="w-[40%]">Item</th><th className="w-24 text-end">Qty</th><th className="w-36 text-end">Cost of one ({currency}, before VAT)</th><th className="w-28 text-end">Amount</th><th /></tr></thead>
          <tbody>
            {rows.map((r) => {
              const it = itemList.find((i) => i.id === r.itemId);
              return (
                <tr key={r.key} className="align-top">
                  <td>
                    <Picker create="item" stockOnly base={base} ariaLabel="Item" placeholder="Choose a stock item…"
                      options={itemList.map((i) => ({ id: i.id, label: i.name, hint: i.sku ?? undefined }))}
                      value={r.itemId} onChange={(id) => pick(r.key, id)}
                      onCreated={(i) => { const made = { ...i, avgCostMinor: 0 }; setItemList((l) => [...l, made]); pick(r.key, i.id, made); }} />
                    {it?.serialized && <textarea className="input mt-1 min-h-20 font-mono text-xs" value={r.serials} onChange={(e) => update(r.key, { serials: e.target.value, quantity: String(e.target.value.split(/[\n,;]+/).filter((s) => s.trim()).length || "") })} placeholder="Serial numbers, one per line (scan them in)" aria-label="Serial numbers" />}
                  </td>
                  <td><input className="input text-end" inputMode="decimal" value={r.quantity} readOnly={it?.serialized} onChange={(e) => update(r.key, { quantity: e.target.value })} aria-label="Quantity" /></td>
                  <td><input className="input text-end" inputMode="decimal" value={r.unitCost} onChange={(e) => update(r.key, { unitCost: e.target.value })} placeholder="0.00" aria-label="Unit cost" /></td>
                  <td className="pt-4 text-end tabular-nums">{formatMoney(Math.round((Number(r.quantity) || 0) * (parseMoney(r.unitCost, currency) ?? 0)), currency)}</td>
                  <td className="pt-3"><button type="button" className="text-xs text-red-600" onClick={() => setRows((rs) => (rs.length > 1 ? rs.filter((x) => x.key !== r.key) : [blank()]))}>Remove</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="flex items-center justify-between border-t border-slate-100 p-4">
          <button type="button" className="btn-secondary" onClick={() => setRows((rs) => [...rs, blank()])}>Add line</button>
          <div className="font-bold tabular-nums">Total {formatMoney(total, currency)}</div>
        </div>
      </div>
      {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
      <button className="btn-primary" disabled={pending}>{pending ? "Saving…" : opening ? "Add opening stock" : "Receive goods"}</button>
    </form>
  );
}
