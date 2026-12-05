import "server-only";
import { chargesVatOn } from "@/lib/server/hq-vat";
import { db } from "./db";
import { accountOptions } from "./hq-forms";
import { currenciesFrom } from "@/lib/hq/money";
import { baseCurrency, hqVatChoices, isSaudiHq } from "@/lib/hq/base";
import { BILL_VAT_TREATMENTS } from "@/lib/hq/saudi-vat";

export async function billFormData(alsoProject?: string | null) {
  const [opts, suppliers, projects] = await Promise.all([
    accountOptions(),
    db.hqSupplier.findMany({ where: { archived: false }, orderBy: { name: "asc" }, select: { id: true, name: true, currency: true, expenseAccountId: true } }),
    db.hqProject.findMany({ where: { OR: [{ status: { in: ["PLANNED", "ACTIVE", "ON_HOLD"] } }, ...(alsoProject ? [{ id: alsoProject }] : [])] }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const { hqKeyAccounts } = await import("./hq-mapping");
  const defaultAccountId = (await hqKeyAccounts()).get("PURCHASES") ?? "";
  return { projects, defaultAccountId, accounts: opts.nonBank, banks: opts.banks, suppliers, currencies: currenciesFrom(baseCurrency()), base: baseCurrency(), vatTreatments: isSaudiHq() ? BILL_VAT_TREATMENTS : undefined, chargeVat: await chargesVatOn(new Date()), ...hqVatChoices() };
}
