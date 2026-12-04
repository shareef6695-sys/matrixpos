import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { ActionForm } from "@/components/FormMessage";
import { ClaimFields } from "@/components/hq/ClaimFields";
import { saveClaim } from "@/lib/server/actions/hq-hr";
import { claimFormData } from "@/lib/server/hq-claim-form";

export const metadata = { title: "Change expense claim" };

export default async function EditClaim({ params }: { params: Promise<{ id: string }> }) {
  const h = await requireHq("self.service");
  const { id } = await params;
  const c = await db.hqExpenseClaim.findUnique({ where: { id }, include: { lines: { orderBy: { position: "asc" } }, employee: { select: { userId: true } } } });
  const manage = h.can("hr.edit") || h.can("payroll.edit");
  if (!c || (c.employee.userId !== h.userId && !manage)) notFound();
  const data = await claimFormData(false);
  return (
    <div>
      <Link href={`/platform/people/expenses/${c.id}`} className="text-sm text-slate-500">← {c.number}</Link>
      <h1 className="mb-4 text-2xl font-bold tracking-tight">Change {c.number}</h1>
      <ActionForm action={saveClaim} submit="Save as draft"><ClaimFields {...data} claim={c} /></ActionForm>
    </div>
  );
}
