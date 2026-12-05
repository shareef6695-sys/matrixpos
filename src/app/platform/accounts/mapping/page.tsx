import Link from "next/link";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { hqKeyAccounts, mappingPickerData } from "@/lib/server/hq-mapping";
import { PageHeader } from "@/components/admin";
import { BooksNav } from "@/components/hq/BooksNav";
import { ActionForm } from "@/components/FormMessage";
import { AccountPick, type PickAccount } from "@/components/hq/AccountPick";
import { saveMapping, saveItemGroup, deleteItemGroup, saveAssetClass, deleteAssetClass } from "@/lib/server/actions/hq-mapping";
import { MAPPING, fitsKey } from "@/lib/hq/mapping";
import type { HqAssetClass, HqItemGroup } from "@prisma/client";

export const metadata = { title: "Account mapping" };

function GroupFields({ g, accounts, defaultOf }: { g?: HqItemGroup; accounts: PickAccount[]; defaultOf: (key: string) => string }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {g && <input type="hidden" name="id" value={g.id} />}
      <label className="block"><span className="label">Name</span><input name="name" className="input" defaultValue={g?.name} required maxLength={80} placeholder="e.g. CCTV and networking" /></label>
      <label className="block"><span className="label">Arabic name (optional)</span><input name="nameAr" dir="rtl" lang="ar" className="input" defaultValue={g?.nameAr ?? ""} maxLength={80} /></label>
      <AccountPick name="incomeAccountId" label="Sales go to" kind="income" accounts={accounts} value={g?.incomeAccountId} defaultLabel="by item type" />
      <AccountPick name="purchaseAccountId" label="Purchases go to (not stock)" kind="purchase" accounts={accounts} value={g?.purchaseAccountId} defaultLabel={defaultOf("PURCHASES")} />
      <AccountPick name="stockAccountId" label="Inventory account" kind="stock" accounts={accounts} value={g?.stockAccountId} defaultLabel={defaultOf("STOCK")} />
      <AccountPick name="cogsAccountId" label="Cost of goods sold" kind="cogs" accounts={accounts} value={g?.cogsAccountId} defaultLabel={defaultOf("COGS")} />
    </div>
  );
}

function ClassFields({ c, accounts, defaultOf }: { c?: HqAssetClass; accounts: PickAccount[]; defaultOf: (key: string) => string }) {
  const fixed = accounts.filter((a) => a.type === "ASSET" && !a.isBank && a.code < "1000");
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {c && <input type="hidden" name="id" value={c.id} />}
      <label className="block"><span className="label">Name</span><input name="name" className="input" defaultValue={c?.name} required maxLength={80} placeholder="e.g. Computer equipment" /></label>
      <label className="block"><span className="label">Useful life in months (optional)</span><input name="lifeMonths" className="input" inputMode="numeric" defaultValue={c?.lifeMonths ?? ""} placeholder="e.g. 36" /></label>
      <label className="block"><span className="label">Cost account</span>
        <select name="costAccountId" className="input" defaultValue={c?.costAccountId ?? ""} required><option value="">Choose…</option>{fixed.filter((a) => !/depreciation/i.test(a.name)).map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}</select>
      </label>
      <label className="block"><span className="label">Accumulated depreciation account</span>
        <select name="depAccountId" className="input" defaultValue={c?.depAccountId ?? ""} required><option value="">Choose…</option>{fixed.filter((a) => /depreciation/i.test(a.name)).map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}</select>
      </label>
      <AccountPick name="expenseAccountId" label="Depreciation charge" kind="depreciation" accounts={accounts} value={c?.expenseAccountId} defaultLabel={defaultOf("DEPRECIATION")} />
      <AccountPick name="disposalAccountId" label="Profit or loss on disposal" kind="disposal" accounts={accounts} value={c?.disposalAccountId} defaultLabel={defaultOf("ASSET_DISPOSAL")} />
    </div>
  );
}

export default async function AccountMapping() {
  const h = await requireHq("accounts.view");
  const edit = h.can("accounts.edit");
  const pick = await mappingPickerData(); // opens the books (the chart) first if they're new
  const [keys, groups, classes, counts] = await Promise.all([
    hqKeyAccounts(),
    db.hqItemGroup.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { items: true } } } }),
    db.hqAssetClass.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { assets: true } } } }),
    Promise.all([
      db.hqItem.count({ where: { OR: [{ incomeAccountId: { not: null } }, { purchaseAccountId: { not: null } }, { stockAccountId: { not: null } }, { cogsAccountId: { not: null } }] } }),
      db.hqItem.count({ where: { groupId: { not: null } } }),
      db.hqClient.count({ where: { receivableAccountId: { not: null } } }),
      db.hqSupplier.count({ where: { OR: [{ payableAccountId: { not: null } }, { expenseAccountId: { not: null } }] } }),
      db.hqWarehouse.count({ where: { stockAccountId: { not: null } } }),
    ]),
  ]);
  const [ownItems, groupedItems, ownClients, ownSuppliers, ownPlaces] = counts;
  const sections = (
    <>
            {MAPPING.map((section) => (
              <section key={section.title} className="card">
                <h2 className="mb-3 font-semibold">{section.title}</h2>
                <div className="grid gap-3 md:grid-cols-2">
                  {section.rows.map((row) => {
                    const current = keys.get(row.key) ?? "";
                    const options = pick.all.filter((a) => fitsKey(row.key, a) || a.id === current);
                    return (
                      <label key={row.key} className="block">
                        <span className="label">{row.label}</span>
                        <select name={`map_${row.key}`} className="input" defaultValue={current} disabled={!edit}>
                          {!current && <option value="">Not set</option>}
                          {options.map((a) => <option key={a.id} value={a.id}>{a.code} {a.name}</option>)}
                        </select>
                        {row.help && <span className="mt-0.5 block text-xs text-slate-500">{row.help}</span>}
                      </label>
                    );
                  })}
                </div>
              </section>
            ))}
    </>
  );
  return (
    <div>
      <PageHeader title="Account mapping" sub="Where every automatic posting goes in the ledger: sales, purchases, stock, VAT, bank, payroll and fixed assets. Items, groups, clients, suppliers, warehouses and asset classes can each have their own accounts; anything left on Default uses the accounts here." />
      <BooksNav current="/platform/accounts/mapping" />
      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          {edit
            ? <ActionForm action={saveMapping} className="space-y-6" submit="Save account mapping">{sections}</ActionForm>
            : <div className="space-y-6">{sections}</div>}
        </div>

        <div className="space-y-4">
          <div className="card text-sm">
            <h2 className="mb-2 font-semibold">Accounts of their own</h2>
            <p className="mb-2 text-slate-600">These win over the defaults. Change them on each record.</p>
            <ul className="space-y-1">
              <li><Link className="underline" href="/platform/catalogue">Items</Link>: {ownItems} with their own accounts, {groupedItems} in a group</li>
              <li><Link className="underline" href="/platform/clients">Clients</Link>: {ownClients} with their own receivable account</li>
              <li><Link className="underline" href="/platform/suppliers">Suppliers</Link>: {ownSuppliers} with their own payable or cost account</li>
              <li><Link className="underline" href="/platform/stock/warehouses">Warehouses and branches</Link>: {ownPlaces} with their own inventory account</li>
              <li><Link className="underline" href="/platform/accounts/assets">Fixed assets</Link>: by asset class, below</li>
              <li>Bank lines: by the account you pick or the <Link className="underline" href="/platform/bank">bank rules</Link></li>
              <li>Expense claims: by the account on each line</li>
            </ul>
            <p className="mt-3 text-xs text-slate-500">
              Sales: item, then its group, then the default for its type. Purchases: item, group, supplier, then Purchases. Inventory: item, warehouse, group, then Inventory. Cost of goods sold: item, group, then the default.
              Changes apply to new postings; what&apos;s already in the books stays where it was posted. Money received or paid against an invoice or bill clears the account that invoice or bill used. If you move a default that already holds a balance (inventory, VAT, payroll), post a journal to move the balance too.
            </p>
          </div>

          <div className="card">
            <h2 className="mb-2 font-semibold">Item groups</h2>
            <div className="space-y-2">
              {groups.map((g) => (
                <details key={g.id} className="rounded-lg border border-slate-200 p-2">
                  <summary className="cursor-pointer text-sm"><b>{g.name}</b> <span className="text-slate-500">· {g._count.items} item{g._count.items === 1 ? "" : "s"}</span></summary>
                  {edit ? (
                    <>
                      <ActionForm action={saveItemGroup} className="mt-2 space-y-2" submit="Save"><GroupFields g={g} accounts={pick.all} defaultOf={pick.defaultOf} /></ActionForm>
                      <form action={deleteItemGroup} className="mt-2"><input type="hidden" name="id" value={g.id} /><button className="text-xs text-red-600">Delete group (its items use the defaults)</button></form>
                    </>
                  ) : (
                    <p className="mt-2 text-xs text-slate-600">Sales {g.incomeAccountId ? pick.label(g.incomeAccountId) : "by type"} · purchases {pick.label(g.purchaseAccountId ?? keys.get("PURCHASES"))} · inventory {pick.label(g.stockAccountId ?? keys.get("STOCK"))} · cost of sales {pick.label(g.cogsAccountId ?? keys.get("COGS"))}</p>
                  )}
                </details>
              ))}
              {!groups.length && <p className="text-sm text-slate-500">No groups yet.</p>}
            </div>
            {edit && (
              <details className="mt-3">
                <summary className="cursor-pointer text-sm font-medium text-violet-700">Add a group</summary>
                <ActionForm action={saveItemGroup} className="mt-2 space-y-2" submit="Add group" reset><GroupFields accounts={pick.all} defaultOf={pick.defaultOf} /></ActionForm>
              </details>
            )}
          </div>

          <div className="card">
            <h2 className="mb-2 font-semibold">Fixed asset classes</h2>
            <div className="space-y-2">
              {classes.map((c) => (
                <details key={c.id} className="rounded-lg border border-slate-200 p-2">
                  <summary className="cursor-pointer text-sm"><b>{c.name}</b> <span className="text-slate-500">· {c._count.assets} asset{c._count.assets === 1 ? "" : "s"}</span></summary>
                  {edit ? (
                    <>
                      <ActionForm action={saveAssetClass} className="mt-2 space-y-2" submit="Save"><ClassFields c={c} accounts={pick.all} defaultOf={pick.defaultOf} /></ActionForm>
                      <form action={deleteAssetClass} className="mt-2"><input type="hidden" name="id" value={c.id} /><button className="text-xs text-red-600">Delete class (its assets keep their accounts)</button></form>
                    </>
                  ) : (
                    <p className="mt-2 text-xs text-slate-600">Cost {pick.label(c.costAccountId)} · depreciation {pick.label(c.depAccountId)} · charge {pick.label(c.expenseAccountId ?? keys.get("DEPRECIATION"))}</p>
                  )}
                </details>
              ))}
              {!classes.length && <p className="text-sm text-slate-500">No classes yet. Assets use the accounts chosen on each one.</p>}
            </div>
            {edit && (
              <details className="mt-3">
                <summary className="cursor-pointer text-sm font-medium text-violet-700">Add a class</summary>
                <ActionForm action={saveAssetClass} className="mt-2 space-y-2" submit="Add class" reset><ClassFields accounts={pick.all} defaultOf={pick.defaultOf} /></ActionForm>
              </details>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
