import { requireAdmin } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { PageHeader } from "@/components/admin";
import { SettingsForm } from "./SettingsForm";
import { getT } from "@/lib/i18n/server";
import { PLAN_FEATURES, planAllows } from "@/lib/plans";
import { hostedCountries } from "@/lib/deployment";

export const metadata = { title: "Settings" };

export default async function Settings() {
  const t = await getT();
  const s = await requireAdmin("OWNER");
  const [org, st, sold] = await Promise.all([
    db.organization.findUnique({ where: { id: s.orgId } }),
    db.orgSettings.upsert({ where: { organizationId: s.orgId }, create: { organizationId: s.orgId }, update: {} }),
    db.sale.findFirst({ where: { organizationId: s.orgId }, select: { id: true } }),
  ]);
  const { stripeSecretKey, sumupApiKey, sumupMerchantCode, dojoApiKey, ...flags } = st;
  return (
    <div>
      <PageHeader title={t("Settings")} sub={t("Switch on only what your shop needs. Everything else stays out of the way at the till.")} />
      <SettingsForm
        org={{ name: org!.name, nameAr: org!.nameAr ?? "", vatNumber: org!.vatNumber ?? "", companyNo: org!.companyNo ?? "", receiptFooter: org!.receiptFooter ?? "", country: org!.country, countryLocked: !!sold }}
        flags={flags}
        countries={hostedCountries().map((c) => c.code)}
        locked={PLAN_FEATURES.filter((x) => !planAllows(org!.plan, x))}
        keys={{ stripe: !!stripeSecretKey, sumup: !!sumupApiKey, sumupMerchant: sumupMerchantCode ?? "", dojo: !!dojoApiKey }}
      />
    </div>
  );
}
