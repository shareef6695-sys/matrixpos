import { requireAdmin } from "@/lib/server/auth";
import { orgFormat } from "@/lib/server/region";
import { db } from "@/lib/server/db";
import { PageHeader } from "@/components/admin";
import { saveCustomer, eraseCustomer } from "@/lib/server/actions/admin";
import { getT } from "@/lib/i18n/server";

export const metadata = { title: "Customers" };

export default async function Customers({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const t = await getT();
  const s = await requireAdmin();
  const f = await orgFormat(s.orgId);
  const { q } = await searchParams;
  const [customers, settings] = await Promise.all([
    db.customer.findMany({
      where: { organizationId: s.orgId, ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }, { phone: { contains: q } }, { loyaltyCode: q.toUpperCase() }] } : {}) },
      include: { _count: { select: { sales: true } } }, orderBy: { createdAt: "desc" }, take: 200,
    }),
    db.orgSettings.findUnique({ where: { organizationId: s.orgId } }),
  ]);
  return (
    <div>
      <PageHeader title={t("Customers & loyalty")} sub={settings?.enableLoyalty ? `Customers earn ${settings.loyaltyPointsPerPound} point(s) per ${f.country.code === "GB" ? "£1" : `1 ${f.region.currency}`}` : "Loyalty is switched off in Settings"} />
      <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
        <div className="card overflow-x-auto p-0">
          <form className="flex gap-2 border-b border-slate-100 p-3"><input name="q" defaultValue={q} className="input max-w-xs" placeholder={t("Search")} /><button className="btn-secondary">{t("Search")}</button></form>
          <table className="table">
            <thead><tr><th>{t("Name")}</th><th>{t("Card")}</th><th>{t("Contact")}</th><th>{t("Marketing")}</th><th className="text-end">{t("Visits")}</th><th className="text-end">{t("Points")}</th><th /></tr></thead>
            <tbody>{customers.map((c) => (
              <tr key={c.id}><td className="font-medium">{c.name}</td><td className="font-mono text-xs">{c.loyaltyCode}</td><td className="text-xs">{c.email}<br />{c.phone}</td>
                <td>{c.marketingOptIn ? <span className="badge bg-emerald-100 text-emerald-800">{t("Opted in")}</span> : <span className="badge bg-slate-100 text-slate-500">{t("No")}</span>}</td>
                <td className="text-end">{c._count.sales}</td><td className="text-end font-semibold">{c.points}</td>
                <td><form action={eraseCustomer}><input type="hidden" name="id" value={c.id} /><button className="text-xs text-red-600" title={t("Erase personal data (UK GDPR)")}>{t("Erase")}</button></form></td></tr>
            ))}</tbody>
          </table>
        </div>
        <div id="new" className="card h-fit scroll-mt-6">
          <h2 className="mb-3 font-semibold">{t("Add customer")}</h2>
          <form action={saveCustomer} className="space-y-2">
            <input name="name" className="input" placeholder={t("Name")} required />
            <input name="email" type="email" className="input" placeholder={t("Email")} />
            <input name="phone" className="input" placeholder={t("Mobile")} />
            <input name="loyaltyCode" className="input" placeholder={t("Card number (blank to generate)")} />
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="marketingOptIn" className="mt-1" /> {t("Customer agreed to receive marketing (record consent under UK GDPR / PECR)")}</label>
            <button className="btn-primary">{t("Add")}</button>
          </form>
        </div>
      </div>
    </div>
  );
}
