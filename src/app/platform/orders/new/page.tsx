import { requireHq } from "@/lib/server/hq";
import { documentFormData } from "@/lib/server/hq-forms";
import { PageHeader } from "@/components/admin";
import { DocumentForm } from "@/components/hq/DocumentForm";
import { OrderExtra } from "@/components/hq/OrderExtra";
import { saveOrder } from "@/lib/server/actions/hq-orders";
import { londonDate } from "@/lib/dates";
import Link from "next/link";
import { salesFromQuote } from "@/lib/server/hq-chain";

export const metadata = { title: "New sales order" };

export default async function NewOrder({ searchParams }: { searchParams: Promise<{ client?: string }> }) {
  await requireHq("orders.edit");
  const { client } = await searchParams;
  if (await salesFromQuote()) return (
    <div>
      <PageHeader title="New sales order" sub="Sales orders come from the quote the client accepted." />
      <div className="card max-w-2xl text-sm">
        <p>Every sale follows the accepted quote: quote → sales order → delivery note → invoice. Open the client&apos;s accepted quote and choose <b>Turn into sales order</b>; the order keeps the quote&apos;s lines and prices.</p>
        <div className="mt-3 flex gap-2"><Link href="/platform/quotes?f=ACCEPTED" className="btn-primary">Accepted quotes</Link><Link href={client ? `/platform/quotes/new?client=${client}` : "/platform/quotes/new"} className="btn-secondary">New quote</Link></div>
      </div>
    </div>
  );
  const data = await documentFormData();
  return (
    <div>
      <PageHeader title="New sales order" sub="Goods on the order go out on delivery notes; services can be invoiced straight away." />
      <DocumentForm kind="order" action={saveOrder} {...data} extra={<OrderExtra />} defaults={{ clientId: client, issueDate: londonDate() }} />
    </div>
  );
}
