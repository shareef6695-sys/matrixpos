"use server";
// Fixed assets and budgets (ERP phase 5).
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/server/db";
import { requireHq, hqAudit } from "@/lib/server/hq";
import { HqLockedError, ensureHqChart } from "@/lib/server/hq-books";
import { AssetError, assetAccounts, disposeAsset, nextAssetNumber, postDepreciation, undoDepreciation, undoDisposal } from "@/lib/server/hq-assets";
import { str, opt, ymd } from "@/lib/server/hq-doc-form";
import { budgetPeriods, spread } from "@/lib/hq/assets";
import { isPeriod } from "@/lib/hq/hr";
import { parseMoney } from "@/lib/hq/money";
import { baseCurrency } from "@/lib/hq/base";
import { londonDate } from "@/lib/dates";
import type { FormState } from "./auth";

const back = (path: string, error: string): never => redirect(`${path}?error=${encodeURIComponent(error)}`);
const money = (f: FormData, k: string) => {
  const s = str(f, k, 30);
  return s ? parseMoney(s, baseCurrency()) : 0;
};
async function guarded(path: string, f: () => Promise<unknown>) {
  try {
    await f();
  } catch (e) {
    if (e instanceof HqLockedError || e instanceof AssetError) back(path, e.message);
    throw e;
  }
}

// ---------------- Fixed assets ----------------

export async function saveAsset(_: FormState, f: FormData): Promise<FormState> {
  const h = await requireHq("accounts.edit");
  const id = opt(f, "id", 40);
  const name = str(f, "name", 200);
  if (!name) return { error: "Say what the asset is" };
  const existing = id ? await db.hqAsset.findUnique({ where: { id }, include: { _count: { select: { depreciation: true } } } }) : null;
  if (id && !existing) return { error: "Asset not found" };
  const locked = !!existing && (existing._count.depreciation > 0 || existing.status !== "ACTIVE");
  const details = { name, serialNo: opt(f, "serialNo", 120), location: opt(f, "location", 200), supplierName: opt(f, "supplierName", 200), notes: opt(f, "notes", 4000) };
  if (locked) {
    // Depreciation has been charged on what it cost and how long it lasts: only the description can change now.
    await db.hqAsset.update({ where: { id: id! }, data: details });
  } else {
    const { cost, dep } = await assetAccounts();
    // An asset class (Account mapping) sets the cost and accumulated depreciation accounts.
    const classId = opt(f, "classId", 40);
    const cls = classId ? await db.hqAssetClass.findUnique({ where: { id: classId } }) : null;
    if (classId && !cls) return { error: "Choose an asset class from the list" };
    const costAccountId = cls?.costAccountId ?? str(f, "costAccountId", 40), depAccountId = cls?.depAccountId ?? str(f, "depAccountId", 40);
    if (!cost.some((a) => a.id === costAccountId)) return { error: "Choose the fixed asset account it's in" };
    if (!dep.some((a) => a.id === depAccountId)) return { error: "Choose the depreciation account for it" };
    const purchaseDate = ymd(str(f, "purchaseDate"));
    if (!purchaseDate) return { error: "Enter the date it was bought" };
    const inServiceDate = ymd(str(f, "inServiceDate")) ?? purchaseDate;
    if (inServiceDate < purchaseDate) return { error: "It can't be in use before it was bought" };
    const costMinor = money(f, "cost"), residualMinor = money(f, "residual"), openingDepMinor = money(f, "openingDep");
    if (costMinor == null || costMinor <= 0) return { error: "Enter what it cost (before VAT you can reclaim)" };
    if (residualMinor == null || residualMinor < 0 || residualMinor >= costMinor) return { error: "The value at the end of its life has to be less than its cost" };
    if (openingDepMinor == null || openingDepMinor < 0 || openingDepMinor > costMinor - residualMinor) return { error: "Depreciation already charged can't be more than cost less residual value" };
    const lifeText = str(f, "lifeYears", 6);
    const lifeMonths = lifeText ? Math.round(Number(lifeText) * 12) : cls?.lifeMonths ?? NaN; // blank: the class's
    if (!Number.isFinite(lifeMonths) || lifeMonths < 1 || lifeMonths > 600) return { error: "Enter its useful life in years, e.g. 3 or 2.5" };
    const data = { ...details, classId: cls?.id ?? null, costAccountId, depAccountId, purchaseDate, inServiceDate, costMinor, residualMinor, openingDepMinor, lifeMonths, billId: opt(f, "billId", 40) };
    if (id) await db.hqAsset.update({ where: { id }, data });
    else {
      const a = await db.hqAsset.create({ data: { ...data, number: await nextAssetNumber(), createdById: h.userId } });
      await hqAudit(h, "asset.create", { assetId: a.id, cost: costMinor });
      revalidatePath("/platform/accounts/assets");
      redirect(`/platform/accounts/assets/${a.id}`);
    }
  }
  await hqAudit(h, "asset.update", { assetId: id! });
  revalidatePath("/platform/accounts/assets");
  redirect(`/platform/accounts/assets/${id}`);
}

export async function assetAction(f: FormData) {
  const h = await requireHq("accounts.edit");
  const id = str(f, "id", 40);
  const op = str(f, "op", 20);
  const path = `/platform/accounts/assets/${id}`;
  const a = await db.hqAsset.findUnique({ where: { id }, include: { _count: { select: { depreciation: true } } } });
  if (!a) return;
  if (op === "dispose") {
    const date = str(f, "date", 10) || londonDate();
    if (!ymd(date)) back(path, "Enter the date it was sold or scrapped");
    const proceeds = money(f, "proceeds");
    if (proceeds == null || proceeds < 0) back(path, "Check the amount it was sold for");
    const bank = proceeds ? await db.hqAccount.findFirst({ where: { id: str(f, "bankId", 40), isBank: true } }) : null;
    if (proceeds && !bank) back(path, "Choose the account the money went into");
    await guarded(path, () => db.$transaction(async (tx) => { await ensureHqChart(tx); await disposeAsset(id, { date, proceedsMinor: proceeds!, bankId: bank?.id ?? null, note: opt(f, "note", 500) }, h.userId, tx); }));
  } else if (op === "undispose") {
    await guarded(path, () => db.$transaction(async (tx) => undoDisposal(id, tx)));
  } else if (op === "delete") {
    if (a._count.depreciation || a.status !== "ACTIVE") back(path, "Depreciation has been charged on it, so it has to stay in the register. Dispose of it instead.");
    await db.hqAsset.delete({ where: { id } });
    await hqAudit(h, "asset.delete", { assetId: id, number: a.number });
    redirect("/platform/accounts/assets");
  } else return;
  await hqAudit(h, `asset.${op}`, { assetId: id });
  revalidatePath(path);
  revalidatePath("/platform/accounts/assets");
}

export async function runDepreciation(_: FormState, f: FormData): Promise<FormState> {
  const h = await requireHq("accounts.edit");
  const period = str(f, "period", 7);
  if (!isPeriod(period)) return { error: "Choose the month" };
  try {
    const run = await db.$transaction(async (tx) => { await ensureHqChart(tx); return postDepreciation(period, h.userId, tx); }, { timeout: 60_000 });
    await hqAudit(h, "depreciation.post", { period, total: run.totalMinor });
  } catch (e) {
    if (e instanceof HqLockedError || e instanceof AssetError) return { error: e.message };
    throw e;
  }
  revalidatePath("/platform/accounts/assets");
  return { ok: `Depreciation for ${period} is in the books` };
}

export async function undoDepreciationRun(f: FormData) {
  const h = await requireHq("accounts.edit");
  const id = str(f, "id", 40);
  await guarded("/platform/accounts/assets", () => db.$transaction(async (tx) => undoDepreciation(id, tx)));
  await hqAudit(h, "depreciation.undo", { runId: id });
  revalidatePath("/platform/accounts/assets");
}

// ---------------- Budgets ----------------

export async function createBudget(_: FormState, f: FormData): Promise<FormState> {
  const h = await requireHq("accounts.edit");
  const name = str(f, "name", 120) || "Budget";
  const startPeriod = str(f, "startPeriod", 7);
  if (!isPeriod(startPeriod)) return { error: "Choose the first month of the year" };
  if (await db.hqBudget.findUnique({ where: { name_startPeriod: { name, startPeriod } } })) return { error: "There's already a budget with that name for that year" };
  const copyFrom = opt(f, "copyFrom", 40);
  const source = copyFrom ? await db.hqBudget.findUnique({ where: { id: copyFrom }, include: { lines: true } }) : null;
  const periods = budgetPeriods(startPeriod);
  const lines = source
    ? source.lines.map((l) => ({ accountId: l.accountId, period: periods[budgetPeriods(source.startPeriod).indexOf(l.period)], amountMinor: l.amountMinor })).filter((l) => l.period)
    : [];
  const b = await db.hqBudget.create({ data: { name, startPeriod, lines: { create: lines } } });
  await hqAudit(h, "budget.create", { budgetId: b.id });
  revalidatePath("/platform/accounts/budgets");
  redirect(`/platform/accounts/budgets/${b.id}/edit`);
}

/**
 * Saves the grid: for each account, either 12 monthly amounts, or a yearly amount spread evenly where the months
 * are blank.
 */
export async function saveBudget(_: FormState, f: FormData): Promise<FormState> {
  const h = await requireHq("accounts.edit");
  const b = await db.hqBudget.findUnique({ where: { id: str(f, "id", 40) } });
  if (!b) return { error: "Budget not found" };
  const name = str(f, "name", 120) || b.name;
  const periods = budgetPeriods(b.startPeriod);
  const accounts = await db.hqAccount.findMany({ where: { type: { in: ["INCOME", "EXPENSE"] } }, select: { id: true, code: true } });
  const lines: { accountId: string; period: string; amountMinor: number }[] = [];
  for (const a of accounts) {
    const months = periods.map((_, i) => str(f, `a_${a.id}_${i}`, 20));
    const annual = str(f, `a_${a.id}_year`, 20);
    let amounts: number[];
    if (months.some(Boolean)) {
      const parsed = months.map((m) => (m ? parseMoney(m, baseCurrency()) : 0));
      if (parsed.some((x) => x == null)) return { error: `${a.code}: check the monthly amounts` };
      amounts = parsed as number[];
    } else if (annual) {
      const y = parseMoney(annual, baseCurrency());
      if (y == null) return { error: `${a.code}: check the yearly amount` };
      amounts = spread(y);
    } else continue;
    amounts.forEach((amountMinor, i) => { if (amountMinor) lines.push({ accountId: a.id, period: periods[i], amountMinor }); });
  }
  await db.$transaction([
    db.hqBudgetLine.deleteMany({ where: { budgetId: b.id } }),
    db.hqBudget.update({ where: { id: b.id }, data: { name, lines: { create: lines } } }),
  ]);
  await hqAudit(h, "budget.update", { budgetId: b.id, lines: lines.length });
  revalidatePath(`/platform/accounts/budgets/${b.id}`);
  redirect(`/platform/accounts/budgets/${b.id}`);
}

export async function deleteBudget(f: FormData) {
  const h = await requireHq("accounts.edit");
  const id = str(f, "id", 40);
  await db.hqBudget.delete({ where: { id } }).catch(() => null);
  await hqAudit(h, "budget.delete", { budgetId: id });
  revalidatePath("/platform/accounts/budgets");
  redirect("/platform/accounts/budgets");
}
