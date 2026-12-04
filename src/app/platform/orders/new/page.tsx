import { requireHq } from "@/lib/server/hq";
import { documentFormData } from "@/lib/server/hq-forms";
import { PageHeader } from "@/components/admin";
import { DocumentForm } from "@/components/hq/DocumentForm";
import { OrderExtra } from "@/components/hq/OrderExtra";
import { saveOrder } from "@/lib/server/actions/hq-orders";
import { londonDate } from "@/lib/dates";

export const metadata = { title: "New sales order" };

export default async function NewOrder({ searchParams }: { searchParams: Promise<{ client?: string }> }) {
  await requireHq("orders.edit");
  const { client } = await searchParams;
  const data = await documentFormData();
  return (
    <div>
      <PageHeader title="New sales order" sub="Goods on the order go out on delivery notes; services can be invoiced straight away." />
      <DocumentForm kind="order" action={saveOrder} {...data} extra={<OrderExtra />} defaults={{ clientId: client, issueDate: londonDate() }} />
    </div>
  );
}
