import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/server/db";
import { requireHq } from "@/lib/server/hq";
import { PageHeader } from "@/components/admin";
import { ErrorBanner } from "@/components/hq/ui";
import { PrintButton } from "@/components/PrintButton";
import { transferAction } from "@/lib/server/actions/hq-warehouses";
import { TRANSFER_STATUS } from "@/lib/hq/warehouses";
import { fmtQty } from "@/lib/hq/stock";
import { fmtDate, fmtDateTime } from "@/lib/dates";

export const metadata = { title: "Stock transfer" };

function Op({ id, op, label, cls = "btn-secondary" }: { id: string; op: string; label: string; cls?: string }) {
  return <form action={transferAction}><input type="hidden" name="id" value={id} /><input type="hidden" name="op" value={op} /><button className={cls}>{label}</button></form>;
}

export default async function TransferPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string }> }) {
  const h = await requireHq("stock.view");
  const { id } = await params;
  const { error } = await searchParams;
  const t = await db.hqTransfer.findUnique({
    where: { id },
    include: { from: true, to: true, lines: { orderBy: { position: "asc" }, include: { item: { select: { id: true, name: true, sku: true, unit: true } } } } },
  });
  if (!t) notFound();
  const people = new Map((await db.user.findMany({ where: { id: { in: [t.createdById, t.sentById, t.receivedById].filter((x): x is string => !!x) } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  const st = TRANSFER_STATUS[t.status] ?? { label: t.status, cls: "bg-slate-100" };
  const edit = h.can("stock.edit");
  return (
    <div>
      <Link href="/platform/stock/transfers" className="text-sm text-slate-500 print:hidden">← Transfers</Link>
      <PageHeader title={`Transfer ${t.number}`} sub={`${t.from.name} → ${t.to.name} · ${fmtDate(t.date)}`}
        actions={<div className="flex flex-wrap gap-2 print:hidden">
          {edit && t.status === "DRAFT" && <><Op id={t.id} op="send" label="Send now" cls="btn-primary" /><Op id={t.id} op="delete" label="Delete draft" cls="btn-secondary text-red-700" /></>}
          {edit && t.status === "IN_TRANSIT" && <><Op id={t.id} op="receive" label={`Received at ${t.to.name}`} cls="btn-primary" /><Op id={t.id} op="cancel" label={`Cancel: back to ${t.from.name}`} cls="btn-secondary text-red-700" /></>}
          <PrintButton label="Print picking list" />
        </div>} />
      <ErrorBanner error={error} />
      <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
        <span className={`badge ${st.cls}`}>{st.label}</span>
        {t.createdById && <span className="text-slate-500">Made by {people.get(t.createdById) ?? "someone"}</span>}
        {t.sentAt && <span className="text-slate-500">Sent {fmtDateTime(t.sentAt)}{t.sentById ? ` by ${people.get(t.sentById) ?? "someone"}` : ""}</span>}
        {t.receivedAt && <span className="text-slate-500">{t.status === "CANCELLED" ? "Cancelled" : "Received"} {fmtDateTime(t.receivedAt)}{t.receivedById ? ` by ${people.get(t.receivedById) ?? "someone"}` : ""}</span>}
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Item</th><th>Code</th><th className="text-end">Quantity</th></tr></thead>
          <tbody>
            {t.lines.map((l) => (
              <tr key={l.id}>
                <td><Link href={`/platform/stock/${l.item.id}`} className="text-violet-700">{l.item.name}</Link>{l.serials.length > 0 && <div className="font-mono text-xs text-slate-500">{l.serials.join(", ")}</div>}</td>
                <td className="font-mono text-xs">{l.item.sku}</td>
                <td className="text-end tabular-nums">{fmtQty(l.quantity)}{l.item.unit !== "each" ? ` ${l.item.unit}` : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {t.notes && <p className="mt-3 whitespace-pre-line text-sm text-slate-600">{t.notes}</p>}
      {t.status === "IN_TRANSIT" && <p className="mt-3 text-sm text-slate-600">The goods have left {t.from.name} and count as on their way. Press “Received” when they arrive at {t.to.name}.</p>}
      <div className="mt-10 hidden grid-cols-2 gap-10 text-sm print:grid">
        <div><div className="border-b border-slate-400 pb-8" /><div className="mt-1 text-xs text-slate-500">Sent by (name and signature)</div></div>
        <div><div className="border-b border-slate-400 pb-8" /><div className="mt-1 text-xs text-slate-500">Received by (name and signature)</div></div>
      </div>
    </div>
  );
}
