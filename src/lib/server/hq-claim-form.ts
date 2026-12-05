import "server-only";
import { db } from "./db";
import { chargesVatOn } from "./hq-vat";
import { isSaudiHq } from "@/lib/hq/base";
import { hqKeyAccounts } from "./hq-mapping";

/** What the expense claim form needs: the accounts a claim can go to, who it can be for, and the VAT rates. */
export async function claimFormData(manage: boolean) {
  const [accounts, staff, vat, keys] = await Promise.all([
    db.hqAccount.findMany({ where: { type: "EXPENSE", archived: false, isBank: false, code: { gte: "6000" } }, orderBy: { code: "asc" }, select: { id: true, code: true, name: true, systemKey: true } }),
    manage ? db.hqEmployee.findMany({ where: { status: "ACTIVE" }, orderBy: { name: "asc" }, select: { id: true, name: true } }) : Promise.resolve(null),
    chargesVatOn(new Date()),
    hqKeyAccounts(),
  ]);
  // Wages and payroll costs aren't claimed.
  const usable = accounts.filter((a) => !["WAGES", "ALLOWANCES", "EMPLOYER_SS", "PENSION_EXP", "EOSB_EXP", "FX", "CT_EXPENSE"].includes(a.systemKey ?? "") && a.code !== "6900");
  return {
    accounts: usable, staff,
    vatRates: vat ? (isSaudiHq() ? [0, 15] : [0, 5, 20]) : [0],
    // General expenses as set under Accounts → Account mapping.
    defaultAccount: usable.find((a) => a.id === keys.get("GENERAL_EXPENSES"))?.id,
  };
}
