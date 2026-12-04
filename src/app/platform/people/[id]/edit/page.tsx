import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { ActionForm } from "@/components/FormMessage";
import { EmployeeFields } from "@/components/hq/EmployeeFields";
import { saveEmployee } from "@/lib/server/actions/hq-hr";
import { isSaudiHq } from "@/lib/hq/base";

export const metadata = { title: "Change staff record" };

export default async function EditEmployee({ params }: { params: Promise<{ id: string }> }) {
  await requireHq("hr.edit");
  const { id } = await params;
  const e = await db.hqEmployee.findUnique({ where: { id } });
  if (!e) notFound();
  const user = e.userId ? await db.user.findUnique({ where: { id: e.userId }, select: { email: true } }) : null;
  return (
    <div className="max-w-3xl">
      <Link href={`/platform/people/${e.id}`} className="text-sm text-slate-500">← {e.name}</Link>
      <h1 className="mb-4 text-2xl font-bold tracking-tight">Change {e.name}</h1>
      <ActionForm action={saveEmployee} submit="Save"><EmployeeFields e={e} saudi={isSaudiHq()} userEmail={user?.email} /></ActionForm>
    </div>
  );
}
