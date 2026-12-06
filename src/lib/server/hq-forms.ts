import "server-only";
import { chargesVatOn } from "@/lib/server/hq-vat";
import type { HqLine } from "@prisma/client";
import { db } from "./db";
import { latestRates } from "./hq";
import { currenciesFrom, minorToInput } from "@/lib/hq/money";
import { baseCurrency, hqVatChoices } from "@/lib/hq/base";
import { londonDate } from "@/lib/dates";

/** What the quote and invoice editor needs: clients, catalogue, currencies and the latest rates. */
export async function documentFormData(alsoProject?: string | null) {
  const [clients, items, rates, projects] = await Promise.all([
    db.hqClient.findMany({ where: { archived: false }, select: { id: true, name: true, currency: true, paymentDays: true }, orderBy: { name: "asc" } }),
    db.hqItem.findMany({ where: { active: true }, select: { id: true, name: true, description: true, currency: true, priceMinor: true, unit: true, trackStock: true, onHand: true, vatCode: true }, orderBy: { name: "asc" } }),
    latestRates(),
    db.hqProject.findMany({ where: { OR: [{ status: { in: ["PLANNED", "ACTIVE", "ON_HOLD"] } }, ...(alsoProject ? [{ id: alsoProject }] : [])] }, select: { id: true, name: true, clientId: true }, orderBy: { name: "asc" } }),
  ]);
  return { clients, items: items.map((i) => ({ ...i, onHand: Number(i.onHand) })), rates, projects, currencies: currenciesFrom(baseCurrency()), base: baseCurrency(), chargeVat: await chargesVatOn(new Date()), ...hqVatChoices() };
}

export const linesForForm = (lines: HqLine[], currency: string) =>
  lines.map((l) => ({
    itemId: l.itemId, description: l.description, quantity: String(Number(l.quantity)), unit: minorToInput(l.unitMinor, currency),
    discountPct: Number(l.discountPct) ? String(Number(l.discountPct)) : "", taxPct: String(Number(l.taxPct)),
  }));

export const ymd = (d: Date | null | undefined) => (d ? londonDate(d) : undefined);

/** Accounts for the pickers on bills, journals and bank lines. */
export async function accountOptions() {
  const { ensureHqChart } = await import("./hq-books");
  await ensureHqChart();
  const all = await db.hqAccount.findMany({ where: { archived: false }, orderBy: { code: "asc" }, select: { id: true, code: true, name: true, type: true, isBank: true, currency: true } });
  return { all, banks: all.filter((a) => a.isBank), nonBank: all.filter((a) => !a.isBank) };
}

/** What the purchase request and order editor needs. */
export async function purchaseFormData() {
  const { ensureHqChart } = await import("./hq-books");
  const { purchasingRules } = await import("./hq-purchasing");
  const { isSaudiHq, fmtBase } = await import("@/lib/hq/base");
  const { BILL_VAT_TREATMENTS } = await import("@/lib/hq/saudi-vat");
  await ensureHqChart();
  const [suppliers, items, accounts, rates, rules] = await Promise.all([
    db.hqSupplier.findMany({ where: { archived: false }, orderBy: { name: "asc" }, select: { id: true, name: true, currency: true, expenseAccountId: true } }),
    db.hqItem.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, sku: true, trackStock: true, costMinor: true, currency: true, description: true } }),
    // Costs, and fixed assets bought (codes under 1000).
    db.hqAccount.findMany({ where: { archived: false, isBank: false, OR: [{ type: "EXPENSE" }, { type: "ASSET", code: { lt: "1000" } }] }, orderBy: { code: "asc" }, select: { id: true, code: true, name: true, type: true } }),
    latestRates(),
    purchasingRules(),
  ]);
  // Account mapping: each item's purchase account (item, then its group), and the company default for the rest.
  const { hqKeyAccounts, itemAccounts } = await import("./hq-mapping");
  const [keys, of] = await Promise.all([hqKeyAccounts(), itemAccounts(db, items.map((i) => i.id))]);
  const idOf = (a: { id: string } | { key: string }) => ("id" in a ? a.id : keys.get(a.key) ?? null);
  return {
    suppliers, items: items.map((i) => ({ ...i, purchaseAccountId: idOf(of(i.id).purchase) })), defaultAccountId: keys.get("PURCHASES") ?? "", accounts: accounts.filter((a) => !/depreciation/i.test(a.name)), rates, base: baseCurrency(), currencies: currenciesFrom(baseCurrency()),
    chargeVat: await chargesVatOn(new Date()), ...hqVatChoices(), vatTreatments: isSaudiHq() ? BILL_VAT_TREATMENTS : undefined,
    limitText: `Over ${fmtBase(rules.limit)} (with VAT) needs the owner's approval.`,
  };
}
