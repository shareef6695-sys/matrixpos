import "server-only";
import { randomBytes } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import { db } from "./db";
import { postHq } from "./hq-books";
import { hqSettings } from "./hq-vat";
import { baseCurrency, hqTz } from "@/lib/hq/base";
import { approvalLimit, poStatus, priceVarianceJournal, stateOf, type PoStatus } from "@/lib/hq/purchasing";
import { fromMilli, milli } from "@/lib/hq/stock";

type Tx = Prisma.TransactionClient | PrismaClient;

const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const code = () => Array.from(randomBytes(5), (b) => ALPHABET[b % ALPHABET.length]).join("");
const year = (at: Date) => at.toLocaleDateString("en-GB", { year: "numeric", timeZone: hqTz() });

/** MPPR (purchase request) and MPPO (purchase order) numbers. */
export async function nextPurchaseNumber(kind: "MPPR" | "MPPO", at = new Date()) {
  for (;;) {
    const number = `${kind}-${year(at)}-${code()}`;
    const taken = kind === "MPPR" ? await db.hqPurchaseRequest.findUnique({ where: { number } }) : await db.hqPurchaseOrder.findUnique({ where: { number } });
    if (!taken) return number;
  }
}

/** The approval limit and price tolerance in force. */
export async function purchasingRules() {
  const s = await hqSettings();
  return { limit: approvalLimit(baseCurrency(), s?.approvalLimitMinor), tolerancePct: s?.priceTolerancePct != null ? Number(s.priceTolerancePct) : 0 };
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
