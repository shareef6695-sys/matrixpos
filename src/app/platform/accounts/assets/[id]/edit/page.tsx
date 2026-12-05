import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { ActionForm } from "@/components/FormMessage";
import { AssetFields } from "@/components/hq/AssetFields";
import { saveAsset } from "@/lib/server/actions/hq-assets";
import { assetAccounts } from "@/lib/server/hq-assets";

export const metadata = { title: "Change fixed asset" };

export default async function EditAsset({ params }: { params: Promise<{ id: string }> }) {
  await requireHq("accounts.edit");
  const { id } = await params;
  const a = await db.hqAsset.findUnique({ where: { id }, include: { _count: { select: { depreciation: true } } } });
  if (!a) notFound();
  const { cost, dep } = await assetAccounts();
  return (
    <div className="max-w-3xl">
      <Link href={`/platform/accounts/assets/${a.id}`} className="text-sm text-slate-500">← {a.number}</Link>
      <h1 className="mb-4 text-2xl font-bold tracking-tight">Change {a.name}</h1>
      <ActionForm action={saveAsset} submit="Save"><AssetFields classes={await db.hqAssetClass.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } })} a={a} cost={cost} dep={dep} locked={a._count.depreciation > 0 || a.status !== "ACTIVE"} /></ActionForm>
    </div>
  );
}
