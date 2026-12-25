import Link from "next/link";
import { requireAdmin } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { orgFormat } from "@/lib/server/region";
import { zatcaAttentionWhere } from "@/lib/server/zatca";
import { PageHeader } from "@/components/admin";
import { getT } from "@/lib/i18n/server";

export const metadata = { title: "ZATCA e-invoices to check" };

/** E-invoices ZATCA rejected, or that still haven't reached it long after the sale. */
export default async function ZatcaAttention() {
  const t = await getT();
  const s = await requireAdmin();
  const f = await orgFormat(s.orgId);
  const rows = await db.zatcaInvoice.findMany({
    where: zatcaAttentionWhere(s.orgId), orderBy: { sale: { createdAt: "asc" } }, take: 200,
    select: { saleId: true, status: true, messages: true, sale: { select: { receiptNo: true, createdAt: true, totalPence: true } } },
  });
  return (
    <div>
      <PageHeader title={t("ZATCA e-invoices to check")} sub={t("Open each sale to see the cause and send it again. ZATCA wants invoices within 24 hours of the sale.")} actions={<Link href="/admin/sales" className="btn-secondary">{t("Back")}</Link>} />
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>{t("Receipt")}</th><th>{t("Date")}</th><th>{t("Total")}</th><th>{t("Status")}</th></tr></thead>
          <tbody>
            {rows.map((r) => {
              const m = (r.messages ?? {}) as { error?: string; errors?: { code: string; message: string }[] };
              const why = m.errors?.[0] ? `${m.errors[0].code}: ${m.errors[0].message}` : m.error;
              return (
                <tr key={r.saleId}>
                  <td><Link href={`/admin/sales/${r.saleId}`} className="font-semibold text-brand-700"><bdi>{r.sale.receiptNo}</bdi></Link></td>
                  <td>{f.dateTime(r.sale.createdAt)}</td>
                  <td>{f.money(r.sale.totalPence)}</td>
                  <td><span className={r.status === "REJECTED" ? "font-semibold text-red-700" : "font-semibold text-amber-800"}>{r.status === "REJECTED" ? t("Rejected by ZATCA") : t("Not sent yet")}</span>{why && <div className="max-w-md text-xs text-slate-500">{why}</div>}</td>
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan={4} className="text-slate-500">{t("Nothing to check.")}</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
