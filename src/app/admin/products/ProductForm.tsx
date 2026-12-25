"use client";
import { useActionState, useState } from "react";
import Link from "next/link";
import { saveProduct } from "@/lib/server/actions/products";
import { country, currencyLabel, toInput, vatCodesFor, vatLabel, vatLabelAr, type Region } from "@/lib/region";
import { useLang, useT } from "@/components/I18n";
import { vatReasonsFor } from "@/lib/zatca/sale";

type P = {
  id?: string; name?: string; nameAr?: string | null; sku?: string | null; plu?: string | null; pricePence?: number; costPence?: number | null; vatCode?: string; vatReason?: string | null; unit?: string;
  categoryId?: string | null; supplierId?: string | null; minAge?: number | null; reorderLevel?: number | null; reorderQty?: number | null;
  trackStock?: boolean; quickKey?: boolean; active?: boolean; barcodes?: string[]; salesAccountId?: string | null; costAccountId?: string | null;
};
type Books = { income: { id: string; label: string }[]; expense: { id: string; label: string }[]; salesDefault: string; costDefault: string };

export function ProductForm({ product = {}, categories, suppliers, region, books }: { product?: P; categories: { id: string; name: string }[]; suppliers: { id: string; name: string }[]; region: Region; books?: Books | null }) {
  const t = useT();
  const lang = useLang();
  const [state, action, pending] = useActionState(saveProduct, undefined);
  const p2 = (n?: number | null) => toInput(n, region.currency);
  const cur = currencyLabel(region.currency);
  const [price, setPrice] = useState(p2(product.pricePence));
  const [cost, setCost] = useState(p2(product.costPence));
  const [vat, setVat] = useState(product.vatCode ?? "STANDARD");
  const rate = (region.rates[vat as keyof Region["rates"]] ?? 0) / 10000;
  const ex = parseFloat(price) / (1 + rate);
  // ZATCA e-invoices must say why a Saudi product carries no VAT.
  const reasons = region.country === "SA" ? vatReasonsFor(vat) : [];
  const margin = cost && price ? ((ex - parseFloat(cost)) / ex) * 100 : null;

  return (
    <form action={action} className="card max-w-3xl space-y-5">
      {product.id && <input type="hidden" name="id" value={product.id} />}
      {country(region.country).bilingual ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="label">{t("Name")}</label><input name="name" className="input" defaultValue={product.name} required /></div>
          <div><label className="label">{t("Arabic name (on receipts)")}</label><input name="nameAr" dir="rtl" lang="ar" className="input" defaultValue={product.nameAr ?? ""} placeholder="مياه معدنية" /></div>
        </div>
      ) : <div><label className="label">{t("Name")}</label><input name="name" className="input" defaultValue={product.name} required /></div>}
      <div className="grid gap-4 sm:grid-cols-3">
        <div><label className="label">{t("Selling price (inc. VAT) {cur}", { cur })}</label><input name="price" className="input" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} required /></div>
        <div><label className="label">{t("Cost price (ex. VAT) {cur}", { cur })}</label><input name="cost" className="input" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} /></div>
        <div><label className="label">{t("Margin")}</label><div className={`input bg-slate-50 ${margin != null && margin < 15 ? "text-red-600" : ""}`}>{margin != null && Number.isFinite(margin) ? `${margin.toFixed(1)}%` : "—"}</div></div>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div><label className="label">{t("VAT")}</label>
          <select name="vatCode" className="input" value={vat} onChange={(e) => setVat(e.target.value)}>
            {vatCodesFor(country(region.country)).map((c) => <option key={c} value={c}>{lang === "ar" ? vatLabelAr(c, region.rates) : vatLabel(c, region.rates)}</option>)}
          </select>
        </div>
        <div><label className="label">{t("Sold")}</label>
          <select name="unit" className="input" defaultValue={product.unit ?? "EACH"}><option value="EACH">{t("Each")}</option><option value="PER_KG">{t("By weight (price per kg)")}</option></select>
        </div>
        <div><label className="label">{t("Age restriction")}</label>
          <select name="minAge" className="input" defaultValue={product.minAge ?? ""}><option value="">{t("None")}</option><option value="16">{t("16+ (e.g. paracetamol, lighters)")}</option><option value="18">{t("18+ (alcohol, tobacco, knives)")}</option><option value="21">21+</option></select>
        </div>
      </div>
      {reasons.length > 0 && (
        <div><label className="label">{t("Why no VAT is charged (goes on ZATCA e-invoices)")}</label>
          <select key={vat} name="vatReason" className="input" defaultValue={reasons.some((r) => r.code === product.vatReason) ? product.vatReason! : ""} required>
            <option value="" disabled>{t("Choose a reason")}</option>
            {reasons.map((r) => <option key={r.code} value={r.code}>{t(r.label)}</option>)}
          </select>
        </div>
      )}
      <div><label className="label">{t("Barcodes (one per line or comma separated)")}</label><textarea name="barcodes" rows={2} className="input font-mono" defaultValue={product.barcodes?.join("\n")} /></div>
      <div className="grid gap-4 sm:grid-cols-4">
        <div><label className="label">{t("SKU")}</label><input name="sku" className="input" defaultValue={product.sku ?? ""} /></div>
        <div><label className="label">{t("PLU")}</label><input name="plu" className="input" defaultValue={product.plu ?? ""} placeholder={t("for scale labels")} /></div>
        <div><label className="label">{t("Category")}</label><select name="categoryId" className="input" defaultValue={product.categoryId ?? ""}><option value="">{t("None")}</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
        <div><label className="label">{t("Supplier")}</label><select name="supplierId" className="input" defaultValue={product.supplierId ?? ""}><option value="">{t("None")}</option>{suppliers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
      </div>
      {books && (
        <fieldset className="grid gap-4 rounded-lg bg-slate-50 p-3 sm:grid-cols-2">
          <legend className="px-1 text-sm font-semibold">{t("Accounts")}</legend>
          <div><label className="label">{t("Sales go to")}</label>
            <select name="salesAccountId" className="input" defaultValue={product.salesAccountId ?? ""}><option value="">{t("Category's, or {account}", { account: books.salesDefault })}</option>{books.income.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}</select>
          </div>
          <div><label className="label">{t("Cost of sales goes to")}</label>
            <select name="costAccountId" className="input" defaultValue={product.costAccountId ?? ""}><option value="">{t("Category's, or {account}", { account: books.costDefault })}</option>{books.expense.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}</select>
          </div>
        </fieldset>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label className="label">{t("Reorder when stock falls to")}</label><input name="reorderLevel" type="number" className="input" defaultValue={product.reorderLevel ?? ""} /></div>
        <div><label className="label">{t("Reorder quantity")}</label><input name="reorderQty" type="number" className="input" defaultValue={product.reorderQty ?? ""} /></div>
      </div>
      <div className="flex flex-wrap gap-6 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" name="trackStock" defaultChecked={product.trackStock ?? true} /> {t("Track stock")}</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="quickKey" defaultChecked={product.quickKey ?? false} /> {t("Show as quick key on till")}</label>
        {product.id && <label className="flex items-center gap-2"><input type="checkbox" name="active" defaultChecked={product.active ?? true} /> {t("Active")}</label>}
      </div>
      {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
      <div className="flex gap-2"><button className="btn-primary" disabled={pending}>{pending ? t("Saving…") : t("Save product")}</button><Link href="/admin/products" className="btn-secondary">{t("Cancel")}</Link></div>
    </form>
  );
}
