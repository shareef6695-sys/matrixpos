import "server-only";
import { db } from "./db";
import { hqBalances } from "./hq-books";
import { NOT_TRADING } from "./hq-vat";
import { addDays, londonDayStart } from "@/lib/dates";
import { allocate } from "@/lib/pos/money";
import { baseCurrency } from "@/lib/hq/base";
import { toBaseMinor } from "@/lib/hq/money";
import { purchaseBox, reverseChargeVat, salesBox, saudiVatReturn, zakatEstimate, type SaVatEntry } from "@/lib/hq/saudi-vat";

const range = (start: string, end: string) => ({ gte: londonDayStart(start), lt: londonDayStart(addDays(end, 1)) });

/** A document's lines split into return boxes, converted to SAR at the document's rate. */
function split<T>(lines: T[], amount: (l: T) => number, pct: (l: T) => number, box: (l: T) => number | null, doc: { currency: string; perGbp: number; net: number; tax: number }, side: SaVatEntry["side"], sign: 1 | -1): SaVatEntry[] {
  const base = baseCurrency();
  const netBase = toBaseMinor(doc.net, doc.currency, doc.perGbp, base);
  const taxBase = toBaseMinor(doc.net + doc.tax, doc.currency, doc.perGbp, base) - netBase;
  const nets = allocate(netBase, lines.map((l) => Math.max(0, amount(l))));
  const taxes = allocate(taxBase, lines.map((l) => Math.max(0, Math.round((amount(l) * pct(l)) / 100))));
  const out: SaVatEntry[] = [];
  lines.forEach((l, i) => {
    const b = box(l);
    if (b == null) return;
    out.push({ side, box: b as SaVatEntry["box"], net: sign * nets[i], vat: sign * taxes[i] });
  });
  return out;
}

/** Every sale and purchase in the period, as return entries. */
export async function saudiVatEntries(start: string, end: string): Promise<SaVatEntry[]> {
  const r = range(start, end);
  const [invoices, voided, credits, pos, bills, billVoids] = await Promise.all([
    db.hqInvoice.findMany({ where: { status: { not: "DRAFT" }, issueDate: r }, include: { lines: { include: { item: { select: { vatCode: true } } } }, client: { select: { country: true } } } }),
    db.hqInvoice.findMany({ where: { status: "VOID", voidedAt: r }, include: { lines: { include: { item: { select: { vatCode: true } } } }, client: { select: { country: true } } } }),
    db.hqCreditNote.findMany({ where: { status: "ISSUED", date: r }, include: { lines: { include: { item: { select: { vatCode: true } } } }, invoice: { select: { client: { select: { country: true } } } } } }),
    db.subscriptionInvoice.findMany({ where: { status: { not: "VOID" }, issuedAt: r }, include: { organization: { select: { country: true } } } }),
    db.hqBill.findMany({ where: { date: r }, include: { lines: true } }),
    db.hqBill.findMany({ where: { status: "VOID", voidedAt: r }, include: { lines: true } }),
  ]);
  const out: SaVatEntry[] = [];
  const sale = (doc: { currency: string; perGbp: unknown; totalMinor: number; taxMinor: number; lines: { amountMinor: number; taxPct: unknown; item?: { vatCode: string | null } | null }[] }, country: string | null | undefined, sign: 1 | -1) =>
    out.push(...split(doc.lines, (l) => l.amountMinor, (l) => Number(l.taxPct), (l) => salesBox(Number(l.taxPct), country, l.item?.vatCode),
      { currency: doc.currency, perGbp: Number(doc.perGbp), net: doc.totalMinor - doc.taxMinor, tax: doc.taxMinor }, "SALE", sign));
  for (const i of invoices) sale(i, i.client.country, 1);
  for (const i of voided) sale(i, i.client.country, -1);
  for (const c of credits) sale(c, c.invoice.client.country, -1);
  for (const p of pos) {
    const perBase = p.currency === baseCurrency() ? 1 : Number((await db.hqFxRate.findFirst({ where: { currency: p.currency, date: { lte: p.issuedAt } }, orderBy: { date: "desc" } }))?.perGbp ?? 0) || 1;
    out.push({ side: "SALE", box: p.vatPence > 0 ? 1 : salesBox(0, p.organization?.country ?? null) ?? 3, net: toBaseMinor(p.netPence, p.currency, perBase, baseCurrency()), vat: toBaseMinor(p.vatPence, p.currency, perBase, baseCurrency()) });
  }
  const purchase = (b: (typeof bills)[number], sign: 1 | -1) => {
    const entries = split(b.lines, (l) => l.netMinor, (l) => Number(l.taxPct), (l) => purchaseBox(b.vatTreatment, Number(l.taxPct)),
      { currency: b.currency, perGbp: Number(b.perGbp), net: b.netMinor, tax: b.taxMinor }, "PURCHASE", sign);
    // The reverse charge: the supplier's bill has no VAT; it is worked out here, owed and reclaimed.
    if (b.vatTreatment === "REVERSE_CHARGE") for (const e of entries) e.vat = sign * reverseChargeVat(Math.abs(e.net));
    out.push(...entries);
  };
  for (const b of bills) purchase(b, 1);
  for (const b of billVoids) purchase(b, -1);
  // Staff expense claims, from the day they were approved (and so posted), in SAR already.
  const claims = await db.hqExpenseClaim.findMany({ where: { status: { in: ["APPROVED", "PAID"] }, postedAt: r }, include: { lines: true } });
  for (const c of claims) for (const l of c.lines) {
    const b = purchaseBox("STANDARD", Number(l.taxPct));
    if (b != null) out.push({ side: "PURCHASE", box: b, net: l.netMinor, vat: l.taxMinor });
  }
  return out;
}

/** The return for a period, plus the VAT the ledger holds for it, to check the two agree. */
export async function saudiReturnFor(start: string, end: string, opts: { corrections?: number; carriedForward?: number } = {}) {
  const ret = saudiVatReturn(await saudiVatEntries(start, end), opts);
  const b = await hqBalances(range(start, end), { exclude: NOT_TRADING });
  const out = b.find((a) => a.key === "VAT_OUTPUT"), inp = b.find((a) => a.key === "VAT_INPUT");
  const ledgerOutput = out ? out.credit - out.debit : 0;
  const ledgerInput = inp ? inp.debit - inp.credit : 0;
  return { ret, ledgerOutput, ledgerInput, difference: ret.vatDue - (ledgerOutput - ledgerInput) };
}

/** The credit left over from the latest filed return before this period, for box 15. */
export async function creditBroughtForward(start: string) {
  const prev = await db.hqVatReturn.findFirst({ where: { status: "FILED", periodEnd: { lt: londonDayStart(start) } }, orderBy: { periodEnd: "desc" } });
  return prev && prev.box5 < 0 ? -prev.box5 : 0;
}

/**
 * Zakat for a year from the books: the balance sheet at the year end (before Zakat is put aside) and the year's
 * profit before Zakat. Long-term funding is the owner's current account and the end-of-service provision.
 */
export async function zakatFor(start: string, end: string) {
  const lt = londonDayStart(addDays(end, 1));
  const [all, year] = await Promise.all([hqBalances({ lt }, { exclude: ["YEAR_END"] }), hqBalances({ gte: londonDayStart(start), lt }, { exclude: NOT_TRADING })]);
  const sum = (xs: typeof all) => xs.reduce((n, a) => n + a.balance, 0);
  // Zakat already put aside for this year is added back: the estimate is on the figures before it.
  const zakatThisYear = year.find((a) => a.key === "CT_EXPENSE")?.balance ?? 0;
  const profitAll = sum(all.filter((a) => a.type === "INCOME")) - sum(all.filter((a) => a.type === "EXPENSE"));
  const equity = sum(all.filter((a) => a.type === "EQUITY")) + profitAll + zakatThisYear;
  const longTermLiabilities = sum(all.filter((a) => a.code === "2400" || a.code === "2500"));
  const fixedAssets = sum(all.filter((a) => a.type === "ASSET" && a.code < "1000"));
  const profit = sum(year.filter((a) => a.type === "INCOME")) - sum(year.filter((a) => a.type === "EXPENSE")) + zakatThisYear;
  const days = Math.round((lt.getTime() - londonDayStart(start).getTime()) / 86_400_000);
  return { equity, longTermLiabilities, fixedAssets, profit, ...zakatEstimate({ equity, longTermLiabilities, fixedAssets, profit, days }) };
}
