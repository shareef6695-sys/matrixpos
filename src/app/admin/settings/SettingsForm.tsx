"use client";
import { createContext, useActionState, useContext, useState } from "react";
import { country, vatCodesFor, CURRENCIES } from "@/lib/region";
import { saveSettings } from "@/lib/server/actions/admin";
import { useT } from "@/components/I18n";

type Flags = Record<string, unknown> & {
  enableCash: boolean; enableCardManual: boolean; enableStripeTerminal: boolean; enableSumUp: boolean; enableDojo: boolean;
  enablePromotions: boolean; enableAgeCheck: boolean; enableWeighedItems: boolean; enableStockControl: boolean; enableLoyalty: boolean; enableOfflineMode: boolean; enableAccounting: boolean;
  requireManagerForRefund: boolean; requireManagerForVoid: boolean; embeddedBarcodeMode: string; ageCheckThreshold: number; loyaltyPointsPerPound: number;
};

const Locked = createContext<string[]>([]);

function Toggle({ name, label, desc, on }: { name: string; label: string; desc: string; on: boolean }) {
  const t = useT();
  const locked = useContext(Locked).includes(name);
  return (
    <label className={`flex items-start justify-between gap-4 rounded-lg p-3 ${locked ? "opacity-60" : "cursor-pointer hover:bg-slate-50"}`}>
      <span>
        <span className="block font-medium">{label}{locked && <a href="/admin/billing" className="badge ms-2 bg-amber-100 text-amber-800">{t("Business plan")}</a>}</span>
        <span className="text-sm text-slate-500">{desc}</span>
      </span>
      <input type="checkbox" name={name} defaultChecked={on && !locked} disabled={locked} className="peer sr-only" />
      <span className="relative mt-1 h-6 w-11 shrink-0 rounded-full bg-slate-300 transition after:absolute after:start-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition peer-checked:bg-brand-600 peer-checked:after:translate-x-5 rtl:peer-checked:after:-translate-x-5" />
    </label>
  );
}

export function SettingsForm({ org, flags: f, keys, locked = [], countries = [org.country] }: { countries?: string[]; org: { name: string; nameAr: string; vatNumber: string; companyNo: string; receiptFooter: string; country: string; countryLocked: boolean }; flags: Flags; keys: { stripe: boolean; sumup: boolean; sumupMerchant: string; dojo: boolean }; locked?: string[] }) {
  const t = useT();
  const [state, action, pending] = useActionState(saveSettings, undefined);
  const [cc, setCc] = useState(org.country);
  const c = country(cc);
  const keyHint = (set: boolean) => (set ? "Saved. Leave blank to keep, or type - to remove." : "Not set");
  return (
    <Locked.Provider value={locked}>
    <form action={action} className="grid max-w-5xl gap-6 lg:grid-cols-2">
      <div className="card space-y-3 lg:col-span-2">
        <h2 className="font-semibold">{t("Business details (printed on receipts)")}</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label">{t("Country")}</label>
            <select name="country" className="input" value={cc} onChange={(e) => setCc(e.target.value)} disabled={org.countryLocked}>
              {/* Only the countries this site's database holds. The current one is always listed. */}
              {[...new Set([org.country, ...countries])].map((code) => <option key={code} value={code}>{country(code).name}</option>)}
            </select>
            <p className="mt-1 text-xs text-slate-500">
              {c.hasVat ? `VAT ${vatCodesFor(c).filter((v) => v !== "EXEMPT").map((v) => `${(c.rates[v] ?? 0) / 100}%`).join(", ")}` : "No VAT"} · {CURRENCIES[c.currency].name} · {c.timeZone.split("/")[1].replace("_", " ")} time.
              {org.countryLocked && " Fixed once you've made a sale, so your records stay in one currency and tax system."}
            </p>
          </div>
          <div><label className="label">{t("Business name")}</label><input name="name" className="input" defaultValue={org.name} /></div>
          {c.bilingual && <div><label className="label">Business name in Arabic{c.zatca && " (as registered with ZATCA)"}</label><input name="nameAr" dir="rtl" lang="ar" className="input" defaultValue={org.nameAr} /></div>}
          <div><label className="label">{c.code === "GB" ? "VAT number" : c.taxIdLabel}</label><input name="vatNumber" className="input" defaultValue={org.vatNumber} placeholder={c.taxIdExample} /></div>
          <div><label className="label">{t(c.code === "GB" ? "Company number" : "Commercial registration (CR) number")}</label><input name="companyNo" className="input" defaultValue={org.companyNo} /></div>
        </div>
        <div><label className="label">{t("Receipt footer")}</label><textarea name="receiptFooter" className="input" rows={2} defaultValue={org.receiptFooter} /></div>
      </div>

      <div className="card">
        <h2 className="mb-1 font-semibold">{t("Ways to pay")}</h2>
        <Toggle name="enableCash" label={t("Cash")} desc="Change calculation, float, cash in/out and drawer count" on={f.enableCash} />
        <Toggle name="enableCardManual" label={t("Card on a separate machine")} desc="Any card terminal: the cashier keys the amount and confirms" on={f.enableCardManual} />
        <Toggle name="enableStripeTerminal" label="Stripe Terminal" desc="Amount sent straight to a Stripe reader" on={f.enableStripeTerminal} />
        <Toggle name="enableSumUp" label="SumUp" desc="Amount sent to a SumUp Solo reader" on={f.enableSumUp} />
        <Toggle name="enableDojo" label="Dojo" desc="Amount sent to a Dojo card machine" on={f.enableDojo} />
      </div>

      <div className="card">
        <h2 className="mb-1 font-semibold">{t("Features")}</h2>
        <Toggle name="enablePromotions" label={t("Offers")} desc="Meal deals, multibuys, BOGOF, % off" on={f.enablePromotions} />
        <Toggle name="enableAgeCheck" label={t("Age checks")} desc="Challenge prompt for age-restricted products" on={f.enableAgeCheck} />
        <Toggle name="enableWeighedItems" label={t("Weighed goods")} desc="Price per kg, scale labels" on={f.enableWeighedItems} />
        <Toggle name="enableStockControl" label={t("Stock control")} desc="Stock counts, low stock alerts, purchase orders" on={f.enableStockControl} />
        <Toggle name="enableLoyalty" label={t("Loyalty")} desc="Customer cards and points" on={f.enableLoyalty} />
        <Toggle name="enableAccounting" label={t("Accounts")} desc="Bookkeeping, bills, profit and loss, VAT return" on={f.enableAccounting} />
        <Toggle name="enableOfflineMode" label={t("Offline selling")} desc="Keep selling when the internet drops and sync later" on={f.enableOfflineMode} />
      </div>

      <div className="card space-y-3">
        <h2 className="font-semibold">{t("Till rules")}</h2>
        <Toggle name="requireManagerForRefund" label={t("Refunds need a manager PIN")} desc="Cashiers can't refund on their own" on={f.requireManagerForRefund} />
        <Toggle name="requireManagerForVoid" label={t("Voiding a sale needs a supervisor PIN")} desc="" on={f.requireManagerForVoid} />
        <div className="grid gap-3 px-3 sm:grid-cols-3">
          <div><label className="label">{t("Age policy")}</label><select name="ageCheckThreshold" className="input" defaultValue={f.ageCheckThreshold}><option value={25}>Challenge 25</option><option value={21}>Challenge 21</option></select></div>
          <div><label className="label">{t("Scale labels")}</label><select name="embeddedBarcodeMode" className="input" defaultValue={f.embeddedBarcodeMode}><option value="PRICE">{t("Price in barcode")}</option><option value="WEIGHT">{t("Weight in barcode")}</option><option value="OFF">{t("Not used")}</option></select></div>
          <div><label className="label">Points per {c.code === "GB" ? "£1" : `1 ${c.currency}`}</label><input name="loyaltyPointsPerPound" type="number" min={0} max={100} className="input" defaultValue={f.loyaltyPointsPerPound} /></div>
        </div>
      </div>

      <div className="card space-y-3">
        <h2 className="font-semibold">{t("Card provider keys")}</h2>
        <p className="text-sm text-slate-500">{t("Stored on your server only. Never sent to the till. Use test keys first.")}</p>
        <div><label className="label">Stripe secret key</label><input name="stripeSecretKey" type="password" className="input" placeholder={keyHint(keys.stripe)} autoComplete="off" /></div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="label">SumUp API key</label><input name="sumupApiKey" type="password" className="input" placeholder={keyHint(keys.sumup)} autoComplete="off" /></div>
          <div><label className="label">SumUp merchant code</label><input name="sumupMerchantCode" className="input" placeholder={keys.sumupMerchant || "Not set"} /></div>
        </div>
        <div><label className="label">Dojo API key</label><input name="dojoApiKey" type="password" className="input" placeholder={keyHint(keys.dojo)} autoComplete="off" /></div>
        <p className="text-xs text-slate-500">{t("Then link each reader to a till under Stores & tills.")}</p>
      </div>

      <div className="flex items-center gap-3 lg:col-span-2">
        <button className="btn-primary px-6" disabled={pending}>{pending ? "Saving…" : "Save settings"}</button>
        {state?.ok && <span className="text-sm text-emerald-700">{state.ok}</span>}
        {state?.error && <span className="text-sm text-red-600">{state.error}</span>}
      </div>
    </form>
    </Locked.Provider>
  );
}
