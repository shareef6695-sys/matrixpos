import "server-only";
import type { Prisma, PrismaClient } from "@prisma/client";
import { db } from "./db";
import { postHq } from "./hq-books";
import { hqSettings } from "./hq-vat";
import { baseCurrency } from "@/lib/hq/base";
import { nextDocNumber } from "./hq-numbers";
import { approvalLimit, poStatus, priceVarianceJournal, stateOf, type PoStatus } from "@/lib/hq/purchasing";
import { fromMilli, milli } from "@/lib/hq/stock";

type Tx = Prisma.TransactionClient | PrismaClient;

/** Purchase request (MPPR) and purchase order (MPPO) numbers, from Setup → Number ranges. */
export const nextPurchaseNumber = (kind: "MPPR" | "MPPO", at = new Date(), tx: Tx = db) =>
  nextDocNumber(kind === "MPPR" ? "PURCHASE_REQUEST" : "PURCHASE_ORDER", at, tx);

/** The approval limit and price tolerance in force. */
export async function purchasingRules() {
  const s = await hqSettings();
  return { limit: approvalLimit(baseCurrency(), s?.approvalLimitMinor), tolerancePct: s?.priceTolerancePct != null ? Number(s.priceTolerancePct) : 0, billTwoPeople: s?.billTwoPeople ?? true };
}

/** Works a purchase order's status out again after goods come in, a bill is matched, or either is undone. */
export async function refreshPo(tx: Tx, id: string) {
  const po = await tx.hqPurchaseOrder.findUnique({ where: { id }, include: { lines: true } });
  if (!po) return;
  const status = poStatus(po.status as PoStatus, po.lines.map(stateOf));
  if (status !== po.status) await tx.hqPurchaseOrder.update({ where: { id }, data: { status, closedAt: status === "CLOSED" ? new Date() : null } });
}

/**
 * A bill matched to a purchase order is voided: what it billed can be billed again, and its price difference
 * journal is reversed with it.
 */
export async function releaseBillFromPo(tx: Tx, billId: string, userId?: string | null) {
  const b = await tx.hqBill.findUnique({ where: { id: billId }, include: { lines: true } });
  if (!b?.purchaseOrderId) return;
  const cleared = await tx.hqJournal.findUnique({ where: { source_sourceId: { source: "BILL_PPV", sourceId: billId } }, include: { lines: true } });
  if (cleared) await postHq(tx, {
    date: b.voidedAt ?? new Date(), source: "BILL_PPV_VOID", sourceId: billId, reference: b.reference, memo: `Bill from ${b.payee} voided`, userId,
    lines: cleared.lines.map((l) => ({ account: { id: l.accountId }, debit: l.creditPence, credit: l.debitPence })),
  });
  for (const l of b.lines.filter((x) => x.poLineId)) {
    const pl = await tx.hqPurchaseLine.findUnique({ where: { id: l.poLineId! } });
    if (!pl) continue;
    await tx.hqPurchaseLine.update({
      where: { id: pl.id },
      data: { billedQty: fromMilli(Math.max(0, milli(pl.billedQty) - milli(l.quantity))), billedBase: Math.max(0, pl.billedBase - (l.grniBase ?? 0)) },
    });
  }
  await refreshPo(tx, b.purchaseOrderId);
}

/** Posts the price difference journal for a bill matched to an order. */
export async function postPriceVariance(tx: Tx, billId: string, diffBase: number, userId?: string | null) {
  const b = await tx.hqBill.findUniqueOrThrow({ where: { id: billId } });
  await postHq(tx, { date: b.date, source: "BILL_PPV", sourceId: billId, reference: b.reference, memo: `Price difference on the bill from ${b.payee}`, userId, lines: priceVarianceJournal(diffBase) });
}
