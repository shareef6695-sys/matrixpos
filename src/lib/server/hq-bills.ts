import "server-only";
import type { Prisma } from "@prisma/client";

/** Works out a bill's paid amount and status from its payments. */
export async function settleBill(tx: Prisma.TransactionClient, id: string) {
  const b = await tx.hqBill.findUniqueOrThrow({ where: { id }, include: { payments: true } });
  if (b.status === "VOID") return b;
  const paid = b.payments.reduce((n, p) => n + p.amountMinor, 0);
  return tx.hqBill.update({ where: { id }, data: { paidMinor: paid, status: paid >= b.totalMinor ? "PAID" : paid > 0 ? "PARTIAL" : "OPEN" } });
}
