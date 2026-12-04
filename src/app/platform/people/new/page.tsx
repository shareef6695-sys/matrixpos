import Link from "next/link";
import { requireHq } from "@/lib/server/hq";
import { ActionForm } from "@/components/FormMessage";
import { EmployeeFields } from "@/components/hq/EmployeeFields";
import { saveEmployee } from "@/lib/server/actions/hq-hr";
import { isSaudiHq } from "@/lib/hq/base";

export const metadata = { title: "Add staff" };

export default async function NewEmployee() {
  await requireHq("hr.edit");
  return (
    <div className="max-w-3xl">
      <Link href="/platform/people" className="text-sm text-slate-500">← Staff</Link>
      <h1 className="mb-4 text-2xl font-bold tracking-tight">Add staff</h1>
      <ActionForm action={saveEmployee} submit="Save"><EmployeeFields saudi={isSaudiHq()} /></ActionForm>
    </div>
  );
}
