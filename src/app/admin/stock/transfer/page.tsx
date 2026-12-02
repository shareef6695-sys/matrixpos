import Link from "next/link";
import { requireAdmin } from "@/lib/server/auth";
import { orgFormat } from "@/lib/server/region";
import { db } from "@/lib/server/db";
import { PageHeader, Empty } from "@/components/admin";

import { getT } from "@/lib/i18n/server";
import { TransferForm } from "./TransferForm";

export const metadata = { title: "Transfer stock" };

export default async function TransferPage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const s = await requireAdmin();
  const t = await getT();
  const f = await orgFormat(s.orgId);
  const sp = await searchParams;
  const stores = await db.store.findMany({ where: { organizationId: s.orgId }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  const products = await db.product.findMany({
    where: { organizationId: s.orgId, active: true, trackStock: true },
    select: { id: true, name: true, unit: true, stockLevels: { select: { storeId: true, quantity: true } } },
    orderBy: { name: "asc" },
  });
  // Recent transfers, one row per transfer number.
  const recent = await db.stockMovement.findMany({
    where: { type: "TRANSFER_IN", reference: { startsWith: "TR-" }, store: { organizationId: s.orgId } },
    orderBy: { createdAt: "desc" }, take: 300, select: { reference: true, createdAt: true, store: { select: { name: true } } },
  });
  const transfers = new Map<string, { ref: string; from: string; to: string; at: Date; lines: number }>();
  for (const m of recent) {
    const [ref, ...rest] = (m.reference ?? "").split(" ");
    const x = transfers.get(ref);
    if (x) x.lines++;
    else if (transfers.size < 20) transfers.set(ref, { ref, from: rest.slice(1).join(" "), to: m.store.name, at: m.createdAt, lines: 1 });
  }

  return (
    <div>
      <PageHeader title={t("Transfer stock")} sub={t("Send several products from one store to another, then print labels for what was sent.")} actions={<Link href="/admin/stock" className="btn-secondary">{t("Back to stock")}</Link>} />
      {stores.length < 2 ? <Empty>{t("You need at least two stores to transfer stock. Add one under Stores.")}</Empty> : (
        <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
          <TransferForm stores={stores} defaultFrom={stores.some((x) => x.id === sp.from) ? sp.from! : stores[0].id}
            products={products.map((p) => ({ id: p.id, name: p.name, perKg: p.unit === "PER_KG", stock: Object.fromEntries(p.stockLevels.map((l) => [l.storeId, l.quantity])) }))} />
          <div className="card h-fit p-0">
            <h2 className="border-b border-slate-100 p-4 font-semibold">{t("Recent transfers")}</h2>
            {transfers.size ? (
              <table className="table"><tbody>{[...transfers.values()].map((x) => (
                <tr key={x.ref}>
                  <td><div className="font-medium">{x.ref}</div><div className="text-xs text-slate-500">{t("{from} to {to}", { from: x.from, to: x.to })} · {f.dateTime(x.at)}</div></td>
                  <td className="text-end"><Link href={`/admin/labels?transfer=${x.ref}`} className="text-sm font-medium text-brand-700">{t("Labels")}</Link></td>
                </tr>
              ))}</tbody></table>
            ) : <p className="p-4 text-sm text-slate-500">{t("No transfers yet.")}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
