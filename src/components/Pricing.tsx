"use client";
import { useState } from "react";
import Link from "next/link";
import { highlightsFor, planPrice, PLANS, TRIAL_DAYS, type BillingCurrency, type Plan } from "@/lib/plans";
import { formatMoney, formatMoneyAr } from "@/lib/region";
import { useLang, useT } from "./I18n";

/** Whole amounts without decimals: £24, SAR 119, or 119 ر.س in Arabic. */
const price = (minor: number, currency: string, ar = false) => {
  const s = ar ? formatMoneyAr(minor, currency) : formatMoney(minor, currency as BillingCurrency);
  return minor % 100 ? s : s.replace(/\.00(?= |$)/, "");
};

/**
 * Plan cards with a monthly / yearly switch. `action` renders the button under each plan.
 * `currency` is what the business pays in; `currencies` adds a switch between them (the public pricing page).
 * `signupQuery` is added to the default trial buttons' sign-up links, such as "&country=SA&lang=ar".
 */
export function PricingCards({ current, action, vat = false, currency = "GBP", currencies, country = "GB", signupQuery = "" }: {
  current?: string; action?: (p: Plan, yearly: boolean) => React.ReactNode; vat?: boolean;
  currency?: BillingCurrency; currencies?: BillingCurrency[]; country?: string; signupQuery?: string;
}) {
  const t = useT();
  const ar = useLang() === "ar";
  const [yearly, setYearly] = useState(false);
  const [cur, setCur] = useState<BillingCurrency>(currency);
  return (
    <div>
      {currencies && currencies.length > 1 && (
        <div className="mb-3 flex justify-center gap-1 text-xs">
          {currencies.map((c) => (
            <button key={c} type="button" onClick={() => setCur(c)} className={`rounded-full px-3 py-1 font-semibold ${cur === c ? "bg-brand-600 text-white" : "text-slate-600 ring-1 ring-slate-200"}`}>{c}</button>
          ))}
        </div>
      )}
      <div className="mb-8 flex items-center justify-center gap-3 text-sm">
        <button type="button" onClick={() => setYearly(false)} className={`rounded-full px-4 py-1.5 font-semibold ${!yearly ? "bg-slate-900 text-white" : "text-slate-600"}`}>{t("Monthly")}</button>
        <button type="button" onClick={() => setYearly(true)} className={`rounded-full px-4 py-1.5 font-semibold ${yearly ? "bg-slate-900 text-white" : "text-slate-600"}`}>
          {t("Yearly")} <span className={`ms-1 ${yearly ? "text-brand-100" : "text-brand-700"}`}>{t("2 months free")}</span>
        </button>
      </div>
      <div className="grid gap-5 md:grid-cols-3">
        {PLANS.map((p) => (
          <div key={p.id} className={`card relative flex flex-col ${p.popular ? "ring-2 ring-brand-600" : ""}`}>
            {p.popular && <span className="badge absolute -top-3 left-1/2 -translate-x-1/2 bg-brand-600 px-3 py-1 text-white">{t("Most popular")}</span>}
            {current === p.id && <span className="badge absolute end-4 top-4 bg-slate-900 text-white">{t("Your plan")}</span>}
            <h3 className="text-lg font-bold text-slate-900">{t(p.name)}</h3>
            <p className="text-sm text-slate-500">{t(p.tagline)}</p>
            <div className="mt-4 flex items-baseline gap-1">
              <span className="text-4xl font-extrabold tracking-tight text-slate-900">{price(yearly ? Math.round(planPrice(p.id, "YEARLY", cur) / 12) : planPrice(p.id, "MONTHLY", cur), cur, ar)}</span>
              <span className="text-sm text-slate-500">{t(vat ? "/month + VAT" : "/month")}</span>
            </div>
            <p className="mt-1 h-5 text-xs text-slate-500">{yearly ? t("{amount} billed yearly", { amount: price(planPrice(p.id, "YEARLY", cur), cur, ar) }) : t("Billed monthly, cancel any time")}</p>
            <ul className="mt-5 flex-1 space-y-2 text-sm text-slate-700">
              {highlightsFor(p, country).map((h) => (
                <li key={h} className="flex gap-2"><span className="text-brand-600">✓</span>{t(h)}</li>
              ))}
            </ul>
            <div className="mt-6">
              {action ? action(p, yearly) : (
                <Link href={`/signup?plan=${p.id}${signupQuery}`} className={`${p.popular ? "btn-primary" : "btn-secondary"} w-full py-3`}>{t("Start {days}-day free trial", { days: TRIAL_DAYS })}</Link>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
