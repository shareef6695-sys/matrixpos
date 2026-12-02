import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/server/auth";
import { orgFormat } from "@/lib/server/region";
import { db } from "@/lib/server/db";
import { PageHeader } from "@/components/admin";
import { ReceiptView } from "@/components/ReceiptView";
import { ZatcaPanel } from "./ZatcaPanel";

import { voidSale } from "@/lib/server/actions/admin";
import { PrintButton } from "./PrintButton";
import { getT } from "@/lib/i18n/server";

export const metadata = { title: "Sale" };

export default async function SalePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ zatcaVoid?: string }> }) {
  const t = await getT();
  const s = await requireAdmin();
  const f = await orgFormat(s.orgId);
  const { id } = await params;
  const sp = await searchParams;
  const sale = await db.sale.findFirst({
    where: { id, organizationId: s.orgId },
    include: { lines: true, payments: true, vatLines: true, store: true, register: true, user: true, customer: true, zatca: { select: { status: true, qr: true, icv: true, messages: true, sentAt: true, attempts: true } } },
  });
  if (!sale) notFound();
  const org = await db.organization.findUnique({ where: { id: s.orgId } });
  const original = sale.originalSaleId ? await db.sale.findFirst({ where: { id: sale.originalSaleId, organizationId: s.orgId }, select: { id: true, receiptNo: true } }) : null;
  const refunds = await db.sale.findMany({ where: { originalSaleId: sale.id, organizationId: s.orgId }, select: { id: true, receiptNo: true, totalPence: true } });

  return (
    <div>
      <PageHeader title={`Receipt ${sale.receiptNo}`} sub={`${f.dateTime(sale.createdAt)} · ${sale.store.name} · ${sale.register.name} · ${sale.user.name}`}
        actions={<><PrintButton />{sale.status === "COMPLETED" && !sale.zatca && <form action={voidSale}><input type="hidden" name="id" value={sale.id} /><button className="btn-danger">{t("Void sale")}</button></form>}</>} />
      {sp.zatcaVoid && <div className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{t("This sale has a ZATCA e-invoice, which can't be voided. Refund it at the till instead, which issues a credit note.")}</div>}
      {sale.status === "VOIDED" && <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{t("This sale was voided and is excluded from reports.")}</div>}
      {original && <p className="mb-4 text-sm">{t("Refund of")} <Link className="text-brand-700" href={`/admin/sales/${original.id}`}>{original.receiptNo}</Link></p>}
      {refunds.length > 0 && <p className="mb-4 text-sm">{t("Refunds")}: {refunds.map((r) => <Link key={r.id} className="me-2 text-brand-700" href={`/admin/sales/${r.id}`}>{r.receiptNo} ({f.money(r.totalPence)})</Link>)}</p>}
      {sale.zatca && <ZatcaPanel saleId={sale.id} z={sale.zatca} when={sale.zatca.sentAt ? f.dateTime(sale.zatca.sentAt) : null} />}
      <div className="card max-w-sm p-0">
        <ReceiptView r={{
          region: f.region,
          seller: { name: org!.name, nameAr: org!.nameAr, vatNumber: org!.vatNumber, companyNo: org!.companyNo, footer: org!.receiptFooter },
          store: { name: sale.store.name, address: [sale.store.addressLine1, sale.store.addressLine2, sale.store.town, sale.store.postcode].filter(Boolean).join(", "), phone: sale.store.phone },
          registerName: sale.register.name, kind: sale.kind, receiptNo: sale.receiptNo, originalReceiptNo: original?.receiptNo, createdAt: sale.createdAt,
          lines: sale.lines, totalPence: sale.totalPence, discountPence: sale.discountPence, changePence: sale.changePence,
          payments: sale.payments, vat: sale.vatLines, cashier: sale.user.name, customer: sale.customer?.name, zatcaQr: sale.zatca?.qr,
        }} />
        {sale.ageVerified && <div className="no-print px-3 pb-3 text-xs text-slate-500">{t("Age verified at till")}</div>}
      </div>
    </div>
  );
}
