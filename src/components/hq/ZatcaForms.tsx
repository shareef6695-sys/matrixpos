"use client";
import { useActionState } from "react";
import type { FormState } from "@/lib/server/actions/auth";

type Result = NonNullable<FormState> & { checks?: { name: string; status: string; errors: string[] }[] };

/** Registers Horizon HQ with ZATCA using an OTP from the Fatoora portal. */
export function HqZatcaOnboard({ action }: { action: (s: Result | undefined, f: FormData) => Promise<Result> }) {
  const [state, run, pending] = useActionState(action, undefined);
  return (
    <form action={run} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label">Where</label>
          <select name="env" className="input" defaultValue="SANDBOX">
            <option value="SANDBOX">Sandbox (try it out, OTP 123345)</option>
            <option value="SIMULATION">Simulation (Fatoora simulation portal)</option>
            <option value="PRODUCTION">Production (live invoices)</option>
          </select>
        </div>
        <div><label className="label">OTP</label><input name="otp" className="input" inputMode="numeric" pattern="\d{6}" maxLength={6} required placeholder="123456" /></div>
      </div>
      <button className="btn-primary" disabled={pending}>{pending ? "Registering with ZATCA…" : "Register with ZATCA"}</button>
      {state && (state.ok || state.error) && (
        <div className={`rounded-lg p-3 text-sm ${state.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>
          <p className="font-semibold">{state.ok ?? state.error}</p>
          {state.checks && <ul className="mt-2 space-y-1 text-xs">{state.checks.map((c) => <li key={c.name}><b>{c.name}</b>: {c.status}{c.errors.length > 0 && <> · {c.errors.join("; ")}</>}</li>)}</ul>}
        </div>
      )}
    </form>
  );
}
