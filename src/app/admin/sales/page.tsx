import Link from "next/link";
import { requireAdmin } from "@/lib/server/auth";
import { orgFormat } from "@/lib/server/region";
import { db } from "@/lib/server/db";
import { PageHeader, StoreTabs, Empty } from "@/components/admin";
import { getT } from "@/lib/i18n/server";

export const metadata = { title: "Sales" };

export default async function Sales({ searchParams }: { searchParams: Promise<{ store?: string; from?: string; to?: string; q?: string }> }) {
  const t = await getT();
  const s = await requireAdmin();
  const f = await orgFormat(s.orgId);
  const sp = await searchParams;
  const from = sp.from || f.today();
  const to = sp.to || from;
  const stores = await db.store.findMany({ where: { organizationId: s.orgId }, orderBy: { name: "asc" } });
  const sales = await db.sale.findMany({
    where: { organizationId: s.orgId, ...(sp.store ? { storeId: sp.store } : {}), ...(sp.q ? { receiptNo: { contains: sp.q.toUpperCase() } } : { createdAt: f.range(from, to) }) },
    include: { store: { select: { name: true } }, user: { select: { name: true } }, payments: { select: { method: true } } },
    orderBy: { createdAt: "desc" }, take: 500,
  });
  const total = sales.filter((x) => x.status === "COMPLETED").reduce((a, x) => a + x.totalPence, 0);
  return (
    <div>
      <PageHeader title={t("Sales")} sub={`${sales.length} transactions · ${f.money(total)}`} actions={<a className="btn-secondary" href={`/api/admin/export?type=sales&from=${from}&to=${to}`}>{t("Export CSV")}</a>} />
      <StoreTabs stores={stores} current={sp.store} base="/admin/sales" extra={`from=${from}&to=${to}`} />
      <form className="mb-4 flex flex-wrap items-end gap-2">
        {sp.store && <input type="hidden" name="store" value={sp.store} />}
        <div><label className="label">{t("From")}</label><input type="date" name="from" defaultValue={from} className="input" /></div>
        <div><label className="label">{t("To")}</label><input type="date" name="to" defaultValue={to} className="input" /></div>
        <div><label className="label">{t("Receipt no.")}</label><input name="q" defaultValue={sp.q} className="input" placeholder="LDN1-1-000123" /></div>
        <button className="btn-secondary">{t("Show")}</button>
      </form>
      <div className="card overflow-x-auto p-0">
        {sales.length === 0 ? <div className="p-6"><Empty>{t("No sales in this period.")}</Empty></div> : (
          <table className="table">
            <thead><tr><th>{t("Receipt")}</th><th>{t("Time")}</th><th>{t("Store")}</th><th>{t("Cashier")}</th><th>{t("Paid by")}</th><th className="text-end">{t("Total")}</th></tr></thead>
            <tbody>{sales.map((x) => (
              <tr key={x.id} className={x.status === "VOIDED" ? "opacity-50 line-through" : ""}>
                <td><Link href={`/admin/sales/${x.id}`} className="font-mono text-brand-700">{x.receiptNo}</Link>{x.kind === "REFUND" && <span className="badge ms-2 bg-red-100 text-red-700">{t("Refund")}</span>}</td>
                <td>{f.dateTime(x.createdAt)}</td><td>{x.store.name}</td><td>{x.user.name}</td>
                <td className="text-xs">{[...new Set(x.payments.map((p) => p.method.replace("_", " ").toLowerCase()))].join(", ")}</td>
                <td className="text-end font-semibold">{f.money(x.totalPence)}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>
    </div>
  );
}
