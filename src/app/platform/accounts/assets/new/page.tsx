import { db } from "@/lib/server/db";
import Link from "next/link";
import { requireHq } from "@/lib/server/hq";
import { ActionForm } from "@/components/FormMessage";
import { AssetFields } from "@/components/hq/AssetFields";
import { saveAsset } from "@/lib/server/actions/hq-assets";
import { assetAccounts } from "@/lib/server/hq-assets";
import { ensureHqChart } from "@/lib/server/hq-books";
import { pairedDepAccount, suggestedLife } from "@/lib/hq/assets";

export const metadata = { title: "Add a fixed asset" };

export default async function NewAsset() {
  await requireHq("accounts.edit");
  await ensureHqChart();
  const { all, cost, dep } = await assetAccounts();
  const first = cost.find((a) => /computer/i.test(a.name)) ?? cost[0];
  return (
    <div className="max-w-3xl">
      <Link href="/platform/accounts/assets" className="text-sm text-slate-500">← Fixed assets</Link>
      <h1 className="mb-4 text-2xl font-bold tracking-tight">Add a fixed asset</h1>
      {!cost.length || !dep.length ? (
        <p className="card text-sm text-slate-600">Add a fixed asset account and its depreciation account (codes under 1000) in the <Link href="/platform/accounts/chart" className="underline">chart of accounts</Link> first.</p>
      ) : (
        <ActionForm action={saveAsset} submit="Save">
          <AssetFields classes={await db.hqAssetClass.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } })} cost={cost} dep={dep} defaults={{ costAccountId: first?.id, depAccountId: first ? pairedDepAccount(first, all)?.id : undefined, lifeYears: first ? suggestedLife(first.name) / 12 : 3 }} />
        </ActionForm>
      )}
    </div>
  );
}
