import Link from "next/link";
import { db } from "@/lib/server/db";
import { requireHq, latestRates } from "@/lib/server/hq";
import { PageHeader } from "@/components/admin";
import { ReceiptForm } from "@/components/hq/ReceiptForm";
import { saveReceipt } from "@/lib/server/actions/hq-orders";
import { currenciesFrom } from "@/lib/hq/money";
import { baseCurrency } from "@/lib/hq/base";
import { londonDate } from "@/lib/dates";

export const metadata = { title: "Receive goods" };

export default async function Receive({ searchParams }: { searchParams: Promise<{ opening?: string }> }) {
  await requireHq("stock.edit");
  const opening = (await searchParams).opening === "1";
  const [items, suppliers, rates] = await Promise.all([
    db.hqItem.findMany({ where: { trackStock: true, active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, sku: true, serialized: true, costMinor: true, currency: true, avgCostMinor: true } }),
    db.hqSupplier.findMany({ where: { archived: false }, orderBy: { name: "asc" }, select: { id: true, name: true, currency: true } }),
    latestRates(),
  ]);
  return (
    <div>
      <Link href="/platform/stock" className="text-sm text-slate-500">← Stock</Link>
      <PageHeader title={opening ? "Opening stock" : "Receive goods"} sub={opening
        ? "Stock already on the shelf when you started using these books. It goes into stock at the cost you enter, against retained earnings."
        : "Goods that arrived from a supplier. They go into stock now; when the supplier's bill comes, put its lines on the “Goods received, not yet billed” account."} />
      {items.length
        ? <ReceiptForm action={saveReceipt} items={items} suppliers={suppliers} currencies={currenciesFrom(baseCurrency())} base={baseCurrency()} rates={rates} opening={opening} date={londonDate()} />
        : <p className="card text-sm text-slate-600">No stock items yet. Switch on “Keep stock” for an item in the <Link href="/platform/catalogue" className="text-violet-700">catalogue</Link> first.</p>}
    </div>
  );
}
