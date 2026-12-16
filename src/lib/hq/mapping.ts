// Account mapping: which ledger account each automatic posting goes to. Pure, unit tested.
//
// Every automatic journal names its accounts by role (a system key such as SALES, DEBTORS or STOCK) or by id. The
// company default for each role is the account built into the chart for it, unless it has been changed under
// Accounts → Account mapping. Items, item groups, clients, suppliers, warehouses and asset classes can each name
// their own accounts, which win over the company default:
//
//   sales (income)    item → item group → company default for the item's type
//   purchases (cost)  item → item group → supplier's default → company "Purchases" default
//   inventory         item → warehouse → item group → company "Stock" default
//   cost of sales     item → item group → company "Cost of goods sold" default
//   receivable        client → company "Trade debtors" default
//   payable           supplier → company "Trade creditors" default
//   depreciation      asset class → company "Depreciation" default (the cost and accumulated depreciation accounts
//                     are on each asset, filled in from its class)
import { chartFor, type AccountType, type HqKey, type HqLineDraft } from "./books";

/** A key used only by the mapping: the company default for purchases. Until it's set it is General expenses. */
export type MapKey = HqKey | "PURCHASES";

export interface MappingRow { key: MapKey; label: string; help?: string; types: AccountType[]; bank?: boolean; fallback?: HqKey }
export interface MappingSection { title: string; rows: MappingRow[] }

const r = (key: MapKey, label: string, types: AccountType[], extra: Partial<MappingRow> = {}): MappingRow => ({ key, label, types, ...extra });
const INC: AccountType[] = ["INCOME"], EXP: AccountType[] = ["EXPENSE"], AST: AccountType[] = ["ASSET"], LIA: AccountType[] = ["LIABILITY"];
const VAT: AccountType[] = ["LIABILITY", "ASSET"];

/** Every company default, grouped the way the Account mapping page shows them. */
export const MAPPING: MappingSection[] = [
  { title: "Sales", rows: [
    r("SALES", "Sales: services and custom work", INC, { help: "Items of type Service or Product with no account of their own" }),
    r("SALES_WEB", "Sales: websites and online shops", INC, { help: "Items with a WEB- or SHOP- code" }),
    r("SALES_POS", "Sales: MatrixPOS subscriptions", INC, { help: "Items with a POS- code, and MatrixPOS plan invoices" }),
    r("SALES_RESALE", "Sales: third-party resale", INC, { help: "Items of type Third-party" }),
    r("SALES_SUPPORT", "Sales: subscriptions and support", INC, { help: "Items of type Subscription" }),
    r("SALES_IT", "Sales: IT services", INC, { help: "Items with an IT- code" }),
    r("OTHER_INCOME", "Other income", INC),
    r("DEBTORS", "Trade debtors (receivable)", AST, { help: "Clients with no receivable account of their own" }),
  ] },
  { title: "Purchases", rows: [
    r("PURCHASES", "Purchases (non-stock items and lines)", ["EXPENSE", "ASSET"], { help: "Purchase order and bill lines for items that aren't stock, when neither the item, its group nor the supplier says otherwise", fallback: "GENERAL_EXPENSES" }),
    r("CREDITORS", "Trade creditors (payable)", LIA, { help: "Suppliers with no payable account of their own" }),
    r("GRNI", "Goods received, not yet billed", LIA),
    r("PRICE_VAR", "Purchase price differences", EXP),
    r("GENERAL_EXPENSES", "General expenses", EXP, { help: "Expense claims start on this account" }),
  ] },
  { title: "Stock", rows: [
    r("STOCK", "Inventory", AST, { help: "Stock items with no inventory account of their own, their group's or their warehouse's" }),
    r("COGS", "Cost of goods sold", EXP),
    r("STOCK_ADJ", "Stock adjustments and write-offs", EXP),
  ] },
  { title: "VAT", rows: [
    r("VAT_OUTPUT", "VAT on sales (output)", VAT),
    r("VAT_INPUT", "VAT on purchases (input)", VAT),
    r("VAT_CONTROL", "VAT owed (filed returns)", VAT),
  ] },
  { title: "Bank and cash", rows: [
    r("BANK", "Main bank account", AST, { bank: true, help: "Money in and out when no bank account is chosen" }),
    r("PAYMENTS", "Card and payment gateway balance", AST, { bank: true, help: "MatrixPOS plans paid by card, and invoices paid online with their payment link" }),
    r("BANK_FEES", "Bank and payment fees", EXP, { help: "Card fees the payment gateway keeps from invoices paid online" }),
    r("FX", "Exchange rate gains and losses", ["EXPENSE", "INCOME"]),
    r("SUSPENSE", "Suspense", ["ASSET", "LIABILITY"]),
  ] },
  { title: "Payroll and expense claims", rows: [
    r("WAGES", "Salaries", EXP),
    r("ALLOWANCES", "Allowances", EXP),
    r("EMPLOYER_SS", "Employer's social security (NI or GOSI)", EXP),
    r("PENSION_EXP", "Employer's pension", EXP),
    r("EOSB_EXP", "End-of-service benefit expense", EXP),
    r("PAYROLL_TAX", "Payroll taxes owed (PAYE, NI, GOSI)", LIA),
    r("PENSION_OWED", "Pension contributions owed", LIA),
    r("NET_PAY", "Net pay owed", LIA),
    r("EOSB", "End-of-service provision", LIA),
    r("STAFF_ADVANCES", "Staff advances and loans", AST),
    r("EXPENSES_OWED", "Expense claims owed to staff", LIA),
  ] },
  { title: "Fixed assets", rows: [
    r("DEPRECIATION", "Depreciation charge", EXP, { help: "Asset classes with no depreciation account of their own" }),
    r("ASSET_DISPOSAL", "Profit or loss on disposal", ["INCOME", "EXPENSE"]),
  ] },
  { title: "Tax and year end", rows: [
    r("CT_EXPENSE", "Corporation Tax or Zakat (expense)", EXP),
    r("CT_OWED", "Corporation Tax or Zakat owed", LIA),
    r("CAPITAL", "Capital", ["EQUITY"]),
    r("RETAINED", "Retained profit (and opening stock)", ["EQUITY"]),
  ] },
];

export const MAPPING_ROWS = MAPPING.flatMap((s) => s.rows);
export const mappingRow = (key: string) => MAPPING_ROWS.find((x) => x.key === key);

/** Can this account be the company default for this key? */
export function fitsKey(key: string, a: { type: AccountType | string; isBank: boolean }) {
  const row = mappingRow(key);
  if (!row) return false;
  return row.types.includes(a.type as AccountType) && !!row.bank === a.isBank;
}

/** A key's built-in account in a chart, by code (for showing what "default" means before the books are opened). */
export const builtInCode = (country: string, key: MapKey) => chartFor(country).find((a) => a.key === (key === "PURCHASES" ? "GENERAL_EXPENSES" : key))?.code;

/**
 * The account each key posts to: an entry on the mapping page, else the account carrying the key in the chart,
 * else (Purchases) its fallback key. Mapped accounts that no longer exist are ignored.
 */
export function resolveKeys(accounts: { id: string; systemKey: string | null }[], mapped: { key: string; accountId: string }[]) {
  const ids = new Set(accounts.map((a) => a.id));
  const out = new Map<string, string>();
  for (const a of accounts) if (a.systemKey) out.set(a.systemKey, a.id);
  for (const m of mapped) if (ids.has(m.accountId)) out.set(m.key, m.accountId);
  for (const row of MAPPING_ROWS) if (!out.has(row.key) && row.fallback && out.has(row.fallback)) out.set(row.key, out.get(row.fallback)!);
  return out;
}

/**
 * The key each account stands for in reports (VAT boxes, the cost of sales split): its own key while that still
 * points at it, otherwise the first key mapped to it.
 */
export function effectiveKeys(accounts: { id: string; systemKey: string | null }[], keys: Map<string, string>) {
  const out = new Map<string, string>();
  for (const a of accounts) if (a.systemKey && keys.get(a.systemKey) === a.id) out.set(a.id, a.systemKey);
  for (const [k, id] of keys) if (!out.has(id)) out.set(id, k);
  return out;
}

type Acct = HqLineDraft["account"];
const id = (x: string | null | undefined, ok: (id: string) => boolean): Acct | undefined => (x && ok(x) ? { id: x } : undefined);

export interface ItemForAccounts {
  kind?: string | null; sku?: string | null;
  incomeAccountId?: string | null; purchaseAccountId?: string | null; stockAccountId?: string | null; cogsAccountId?: string | null;
  group?: { incomeAccountId?: string | null; purchaseAccountId?: string | null; stockAccountId?: string | null; cogsAccountId?: string | null } | null;
}

/** Where an item's sales, purchases, stock and cost of sales go, following the order at the top of this file. */
export function itemAccountsFor(it: ItemForAccounts | null | undefined, o: { incomeKey: HqKey; warehouseStockId?: string | null; supplierExpenseId?: string | null; exists?: (id: string) => boolean }) {
  const ok = o.exists ?? (() => true);
  const g = it?.group;
  return {
    income: id(it?.incomeAccountId, ok) ?? id(g?.incomeAccountId, ok) ?? { key: o.incomeKey },
    purchase: id(it?.purchaseAccountId, ok) ?? id(g?.purchaseAccountId, ok) ?? id(o.supplierExpenseId, ok) ?? { key: "PURCHASES" as HqKey },
    stock: id(it?.stockAccountId, ok) ?? id(o.warehouseStockId, ok) ?? id(g?.stockAccountId, ok) ?? { key: "STOCK" as HqKey },
    cogs: id(it?.cogsAccountId, ok) ?? id(g?.cogsAccountId, ok) ?? { key: "COGS" as HqKey },
  } satisfies Record<string, Acct>;
}

/** The accounts each kind of override may point at. */
type Fits = (a: { type: string; isBank: boolean }) => boolean;
const nonBank = (types: AccountType[]): Fits => (a) => !a.isBank && types.includes(a.type as AccountType);
export const FIELD_FITS = {
  income: nonBank(["INCOME"]),
  purchase: nonBank(["EXPENSE", "ASSET"]),
  stock: nonBank(["ASSET"]),
  cogs: nonBank(["EXPENSE"]),
  receivable: nonBank(["ASSET"]),
  payable: nonBank(["LIABILITY"]),
  depreciation: nonBank(["EXPENSE"]),
  disposal: nonBank(["INCOME", "EXPENSE"]),
  fixedAsset: nonBank(["ASSET"]),
} satisfies Record<string, Fits>;
export type AccountField = keyof typeof FIELD_FITS;
