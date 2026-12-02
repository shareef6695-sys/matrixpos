"use client";
import { useActionState, useState } from "react";
import { transferStock } from "@/lib/server/actions/labels";
import { useT } from "@/components/I18n";

type P = { id: string; name: string; perKg: boolean; stock: Record<string, number> };

export function TransferForm({ stores, products, defaultFrom }: { stores: { id: string; name: string }[]; products: P[]; defaultFrom: string }) {
  const t = useT();
  const [state, run, pending] = useActionState(transferStock, undefined);
  const [from, setFrom] = useState(defaultFrom);
  const [lines, setLines] = useState<{ key: number; productId: string; quantity: string }[]>([{ key: 1, productId: "", quantity: "" }]);
  const byId = new Map(products.map((p) => [p.id, p]));
  const fmt = (p: P, q: number) => (p.perKg ? `${(q / 1000).toFixed(2)}kg` : String(q));
  const update = (key: number, patch: Partial<{ productId: string; quantity: string }>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  return (
    <form action={run} className="card space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="label" htmlFor="tr-from">{t("From store")}</label>
          <select id="tr-from" name="fromStoreId" className="input" value={from} onChange={(e) => setFrom(e.target.value)}>{stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
        <div><label className="label" htmlFor="tr-to">{t("To store")}</label>
          <select id="tr-to" name="toStoreId" className="input" required defaultValue=""><option value="" disabled>{t("Choose a store")}</option>{stores.filter((s) => s.id !== from).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
      </div>
      <table className="table">
        <thead><tr><th>{t("Product")}</th><th className="text-end">{t("In stock here")}</th><th className="text-end">{t("Send")}</th><th /></tr></thead>
        <tbody>{lines.map((l) => {
          const p = byId.get(l.productId);
          return (
            <tr key={l.key}>
              <td><select name="productId" className="input" value={l.productId} onChange={(e) => update(l.key, { productId: e.target.value })} aria-label={t("Product")}>
                <option value="">{t("Choose a product")}</option>{products.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></td>
              <td className="text-end text-slate-500">{p ? fmt(p, p.stock[from] ?? 0) : "—"}</td>
              <td className="text-end"><input name="quantity" className="input w-24 text-end" inputMode="decimal" value={l.quantity} onChange={(e) => update(l.key, { quantity: e.target.value })} placeholder={p?.perKg ? "kg" : "qty"} aria-label={t("Quantity")} /></td>
              <td className="text-end">{lines.length > 1 && <button type="button" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} className="text-sm text-slate-500 hover:text-red-600">{t("Remove")}</button>}</td>
            </tr>
          );
        })}</tbody>
      </table>
      <button type="button" className="btn-secondary" onClick={() => setLines((ls) => [...ls, { key: Math.max(0, ...ls.map((x) => x.key)) + 1, productId: "", quantity: "" }])}>{t("Add another product")}</button>
      <div><label className="label" htmlFor="tr-note">{t("Note")}</label><input id="tr-note" name="note" className="input" /></div>
      {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
      <button className="btn-primary" disabled={pending}>{pending ? "Transferring…" : "Transfer and print labels"}</button>
    </form>
  );
}
