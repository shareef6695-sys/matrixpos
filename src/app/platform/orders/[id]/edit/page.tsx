import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { documentFormData, linesForForm, ymd } from "@/lib/server/hq-forms";
import { PageHeader } from "@/components/admin";
import { DocumentForm } from "@/components/hq/DocumentForm";
import { OrderExtra } from "@/components/hq/OrderExtra";
import { saveOrder } from "@/lib/server/actions/hq-orders";
import { baseCurrency } from "@/lib/hq/base";

export const metadata = { title: "Edit sales order" };

export default async function EditOrder({ params }: { params: Promise<{ id: string }> }) {
  await requireHq("orders.edit");
  const { id } = await params;
  const o = await db.hqSalesOrder.findUnique({ where: { id }, include: { lines: { orderBy: { position: "asc" } }, quote: { select: { number: true } }, _count: { select: { deliveries: true, invoices: true } } } });
  if (!o) notFound();
  if ((o.status !== "DRAFT" && o.status !== "CONFIRMED") || o._count.deliveries || o._count.invoices) redirect(`/platform/orders/${id}`);
  const data = await documentFormData();
  return (
    <div>
      <PageHeader title={`Edit sales order ${o.number}`} sub={o.quote ? `From quote ${o.quote.number}: lines and prices must stay as quoted. You can leave lines out or order less.` : undefined} />
      <DocumentForm kind="order" action={saveOrder} {...data} extra={<OrderExtra clientRef={o.clientRef} deliveryAddress={o.deliveryAddress} />} defaults={{
        id: o.id, clientId: o.clientId, title: o.title ?? "", currency: o.currency, perGbp: o.currency === baseCurrency() ? "" : String(Number(o.perGbp)),
        issueDate: ymd(o.orderDate)!, endDate: ymd(o.deliveryDate), notes: o.notes ?? "", terms: o.terms ?? "", lines: linesForForm(o.lines, o.currency),
      }} />
    </div>
  );
}
