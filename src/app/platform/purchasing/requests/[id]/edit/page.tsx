import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { purchaseFormData, ymd } from "@/lib/server/hq-forms";
import { PageHeader } from "@/components/admin";
import { PurchaseForm } from "@/components/hq/PurchaseForm";
import { saveRequest } from "@/lib/server/actions/hq-purchasing";
import { purchaseLinesForForm } from "@/lib/hq/purchase-form";
import { baseCurrency } from "@/lib/hq/base";

export const metadata = { title: "Edit purchase request" };

export default async function EditRequest({ params }: { params: Promise<{ id: string }> }) {
  await requireHq("purchasing.request");
  const { id } = await params;
  const r = await db.hqPurchaseRequest.findUnique({ where: { id }, include: { lines: { orderBy: { position: "asc" } } } });
  if (!r) notFound();
  if (r.status !== "DRAFT" && r.status !== "REJECTED") redirect(`/platform/purchasing/requests/${id}`);
  const data = await purchaseFormData();
  return (
    <div>
      <PageHeader title={`Edit request ${r.number}`} />
      <PurchaseForm kind="request" action={saveRequest} {...data} defaults={{
        id: r.id, title: r.title, reason: r.reason ?? "", supplierId: r.supplierId ?? "", neededBy: ymd(r.neededBy), currency: r.currency,
        perGbp: r.currency === baseCurrency() ? "" : String(Number(r.perGbp)), lines: purchaseLinesForForm(r.lines, r.currency),
      }} />
    </div>
  );
}
