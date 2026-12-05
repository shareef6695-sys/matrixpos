import { db } from "@/lib/server/db";
import { requirePortal } from "@/lib/server/hq-portal";
import { warrantyEnd, warrantyState } from "@/lib/hq/portal";
import { fmtDate } from "@/lib/dates";

export const metadata = { title: "Warranty" };

const STATE = { covered: ["Covered", "bg-emerald-100 text-emerald-800"], ending: ["Ends soon", "bg-amber-100 text-amber-800"], expired: ["Ended", "bg-slate-100 text-slate-500"], unknown: ["Ask us", "bg-slate-100 text-slate-600"] } as const;

export default async function PortalWarranty({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { client } = await requirePortal();
  const q = (await searchParams).q?.trim().slice(0, 60) ?? "";
  const serials = await db.hqSerial.findMany({
    where: { clientId: client.id, status: "DELIVERED", ...(q ? { OR: [{ serial: { contains: q, mode: "insensitive" } }, { item: { name: { contains: q, mode: "insensitive" } } }] } : {}) },
    include: { item: { select: { name: true, sku: true, warrantyMonths: true } } }, orderBy: { updatedAt: "desc" }, take: 1000,
  });
  const deliveries = new Map((await db.hqDeliveryNote.findMany({ where: { id: { in: serials.map((s) => s.deliveryId).filter((x): x is string => !!x) }, salesOrder: { clientId: client.id } }, select: { id: true, number: true, date: true } })).map((d) => [d.id, d]));
  const rows = serials.map((s) => {
    const d = s.deliveryId ? deliveries.get(s.deliveryId) : undefined;
    const end = d ? warrantyEnd(d.date, s.item.warrantyMonths) : null;
    return { s, d, end, state: warrantyState(end) };
  }).sort((a, b) => (b.d?.date.getTime() ?? 0) - (a.d?.date.getTime() ?? 0));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <h1 className="text-2xl font-bold">Warranty</h1>
        <form className="ms-auto flex gap-2"><input name="q" className="input" defaultValue={q} placeholder="Serial number or product" aria-label="Search" /><button className="btn-secondary">Find</button></form>
      </div>
      <p className="text-sm text-slate-600">Equipment with a serial number that we&apos;ve delivered to you, and how long its warranty runs from the delivery date.</p>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Serial number</th><th>Product</th><th>Delivered</th><th>Warranty until</th><th>Status</th></tr></thead>
          <tbody>
            {rows.map(({ s, d, end, state }) => (
              <tr key={s.id}>
                <td className="font-mono font-semibold">{s.serial}</td>
                <td>{s.item.name}{s.item.sku && <span className="ms-1 text-xs text-slate-500">{s.item.sku}</span>}</td>
                <td>{d ? <>{fmtDate(d.date)} <span className="text-xs text-slate-500">{d.number}</span></> : ""}</td>
                <td>{end ? fmtDate(end) : ""}</td>
                <td><span className={`badge ${STATE[state][1]}`}>{STATE[state][0]}</span></td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={5} className="text-center text-slate-500">{q ? "Nothing matches that." : "No serial-numbered equipment delivered to you yet."}</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-500">For a warranty claim, contact us with the serial number and what&apos;s wrong.</p>
    </div>
  );
}
