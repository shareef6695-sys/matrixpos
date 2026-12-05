"use client";
import { useActionState, useState } from "react";
import { saveBill } from "@/lib/server/actions/accounts";
import { country, currencyLabel, formatMoney, parseMoney, vatCodesFor, type Region } from "@/lib/region";
import { useT } from "@/components/I18n";

type Opt = { id: string; label: string };

export function BillForm({ today, accounts, payFrom, suppliers, prefill, region }: {
  region: Region; today: string; accounts: (Opt & { stock: boolean })[]; payFrom: Opt[]; suppliers: { id: string; name: string; billAccountId?: string | null }[];
  prefill?: { supplierId: string; reference: string; amount: string; purchaseOrderId: string };
}) {
  const t = useT();
  const [state, action, pending] = useActionState(saveBill, undefined);
  const [amount, setAmount] = useState(prefill?.amount ?? "");
  const [incl, setIncl] = useState(prefill ? "net" : "gross");
  const [vat, setVat] = useState("STANDARD");
  const formatGBP = (n: number) => formatMoney(n, region.currency);
  const rate = (region.rates[vat as keyof Region["rates"]] ?? 0) / 10000;
  const a = parseMoney(amount, region.currency) ?? 0;
  const net = incl === "net" ? a : Math.round(a / (1 + rate));
  const total = incl === "net" ? Math.round(a * (1 + rate)) : a;
  const stockId = accounts.find((x) => x.stock)?.id;
  // A supplier's usual account (Account mapping) is where their bill starts.
  const usual = (id?: string) => suppliers.find((x) => x.id === id)?.billAccountId ?? undefined;
  const [accountId, setAccountId] = useState(prefill ? stockId ?? "" : "");

  return (
    <form action={action} key={state?.ok} className="card h-fit space-y-3">
      <h2 className="font-semibold">{t("Add a bill or expense")}</h2>
      {prefill && <input type="hidden" name="purchaseOrderId" value={prefill.purchaseOrderId} />}
      <div className="grid grid-cols-2 gap-2">
        <div><label className="label">{t("Supplier")}</label><select name="supplierId" className="input" defaultValue={prefill?.supplierId ?? ""} onChange={(e) => { const u = usual(e.target.value); if (u && !prefill) setAccountId(u); }}><option value="">{t("Other")}</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
        <div><label className="label">{t("Or payee")}</label><input name="payee" className="input" placeholder={region.country === "GB" ? "e.g. British Gas" : "e.g. Electricity company"} /></div>
      </div>
      <div><label className="label">{t("What for")}</label><select name="accountId" className="input" value={accountId} onChange={(e) => setAccountId(e.target.value)} required><option value="" disabled>{t("Choose…")}</option>{accounts.map((x) => <option key={x.id} value={x.id}>{x.stock ? "Stock bought for resale" : x.label}</option>)}</select></div>
      <div className="grid grid-cols-2 gap-2">
        <div><label className="label">{t("Date")}</label><input type="date" name="date" defaultValue={today} className="input" /></div>
        <div><label className="label">{t("Invoice no.")}</label><input name="reference" className="input" defaultValue={prefill?.reference} /></div>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <div className="col-span-1"><label className="label">Amount {currencyLabel(region.currency)}</label><input name="amount" className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required /></div>
        <div><label className="label">{t("Amount is")}</label><select name="amountIncludes" className="input" value={incl} onChange={(e) => setIncl(e.target.value)}><option value="gross">{t("inc. VAT")}</option><option value="net">{t("ex. VAT")}</option></select></div>
        <div><label className="label">{t("VAT")}</label><select name="vatCode" className="input" value={vat} onChange={(e) => setVat(e.target.value)}>{vatCodesFor(country(region.country)).map((c) => <option key={c} value={c}>{c === "EXEMPT" ? "Exempt / none" : `${region.rates[c] / 100}%`}</option>)}</select></div>
      </div>
      <details className="text-sm"><summary className="cursor-pointer text-slate-500">{t("VAT on the invoice is different?")}</summary><input name="vatOverride" className="input mt-2" placeholder={t("Exact VAT amount from the invoice")} /></details>
      {a > 0 && <p className="rounded-lg bg-slate-50 p-2 text-sm">Net {formatGBP(net)} + VAT {formatGBP(total - net)} = <b>{formatGBP(total)}</b></p>}
      <div className="grid grid-cols-2 gap-2">
        <div><label className="label">{t("Paid?")}</label><select name="paidFromId" className="input"><option value="">{t("Not yet (owed to supplier)")}</option>{payFrom.map((p) => <option key={p.id} value={p.id}>Paid from {p.label}</option>)}</select></div>
        <div><label className="label">{t("Due date")}</label><input type="date" name="dueDate" className="input" /></div>
      </div>
      <input name="notes" className="input" placeholder={t("Notes (optional)")} />
      {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
      {state?.ok && <p className="text-sm text-emerald-700">{state.ok}</p>}
      <button className="btn-primary w-full" disabled={pending}>{pending ? "Saving…" : "Save"}</button>
    </form>
  );
}
