import "server-only";
// Fixed assets (ERP phase 5): the register, the monthly depreciation run and disposals.
import type { HqAsset, Prisma, PrismaClient } from "@prisma/client";
import { db } from "./db";
import { nextDocNumber } from "./hq-numbers";
import { hqBalances, postHq, unpostHq } from "./hq-books";
import { depreciationFor, depreciationJournal, disposalJournal } from "@/lib/hq/assets";
import { periodDates } from "@/lib/hq/hr";
import { londonDate, londonDayStart, addDays } from "@/lib/dates";

type Tx = Prisma.TransactionClient | PrismaClient;

export class AssetError extends Error {}

/** FA-0001, FA-0002..., or as set under Setup → Number ranges. */
export const nextAssetNumber = (tx: Tx = db, at = new Date()) => nextDocNumber("ASSET", at, tx);

/** Fixed asset accounts (codes under 1000): cost accounts, and the accumulated depreciation ones. */
export async function assetAccounts() {
  const all = await db.hqAccount.findMany({ where: { type: "ASSET", code: { lt: "1000" }, archived: false }, orderBy: { code: "asc" }, select: { id: true, code: true, name: true } });
  return { all, cost: all.filter((a) => !/depreciation/i.test(a.name)), dep: all.filter((a) => /depreciation/i.test(a.name)) };
}

/** Depreciation charged on each asset so far: opening plus every posted month. */
export async function chargedByAsset(ids?: string[], tx: Tx = db) {
  const sums = await tx.hqDepreciationLine.groupBy({ by: ["assetId"], where: ids ? { assetId: { in: ids } } : {}, _sum: { amountMinor: true } });
  return new Map(sums.map((s) => [s.assetId, s._sum.amountMinor ?? 0]));
}
export const chargedOf = (a: Pick<HqAsset, "id" | "openingDepMinor">, posted: Map<string, number>) => a.openingDepMinor + (posted.get(a.id) ?? 0);

const forDep = (a: HqAsset, charged: number) => ({
  costMinor: a.costMinor, residualMinor: a.residualMinor, lifeMonths: a.lifeMonths, inService: londonDate(a.inServiceDate),
  disposedOn: a.disposedOn ? londonDate(a.disposedOn) : null, chargedMinor: charged,
});

/** What a month's run would charge, asset by asset. */
export async function previewDepreciation(period: string, tx: Tx = db) {
  const { end } = periodDates(period);
  const assets = await tx.hqAsset.findMany({ where: { inServiceDate: { lt: londonDayStart(addDays(end, 1)) } }, orderBy: { number: "asc" }, include: { class: { select: { expenseAccountId: true } } } });
  const posted = await chargedByAsset(assets.map((a) => a.id), tx);
  return assets
    .map((a) => ({ asset: a, amountMinor: depreciationFor(forDep(a, chargedOf(a, posted)), period) }))
    .filter((x) => x.amountMinor > 0);
}

/** Posts a month's depreciation. Months go in order: none after the latest run. */
export async function postDepreciation(period: string, userId: string, tx: Tx) {
  if (await tx.hqDepreciationRun.findUnique({ where: { period } })) throw new AssetError(`Depreciation for ${period} is already in the books`);
  const later = await tx.hqDepreciationRun.findFirst({ where: { period: { gt: period } }, select: { period: true } });
  if (later) throw new AssetError(`Depreciation for ${later.period} is already in the books, so an earlier month can't be added now`);
  const lines = await previewDepreciation(period, tx);
  if (!lines.length) throw new AssetError(`Nothing to depreciate for ${period}`);
  const { end } = periodDates(period);
  const total = lines.reduce((n, l) => n + l.amountMinor, 0);
  const run = await tx.hqDepreciationRun.create({
    data: { period, date: londonDayStart(end), totalMinor: total, createdById: userId, lines: { create: lines.map((l) => ({ assetId: l.asset.id, amountMinor: l.amountMinor })) } },
  });
  await postHq(tx, {
    date: run.date, source: "DEPRECIATION", sourceId: run.id, reference: `Depreciation ${period}`, userId,
    // The charge goes to the asset class's depreciation account, or the company default (Account mapping).
    lines: depreciationJournal(lines.map((l) => ({ depAccountId: l.asset.depAccountId, amountMinor: l.amountMinor, expenseAccountId: l.asset.class?.expenseAccountId })), period),
  });
  return run;
}

/** Takes the latest month's depreciation back out. */
export async function undoDepreciation(runId: string, tx: Tx) {
  const run = await tx.hqDepreciationRun.findUniqueOrThrow({ where: { id: runId } });
  const later = await tx.hqDepreciationRun.findFirst({ where: { period: { gt: run.period } }, select: { period: true } });
  if (later) throw new AssetError(`Undo ${later.period} first: months come out latest first`);
  await unpostHq(tx, "DEPRECIATION", run.id);
  await tx.hqDepreciationRun.delete({ where: { id: runId } });
}

/** Sells or scraps an asset: posts the proceeds, takes its cost and depreciation off, and the profit or loss. */
export async function disposeAsset(id: string, o: { date: string; proceedsMinor: number; bankId: string | null; note: string | null }, userId: string, tx: Tx) {
  const a = await tx.hqAsset.findUniqueOrThrow({ where: { id }, include: { class: { select: { disposalAccountId: true } } } });
  if (a.status !== "ACTIVE") throw new AssetError("This asset has already been disposed of");
  if (o.date < londonDate(a.purchaseDate)) throw new AssetError("It can't be sold before it was bought");
  const after = await tx.hqDepreciationLine.findFirst({ where: { assetId: id, run: { period: { gte: o.date.slice(0, 7) } } }, include: { run: { select: { period: true } } } });
  if (after) throw new AssetError(`Depreciation for ${after.run.period} is already charged on it. Undo that month first, or date the disposal later.`);
  const charged = chargedOf(a, await chargedByAsset([id], tx));
  await tx.hqAsset.update({ where: { id }, data: { status: "DISPOSED", disposedOn: londonDayStart(o.date), proceedsMinor: o.proceedsMinor, disposalBankId: o.bankId, disposalNote: o.note } });
  await postHq(tx, {
    date: londonDayStart(o.date), source: "ASSET_DISPOSAL", sourceId: a.id, reference: a.number, memo: `${a.name} ${o.proceedsMinor ? "sold" : "scrapped"}`, userId,
    lines: disposalJournal({ costAccountId: a.costAccountId, depAccountId: a.depAccountId, costMinor: a.costMinor, chargedMinor: charged, proceedsMinor: o.proceedsMinor, bankId: o.bankId, disposalAccountId: a.class?.disposalAccountId }),
  });
}

export async function undoDisposal(id: string, tx: Tx) {
  const a = await tx.hqAsset.findUniqueOrThrow({ where: { id } });
  if (a.status !== "DISPOSED") return;
  await unpostHq(tx, "ASSET_DISPOSAL", a.id);
  await tx.hqAsset.update({ where: { id }, data: { status: "ACTIVE", disposedOn: null, proceedsMinor: null, disposalBankId: null, disposalNote: null } });
}

/**
 * Does the register agree with the books? For each fixed asset account: cost of assets still held against the cost
 * account's balance, and their depreciation against the accumulated depreciation account.
 */
export async function registerCheck() {
  const [{ all }, assets, balances] = await Promise.all([assetAccounts(), db.hqAsset.findMany({ where: { status: "ACTIVE" } }), hqBalances({})]);
  const posted = await chargedByAsset(assets.map((a) => a.id));
  const reg = new Map<string, number>();
  for (const a of assets) {
    reg.set(a.costAccountId, (reg.get(a.costAccountId) ?? 0) + a.costMinor);
    reg.set(a.depAccountId, (reg.get(a.depAccountId) ?? 0) - chargedOf(a, posted));
  }
  return all
    .map((acc) => ({ account: acc, register: reg.get(acc.id) ?? 0, books: balances.find((b) => b.id === acc.id)?.balance ?? 0 }))
    .filter((r) => r.register !== 0 || r.books !== 0);
}
