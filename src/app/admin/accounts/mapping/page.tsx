import { requireAdmin } from "@/lib/server/auth";
import { ensureChart } from "@/lib/server/accounting";
import { PageHeader } from "@/components/admin";
import { ActionForm } from "@/components/FormMessage";
import { saveShopMapping, saveCategoryAccounts, saveSupplierAccounts } from "@/lib/server/actions/accounts";
import { SHOP_MAPPING, shopFitsKey } from "@/lib/accounting/mapping";
import { AccountsTabs } from "../Tabs";
import { db } from "@/lib/server/db";
import { getT } from "@/lib/i18n/server";

export const metadata = { title: "Account mapping" };

export default async function ShopAccountMapping() {
  const t = await getT();
  const s = await requireAdmin();
  await ensureChart(s.orgId);
  const owner = s.role === "OWNER";
  const [accounts, categories, suppliers] = await Promise.all([
    db.ledgerAccount.findMany({ where: { organizationId: s.orgId, archived: false }, orderBy: { code: "asc" } }),
    db.category.findMany({ where: { organizationId: s.orgId }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], include: { _count: { select: { products: true } } } }),
    db.supplier.findMany({ where: { organizationId: s.orgId }, orderBy: { name: "asc" } }),
  ]);
  const label = (a: { code: string; name: string }) => `${a.code} ${a.name}`;
  const holder = (k: string) => accounts.find((a) => a.systemKey === k);
  const income = accounts.filter((a) => a.type === "INCOME"), expense = accounts.filter((a) => a.type === "EXPENSE");
  const spend = accounts.filter((a) => !a.isBank && (a.type === "EXPENSE" || a.type === "ASSET"));
  const sales = holder("SALES"), cost = holder("COST_OF_SALES");
  return (
    <div>
      <PageHeader title={t("Account mapping")} sub={t("Where each sale, refund, stock movement, bill and till cash movement goes in your books. Products and categories can have their own sales and cost of sales accounts.")} />
      <AccountsTabs current="/admin/accounts/mapping" />
      <div className="grid gap-6 xl:grid-cols-2">
        <div className="space-y-6">
          <div className="card">
            <h2 className="mb-1 font-semibold">{t("Default accounts")}</h2>
            <p className="mb-3 text-sm text-slate-500">{t("Each account can hold one of these. Add an account under Chart of accounts to use a new one.")}</p>
            {owner ? (
              <ActionForm action={saveShopMapping} className="space-y-4" submit={t("Save account mapping")}>
                {SHOP_MAPPING.map((section) => (
                  <fieldset key={section.title} className="grid gap-3 sm:grid-cols-2">
                    <legend className="mb-1 text-sm font-semibold text-slate-700">{t(section.title)}</legend>
                    {section.rows.map((row) => {
                      const current = holder(row.key);
                      const options = accounts.filter((a) => a.id === current?.id || (!a.systemKey && shopFitsKey(row.key, a)));
                      return (
                        <label key={row.key} className="block">
                          <span className="label">{t(row.label)}</span>
                          <select name={`map_${row.key}`} className="input" defaultValue={current?.id ?? ""}>
                            {!current && <option value="">{t("Not set")}</option>}
                            {options.map((a) => <option key={a.id} value={a.id}>{label(a)}</option>)}
                          </select>
                          {row.help && <span className="mt-0.5 block text-xs text-slate-500">{t(row.help)}</span>}
                        </label>
                      );
                    })}
                  </fieldset>
                ))}
              </ActionForm>
            ) : (
              <ul className="space-y-1 text-sm">{SHOP_MAPPING.flatMap((x) => x.rows).map((r) => <li key={r.key}>{t(r.label)}: <b>{holder(r.key) ? label(holder(r.key)!) : t("Not set")}</b></li>)}</ul>
            )}
            <p className="mt-3 text-xs text-slate-500">{t("Changes apply to new postings. What's already in the books stays where it was posted; if you move an account that holds a balance, post a journal to move the balance too.")}</p>
          </div>
        </div>
        <div className="space-y-6">
          <div className="card">
            <h2 className="mb-1 font-semibold">{t("Categories")}</h2>
            <p className="mb-3 text-sm text-slate-500">{t("Products in a category post here unless the product has its own accounts (on the product's page).")}</p>
            {categories.length ? (
              <ActionForm action={saveCategoryAccounts} className="space-y-3" submit={t("Save category accounts")}>
                <div className="overflow-x-auto">
                  <table className="table">
                    <thead><tr><th>{t("Category")}</th><th>{t("Sales go to")}</th><th>{t("Cost of sales goes to")}</th></tr></thead>
                    <tbody>
                      {categories.map((c) => (
                        <tr key={c.id}>
                          <td><span className="badge text-white" style={{ background: c.color }}>{c.name}</span> <span className="text-xs text-slate-500">{c._count.products}</span></td>
                          <td><select name={`sales_${c.id}`} className="input" defaultValue={c.salesAccountId ?? ""}><option value="">{t("Default: {account}", { account: sales ? label(sales) : "" })}</option>{income.map((a) => <option key={a.id} value={a.id}>{label(a)}</option>)}</select></td>
                          <td><select name={`cost_${c.id}`} className="input" defaultValue={c.costAccountId ?? ""}><option value="">{t("Default: {account}", { account: cost ? label(cost) : "" })}</option>{expense.map((a) => <option key={a.id} value={a.id}>{label(a)}</option>)}</select></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </ActionForm>
            ) : <p className="text-sm text-slate-500">{t("No categories yet. Add them on the Products page.")}</p>}
          </div>
          <div className="card">
            <h2 className="mb-1 font-semibold">{t("Suppliers")}</h2>
            <p className="mb-3 text-sm text-slate-500">{t("A new bill from a supplier starts on this account.")}</p>
            {suppliers.length ? (
              <ActionForm action={saveSupplierAccounts} className="space-y-3" submit={t("Save supplier accounts")}>
                <div className="grid gap-2 sm:grid-cols-2">
                  {suppliers.map((x) => (
                    <label key={x.id} className="block">
                      <span className="label">{x.name}</span>
                      <select name={`bill_${x.id}`} className="input" defaultValue={x.billAccountId ?? ""}><option value="">{t("Choose on each bill")}</option>{spend.map((a) => <option key={a.id} value={a.id}>{a.systemKey === "STOCK" ? t("Stock bought for resale") : label(a)}</option>)}</select>
                    </label>
                  ))}
                </div>
              </ActionForm>
            ) : <p className="text-sm text-slate-500">{t("No suppliers yet.")}</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
