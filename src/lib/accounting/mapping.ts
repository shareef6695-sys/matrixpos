// Shop account mapping: which ledger account each automatic posting goes to, and where each product's sales and
// cost of sales go (product, then its category, then the business's default). Pure, unit tested.
import { allocate } from "@/lib/pos/money";
import { DEFAULT_CHART, type AccountType, type SystemKey } from "./ledger";

export interface ShopMappingRow { key: SystemKey; label: string; help?: string; types: AccountType[]; bank?: boolean }

/** The business's defaults, in the order the Account mapping page shows them. */
export const SHOP_MAPPING: { title: string; rows: ShopMappingRow[] }[] = [
  { title: "Sales", rows: [
    { key: "SALES", label: "Shop sales", help: "Products with no sales account of their own or their category's", types: ["INCOME"] },
    { key: "OTHER_INCOME", label: "Other income", types: ["INCOME"] },
    { key: "VAT_OUTPUT", label: "VAT on sales", types: ["LIABILITY"] },
  ] },
  { title: "Stock and purchases", rows: [
    { key: "STOCK", label: "Stock", types: ["ASSET"] },
    { key: "COST_OF_SALES", label: "Cost of goods sold", help: "Products with no cost of sales account of their own or their category's", types: ["EXPENSE"] },
    { key: "STOCK_LOSS", label: "Stock losses and waste", types: ["EXPENSE"] },
    { key: "CREDITORS", label: "Trade creditors (suppliers)", types: ["LIABILITY"] },
    { key: "VAT_INPUT", label: "VAT on purchases", types: ["LIABILITY", "ASSET"] },
    { key: "GENERAL_EXPENSES", label: "General expenses", types: ["EXPENSE"] },
  ] },
  { title: "Tills, bank and cash", rows: [
    { key: "CASH_TILL", label: "Cash in tills", types: ["ASSET"], bank: true },
    { key: "CASH_SAFE", label: "Cash in safe / to bank", types: ["ASSET"], bank: true },
    { key: "BANK", label: "Bank current account", types: ["ASSET"], bank: true },
    { key: "CARD_CLEARING", label: "Card payments awaiting settlement", types: ["ASSET"] },
    { key: "VOUCHER_CLEARING", label: "Vouchers awaiting redemption", types: ["ASSET"] },
    { key: "CASH_OVER_SHORT", label: "Till cash over / short", types: ["EXPENSE"] },
  ] },
  { title: "Owner's equity", rows: [
    { key: "CAPITAL", label: "Owner's capital", types: ["EQUITY"] },
    { key: "RETAINED", label: "Retained profit", types: ["EQUITY"] },
    { key: "DRAWINGS", label: "Owner's drawings", types: ["EQUITY"] },
  ] },
];
export const SHOP_MAPPING_ROWS = SHOP_MAPPING.flatMap((s) => s.rows);

/** Can this account carry this key? Till and bank cash keys need a bank or cash account. */
export function shopFitsKey(key: string, a: { type: string; isBank: boolean }) {
  const row = SHOP_MAPPING_ROWS.find((r) => r.key === key);
  return !!row && row.types.includes(a.type as AccountType) && !!row.bank === a.isBank;
}

export const SHOP_CHART_KEYS = DEFAULT_CHART.filter((a) => a.systemKey).map((a) => a.systemKey!);

/** A product's sales and cost of sales accounts: its own, else its category's (blank = the default). */
export const productAccounts = (p: { salesAccountId?: string | null; costAccountId?: string | null; category?: { salesAccountId?: string | null; costAccountId?: string | null } | null } | null | undefined) => ({
  sales: p?.salesAccountId ?? p?.category?.salesAccountId ?? undefined,
  cost: p?.costAccountId ?? p?.category?.costAccountId ?? undefined,
});

/**
 * Splits a sale's net (ex VAT) total over the accounts its lines go to. Each line counts by its VAT-inclusive net
 * less its VAT; the parts add up exactly to the total, refunds (negative) included.
 */
export function splitSales(total: number, lines: { netPence: number; vatRate: number; accountId?: string }[]) {
  const weights = lines.map((l) => Math.abs(l.netPence) * 10000 / (10000 + l.vatRate));
  const parts = allocate(Math.abs(total), weights.map((w) => Math.round(w)));
  return group(lines.map((l, i) => ({ accountId: l.accountId, amount: Math.sign(total) * parts[i] })));
}

/** Adds amounts up per account (undefined = the default), in the order accounts first appear. */
export function group(xs: { accountId?: string; amount: number }[]) {
  const m = new Map<string, { accountId?: string; amount: number }>();
  for (const x of xs) {
    const k = x.accountId ?? "";
    const was = m.get(k);
    if (was) was.amount += x.amount; else m.set(k, { accountId: x.accountId, amount: x.amount });
  }
  return [...m.values()];
}
