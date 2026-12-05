import "server-only";
import { randomBytes } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import { db } from "./db";
import { hqTz } from "@/lib/hq/base";
import { DEFAULT_SERIES, DOC_KINDS, formatNumber, isDocKind, periodKey, yearMonth, type DocKind, type NumberSeries, type ResetRule, type YearFormat } from "@/lib/hq/numbering";

type Tx = Prisma.TransactionClient | PrismaClient;

/** The settings for a kind: what was saved under Number ranges, or the default. */
export async function seriesFor(kind: DocKind, tx: Tx = db): Promise<NumberSeries> {
  const r = await tx.hqNumberSeries.findUnique({ where: { kind } });
  if (!r) return DEFAULT_SERIES[kind];
  return { prefix: r.prefix, separator: r.separator, yearFormat: r.yearFormat as YearFormat, withMonth: r.withMonth, digits: r.digits, reset: r.reset as ResetRule };
}

export async function allSeries(): Promise<Record<DocKind, NumberSeries>> {
  const out = { ...DEFAULT_SERIES };
  for (const k of DOC_KINDS) out[k] = await seriesFor(k);
  return out;
}

/** What the counter would give next for the period a date falls in (1 when nothing has been numbered yet). */
export async function peekNext(kind: DocKind, at = new Date(), tx: Tx = db) {
  const s = await seriesFor(kind, tx);
  const period = periodKey(s, yearMonth(at, hqTz()));
  const c = await tx.hqNumberCounter.findUnique({ where: { kind_period: { kind, period } } });
  return { series: s, period, next: c?.next ?? 1, issued: c?.issued ?? 0 };
}

/** Whether a number is already on a document of that kind (old numbers, or one typed in by moving the counter). */
async function taken(kind: DocKind, number: string, tx: Tx) {
  const where = { where: { number }, select: { id: true } } as const;
  switch (kind) {
    case "QUOTE": return !!(await tx.hqQuote.findUnique(where));
    case "SALES_ORDER": return !!(await tx.hqSalesOrder.findUnique(where));
    case "DELIVERY": return !!(await tx.hqDeliveryNote.findUnique(where));
    // MatrixPOS subscription invoices share the invoice numbers.
    case "INVOICE": return !!(await tx.hqInvoice.findUnique(where)) || !!(await tx.subscriptionInvoice.findUnique(where));
    case "CREDIT_NOTE": return !!(await tx.hqCreditNote.findUnique(where));
    case "PURCHASE_REQUEST": return !!(await tx.hqPurchaseRequest.findUnique(where));
    case "PURCHASE_ORDER": return !!(await tx.hqPurchaseOrder.findUnique(where));
    case "GOODS_RECEIVED": return !!(await tx.hqReceipt.findUnique(where));
    case "TRANSFER": return !!(await tx.hqTransfer.findUnique(where));
    case "BILL": return !!(await tx.hqBill.findUnique(where));
    case "EXPENSE_CLAIM": return !!(await tx.hqExpenseClaim.findUnique(where));
    case "PAYSLIP": return !!(await tx.hqPayslip.findUnique(where));
    case "EMPLOYEE": return !!(await tx.hqEmployee.findUnique(where));
    case "ASSET": return !!(await tx.hqAsset.findUnique(where));
  }
}

/**
 * Gives out the next number of a kind, for a document dated `at`. The counter row is bumped and locked until
 * the transaction ends, so pass the transaction that creates (or issues) the document: if it rolls back, the
 * number is given back, which keeps invoices and credit notes free of gaps. A number that's already on a
 * document is passed over.
 */
export async function nextDocNumber(kind: DocKind, at: Date = new Date(), tx: Tx = db): Promise<string> {
  const s = await seriesFor(kind, tx);
  const ym = yearMonth(at, hqTz());
  const period = periodKey(s, ym);
  for (let guard = 0; guard < 100_000; guard++) {
    const rows = await tx.$queryRaw<{ n: number }[]>`
      INSERT INTO "HqNumberCounter" ("kind", "period", "next", "issued") VALUES (${kind}, ${period}, 2, 1)
      ON CONFLICT ("kind", "period") DO UPDATE SET "next" = "HqNumberCounter"."next" + 1, "issued" = "HqNumberCounter"."issued" + 1
      RETURNING "next" - 1 AS n`;
    const number = formatNumber(s, Number(rows[0].n), ym);
    if (!(await taken(kind, number, tx))) return number;
  }
  throw new Error(`No free ${kind} number left`);
}

// Letters and digits that can't be mixed up (no 0/O, 1/I/L).
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

/** A draft invoice's stand-in number, DRAFT-K7Q3M, until it's sent and gets its real one. */
export async function draftInvoiceNumber(tx: Tx = db) {
  for (;;) {
    const number = `DRAFT-${Array.from(randomBytes(5), (b) => ALPHABET[b % ALPHABET.length]).join("")}`;
    if (!(await tx.hqInvoice.findUnique({ where: { number }, select: { id: true } }))) return number;
  }
}

export const isDraftNumber = (n: string) => n.startsWith("DRAFT-");

/**
 * Gives a draft invoice its number from the invoice range, dated by its issue date, unless it has one already.
 * Run inside the transaction that sends it.
 */
export async function issueInvoiceNumber(tx: Prisma.TransactionClient, id: string) {
  const inv = await tx.hqInvoice.findUniqueOrThrow({ where: { id }, select: { numberIssuedAt: true, issueDate: true, number: true } });
  if (inv.numberIssuedAt) return inv.number;
  const number = await nextDocNumber("INVOICE", inv.issueDate, tx);
  await tx.hqInvoice.update({ where: { id }, data: { number, numberIssuedAt: new Date() } });
  return number;
}

export { isDocKind };
