import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { PageHeader } from "@/components/admin";
import { ActionForm } from "@/components/FormMessage";
import { saveItem, loadStarterCatalogue } from "@/lib/server/actions/hq-crm";
import { mappingPickerData } from "@/lib/server/hq-mapping";
import { AccountPick, type PickAccount } from "@/components/hq/AccountPick";
import { incomeKeyFor } from "@/lib/hq/books";
import { currenciesFrom, formatMoney, minorToInput } from "@/lib/hq/money";
import { ITEM_KIND_LABEL } from "@/lib/hq/labels";
import type { HqItem, HqItemGroup } from "@prisma/client";
import { baseCurrency, isSaudiHq } from "@/lib/hq/base";
import { SALES_VAT_CODES } from "@/lib/hq/saudi-vat";

export const metadata = { title: "Items and services" };

/** What the accounts on an item form need: the accounts, the item groups and the default each blank stands for. */
interface Books { accounts: PickAccount[]; groups: HqItemGroup[]; defaults: (i?: HqItem) => { income: string; purchase: string; stock: string; cogs: string } }

function Fields({ i, list, books }: { i?: HqItem; list: string[]; books: Books | null }) {
  const d = books?.defaults(i);
  return (
    <>
      {i && <input type="hidden" name="id" value={i.id} />}
      <div className="grid gap-2 sm:grid-cols-2">
        <div><label className="label">Name</label><input name="name" className="input" defaultValue={i?.name} required /></div>
        <div><label className="label">Arabic name (optional)</label><input name="nameAr" dir="rtl" lang="ar" className="input" defaultValue={i?.nameAr ?? ""} /></div>
        <div><label className="label">Type</label><select name="kind" className="input" defaultValue={i?.kind ?? "SERVICE"}>{Object.entries(ITEM_KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div><label className="label">Code (optional)</label><input name="sku" className="input" defaultValue={i?.sku ?? ""} /></div>
        <div><label className="label">Currency</label><select name="currency" className="input" defaultValue={i?.currency ?? baseCurrency()}>{list.map((c) => <option key={c}>{c}</option>)}</select></div>
        <div><label className="label">Price per</label><select name="unit" className="input" defaultValue={i?.unit ?? "each"}>{["each", "hour", "day", "week", "month", "year", "user", "licence"].map((u) => <option key={u}>{u}</option>)}</select></div>
        <div><label className="label">Price</label><input name="price" className="input" inputMode="decimal" defaultValue={i ? minorToInput(i.priceMinor, i.currency) : ""} placeholder="0.00" /></div>
        <div><label className="label">Your cost (optional)</label><input name="cost" className="input" inputMode="decimal" defaultValue={i?.costMinor != null ? minorToInput(i.costMinor, i.currency) : ""} /></div>
        <div><label className="label">Vendor (third-party)</label><input name="vendor" className="input" defaultValue={i?.vendor ?? ""} /></div>
        <div><label className="label">Web page</label><input name="url" className="input" defaultValue={i?.url ?? ""} placeholder="https://" /></div>
        {isSaudiHq() && (
          <div className="sm:col-span-2">
            <label className="label">VAT</label>
            <select name="vatCode" className="input" defaultValue={i?.vatCode ?? ""}>
              <option value="">Standard rated (15%), or no VAT worked out from the client</option>
              {SALES_VAT_CODES.map((c) => <option key={c.code} value={c.code}>{c.label} ({c.code})</option>)}
            </select>
            <p className="mt-1 text-xs text-slate-500">Zero-rated, exempt or out of scope items carry no VAT on quotes and invoices, show ZATCA&apos;s reason on e-invoices and go in their own box of the VAT return.</p>
          </div>
        )}
        {books && d && (
          <fieldset className="grid gap-2 rounded-lg bg-violet-50/60 p-3 sm:col-span-2">
            <legend className="px-1 text-sm font-semibold">Accounts in the books</legend>
            <label className="block sm:col-span-2">
              <span className="label">Item group</span>
              <select name="groupId" className="input" defaultValue={i?.groupId ?? ""}>
                <option value="">No group</option>
                {books.groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            </label>
            <AccountPick name="incomeAccountId" label="Sales go to" kind="income" accounts={books.accounts} value={i?.incomeAccountId} defaultLabel={d.income} />
            <AccountPick name="purchaseAccountId" label="Purchases go to (not stock)" kind="purchase" accounts={books.accounts} value={i?.purchaseAccountId} defaultLabel={d.purchase} />
            <AccountPick name="stockAccountId" label="Inventory account (stock items)" kind="stock" accounts={books.accounts} value={i?.stockAccountId} defaultLabel={d.stock} />
            <AccountPick name="cogsAccountId" label="Cost of goods sold" kind="cogs" accounts={books.accounts} value={i?.cogsAccountId} defaultLabel={d.cogs} />
            <p className="text-xs text-slate-500">Leave an account on Default to use the item group&apos;s, then the company default under <a className="underline" href="/platform/accounts/mapping">Account mapping</a>.</p>
          </fieldset>
        )}
        <fieldset className="rounded-lg bg-slate-50 p-3 sm:col-span-2">
          <legend className="sr-only">Stock</legend>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="trackStock" defaultChecked={i?.trackStock} /> Keep stock (hardware, MEP materials: goes out on delivery notes)</label>
          <label className="mt-1 flex items-center gap-2 text-sm"><input type="checkbox" name="serialized" defaultChecked={i?.serialized} /> Each unit has a serial number</label>
          <div className="mt-2 max-w-48"><label className="label">Reorder when free stock falls to</label><input name="reorderLevel" className="input" inputMode="decimal" defaultValue={i?.reorderLevel != null ? String(Number(i.reorderLevel)) : ""} placeholder="Optional" /></div>
          <div className="mt-2 max-w-48"><label className="label">Warranty in months (serial-numbered items)</label><input name="warrantyMonths" className="input" inputMode="numeric" defaultValue={i?.warrantyMonths ?? ""} placeholder="e.g. 12" /></div>
        </fieldset>
        <div className="sm:col-span-2"><label className="label">Description (goes on quotes and invoices)</label><textarea name="description" className="input min-h-16" defaultValue={i?.description ?? ""} /></div>
        {i && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="active" defaultChecked={i.active} /> For sale</label>}
      </div>
    </>
  );
}

export default async function Catalogue() {
  const h = await requireHq("catalogue.view");
  const edit = h.can("catalogue.edit");
  const items = await db.hqItem.findMany({ orderBy: [{ active: "desc" }, { kind: "asc" }, { name: "asc" }] });
  const list = currenciesFrom(baseCurrency());
  // Accounts are chosen by people who can edit the books; others see the item without them.
  let books: Books | null = null;
  if (edit && h.can("accounts.edit")) {
    const [pick, groups] = await Promise.all([mappingPickerData(), db.hqItemGroup.findMany({ orderBy: { name: "asc" } })]);
    books = {
      accounts: pick.all, groups,
      defaults: (i) => {
        const g = groups.find((x) => x.id === i?.groupId);
        const or = (id: string | null | undefined, key: string) => (id ? pick.label(id) : pick.defaultOf(key));
        return {
          income: g?.incomeAccountId ? pick.label(g.incomeAccountId) : i ? pick.defaultOf(incomeKeyFor(i.kind, i.sku)) : "item group, or by type",
          purchase: or(g?.purchaseAccountId, "PURCHASES"), stock: or(g?.stockAccountId, "STOCK"), cogs: or(g?.cogsAccountId, "COGS"),
        };
      },
    };
  }
  return (
    <div>
      <PageHeader title="Items and services" sub="Everything you buy and sell: stock items, services, subscriptions and materials. You can also add a new one straight from a quote, order, invoice or purchase order, with “Create new item” in the item list." />
      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="space-y-2">
          {items.map((i) => (
            <details key={i.id} id={i.id} className={`card ${i.active ? "" : "opacity-60"}`}>
              <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2">
                <span><b>{i.name}</b> {i.sku && <span className="font-mono text-xs text-slate-500">{i.sku}</span>} <span className="badge bg-slate-100 text-slate-700">{ITEM_KIND_LABEL[i.kind]}</span>{!i.active && <span className="badge ms-1 bg-slate-200">Not for sale</span>}{i.trackStock && <span className="badge ms-1 bg-amber-100 text-amber-800">{Number(i.onHand)} in stock{i.serialized ? " · serials" : ""}</span>}</span>
                <span className="tabular-nums">{i.priceMinor ? `${formatMoney(i.priceMinor, i.currency)} / ${i.unit}` : "Quoted"}</span>
              </summary>
              {i.description && <p className="mt-2 text-sm text-slate-600">{i.description}</p>}
              {edit && <ActionForm action={saveItem} className="mt-4 space-y-3" submit="Save"><Fields i={i} list={list} books={books} /></ActionForm>}
            </details>
          ))}
          {!items.length && (
            <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
              <p>Nothing in the catalogue yet.</p>
              {edit && <form action={loadStarterCatalogue} className="mt-3"><button className="btn-primary">Add the services from matrixinfo.co.uk and the POS plans</button></form>}
            </div>
          )}
        </div>
        {edit && (
          <div className="space-y-4">
            <div className="card h-fit text-sm">
              <h2 className="mb-1 font-semibold">Many items?</h2>
              <p className="mb-2 text-slate-600">Add or update them from Excel, with opening stock.</p>
              <a href="/platform/stock/import" className="btn-secondary">Bulk upload items</a>
            </div>
            <div className="card h-fit">
              <h2 className="mb-3 font-semibold">Add an item</h2>
              <ActionForm action={saveItem} className="space-y-3" submit="Add" reset><Fields list={list} books={books} /></ActionForm>
            </div>
            {items.length > 0 && (
              <form action={loadStarterCatalogue} className="card text-sm">
                <p className="mb-2 text-slate-600">Add anything from your website&apos;s services and the MatrixPOS plans that isn&apos;t here yet (matched by code).</p>
                <button className="btn-secondary">Add missing website services</button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
