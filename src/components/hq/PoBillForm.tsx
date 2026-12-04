"use client";
import { useActionState, useMemo, useState } from "react";
import type { FormState } from "@/lib/server/actions/auth";
import { formatMoney, lineTotals, parseMoney } from "@/lib/hq/money";

export interface PoBillRow { poLineId: string; name: string; ordered: number; received: number; billed: number; unit: string; poUnitMinor: number; taxPct: number }

/** The supplier's bill against the order, line by line, with the match shown as you type. */
export function PoBillForm({ action, poId, rows, currency, base, rate, date, due, tolerancePct }: {
  action: (s: FormState, f: FormData) => Promise<FormState>; poId: string; rows: PoBillRow[]; currency: string; base: string; rate: string; date: string; due: string; tolerancePct: number;
}) {
  const [state, run, pending] = useActionState(action, undefined);
  const [qty, setQty] = useState<Record<string, string>>(() => Object.fromEntries(rows.map((r) => [r.poLineId, String(Math.max(0, Math.round((r.received - r.billed) * 1000) / 1000))])));
  const [unit, setUnit] = useState<Record<string, string>>(() => Object.fromEntries(rows.map((r) => [r.poLineId, r.unit])));
  const json = JSON.stringify(rows.map((r) => ({ poLineId: r.poLineId, quantity: qty[r.poLineId] || "0", unit: unit[r.poLineId] || "0" })));
  const totals = useMemo(() => rows.reduce((t, r) => {
    const x = lineTotals({ description: "x", quantity: Number(qty[r.poLineId]) || 0, unitMinor: parseMoney(unit[r.poLineId] ?? "", currency) ?? 0, discountPct: 0, taxPct: r.taxPct });
    return { net: t.net + x.amountMinor, tax: t.tax + x.taxMinor };
  }, { net: 0, tax: 0 }), [rows, qty, unit, currency]);
  return (
    <form action={run} className="space-y-4">
      <input type="hidden" name="poId" value={poId} /><input type="hidden" name="lines" value={json} />
      <div className="card grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div><label className="label">Their invoice number</label><input name="reference" className="input" maxLength={80} required /></div>
        <div><label className="label">Bill date</label><input type="date" name="date" className="input" defaultValue={date} required /></div>
        <div><label className="label">Due</label><input type="date" name="dueDate" className="input" defaultValue={due} /></div>
        {currency !== base && <div><label className="label">{base === "GBP" ? "£1" : `1 ${base}`} = ? {currency}</label><input name="perGbp" className="input" inputMode="decimal" placeholder={rate ? `${rate} (latest saved)` : "Type a rate"} /></div>}
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="table min-w-[760px]">
          <thead><tr><th>Line</th><th className="text-end">Ordered</th><th className="text-end">Received</th><th className="text-end">Billed before</th><th className="w-28 text-end">Billed now</th><th className="w-32 text-end">Price ({currency})</th><th>Match</th></tr></thead>
          <tbody>
            {rows.map((r) => {
              const q = Number(qty[r.poLineId]) || 0, u = parseMoney(unit[r.poLineId] ?? "", currency) ?? 0;
              const tooMany = q > r.received - r.billed + 1e-9;
              const tooDear = u > Math.round(r.poUnitMinor * (1 + tolerancePct / 100));
              return (
                <tr key={r.poLineId}>
                  <td className="font-medium">{r.name}</td>
                  <td className="text-end tabular-nums">{r.ordered}</td><td className="text-end tabular-nums">{r.received}</td><td className="text-end tabular-nums">{r.billed}</td>
                  <td><input className="input text-end" inputMode="decimal" value={qty[r.poLineId] ?? ""} onChange={(e) => setQty({ ...qty, [r.poLineId]: e.target.value })} aria-label={`Quantity billed for ${r.name}`} /></td>
                  <td><input className="input text-end" inputMode="decimal" value={unit[r.poLineId] ?? ""} onChange={(e) => setUnit({ ...unit, [r.poLineId]: e.target.value })} aria-label={`Price billed for ${r.name}`} /></td>
                  <td className="text-xs">{!q ? "" : tooMany || tooDear ? <span className="font-semibold text-red-700">{tooMany ? "More than received" : "Dearer than ordered"}</span> : <span className="text-emerald-700">Matches</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="flex justify-end gap-6 border-t border-slate-100 p-4 text-sm tabular-nums">
          {totals.tax > 0 && <span>VAT {formatMoney(totals.tax, currency)}</span>}
          <span className="font-bold">Total {formatMoney(totals.net + totals.tax, currency)}</span>
        </div>
      </div>
      <div className="card"><label className="label">Notes (optional)</label><input name="notes" className="input" maxLength={2000} /></div>
      {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
      <button className="btn-primary" disabled={pending}>{pending ? "Saving…" : "Save the bill"}</button>
      <p className="text-xs text-slate-500">Make the total match the supplier&apos;s invoice. A line that doesn&apos;t match the order puts the bill on hold: it can&apos;t be paid until the owner releases it.</p>
    </form>
  );
}
