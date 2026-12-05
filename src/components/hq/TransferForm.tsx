"use client";
import { useActionState, useState } from "react";
import type { FormState } from "@/lib/server/actions/auth";
import { Picker } from "./Picker";
import type { PlaceOption } from "./PlaceSelect";

interface Item { id: string; name: string; sku: string | null; serialized: boolean }
export interface TransferRow { itemId: string; quantity: string; serials: string }
interface Row extends TransferRow { key: number }
let nextKey = 1;
const blank = (): Row => ({ key: nextKey++, itemId: "", quantity: "1", serials: "" });

/** Moves stock from one place to another: items, quantities and serial numbers, with what's there to send. */
export function TransferForm({ action, items, places, stock, serials, from, to, lines, date }: {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  items: Item[]; places: PlaceOption[];
  stock: Record<string, Record<string, number>>; // place → item → quantity there
  serials: Record<string, Record<string, string[]>>; // place → item → serial numbers there
  from: string; to: string; lines: TransferRow[]; date: string;
}) {
  const [state, run, pending] = useActionState(action, undefined);
  const [fromId, setFrom] = useState(from);
  const [toId, setTo] = useState(to);
  const [rows, setRows] = useState<Row[]>(() => (lines.length ? lines.map((l) => ({ ...l, key: nextKey++ })) : [blank()]));
  const update = (key: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const there = stock[fromId] ?? {};
  const json = JSON.stringify(rows.map(({ itemId, quantity, serials: s }) => ({ itemId, quantity, serials: s })));
  const count = (s: string) => s.split(/[\n,;]+/).filter((x) => x.trim()).length;
  return (
    <form action={run} className="space-y-4">
      <input type="hidden" name="lines" value={json} />
      <div className="card grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div><label className="label" htmlFor="fromId">From</label><select id="fromId" name="fromId" className="input" value={fromId} onChange={(e) => setFrom(e.target.value)}>{places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
        <div><label className="label" htmlFor="toId">To</label><select id="toId" name="toId" className="input" value={toId} onChange={(e) => setTo(e.target.value)}>{places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
        <div><label className="label">Date</label><input type="date" name="date" className="input" defaultValue={date} required /></div>
        <div><label className="label">Notes (optional)</label><input name="notes" className="input" maxLength={2000} placeholder="Driver, vehicle, reason…" /></div>
      </div>
      {fromId === toId && <p className="text-sm text-amber-700">Choose two different places.</p>}
      <div className="card overflow-x-auto p-0">
        <table className="table min-w-[640px]">
          <thead><tr><th className="w-[50%]">Item</th><th className="w-28 text-end">There now</th><th className="w-32 text-end">Sending</th><th /></tr></thead>
          <tbody>
            {rows.map((r) => {
              const it = items.find((i) => i.id === r.itemId);
              const have = r.itemId ? there[r.itemId] ?? 0 : null;
              const avail = it?.serialized ? serials[fromId]?.[it.id] ?? [] : [];
              return (
                <tr key={r.key} className="align-top">
                  <td>
                    <Picker ariaLabel="Item" placeholder="Choose a stock item…" options={items.map((i) => ({ id: i.id, label: i.name, hint: i.sku ?? undefined }))}
                      value={r.itemId} onChange={(id) => update(r.key, { itemId: id, serials: "", quantity: items.find((i) => i.id === id)?.serialized ? "" : r.quantity })} />
                    {it?.serialized && <>
                      <textarea className="input mt-1 min-h-20 font-mono text-xs" value={r.serials} onChange={(e) => update(r.key, { serials: e.target.value, quantity: String(count(e.target.value) || "") })} placeholder="Serial numbers going, one per line (scan them)" aria-label="Serial numbers" />
                      {avail.length > 0 && <div className="mt-1 text-xs text-slate-500">There: <span className="font-mono">{avail.slice(0, 40).join(", ")}{avail.length > 40 ? ` and ${avail.length - 40} more` : ""}</span></div>}
                    </>}
                  </td>
                  <td className={`pt-4 text-end tabular-nums ${have !== null && have < (Number(r.quantity) || 0) ? "font-semibold text-red-700" : ""}`}>{have ?? ""}</td>
                  <td><input className="input text-end" inputMode="decimal" value={r.quantity} readOnly={it?.serialized} onChange={(e) => update(r.key, { quantity: e.target.value })} aria-label="Quantity" /></td>
                  <td className="pt-3"><button type="button" className="text-xs text-red-600" onClick={() => setRows((rs) => (rs.length > 1 ? rs.filter((x) => x.key !== r.key) : [blank()]))}>Remove</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="border-t border-slate-100 p-4"><button type="button" className="btn-secondary" onClick={() => setRows((rs) => [...rs, blank()])}>Add line</button></div>
      </div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="sendNow" defaultChecked /> Send now: the goods leave {places.find((p) => p.id === fromId)?.name ?? "the place"} and show as on their way until they&apos;re received</label>
      {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
      <button className="btn-primary" disabled={pending || fromId === toId}>{pending ? "Saving…" : "Save transfer"}</button>
    </form>
  );
}
