import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import type { AdminSession } from "@/lib/session";
import { formatGBP } from "@/lib/pos/money";
import { fmtDate } from "@/lib/dates";
import { bestScore, digits, parseQuery, rankHits, SHOP_SCOPES, type SearchHit, type ShopKind } from "@/lib/search";

/** Owners see everything; managers everything but the store list (as in the menu). Cashiers never reach the back office. */
export function shopKinds(s: AdminSession): ShopKind[] {
  const all: ShopKind[] = ["product", "customer", "sale", "posSupplier", "order", "offer", "posBill", "ledger", "staff", "store"];
  return s.role === "OWNER" ? all : all.filter((k) => k !== "store");
}

const SMALL = 20000;
const BIG = 12;
const ins = (v: string): Prisma.StringFilter => ({ contains: v, mode: "insensitive" });
const title = (x: string) => x.charAt(0) + x.slice(1).toLowerCase().replace(/_/g, " ");

/** Searches one shop's back office. Every query is limited to the signed-in person's business. */
export async function searchShop(s: AdminSession, raw: string): Promise<SearchHit[]> {
  const q = parseQuery(raw, SHOP_SCOPES);
  const text = q.text;
  if (!text) return [];
  const org = s.orgId;
  const allowed = shopKinds(s);
  const want = (k: ShopKind) => allowed.includes(k) && (!q.scope || q.scope.includes(k));
  const amt = q.amountMinor === null ? null : Math.abs(q.amountMinor);
  const code = text.replace(/\s+/g, "");
  const numeric = /^\d{4,14}$/.test(code);
  const typedDigits = digits(text);
  const phoneLike = typedDigits.length >= 5 && /^[+\d\s()-]+$/.test(text);
  const hits: SearchHit[] = [];

  const suppliers = want("posSupplier") || want("order") || want("posBill")
    ? await db.supplier.findMany({ where: { organizationId: org }, select: { id: true, name: true, contactName: true, email: true, phone: true, accountNo: true }, take: SMALL })
    : [];
  const supplierScore = new Map<string, number>();
  for (const x of suppliers) {
    const sc = Math.max(bestScore(text, [[x.name, 1], [x.contactName, 0.8], [x.email, 0.8], [x.accountNo, 0.8]]), phoneLike && x.phone && digits(x.phone).includes(typedDigits) ? 0.8 : 0);
    if (sc >= 0.3) supplierScore.set(x.id, sc);
  }
  const supplierName = new Map(suppliers.map((x) => [x.id, x.name]));
  const matchedSuppliers = [...supplierScore.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20).map(([id]) => id);

  if (want("posSupplier")) {
    for (const x of suppliers) {
      const sc = supplierScore.get(x.id);
      if (sc) hits.push({ kind: "posSupplier", id: x.id, title: x.name, subtitle: [x.contactName, x.email, x.accountNo ? `Account ${x.accountNo}` : null].filter(Boolean).join(" · ") || undefined, href: `/admin/purchasing#supplier-${x.id}`, score: sc });
    }
  }

  const jobs: Promise<void>[] = [];
  const job = (k: ShopKind, run: () => Promise<void>) => { if (want(k)) jobs.push(run()); };

  // Products: a barcode scanned or typed finds its product straight away; names match with typos.
  job("product", async () => {
    const [rows, byBarcode] = await Promise.all([
      db.product.findMany({ where: { organizationId: org }, select: { id: true, name: true, sku: true, plu: true, pricePence: true, unit: true, active: true, category: { select: { name: true } } }, take: SMALL }),
      numeric ? db.barcode.findMany({ where: { organizationId: org, code: { startsWith: code } }, select: { productId: true, code: true }, take: BIG }) : [],
    ]);
    const barcodeOf = new Map(byBarcode.map((b) => [b.productId, b.code]));
    for (const p of rows) {
      const bc = barcodeOf.get(p.id);
      let sc = Math.max(
        bestScore(text, [[p.name, 1], [p.sku, 0.9], [p.category?.name, 0.5]]),
        p.plu && p.plu === code ? 0.97 : 0,
        bc ? (bc === code ? 1 : 0.8) : 0,
        amt !== null && p.pricePence === amt ? 0.7 : 0,
      );
      if (sc < 0.3) continue;
      if (!p.active) sc *= 0.8;
      hits.push({ kind: "product", id: p.id, title: p.name, subtitle: [p.category?.name, p.sku ? `SKU ${p.sku}` : null, p.plu ? `PLU ${p.plu}` : null, bc ? `Barcode ${bc}` : null, p.active ? null : "Not on sale"].filter(Boolean).join(" · ") || undefined,
        meta: `${formatGBP(p.pricePence)}${p.unit === "PER_KG" ? "/kg" : ""}`, href: `/admin/products/${p.id}`, score: sc,
        actions: [{ label: "Stock", href: `/admin/stock?q=${encodeURIComponent(p.name)}` }] });
    }
  });

  job("customer", async () => {
    const rows = await db.customer.findMany({
      where: { organizationId: org, OR: [{ name: ins(text) }, { email: ins(text) }, { loyaltyCode: { equals: code.toUpperCase() } }, ...(phoneLike ? [{ phone: { contains: typedDigits.slice(-6) } }] : [])] },
      take: BIG, select: { id: true, name: true, email: true, phone: true, loyaltyCode: true, points: true },
    });
    for (const c of rows) {
      hits.push({ kind: "customer", id: c.id, title: c.name, subtitle: [c.loyaltyCode, c.email, `${c.points} points`].filter(Boolean).join(" · "), href: `/admin/customers?q=${encodeURIComponent(c.loyaltyCode ?? c.email ?? c.name)}`,
        score: c.loyaltyCode === code.toUpperCase() ? 1 : bestScore(text, [[c.name, 0.95], [c.email, 0.8]]) || 0.6 });
    }
  });

  // Sales by receipt number (LDN1-1-000123, or just 123) or by total.
  job("sale", async () => {
    const hasDigit = /\d/.test(text);
    if (!hasDigit) return;
    const signed = amt === null ? [] : [amt, -amt];
    const rows = await db.sale.findMany({
      where: { organizationId: org, OR: [{ receiptNo: { contains: code.toUpperCase() } }, ...(signed.length ? [{ totalPence: { in: signed } }] : [])] },
      take: BIG, orderBy: { createdAt: "desc" }, select: { id: true, receiptNo: true, kind: true, status: true, totalPence: true, createdAt: true, store: { select: { name: true } } },
    });
    for (const x of rows) {
      const exact = x.receiptNo.toUpperCase() === code.toUpperCase();
      hits.push({ kind: "sale", id: x.id, title: `Receipt ${x.receiptNo}`, subtitle: [x.kind === "REFUND" ? "Refund" : "Sale", x.status !== "COMPLETED" ? title(x.status) : null, x.store.name, fmtDate(x.createdAt)].filter(Boolean).join(" · "),
        meta: formatGBP(x.totalPence), href: `/admin/sales/${x.id}`, score: exact ? 1 : x.receiptNo.toUpperCase().endsWith(code.toUpperCase()) ? 0.9 : signed.includes(x.totalPence) ? 0.8 : 0.6 });
    }
  });

  job("order", async () => {
    const rows = await db.purchaseOrder.findMany({
      where: { organizationId: org, OR: [{ reference: ins(text) }, { notes: ins(text) }, ...(matchedSuppliers.length ? [{ supplierId: { in: matchedSuppliers } }] : [])] },
      take: BIG, orderBy: { createdAt: "desc" }, select: { id: true, reference: true, status: true, supplierId: true, createdAt: true, store: { select: { name: true } } },
    });
    for (const o of rows) {
      hits.push({ kind: "order", id: o.id, title: `Order ${o.reference}`, subtitle: [supplierName.get(o.supplierId), o.store.name, title(o.status), fmtDate(o.createdAt)].filter(Boolean).join(" · "), href: `/admin/purchasing/${o.id}`,
        score: Math.max(bestScore(text, [[o.reference, 1]]), (supplierScore.get(o.supplierId) ?? 0) * 0.75) });
    }
  });

  job("offer", async () => {
    const rows = await db.promotion.findMany({ where: { organizationId: org }, select: { id: true, name: true, type: true, active: true, endsAt: true }, take: SMALL });
    for (const p of rows) {
      let sc = bestScore(text, [[p.name, 1], [title(p.type), 0.6]]);
      if (sc < 0.3) continue;
      const ended = p.endsAt && p.endsAt < new Date();
      if (!p.active || ended) sc *= 0.8;
      hits.push({ kind: "offer", id: p.id, title: p.name, subtitle: [title(p.type), !p.active ? "Off" : ended ? "Ended" : p.endsAt ? `until ${fmtDate(p.endsAt)}` : "On"].join(" · "), href: `/admin/promotions/${p.id}`, score: sc });
    }
  });

  job("posBill", async () => {
    const rows = await db.bill.findMany({
      where: { organizationId: org, OR: [{ payee: ins(text) }, { reference: ins(text) }, { notes: ins(text) }, ...(matchedSuppliers.length ? [{ supplierId: { in: matchedSuppliers } }] : []), ...(amt !== null ? [{ grossPence: amt }] : [])] },
      take: BIG, orderBy: { date: "desc" }, select: { id: true, payee: true, reference: true, grossPence: true, date: true, paidAt: true, supplierId: true },
    });
    for (const b of rows) {
      hits.push({ kind: "posBill", id: b.id, title: b.payee + (b.reference ? ` · ${b.reference}` : ""), subtitle: [b.paidAt ? "Paid" : "Unpaid", fmtDate(b.date)].join(" · "), meta: formatGBP(b.grossPence), href: "/admin/accounts/bills",
        score: Math.max(bestScore(text, [[b.payee, 0.9], [b.reference, 0.9]]), b.supplierId ? (supplierScore.get(b.supplierId) ?? 0) * 0.7 : 0, amt !== null && b.grossPence === amt ? 0.85 : 0) });
    }
  });

  job("ledger", async () => {
    const rows = await db.ledgerAccount.findMany({ where: { organizationId: org }, select: { id: true, code: true, name: true, type: true, archived: true }, take: SMALL });
    for (const a of rows) {
      let sc = bestScore(text, [[a.name, 1], [`${a.code} ${a.name}`, 0.9]]);
      if (/^\d+$/.test(text) && a.code.startsWith(text)) sc = Math.max(sc, a.code === text ? 1 : 0.8);
      if (sc < 0.35) continue;
      hits.push({ kind: "ledger", id: a.id, title: `${a.code} ${a.name}`, subtitle: [title(a.type), a.archived ? "Archived" : null].filter(Boolean).join(" · "), href: `/admin/accounts/journals?account=${a.id}`, score: sc * (a.archived ? 0.8 : 1) });
    }
  });

  job("staff", async () => {
    const rows = await db.user.findMany({ where: { organizationId: org, hqMember: null, OR: [{ name: ins(text) }, { email: ins(text) }] }, take: BIG, select: { id: true, name: true, email: true, role: true, active: true } });
    for (const u of rows) {
      hits.push({ kind: "staff", id: u.id, title: u.name, subtitle: [title(u.role), u.email, u.active ? null : "Switched off"].filter(Boolean).join(" · "), href: `/admin/staff#staff-${u.id}`,
        score: (bestScore(text, [[u.name, 0.95], [u.email, 0.8]]) || 0.5) * (u.active ? 1 : 0.8) });
    }
  });

  job("store", async () => {
    const rows = await db.store.findMany({ where: { organizationId: org }, select: { id: true, name: true, code: true, town: true, postcode: true }, take: 500 });
    for (const x of rows) {
      const sc = bestScore(text, [[x.name, 1], [x.code, 0.9], [x.town, 0.6], [x.postcode, 0.7]]);
      if (sc >= 0.3) hits.push({ kind: "store", id: x.id, title: x.name, subtitle: [x.code, x.town, x.postcode].filter(Boolean).join(" · "), href: "/admin/stores", score: sc });
    }
  });

  await Promise.all(jobs);
  return rankHits(hits);
}
