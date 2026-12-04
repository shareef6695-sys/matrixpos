"use client";
import { useActionState, useState } from "react";
import { useT } from "@/components/I18n";
import { signup } from "@/lib/server/actions/auth";
import { PLANS, TRIAL_DAYS } from "@/lib/plans";
import { formatGBP } from "@/lib/pos/money";
import { COUNTRIES, CURRENCIES, type CountryCode } from "@/lib/region";

type OtherRegion = { url: string; countries: { code: string; name: string }[] } | null;

export function SignupForm({ plan = "BUSINESS", vat = false, initialCountry = "GB", countries = ["GB"], other = null }: {
  plan?: string; vat?: boolean; initialCountry?: string;
  /** Countries this site hosts. */
  countries?: string[];
  /** Countries hosted on the other site (UK or Gulf), where picking one sends the visitor. */
  other?: OtherRegion;
}) {
  const [state, action, pending] = useActionState(signup, undefined);
  const t = useT();
  const [cc, setCc] = useState<CountryCode>((countries.includes(initialCountry) ? initialCountry : countries[0] ?? "GB") as CountryCode);
  const c = COUNTRIES[cc];
  const uk = cc === "GB";
  const f = (name: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div><label className="label" htmlFor={name}>{t(label)}</label><input className="input" id={name} name={name} {...props} /></div>
  );
  return (
    <form action={action} className="space-y-4">
      <div>
        <label className="label" htmlFor="country">{t("Country")}</label>
        <select id="country" name="country" className="input" value={cc} onChange={(e) => {
          const v = e.target.value;
          // The other region's shops sign up on their own site, which keeps their data in their region.
          if (other?.countries.some((x) => x.code === v)) {
            const q = new URLSearchParams({ plan, country: v });
            window.location.href = `${other.url}/signup?${q.toString()}`;
            return;
          }
          setCc(v as CountryCode);
        }}>
          {countries.map((code) => <option key={code} value={code}>{COUNTRIES[code as CountryCode].name}</option>)}
          {other?.countries.map((x) => <option key={x.code} value={x.code}>{x.name} ↗</option>)}
        </select>
        <p className="mt-1 text-xs text-slate-500">
          Sets your VAT ({c.hasVat ? `${(c.rates.STANDARD ?? 0) / 100}% standard rate` : "none"}), currency ({CURRENCIES[c.currency].name}) and local time.
        </p>
      </div>
      {f("business", "Business name", { required: true, placeholder: uk ? "e.g. Patel's Convenience Ltd" : "e.g. Al Noor Supermarket" })}
      <div className="grid grid-cols-2 gap-3">
        {f("storeName", "First shop", { required: true, placeholder: uk ? "High Street" : "Olaya branch" })}
        {f("postcode", uk ? "Postcode" : "Postal code", { placeholder: uk ? "E1 6AN" : "12211" })}
      </div>
      {f("vatNumber", `${c.taxIdLabel} (optional)`, { placeholder: c.taxIdExample })}
      {f("name", "Your name", { required: true, autoComplete: "name" })}
      {f("email", "Email", { required: true, type: "email", autoComplete: "email" })}
      <div className="grid grid-cols-2 gap-3">
        {f("password", "Password", { required: true, type: "password", minLength: 8, autoComplete: "new-password" })}
        {f("pin", "Till PIN", { required: true, inputMode: "numeric", pattern: "\\d{4,6}", placeholder: "4-6 digits" })}
      </div>
      <div>
        <label className="label" htmlFor="plan">{t("Plan")}</label>
        <select id="plan" name="plan" className="input" defaultValue={plan}>
          {PLANS.map((p) => <option key={p.id} value={p.id}>{p.name}: {formatGBP(p.monthlyPence)}/month{vat ? " + VAT" : ""}</option>)}
        </select>
        <p className="mt-1 text-xs text-slate-500">Free for {TRIAL_DAYS} days, no card needed. You can change plan at any time.</p>
      </div>
      <label className="flex items-start gap-2 text-sm text-slate-600">
        <input type="checkbox" name="terms" required className="mt-0.5 h-4 w-4 shrink-0 accent-brand-700" />
        <span>
          I agree to the <a href="/terms" target="_blank" className="font-semibold text-brand-700">terms</a>,{" "}
          <a href="/privacy" target="_blank" className="font-semibold text-brand-700">privacy policy</a> and{" "}
          <a href="/dpa" target="_blank" className="font-semibold text-brand-700">data processing agreement</a>.
        </span>
      </label>
      {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
      <button className="btn-primary w-full py-3" disabled={pending}>{pending ? "Creating…" : `Start ${TRIAL_DAYS}-day free trial`}</button>
    </form>
  );
}
