"use client";
import { useActionState, useState } from "react";
import { formatNumber, type NumberSeries } from "@/lib/hq/numbering";
import type { FormState } from "@/lib/server/actions/auth";

/** One document type's number range, with a live preview of the next number. */
export function NumberRangeForm({ kind, label, series, next, issued, ym, gapFree, edit, action }: {
  kind: string; label: string; series: NumberSeries; next: number; issued: number; ym: { y: string; m: string }; gapFree: boolean; edit: boolean;
  action: (s: FormState, f: FormData) => Promise<FormState>;
}) {
  const [state, run, pending] = useActionState(action, undefined);
  const [s, set] = useState(series);
  const [n, setN] = useState(String(next));
  const preview = formatNumber({ ...s, prefix: s.prefix.toUpperCase(), digits: Math.min(10, Math.max(1, Number(s.digits) || 1)) }, Math.max(1, Number(n) || 1), ym);
  const locked = gapFree && issued > 0;
  return (
    <form action={run} className="card space-y-3">
      <input type="hidden" name="kind" value={kind} />
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-semibold">{label}{gapFree && <span className="badge ms-2 bg-amber-100 text-amber-800">No gaps</span>}</h2>
        <div className="text-sm">Next: <code className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold">{preview}</code></div>
      </div>
      <fieldset disabled={!edit} className="grid grid-cols-2 items-end gap-3 sm:grid-cols-8">
        <div><label className="label" htmlFor={`${kind}-prefix`}>Prefix</label>
          <input id={`${kind}-prefix`} name="prefix" className="input uppercase" maxLength={10} value={s.prefix} onChange={(e) => set({ ...s, prefix: e.target.value })} /></div>
        <div><label className="label" htmlFor={`${kind}-sep`}>Separator</label>
          <select id={`${kind}-sep`} name="separator" className="input" value={s.separator} onChange={(e) => set({ ...s, separator: e.target.value })}>
            <option value="-">-</option><option value="/">/</option><option value="">None</option>
          </select></div>
        <div><label className="label" htmlFor={`${kind}-year`}>Year</label>
          <select id={`${kind}-year`} name="yearFormat" className="input" value={s.yearFormat} onChange={(e) => set({ ...s, yearFormat: e.target.value as NumberSeries["yearFormat"] })}>
            <option value="YYYY">{ym.y}</option><option value="YY">{ym.y.slice(2)}</option><option value="NONE">No year</option>
          </select></div>
        <div className="pb-2"><label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="withMonth" checked={s.withMonth} onChange={(e) => set({ ...s, withMonth: e.target.checked })} /> Month</label></div>
        <div><label className="label" htmlFor={`${kind}-digits`}>Digits</label>
          <input id={`${kind}-digits`} name="digits" type="number" min={1} max={10} className="input" value={s.digits} onChange={(e) => set({ ...s, digits: Number(e.target.value) })} /></div>
        <div><label className="label" htmlFor={`${kind}-reset`}>Restart at 1</label>
          <select id={`${kind}-reset`} name="reset" className="input" value={s.reset} onChange={(e) => set({ ...s, reset: e.target.value as NumberSeries["reset"] })}>
            <option value="YEARLY">Every year</option><option value="MONTHLY">Every month</option><option value="NEVER">Never</option>
          </select></div>
        <div><label className="label" htmlFor={`${kind}-next`}>Next number</label>
          <input id={`${kind}-next`} name="next" type="number" min={issued ? next : 1} className="input" value={n} onChange={(e) => setN(e.target.value)} readOnly={locked} /></div>
        {edit && <button className="btn-primary" disabled={pending}>{pending ? "Saving…" : "Save"}</button>}
      </fieldset>
      {locked && <p className="text-xs text-slate-500">Numbers have been issued this period, so the next number can&apos;t be changed: tax documents must run in order with no gaps.</p>}
      {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
      {state?.ok && <p className="text-sm text-emerald-700">{state.ok}</p>}
    </form>
  );
}
