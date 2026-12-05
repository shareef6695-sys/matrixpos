import "server-only";
import { db } from "./db";
import { hqBalances } from "./hq-books";
import { latestRates } from "./hq";
import { chargesVatOn } from "./hq-vat";
import { parseLines } from "@/lib/hq/lines";
import { addPeriod } from "@/lib/hq/bill-lines";
import { uninvoicedValue } from "@/lib/hq/credit";
import { datesUntil, lineCost, type Flow, type SaleLine } from "@/lib/hq/management";
import { toBase } from "@/lib/hq/base";
import { addDays, londonDate, londonDayStart } from "@/lib/dates";

const SOLD = ["SENT", "PARTIAL", "PAID"] as const;

/** Every invoice and credit note line in the period, with its revenue and cost in the books' currency. */
export async function salesLines(range: { gte: Date; lt: Date }): Promise<SaleLine[]> {
  const [invoices, credits, rates] = await Promise.all([
    db.hqInvoice.findMany({
      where: { status: { in: [...SOLD] }, issueDate: range },
      select: { id: true, currency: true, perGbp: true, createdById: true, client: { select: { id: true, name: true, ownerId: true } },
        lines: { select: { itemId: true, description: true, quantity: true, amountMinor: true, orderLineId: true, item: { select: { id: true, name: true, trackStock: true, avgCostMinor: true, costMinor: true, currency: true } } } } },
    }),
    db.hqCreditNote.findMany({
      where: { status: { not: "VOID" }, date: range },
      select: { currency: true, perGbp: true, invoice: { select: { createdById: true, client: { select: { id: true, name: true, ownerId: true } } } }, lines: { select: { itemId: true, description: true, amountMinor: true, item: { select: { id: true, name: true } } } } },
    }),
    latestRates(),
  ]);
  const orderLineIds = invoices.flatMap((i) => i.lines.map((l) => l.orderLineId)).filter((x): x is string => !!x);
  const delivered = orderLineIds.length
    ? await db.hqDeliveryLine.findMany({ where: { orderLineId: { in: orderLineIds }, delivery: { status: "DELIVERED" } }, select: { orderLineId: true, quantity: true, unitCostMinor: true } })
    : [];
  const byOrderLine = new Map<string, { quantity: number; unitCost: number }[]>();
  for (const d of delivered) byOrderLine.set(d.orderLineId, [...(byOrderLine.get(d.orderLineId) ?? []), { quantity: Number(d.quantity), unitCost: d.unitCostMinor }]);
  const out: SaleLine[] = [];
  for (const inv of invoices) {
    const rate = Number(inv.perGbp);
    for (const l of inv.lines) {
      const it = l.item;
      // An item's own cost is in its own currency: use the invoice's rate if it's the same, else the latest rate.
      const itemCost = it?.costMinor != null ? toBase(it.costMinor, it.currency, it.currency === inv.currency ? rate : rates[it.currency] ?? NaN) : null;
      const cost = lineCost({ quantity: Number(l.quantity), delivered: l.orderLineId ? byOrderLine.get(l.orderLineId) : undefined, trackStock: it?.trackStock, avgCost: it?.avgCostMinor, itemCost: Number.isFinite(itemCost) ? itemCost : null });
      out.push({ clientId: inv.client.id, clientName: inv.client.name, itemId: it?.id ?? null, itemName: it?.name ?? l.description.split("\n")[0].slice(0, 80), personId: inv.client.ownerId ?? inv.createdById, revenue: toBase(l.amountMinor, inv.currency, rate), cost });
    }
  }
  // Credit notes take sales off; they carry no cost (goods that came back are put back in stock separately).
  for (const cn of credits) {
    for (const l of cn.lines) {
      const c = cn.invoice.client;
      out.push({ clientId: c.id, clientName: c.name, itemId: l.item?.id ?? null, itemName: l.item?.name ?? l.description.split("\n")[0].slice(0, 80), personId: c.ownerId ?? cn.invoice.createdById, revenue: -toBase(l.amountMinor, cn.currency, Number(cn.perGbp)), cost: null });
    }
  }
  return out;
}

/** Money in the bank accounts now, in the books' currency. */
export async function cashNow() {
  const tomorrow = londonDayStart(addDays(londonDate(), 1));
  return (await hqBalances({ lt: tomorrow })).filter((a) => a.isBank).reduce((n, a) => n + a.balance, 0);
}

/** What's expected to come in and go out between now and `until` (YYYY-MM-DD). */
export async function expectedFlows(until: string): Promise<Flow[]> {
  const today = londonDate();
  const end = londonDayStart(addDays(until, 1));
  const [invoices, bills, orders, recurring, pos, payruns, rates, vatOn] = await Promise.all([
    db.hqInvoice.findMany({ where: { status: { in: ["SENT", "PARTIAL"] } }, select: { id: true, number: true, dueDate: true, totalMinor: true, paidMinor: true, currency: true, perGbp: true, client: { select: { name: true } } } }),
    db.hqBill.findMany({ where: { status: { in: ["OPEN", "PARTIAL"] } }, select: { id: true, payee: true, reference: true, dueDate: true, totalMinor: true, paidMinor: true, currency: true, perGbp: true } }),
    db.hqSalesOrder.findMany({
      where: { status: { in: ["CONFIRMED", "PARTLY_DELIVERED", "DELIVERED"] } },
      select: { id: true, number: true, deliveryDate: true, orderDate: true, currency: true, perGbp: true, client: { select: { name: true, paymentDays: true } }, lines: { select: { quantity: true, invoicedQty: true, amountMinor: true, taxPct: true } } },
    }),
    db.hqRecurring.findMany({ where: { active: true, nextDate: { lt: end } }, include: { client: { select: { name: true, paymentDays: true } } } }),
    db.hqPurchaseOrder.findMany({ where: { status: { in: ["APPROVED", "SENT", "PARTLY_RECEIVED", "RECEIVED"] }, bills: { none: {} } }, select: { id: true, number: true, expectedDate: true, orderDate: true, baseMinor: true, supplier: { select: { name: true } } } }),
    db.hqPayRun.findMany({ where: { status: { in: ["POSTED", "PAID"] } }, orderBy: { payDate: "desc" }, take: 6 }),
    latestRates(), chargesVatOn(new Date()),
  ]);
  const flows: Flow[] = [];
  for (const i of invoices) flows.push({ date: londonDate(i.dueDate), amount: toBase(i.totalMinor - i.paidMinor, i.currency, Number(i.perGbp)), kind: "invoice", label: `${i.number} ${i.client.name}`, href: `/platform/invoices/${i.id}` });
  for (const b of bills) flows.push({ date: londonDate(b.dueDate), amount: -toBase(b.totalMinor - b.paidMinor, b.currency, Number(b.perGbp)), kind: "bill", label: [b.payee, b.reference].filter(Boolean).join(" "), href: `/platform/bills/${b.id}` });
  for (const o of orders) {
    const left = o.lines.reduce((n, l) => n + uninvoicedValue({ quantity: Number(l.quantity), invoicedQty: Number(l.invoicedQty), amountMinor: l.amountMinor, taxPct: Number(l.taxPct) }), 0);
    if (left <= 0) continue;
    const from = o.deliveryDate && londonDate(o.deliveryDate) > today ? londonDate(o.deliveryDate) : today;
    flows.push({ date: addDays(from, o.client.paymentDays), amount: toBase(left, o.currency, Number(o.perGbp)), kind: "order", label: `${o.number} ${o.client.name}`, href: `/platform/orders/${o.id}` });
  }
  for (const r of recurring) {
    const parsed = parseLines(JSON.stringify(r.lines), r.currency, vatOn);
    if ("error" in parsed || !(r.currency in rates)) continue;
    for (const d of datesUntil(londonDate(r.nextDate), until, (x) => addPeriod(x, r.frequency), r.endDate ? londonDate(r.endDate) : null)) {
      flows.push({ date: addDays(d, r.client.paymentDays), amount: toBase(parsed.totals.totalMinor, r.currency, rates[r.currency]), kind: "recurring", label: `${r.client.name}${r.title ? `: ${r.title}` : ""}`, href: "/platform/recurring" });
    }
  }
  for (const p of pos) flows.push({ date: addDays(londonDate(p.expectedDate ?? p.orderDate), 30), amount: -p.baseMinor, kind: "po", label: `${p.number} ${p.supplier.name}`, href: `/platform/purchasing/orders/${p.id}` });
  // Salaries: the latest pay run of each kind, repeated monthly on the same day, if it was in the last three months.
  const seen = new Set<string>();
  for (const r of payruns) {
    if (seen.has(r.kind)) continue;
    seen.add(r.kind);
    const last = londonDate(r.payDate);
    if (last < addDays(today, -95)) continue;
    const cost = r.grossMinor + r.employerCostMinor;
    for (const d of datesUntil(addPeriod(last, "MONTHLY"), until, (x) => addPeriod(x, "MONTHLY"))) {
      if (d >= today) flows.push({ date: d, amount: -cost, kind: "payroll", label: `Salaries (like ${r.period})`, href: `/platform/people/payroll/${r.id}` });
    }
  }
  return flows;
}
