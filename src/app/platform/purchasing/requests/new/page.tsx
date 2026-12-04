import Link from "next/link";
import { requireHq } from "@/lib/server/hq";
import { purchaseFormData } from "@/lib/server/hq-forms";
import { PageHeader } from "@/components/admin";
import { PurchaseForm } from "@/components/hq/PurchaseForm";
import { saveRequest } from "@/lib/server/actions/hq-purchasing";

export const metadata = { title: "New purchase request" };

export default async function NewRequest() {
  await requireHq("purchasing.request");
  const data = await purchaseFormData();
  return (
    <div>
      <Link href="/platform/purchasing/requests" className="text-sm text-slate-500">← Purchase requests</Link>
      <PageHeader title="New purchase request" sub="Save it, then submit it. Within the limit it's approved straight away." />
      <PurchaseForm kind="request" action={saveRequest} {...data} defaults={{}} />
    </div>
  );
}
