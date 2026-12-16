import Link from "next/link";
import { requireHq } from "@/lib/server/hq";
import { hqPeople } from "@/lib/server/hq-people";
import { PageHeader } from "@/components/admin";
import { ActionForm } from "@/components/FormMessage";
import { MarketFields } from "@/components/hq/MarketFields";
import { saveMarketProject } from "@/lib/server/actions/hq-market";

export const metadata = { title: "Add a project" };

export default async function NewMarketProject() {
  await requireHq("market.edit");
  const people = await hqPeople();
  return (
    <div>
      <PageHeader title="Add a project" sub="A construction project you've found in the news, a tender portal or from a contact." actions={<Link href="/platform/market" className="btn-secondary">Back to the tracker</Link>} />
      <div className="card max-w-3xl">
        <ActionForm action={saveMarketProject} className="space-y-3" submit="Add project"><MarketFields staff={people} /></ActionForm>
      </div>
    </div>
  );
}
