import Link from "next/link";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { purchaseFormData } from "@/lib/server/hq-forms";
import { PageHeader } from "@/components/admin";
import { PurchaseForm } from "@/components/hq/PurchaseForm";
import { savePo } from "@/lib/server/actions/hq-purchasing";
import { purchaseLinesForForm } from "@/lib/hq/purchase-form";
import { baseCurrency } from "@/lib/hq/base";
import { londonDate } from "@/lib/dates";

export const metadata = { title: "New purchase order" };

export default async function NewPo({ searchParams }: { searchParams: Promise<{ request?: string; supplier?: string }> }) {
  await requireHq("purchasing.edit");
  const { request, supplier } = await searchParams;
  const r = request ? await db.hqPurchaseRequest.findFirst({ where: { id: request, status: "APPROVED" }, include: { lines: { orderBy: { position: "asc" } } } }) : null;
  const data = await purchaseFormData();
  return (
    <div>
      <Link href="/platform/purchasing/orders" className="text-sm text-slate-500">← Purchase orders</Link>
      <PageHeader title="New purchase order" sub={r ? `From request ${r.number}: ${r.title}` : "Save it, then submit it. Within the limit it's approved straight away."} />
      <PurchaseForm kind="order" action={savePo} {...data} defaults={r ? {
        requestId: r.id, supplierId: r.supplierId ?? "", date: londonDate(), currency: r.currency, perGbp: r.currency === baseCurrency() ? "" : String(Number(r.perGbp)),
        lines: purchaseLinesForForm(r.lines, r.currency),
      } : { date: londonDate(), supplierId: supplier }} />
    </div>
  );
}
