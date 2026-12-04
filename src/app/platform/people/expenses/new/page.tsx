import Link from "next/link";
import { requireHq } from "@/lib/server/hq";
import { ActionForm } from "@/components/FormMessage";
import { ClaimFields } from "@/components/hq/ClaimFields";
import { saveClaim } from "@/lib/server/actions/hq-hr";
import { claimFormData } from "@/lib/server/hq-claim-form";
import { myEmployee } from "@/lib/server/hq-hr";

export const metadata = { title: "New expense claim" };

export default async function NewClaim() {
  const h = await requireHq("self.service");
  const manage = h.can("hr.edit") || h.can("payroll.edit");
  const [data, me] = await Promise.all([claimFormData(manage), myEmployee(h.userId)]);
  return (
    <div>
      <Link href="/platform/people/expenses" className="text-sm text-slate-500">← Expense claims</Link>
      <h1 className="mb-4 text-2xl font-bold tracking-tight">New expense claim</h1>
      {!me && !manage ? (
        <p className="card text-sm text-slate-600">Your sign-in isn&apos;t linked to a staff record yet. Ask the owner to add your sign-in email to your record under Staff.</p>
      ) : (
        <ActionForm action={saveClaim} submit="Save as draft"><ClaimFields {...data} staff={data.staff} /></ActionForm>
      )}
    </div>
  );
}
