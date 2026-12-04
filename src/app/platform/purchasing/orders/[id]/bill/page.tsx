import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/server/db";
import { requireHq, rateFor } from "@/lib/server/hq";
import { PageHeader } from "@/components/admin";
import { PoBillForm, type PoBillRow } from "@/components/hq/PoBillForm";
import { billPo } from "@/lib/server/actions/hq-purchasing";
import { purchasingRules } from "@/lib/server/hq-purchasing";
import { fmtQty } from "@/lib/hq/stock";
import { minorToInput } from "@/lib/hq/money";
import { baseCurrency } from "@/lib/hq/base";
import { addDays, londonDate } from "@/lib/dates";

export const metadata = { title: "Supplier's bill for a purchase order" };

export default async function BillPo({ params }: { params: Promise<{ id: string }> }) {
  const h = await requireHq("accounts.edit");
  if (!h.can("purchasing.edit")) redirect("/platform/purchasing/orders");
  const { id } = await params;
  const o = await db.hqPurchaseOrder.findUnique({ where: { id }, include: { supplier: true, lines: { orderBy: { position: "asc" } } } });
  if (!o) notFound();
  if (["DRAFT", "AWAITING_APPROVAL", "CANCELLED"].includes(o.status)) redirect(`/platform/purchasing/orders/${id}`);
  const [{ tolerancePct }, rate] = await Promise.all([purchasingRules(), rateFor(o.currency)]);
  const rows: PoBillRow[] = o.lines.filter((l) => Number(l.billedQty) < Number(l.quantity)).map((l) => ({
    poLineId: l.id, name: l.description.split("\n")[0], ordered: Number(fmtQty(l.quantity)), received: Number(fmtQty(l.receivedQty)), billed: Number(fmtQty(l.billedQty)),
    unit: minorToInput(l.unitMinor, o.currency), poUnitMinor: l.unitMinor, taxPct: o.vatTreatment === "REVERSE_CHARGE" ? 0 : Number(l.taxPct),
  }));
  return (
    <div>
      <Link href={`/platform/purchasing/orders/${o.id}`} className="text-sm text-slate-500">← Order {o.number}</Link>
      <PageHeader title="Supplier's bill" sub={`${o.supplier.name} · order ${o.number}. Enter what the bill charges; it's checked against what was ordered and received.`} />
      <PoBillForm action={billPo} poId={o.id} rows={rows} currency={o.currency} base={baseCurrency()} rate={rate && o.currency !== baseCurrency() ? String(rate) : ""}
        date={londonDate()} due={addDays(londonDate(), 30)} tolerancePct={tolerancePct} />
    </div>
  );
}
