"use client";
import { useActionState } from "react";
import { registerTill } from "@/lib/server/actions/zatca";
import { useT } from "@/components/I18n";

export function RegisterForm({ registerId }: { registerId: string }) {
  const t = useT();
  const [state, action, pending] = useActionState(registerTill, null);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="registerId" value={registerId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label">{t("Environment")}</label>
          <select name="env" className="input" defaultValue="SANDBOX">
            <option value="SANDBOX">{t("Sandbox (try it out, OTP 123345)")}</option>
            <option value="SIMULATION">{t("Simulation (Fatoora simulation portal)")}</option>
            <option value="PRODUCTION">{t("Production (live invoices)")}</option>
          </select>
        </div>
        <div>
          <label className="label">{t("OTP")}</label>
          <input name="otp" className="input" inputMode="numeric" pattern="\d{6}" maxLength={6} required placeholder="123456" />
        </div>
      </div>
      <button className="btn-primary" disabled={pending}>{pending ? t("Registering with ZATCA…") : t("Register with ZATCA")}</button>
      {state && (
        <div className={`rounded-lg p-3 text-sm ${state.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>
          <p className="font-semibold">{t(state.message)}</p>
          {state.checks && (
            <ul className="mt-2 space-y-1 text-xs">
              {state.checks.map((c) => <li key={c.name}><b>{c.name}</b>: {c.status}{c.errors.length > 0 && <> · {c.errors.join("; ")}</>}</li>)}
            </ul>
          )}
        </div>
      )}
    </form>
  );
}
