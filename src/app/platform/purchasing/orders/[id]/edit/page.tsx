import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { purchaseFormData, ymd } from "@/lib/server/hq-forms";
import { PageHeader } from "@/components/admin";
import { PurchaseForm } from "@/components/hq/PurchaseForm";
import { savePo } from "@/lib/server/actions/hq-purchasing";
import { purchaseLinesForForm } from "@/lib/hq/purchase-form";
import { baseCurrency } from "@/lib/hq/base";

export const metadata = { title: "Edit purchase order" };

export default async function EditPo({ params }: { params: Promise<{ id: string }> }) {
  await requireHq("purchasing.edit");
  const { id } = await params;
  const o = await db.hqPurchaseOrder.findUnique({ where: { id }, include: { lines: { orderBy: { position: "asc" } } } });
  if (!o) notFound();
  if (o.status !== "DRAFT") redirect(`/platform/purchasing/orders/${id}`);
  const data = await purchaseFormData();
  return (
    <div>
      <PageHeader title={`Edit purchase order ${o.number}`} />
      <PurchaseForm kind="order" action={savePo} {...data} defaults={{
        id: o.id, requestId: o.requestId ?? undefined, supplierId: o.supplierId, date: ymd(o.orderDate), expectedDate: ymd(o.expectedDate), deliverTo: o.deliverTo ?? "",
        currency: o.currency, perGbp: o.currency === baseCurrency() ? "" : String(Number(o.perGbp)), notes: o.notes ?? "", terms: o.terms ?? "", vatTreatment: o.vatTreatment,
        lines: purchaseLinesForForm(o.lines, o.currency),
      }} />
    </div>
  );
}
