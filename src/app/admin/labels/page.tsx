import Link from "next/link";
import { requireAdmin } from "@/lib/server/auth";
import { orgFormat } from "@/lib/server/region";
import { db } from "@/lib/server/db";
import { appUrl } from "@/lib/server/email";
import { createMissingBarcodes } from "@/lib/server/actions/labels";
import { PageHeader } from "@/components/admin";
import { LabelSheet, type LabelItem } from "@/components/labels/LabelSheet";

import { formatById } from "@/lib/labels";
import { getT } from "@/lib/i18n/server";

export const metadata = { title: "Print labels" };

type SP = { po?: string; transfer?: string; product?: string | string[]; kind?: string; format?: string };

export default async function LabelsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const t = await getT();
  const s = await requireAdmin();
  const f = await orgFormat(s.orgId);
  const sp = await searchParams;
  const productSelect = { id: true, name: true, pricePence: true, unit: true, plu: true, sku: true, barcodes: { select: { code: true, packQty: true } } } as const;

  // Where the labels come from: a delivery, a transfer between stores, or products picked by hand.
  let title = "Print labels";
  let sub = "Pick products and how many labels you need, then print.";
  let ref: string | null = null;
  let date: Date = new Date();
  let store: string | null = null;
  let back: { href: string; label: string } | null = null;
  let lines: { productId: string; count: number }[] = [];

  if (sp.po) {
    const po = await db.purchaseOrder.findFirst({ where: { id: sp.po, organizationId: s.orgId }, include: { store: true, supplier: true, lines: { include: { product: { select: { unit: true } } }, orderBy: { product: { name: "asc" } } } } });
    if (po) {
      const last = await db.stockMovement.findFirst({ where: { storeId: po.storeId, reference: po.reference, type: "RECEIVED" }, orderBy: { createdAt: "desc" }, select: { createdAt: true } });
      const got = po.lines.filter((l) => l.receivedQty > 0);
      lines = (got.length ? got : po.lines).map((l) => ({ productId: l.productId, count: l.product.unit === "PER_KG" ? 1 : got.length ? l.receivedQty : l.quantity }));
      title = `Labels for ${po.reference}`;
      sub = `${po.supplier.name} · delivered to ${po.store.name}${got.length ? "" : " · nothing booked in yet, so counts are the ordered quantities"}`;
      ref = po.reference;
      date = last?.createdAt ?? po.receivedAt ?? new Date();
      store = po.store.name;
      back = { href: `/admin/purchasing/${po.id}`, label: "Back to order" };
    }
  } else if (sp.transfer && /^TR-\d{6}$/.test(sp.transfer)) {
    const moves = await db.stockMovement.findMany({
      where: { type: "TRANSFER_IN", reference: { startsWith: `${sp.transfer} ` }, store: { organizationId: s.orgId } },
      include: { store: true, product: { select: { unit: true } } },
    });
    if (moves.length) {
      lines = moves.map((m) => ({ productId: m.productId, count: m.product.unit === "PER_KG" ? 1 : m.quantity }));
      title = `Labels for transfer ${sp.transfer}`;
      sub = `${moves[0].reference?.slice(sp.transfer.length + 1)} to ${moves[0].store.name} · ${moves.length} product${moves.length === 1 ? "" : "s"}`;
      ref = sp.transfer;
      date = moves[0].createdAt;
      store = moves[0].store.name;
      back = { href: "/admin/stock/transfer", label: "Back to transfers" };
    }
  } else if (sp.product) {
    lines = [sp.product].flat().slice(0, 500).map((productId) => ({ productId, count: 1 }));
  }

  const [catalogue, base] = await Promise.all([
    db.product.findMany({ where: { organizationId: s.orgId, active: true }, select: productSelect, orderBy: { name: "asc" }, take: 5000 }),
    appUrl(),
  ]);
  const extraIds = lines.map((l) => l.productId).filter((id) => !catalogue.some((p) => p.id === id));
  const extra = extraIds.length ? await db.product.findMany({ where: { id: { in: extraIds }, organizationId: s.orgId }, select: productSelect }) : [];
  const byId = new Map([...catalogue, ...extra].map((p) => [p.id, p]));

  const toItem = (p: (typeof catalogue)[number]): LabelItem => {
    // Prefer the single-unit barcode; outer case barcodes go on cases, not on each item.
    const code = (p.barcodes.find((b) => b.packQty === 1) ?? p.barcodes[0])?.code ?? null;
    return { productId: p.id, name: p.name, pricePence: p.pricePence, perKg: p.unit === "PER_KG", barcode: code, plu: p.plu };
  };
  const items: (LabelItem & { count: number })[] = lines.flatMap((l) => {
    const p = byId.get(l.productId);
    return p ? [{ ...toItem(p), count: Math.max(0, Math.min(l.count, 1000)) }] : [];
  });
  const picker = catalogue.map((p) => toItem(p));
  const missing = [...new Set(items.filter((i) => !i.barcode && !i.perKg).map((i) => i.productId))];

  const kind = sp.kind === "shelf" || sp.kind === "stock" ? sp.kind : sp.po || sp.transfer ? "stock" : "shelf";
  const format = formatById(sp.format, kind === "shelf" ? "thermal-100x50" : "thermal-50x25").id;
  const backHref = `/admin/labels?${new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => [v ?? []].flat().map((x) => [k, x]))).toString()}`;

  return (
    <div className="label-root">
      <div className="no-print">
        <PageHeader title={title} sub={sub} actions={back && <Link href={back.href} className="btn-secondary">{back.label}</Link>} />
        {missing.length > 0 && (
          <form action={createMissingBarcodes} className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            {missing.map((id) => <input key={id} type="hidden" name="productId" value={id} />)}
            <input type="hidden" name="back" value={backHref} />
            <span>{missing.length} product{missing.length === 1 ? " has" : "s have"} no barcode. Their labels show a QR code only until you create one.</span>
            <button className="btn-primary">{t("Create in-store barcodes")}</button>
          </form>
        )}
      </div>
      <LabelSheet initial={items} catalogue={picker} initialKind={kind} initialFormat={format} qrBase={`${base}/admin/products/`} date={f.date(date)} reference={ref} store={store} currency={f.region.currency} />
    </div>
  );
}
