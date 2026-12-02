import Link from "next/link";
import { requireAdmin } from "@/lib/server/auth";
import { orgFormat } from "@/lib/server/region";
import { db } from "@/lib/server/db";
import { PageHeader, Empty } from "@/components/admin";
import { saveSupplier, createPurchaseOrder } from "@/lib/server/actions/admin";
import { getT } from "@/lib/i18n/server";

export const metadata = { title: "Suppliers & orders" };

const STATUS: Record<string, string> = { DRAFT: "bg-slate-100 text-slate-700", SENT: "bg-sky-100 text-sky-800", PARTIAL: "bg-amber-100 text-amber-800", RECEIVED: "bg-emerald-100 text-emerald-800", CANCELLED: "bg-red-100 text-red-700" };

export default async function Purchasing() {
  const t = await getT();
  const s = await requireAdmin();
  const f = await orgFormat(s.orgId);
  const [suppliers, stores, orders] = await Promise.all([
    db.supplier.findMany({ where: { organizationId: s.orgId }, include: { _count: { select: { products: true } } }, orderBy: { name: "asc" } }),
    db.store.findMany({ where: { organizationId: s.orgId }, orderBy: { name: "asc" } }),
    db.purchaseOrder.findMany({ where: { organizationId: s.orgId }, include: { supplier: true, store: true, _count: { select: { lines: true } } }, orderBy: { createdAt: "desc" }, take: 50 }),
  ]);
  return (
    <div>
      <PageHeader title={t("Suppliers & purchase orders")} />
      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <div id="new-order" className="card scroll-mt-6">
            <h2 className="mb-3 font-semibold">{t("Create a purchase order")}</h2>
            {suppliers.length === 0 ? <p className="text-sm text-slate-500">{t("Add a supplier first.")}</p> : (
              <form action={createPurchaseOrder} className="flex flex-wrap items-end gap-3">
                <div><label className="label">{t("Supplier")}</label><select name="supplierId" className="input">{suppliers.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
                <div><label className="label">{t("Deliver to")}</label><select name="storeId" className="input">{stores.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
                <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="all" /> {t("Include all their products (not just low stock)")}</label>
                <button className="btn-primary">{t("Create order")}</button>
              </form>
            )}
          </div>
          <div className="card overflow-x-auto p-0">
            {orders.length === 0 ? <div className="p-6"><Empty>{t("No purchase orders yet.")}</Empty></div> : (
              <table className="table">
                <thead><tr><th>{t("Ref")}</th><th>{t("Supplier")}</th><th>{t("Store")}</th><th>{t("Lines")}</th><th>{t("Created")}</th><th>{t("Status")}</th></tr></thead>
                <tbody>{orders.map((o) => (
                  <tr key={o.id}><td><Link href={`/admin/purchasing/${o.id}`} className="font-medium text-brand-700">{o.reference}</Link></td><td>{o.supplier.name}</td><td>{o.store.name}</td><td>{o._count.lines}</td><td>{f.date(o.createdAt)}</td><td><span className={`badge ${STATUS[o.status]}`}>{o.status.toLowerCase()}</span></td></tr>
                ))}</tbody>
              </table>
            )}
          </div>
        </div>
        <div className="space-y-4">
          <div id="new-supplier" className="card scroll-mt-6">
            <h2 className="mb-3 font-semibold">{t("Add supplier")}</h2>
            <form action={saveSupplier} className="space-y-2">
              <input name="name" className="input" placeholder={t("Name, e.g. Booker")} required />
              <input name="contactName" className="input" placeholder={t("Contact")} />
              <input name="email" type="email" className="input" placeholder={t("Orders email")} />
              <input name="phone" className="input" placeholder={t("Phone")} />
              <input name="accountNo" className="input" placeholder={t("Your account number")} />
              <button className="btn-primary">{t("Add supplier")}</button>
            </form>
          </div>
          {suppliers.map((x) => (
            <details key={x.id} id={`supplier-${x.id}`} className="card scroll-mt-6">
              <summary className="cursor-pointer font-medium">{x.name} <span className="text-xs text-slate-400">{x._count.products} products</span></summary>
              <form action={saveSupplier} className="mt-3 space-y-2">
                <input type="hidden" name="id" value={x.id} />
                <input name="name" className="input" defaultValue={x.name} />
                <input name="contactName" className="input" defaultValue={x.contactName ?? ""} placeholder={t("Contact")} />
                <input name="email" className="input" defaultValue={x.email ?? ""} placeholder={t("Email")} />
                <input name="phone" className="input" defaultValue={x.phone ?? ""} placeholder={t("Phone")} />
                <input name="accountNo" className="input" defaultValue={x.accountNo ?? ""} placeholder={t("Account no.")} />
                <button className="btn-secondary">{t("Save")}</button>
              </form>
            </details>
          ))}
        </div>
      </div>
    </div>
  );
}
