"use client";
import { useActionState, useState } from "react";
import type { FormState } from "@/lib/server/actions/auth";
import { PlaceSelect, type PlaceOption } from "./PlaceSelect";

export interface PoReceiveRow { poLineId: string; name: string; left: number; stock: boolean; serialized: boolean }

/** What came in against a purchase order: quantities, and serial numbers for serialised stock. */
export function PoReceiveForm({ action, poId, rows, date, places }: { action: (s: FormState, f: FormData) => Promise<FormState>; poId: string; rows: PoReceiveRow[]; date: string; places: PlaceOption[] }) {
  const [state, run, pending] = useActionState(action, undefined);
  const [qty, setQty] = useState<Record<string, string>>(() => Object.fromEntries(rows.map((r) => [r.poLineId, r.serialized ? "" : String(r.left)])));
  const [serials, setSerials] = useState<Record<string, string>>({});
  const json = JSON.stringify(rows.map((r) => ({ poLineId: r.poLineId, quantity: qty[r.poLineId] || "0", serials: serials[r.poLineId] ?? "" })));
  return (
    <form action={run} className="space-y-4">
      <input type="hidden" name="poId" value={poId} /><input type="hidden" name="lines" value={json} />
      <div className="card grid gap-3 sm:grid-cols-3">
        <PlaceSelect places={places} label="Received into" />
        <div><label className="label">Date received</label><input type="date" name="date" className="input" defaultValue={date} required /></div>
        <div><label className="label">Their delivery note number</label><input name="reference" className="input" maxLength={80} /></div>
        <div><label className="label">Notes (optional)</label><input name="notes" className="input" maxLength={2000} /></div>
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Line</th><th className="text-end">Still to come</th><th className="w-40 text-end">Received now</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.poLineId} className="align-top">
                <td>
                  <div className="font-medium">{r.name}</div>
                  <div className="text-xs text-slate-500">{r.stock ? "Goes into stock" : "Not stock: counts as received on the order"}</div>
                  {r.serialized && <textarea className="input mt-1 min-h-20 font-mono text-xs" value={serials[r.poLineId] ?? ""} aria-label={`Serial numbers for ${r.name}`}
                    onChange={(e) => { setSerials({ ...serials, [r.poLineId]: e.target.value }); setQty({ ...qty, [r.poLineId]: String(e.target.value.split(/[\n,;]+/).filter((x) => x.trim()).length || "") }); }}
                    placeholder="Serial numbers, one per line (scan them in)" />}
                </td>
                <td className="text-end tabular-nums">{r.left}</td>
                <td className="text-end">{r.serialized ? <span className="tabular-nums">{qty[r.poLineId] || 0}</span>
                  : <input className="input text-end" inputMode="decimal" value={qty[r.poLineId] ?? ""} onChange={(e) => setQty({ ...qty, [r.poLineId]: e.target.value })} aria-label={`Quantity of ${r.name}`} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
      <button className="btn-primary" disabled={pending}>{pending ? "Saving…" : "Receive"}</button>
    </form>
  );
}
