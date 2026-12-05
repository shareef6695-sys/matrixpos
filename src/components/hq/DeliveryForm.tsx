"use client";
import { useActionState, useState } from "react";
import type { FormState } from "@/lib/server/actions/auth";
import { PlaceSelect, type PlaceOption } from "./PlaceSelect";

export interface DeliveryRow { orderLineId: string; name: string; left: number; onHand: number | null; serialized: boolean; serials: string[] }

/** Picks how much of each order line goes out, and which serial numbers. */
export function DeliveryForm({ action, orderId, rows, deliverTo, date, places, place }: {
  action: (s: FormState, f: FormData) => Promise<FormState>; orderId: string; rows: DeliveryRow[]; deliverTo: string; date: string; places: PlaceOption[]; place: string;
}) {
  const [state, run, pending] = useActionState(action, undefined);
  const [qty, setQty] = useState<Record<string, string>>(() => Object.fromEntries(rows.map((r) => [r.orderLineId, r.serialized ? "" : String(Math.min(r.left, r.onHand ?? r.left))])));
  const [picked, setPicked] = useState<Record<string, string[]>>({});
  const toggle = (id: string, s: string) => setPicked((p) => {
    const cur = p[id] ?? [];
    const next = cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s];
    setQty((q) => ({ ...q, [id]: next.length ? String(next.length) : "" }));
    return { ...p, [id]: next };
  });
  const json = JSON.stringify(rows.map((r) => ({ orderLineId: r.orderLineId, quantity: qty[r.orderLineId] || "0", serials: picked[r.orderLineId] ?? [] })));
  return (
    <form action={run} className="space-y-4">
      <input type="hidden" name="orderId" value={orderId} />
      <input type="hidden" name="lines" value={json} />
      <div className="card grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <PlaceSelect places={places} value={place} label="Goes out from" reload />
        <div><label className="label">Delivery date</label><input type="date" name="date" className="input" defaultValue={date} required /></div>
        <div><label className="label">Driver, courier or vehicle (optional)</label><input name="carrier" className="input" maxLength={120} /></div>
        <div className={places.length > 1 ? "" : "sm:col-span-2"}><label className="label">Deliver to</label><input name="deliverTo" className="input" defaultValue={deliverTo} maxLength={500} /></div>
        <div className="sm:col-span-2 lg:col-span-4"><label className="label">Notes on the delivery note (optional)</label><textarea name="notes" className="input min-h-16" maxLength={2000} /></div>
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Item</th><th className="text-end">Left to deliver</th><th className="text-end">In stock</th><th className="w-40 text-end">Sending now</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.orderLineId} className="align-top">
                <td>
                  <div className="font-medium">{r.name}</div>
                  {r.serialized && (
                    <div className="mt-2">
                      <div className="text-xs text-slate-500">Tick the serial numbers going out ({(picked[r.orderLineId] ?? []).length} of up to {r.left}):</div>
                      <div className="mt-1 flex max-h-40 flex-wrap gap-1 overflow-y-auto">
                        {r.serials.map((s) => {
                          const on = (picked[r.orderLineId] ?? []).includes(s);
                          const full = !on && (picked[r.orderLineId] ?? []).length >= r.left;
                          return (
                            <label key={s} className={`badge cursor-pointer font-mono ${on ? "bg-violet-700 text-white" : "bg-white ring-1 ring-slate-200"} ${full ? "opacity-40" : ""}`}>
                              <input type="checkbox" className="sr-only" checked={on} disabled={full} onChange={() => toggle(r.orderLineId, s)} />{s}
                            </label>
                          );
                        })}
                        {!r.serials.length && <span className="text-xs text-red-700">None in stock. Receive the goods first.</span>}
                      </div>
                    </div>
                  )}
                </td>
                <td className="text-end tabular-nums">{r.left}</td>
                <td className={`text-end tabular-nums ${r.onHand !== null && r.onHand < r.left ? "text-red-700" : ""}`}>{r.onHand ?? "—"}</td>
                <td className="text-end">
                  {r.serialized
                    ? <span className="tabular-nums">{qty[r.orderLineId] || 0}</span>
                    : <input className="input text-end" inputMode="decimal" value={qty[r.orderLineId] ?? ""} onChange={(e) => setQty({ ...qty, [r.orderLineId]: e.target.value })} aria-label={`Quantity of ${r.name}`} />}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
      <button className="btn-primary" disabled={pending}>{pending ? "Saving…" : "Create delivery note"}</button>
      <p className="text-xs text-slate-500">Stock goes down when you mark the delivery note as delivered, not before.</p>
    </form>
  );
}
