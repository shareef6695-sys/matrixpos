import { describe, expect, it } from "vitest";
import { HQ_CHART, HQ_CHART_SA, billJournal, invoiceJournal, isBalanced, receiptJournal as moneyIn, supplierPaymentJournal, type HqLineDraft } from "@/lib/hq/books";
import { MAPPING_ROWS, effectiveKeys, fitsKey, itemAccountsFor, resolveKeys } from "@/lib/hq/mapping";
import { adjustmentJournal, deliveryJournal, receiptJournal, relocationJournal } from "@/lib/hq/stock";
import { depreciationJournal, disposalJournal } from "@/lib/hq/assets";

const name = (a: HqLineDraft["account"]) => ("id" in a ? a.id : a.key);
const rows = (ls: HqLineDraft[]) => ls.map((l) => [name(l.account), l.debit, l.credit]);

describe("account mapping: company defaults", () => {
  it("covers every automatic account in both charts, with a type the chart's own account fits", () => {
    for (const chart of [HQ_CHART, HQ_CHART_SA]) {
      for (const a of chart.filter((x) => x.key)) {
        const row = MAPPING_ROWS.find((r) => r.key === a.key);
        expect(row, a.key).toBeTruthy();
        expect(fitsKey(a.key!, { type: a.type, isBank: !!a.isBank }), a.key).toBe(true);
      }
    }
  });

  it("uses the chart's account, an entry on the mapping page over it, and Purchases falls back to General expenses", () => {
    const accounts = [{ id: "4000", systemKey: "SALES" }, { id: "7000", systemKey: "GENERAL_EXPENSES" }, { id: "1100", systemKey: "DEBTORS" }, { id: "4060", systemKey: null }];
    const plain = resolveKeys(accounts, []);
    expect(plain.get("SALES")).toBe("4000");
    expect(plain.get("PURCHASES")).toBe("7000");
    const mapped = resolveKeys(accounts, [{ key: "SALES", accountId: "4060" }, { key: "PURCHASES", accountId: "4060" }, { key: "DEBTORS", accountId: "gone" }]);
    expect(mapped.get("SALES")).toBe("4060");
    expect(mapped.get("PURCHASES")).toBe("4060");
    expect(mapped.get("DEBTORS")).toBe("1100"); // an account that no longer exists is ignored
  });

  it("reports read a remapped VAT account under its new key", () => {
    const accounts = [{ id: "2200", systemKey: "VAT_OUTPUT" }, { id: "2205", systemKey: null }];
    const keys = resolveKeys(accounts, [{ key: "VAT_OUTPUT", accountId: "2205" }]);
    const eff = effectiveKeys(accounts, keys);
    expect(eff.get("2205")).toBe("VAT_OUTPUT");
    expect(eff.get("2200")).toBeUndefined();
  });

  it("only lets a key point at a suitable account", () => {
    expect(fitsKey("SALES", { type: "INCOME", isBank: false })).toBe(true);
    expect(fitsKey("SALES", { type: "EXPENSE", isBank: false })).toBe(false);
    expect(fitsKey("BANK", { type: "ASSET", isBank: false })).toBe(false);
    expect(fitsKey("BANK", { type: "ASSET", isBank: true })).toBe(true);
    expect(fitsKey("DEBTORS", { type: "ASSET", isBank: true })).toBe(false);
  });
});

describe("account mapping: item, group, warehouse and supplier", () => {
  const group = { incomeAccountId: "g-inc", purchaseAccountId: "g-pur", stockAccountId: "g-stk", cogsAccountId: "g-cogs" };
  it("item first, then its group, then the company default", () => {
    const own = itemAccountsFor({ incomeAccountId: "i-inc", purchaseAccountId: "i-pur", stockAccountId: "i-stk", cogsAccountId: "i-cogs", group }, { incomeKey: "SALES", warehouseStockId: "w-stk", supplierExpenseId: "s-exp" });
    expect([own.income, own.purchase, own.stock, own.cogs]).toEqual([{ id: "i-inc" }, { id: "i-pur" }, { id: "i-stk" }, { id: "i-cogs" }]);
    const grouped = itemAccountsFor({ group }, { incomeKey: "SALES" });
    expect([grouped.income, grouped.purchase, grouped.stock, grouped.cogs]).toEqual([{ id: "g-inc" }, { id: "g-pur" }, { id: "g-stk" }, { id: "g-cogs" }]);
    const none = itemAccountsFor({}, { incomeKey: "SALES_WEB" });
    expect([none.income, none.purchase, none.stock, none.cogs]).toEqual([{ key: "SALES_WEB" }, { key: "PURCHASES" }, { key: "STOCK" }, { key: "COGS" }]);
  });
  it("a warehouse's inventory account beats the group's; a supplier's cost account comes after the group's", () => {
    const a = itemAccountsFor({ group }, { incomeKey: "SALES", warehouseStockId: "w-stk", supplierExpenseId: "s-exp" });
    expect(a.stock).toEqual({ id: "w-stk" });
    expect(a.purchase).toEqual({ id: "g-pur" });
    expect(itemAccountsFor({}, { incomeKey: "SALES", supplierExpenseId: "s-exp" }).purchase).toEqual({ id: "s-exp" });
  });
  it("skips accounts that no longer exist", () => {
    expect(itemAccountsFor({ incomeAccountId: "gone" }, { incomeKey: "SALES", exists: (id) => id !== "gone" }).income).toEqual({ key: "SALES" });
  });
});

describe("account mapping: journals", () => {
  const doc = { currency: "GBP", perGbp: 1, totalMinor: 1200, taxMinor: 200, lines: [{ account: { id: "inc" }, amountMinor: 1000 }] };
  it("an invoice and its payment use the client's receivable account", () => {
    const inv = invoiceJournal({ ...doc, control: { id: "recv" } });
    expect(rows(inv)).toEqual([["recv", 1200, 0], ["inc", 0, 1000], ["VAT_OUTPUT", 0, 200]]);
    const pay = moneyIn({ amountMinor: 1200, currency: "GBP", invoicePerGbp: 1, gbpPence: 1200, bank: { key: "BANK" }, bankForeignMinor: 1200, debtors: { id: "recv" } });
    expect(rows(pay)).toEqual([["BANK", 1200, 0], ["recv", 0, 1200]]);
  });
  it("a bill and its payment use the supplier's payable account", () => {
    const bill = billJournal({ ...doc, control: { id: "pay" } });
    expect(rows(bill)).toEqual([["pay", 0, 1200], ["inc", 1000, 0], ["VAT_INPUT", 200, 0]]);
    expect(rows(billJournal(doc))[0][0]).toBe("CREDITORS");
    const paid = supplierPaymentJournal({ amountMinor: 1200, currency: "GBP", billPerGbp: 1, gbpPence: 1200, bank: { key: "BANK" }, bankForeignMinor: 1200, creditors: { id: "pay" } });
    expect(rows(paid)).toEqual([["pay", 1200, 0], ["BANK", 0, 1200]]);
  });
  it("stock goes to each item's inventory and cost of sales accounts", () => {
    const parts = [{ value: 500, stock: { id: "inv-a" }, cogs: { id: "cogs-a" } }, { value: 300, stock: { id: "inv-b" } }, { value: 200, stock: { id: "inv-a" }, cogs: { id: "cogs-a" } }];
    expect(rows(receiptJournal(parts, "PURCHASE"))).toEqual([["inv-a", 700, 0], ["inv-b", 300, 0], ["GRNI", 0, 1000]]);
    expect(rows(deliveryJournal(parts))).toEqual([["cogs-a", 700, 0], ["COGS", 300, 0], ["inv-a", 0, 700], ["inv-b", 0, 300]]);
    expect(rows(adjustmentJournal([{ value: -400, stock: { id: "inv-b" } }]))).toEqual([["inv-b", 0, 400], ["STOCK_ADJ", 400, 0]]);
    for (const j of [receiptJournal(parts, "OPENING"), deliveryJournal(parts)]) expect(isBalanced(j)).toBe(true);
  });
  it("moving stock between places with different inventory accounts moves its value; the same account posts nothing", () => {
    expect(rows(relocationJournal([{ value: 900, from: { key: "STOCK" }, to: { id: "branch" } }]))).toEqual([["branch", 900, 0], ["STOCK", 0, 900]]);
    expect(relocationJournal([{ value: 900, from: { key: "STOCK" }, to: { key: "STOCK" } }])).toEqual([]);
  });
  it("depreciation and disposals use the asset class's accounts", () => {
    const j = depreciationJournal([{ depAccountId: "d", amountMinor: 100, expenseAccountId: "dep-it" }, { depAccountId: "d", amountMinor: 50 }], "2026-12");
    expect(rows(j)).toEqual([["dep-it", 100, 0], ["DEPRECIATION", 50, 0], ["d", 0, 150]]);
    const sold = disposalJournal({ costAccountId: "c", depAccountId: "d", costMinor: 1000, chargedMinor: 400, proceedsMinor: 700, bankId: "bank", disposalAccountId: "gain" });
    expect(rows(sold).at(-1)).toEqual(["gain", 0, 100]);
  });
});

import { SHOP_MAPPING_ROWS, shopFitsKey, SHOP_CHART_KEYS, productAccounts, splitSales } from "@/lib/accounting/mapping";
import { saleJournal, isBalanced as shopBalanced } from "@/lib/accounting/ledger";
import { AR_ACCOUNTS } from "@/lib/i18n/ar-accounts";
import { translator } from "@/lib/i18n";

describe("shop account mapping", () => {
  it("covers every automatic account in the shop chart", () => {
    for (const k of SHOP_CHART_KEYS) expect(SHOP_MAPPING_ROWS.some((r) => r.key === k), k).toBe(true);
    expect(shopFitsKey("CASH_TILL", { type: "ASSET", isBank: true })).toBe(true);
    expect(shopFitsKey("CASH_TILL", { type: "ASSET", isBank: false })).toBe(false);
    expect(shopFitsKey("SALES", { type: "INCOME", isBank: false })).toBe(true);
  });
  it("product first, then its category, then the default", () => {
    expect(productAccounts({ salesAccountId: "p", category: { salesAccountId: "c", costAccountId: "cc" } })).toEqual({ sales: "p", cost: "cc" });
    expect(productAccounts(null)).toEqual({ sales: undefined, cost: undefined });
  });
  it("splits a sale's net sales over the products' accounts, adding up exactly, refunds too", () => {
    const lines = [{ netPence: 120, vatRate: 2000, accountId: "drinks" }, { netPence: 105, vatRate: 500 }, { netPence: 300, vatRate: 0, accountId: "drinks" }];
    const parts = splitSales(500, lines);
    expect(parts.reduce((n, p) => n + p.amount, 0)).toBe(500);
    expect(parts.map((p) => p.accountId)).toEqual(["drinks", undefined]);
    const back = splitSales(-500, lines.map((l) => ({ ...l, netPence: -l.netPence })));
    expect(back.reduce((n, p) => n + p.amount, 0)).toBe(-500);
    const j = saleJournal({ totalPence: 600, vatPence: 100, changePence: 0, payments: [{ method: "CASH", amountPence: 600 }], costPence: 300, salesParts: parts, costParts: [{ accountId: "drinks-cogs", amount: 200 }, { amount: 100 }] });
    expect(shopBalanced(j)).toBe(true);
    expect(j.find((l) => l.accountId === "drinks")?.credit).toBe(parts[0].amount);
    expect(j.find((l) => l.accountId === "drinks-cogs")?.debit).toBe(200);
  });
  it("has Arabic for every mapping row, with placeholders kept", () => {
    const t = translator("ar");
    for (const r of SHOP_MAPPING_ROWS) expect(t(r.label), r.label).not.toBe(r.label);
    const names = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
    expect(Object.entries(AR_ACCOUNTS).filter(([en, ar]) => names(en) !== names(ar))).toEqual([]);
  });
});

import { HQ_AR_MAPPING } from "@/lib/i18n/hq-ar-mapping";
import { HQ_AR } from "@/lib/i18n/hq-ar";
import { MAPPING } from "@/lib/hq/mapping";

describe("HQ account mapping in Arabic", () => {
  it("has Arabic for every row, help line and section", () => {

    const has = (en: string) => !!(HQ_AR_MAPPING[en] ?? HQ_AR[en]);
    for (const s of MAPPING) {
      expect(has(s.title), s.title).toBe(true);
      for (const r of s.rows) { expect(has(r.label), r.label).toBe(true); if (r.help) expect(has(r.help), r.help).toBe(true); }
    }
  });
});
