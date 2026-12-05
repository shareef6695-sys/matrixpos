import Link from "next/link";
import { db } from "@/lib/server/db";
import { requireHq, latestRates } from "@/lib/server/hq";
import { PageHeader } from "@/components/admin";
import { ReceiptForm } from "@/components/hq/ReceiptForm";
import { saveReceipt } from "@/lib/server/actions/hq-orders";
import { currenciesFrom } from "@/lib/hq/money";
import { baseCurrency } from "@/lib/hq/base";
import { londonDate } from "@/lib/dates";
import { warehouseOptions } from "@/lib/server/hq-stock";

export const metadata = { title: "Receive goods" };

export default async function Receive({ searchParams }: { searchParams: Promise<{ opening?: string; w?: string }> }) {
  await requireHq("stock.edit");
  const sp = await searchParams;
  const opening = sp.opening === "1";
  const [items, suppliers, rates] = await Promise.all([
    db.hqItem.findMany({ where: { trackStock: true, active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, sku: true, serialized: true, costMinor: true, currency: true, avgCostMinor: true } }),
    db.hqSupplier.findMany({ where: { archived: false }, orderBy: { name: "asc" }, select: { id: true, name: true, currency: true } }),
    latestRates(),
  ]);
  const places = await warehouseOptions();
  return (
    <div>
      <Link href="/platform/stock" className="text-sm text-slate-500">← Stock</Link>
      <PageHeader title={opening ? "Opening stock" : "Receive goods"} sub={opening
        ? "Stock already on the shelf when you started using these books. It goes into stock at the cost you enter, against retained earnings."
        : "Goods that arrived from a supplier. They go into stock now; when the supplier's bill comes, put its lines on the “Goods received, not yet billed” account."} />
      {/* New items can be added from the item list on each line. */}
      <ReceiptForm action={saveReceipt} items={items} suppliers={suppliers} currencies={currenciesFrom(baseCurrency())} base={baseCurrency()} rates={rates} opening={opening} date={londonDate()} places={places} place={sp.w} />
    </div>
  );
}
