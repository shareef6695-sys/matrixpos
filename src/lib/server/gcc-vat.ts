import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "./db";

/**
 * VAT returns for Saudi Arabia (ZATCA's VAT return form) and the UAE (the FTA's VAT201), from the till's sales
 * and the bills entered under Accounts. Amounts are minor units of the business's currency, excluding VAT.
 *
 * What MatrixPOS doesn't know about (exports, imports, reverse charge purchases, sales to Saudi citizens of
 * private health care or education, tourist refunds, corrections) shows as zero for the owner or their
 * accountant to fill in on the portal.
 */

export interface Box { amount: number; adjustment: number; vat: number }
const box = (amount = 0, adjustment = 0, vat = 0): Box => ({ amount, adjustment, vat });

interface SalesRow { vatCode: string; kind: string; emirate: string | null; gross: bigint; vat: bigint }

async function sales(orgId: string, range: { gte: Date; lt: Date }) {
  const rows = await db.$queryRaw<SalesRow[]>(Prisma.sql`
    SELECT sv."vatCode"::text AS "vatCode", s.kind::text AS kind, st.emirate, SUM(sv."grossPence")::bigint AS gross, SUM(sv."vatPence")::bigint AS vat
    FROM "SaleVat" sv JOIN "Sale" s ON s.id = sv."saleId" JOIN "Store" st ON st.id = s."storeId"
    WHERE s."organizationId" = ${orgId} AND s.status = 'COMPLETED' AND s."createdAt" >= ${range.gte} AND s."createdAt" < ${range.lt}
    GROUP BY 1, 2, 3`);
  return rows.map((r) => ({ vatCode: r.vatCode, kind: r.kind, emirate: r.emirate, gross: Number(r.gross), vat: Number(r.vat), net: Number(r.gross) - Number(r.vat) }));
}

async function purchases(orgId: string, range: { gte: Date; lt: Date }) {
  const rows = await db.bill.groupBy({ by: ["vatCode"], where: { organizationId: orgId, date: range }, _sum: { netPence: true, vatPence: true } });
  const get = (codes: string[]) => rows.filter((r) => codes.includes(r.vatCode)).reduce((a, r) => ({ net: a.net + (r._sum.netPence ?? 0), vat: a.vat + (r._sum.vatPence ?? 0) }), { net: 0, vat: 0 });
  return { standard: get(["STANDARD", "REDUCED"]), zero: get(["ZERO"]), exempt: get(["EXEMPT"]) };
}

/** ZATCA VAT return: boxes 1 to 16. Refunds (credit notes) go in the adjustment column. */
export async function saudiVatReturn(orgId: string, range: { gte: Date; lt: Date }) {
  const s = await sales(orgId, range);
  const p = await purchases(orgId, range);
  const sum = (codes: string[]) => {
    const pick = (kind: string) => s.filter((r) => codes.includes(r.vatCode) && r.kind === kind);
    const sold = pick("SALE"), back = pick("REFUND");
    return box(sold.reduce((a, r) => a + r.net, 0), back.reduce((a, r) => a + r.net, 0), [...sold, ...back].reduce((a, r) => a + r.vat, 0));
  };
  const b1 = sum(["STANDARD", "REDUCED"]), b3 = sum(["ZERO"]), b5 = sum(["EXEMPT"]);
  const b2 = box(), b4 = box();
  const b6 = box(b1.amount + b2.amount + b3.amount + b4.amount + b5.amount, b1.adjustment + b2.adjustment + b3.adjustment + b4.adjustment + b5.adjustment, b1.vat + b2.vat);
  const b7 = box(p.standard.net, 0, p.standard.vat), b8 = box(), b9 = box();
  const b10 = box(p.zero.net), b11 = box(p.exempt.net);
  const b12 = box(b7.amount + b8.amount + b9.amount + b10.amount + b11.amount, 0, b7.vat + b8.vat + b9.vat);
  const b13 = b6.vat - b12.vat;
  return { b1, b2, b3, b4, b5, b6, b7, b8, b9, b10, b11, b12, b13, b14: 0, b15: 0, b16: b13 };
}

export const EMIRATES = ["Abu Dhabi", "Dubai", "Sharjah", "Ajman", "Umm Al Quwain", "Ras Al Khaimah", "Fujairah"] as const;
/** FTA VAT201: standard rated sales per emirate (1a to 1g), zero-rated and exempt sales, expenses and the tax due. */
export async function uaeVat201(orgId: string, range: { gte: Date; lt: Date }) {
  const s = await sales(orgId, range);
  const p = await purchases(orgId, range);
  const standard = s.filter((r) => r.vatCode === "STANDARD" || r.vatCode === "REDUCED");
  // A store without an emirate is counted under Dubai and flagged, so nothing goes missing.
  const unassigned = standard.some((r) => !r.emirate || !(EMIRATES as readonly string[]).includes(r.emirate));
  const byEmirate = EMIRATES.map((e) => {
    const rows = standard.filter((r) => (r.emirate && (EMIRATES as readonly string[]).includes(r.emirate) ? r.emirate : "Dubai") === e);
    return { emirate: e, amount: rows.reduce((a, r) => a + r.net, 0), vat: rows.reduce((a, r) => a + r.vat, 0) };
  });
  const zero = s.filter((r) => r.vatCode === "ZERO").reduce((a, r) => a + r.net, 0);
  const exempt = s.filter((r) => r.vatCode === "EXEMPT").reduce((a, r) => a + r.net, 0);
  const salesAmount = byEmirate.reduce((a, e) => a + e.amount, 0) + zero + exempt;
  const salesVat = byEmirate.reduce((a, e) => a + e.vat, 0);
  const expenses = { amount: p.standard.net, vat: p.standard.vat };
  return {
    byEmirate, unassigned,
    box2: { amount: 0, vat: 0 }, box3: { amount: 0, vat: 0 }, box4: zero, box5: exempt, box6: { amount: 0, vat: 0 }, box7: { amount: 0, vat: 0 },
    box8: { amount: salesAmount, vat: salesVat },
    box9: expenses, box10: { amount: 0, vat: 0 }, box11: expenses,
    box12: salesVat, box13: expenses.vat, box14: salesVat - expenses.vat,
  };
}
