import { PoweredBy } from "@/components/PoweredBy";
import Link from "next/link";
import { requireAdmin } from "@/lib/server/auth";
import { logout } from "@/lib/server/actions/auth";
import { db } from "@/lib/server/db";
import { Logo } from "@/components/Logo";
import { AdminNav } from "./AdminNav";
import { accessFor, planById } from "@/lib/plans";
import { zatcaAttention } from "@/lib/server/zatca";
import { isPlatformAdmin } from "@/lib/server/billing";
import { acceptTerms } from "@/lib/server/actions/account";
import { ResendVerification } from "./account/ResendVerification";
import { LEGAL } from "@/lib/legal";
import { SearchPalette } from "@/components/search/SearchPalette";
import { SearchButton } from "@/components/search/SearchButton";
import { SHOP_SCOPE_HINTS } from "@/lib/search";
import { shopCommands } from "@/lib/shop-commands";
import { shopKinds } from "@/lib/server/shop-search";
import { getLang, getT } from "@/lib/i18n/server";
import { LangSwitch } from "@/components/I18n";

export const metadata = { robots: { index: false } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const t = await getT();
  const lang = await getLang();
  const s = await requireAdmin("MANAGER", { allowLocked: true });
  const org = await db.organization.findUnique({ where: { id: s.orgId }, select: { name: true, country: true, plan: true, billingStatus: true, trialEndsAt: true, termsVersion: true } });
  const me = await db.user.findUnique({ where: { id: s.userId }, select: { email: true, emailVerifiedAt: true } });
  const access = org ? accessFor(org) : null;
  const platform = await isPlatformAdmin();
  const zatca = org?.country === "SA" ? await zatcaAttention(s.orgId) : null;
  const banner = !access || platform ? null
    : access.message ? { tone: access.allowed ? "amber" : "red", text: access.message }
    : access.trialDaysLeft != null && access.trialDaysLeft <= 7
      ? { tone: "brand", text: lang === "ar" ? t("{n} days left of your free {plan} trial.", { n: access.trialDaysLeft, plan: planById(org!.plan).name }) : `${access.trialDaysLeft} day${access.trialDaysLeft === 1 ? "" : "s"} left of your free ${planById(org!.plan).name} trial.` }
      : null;
  return (
    <div className="min-h-screen lg:flex">
      <aside className="border-b border-slate-200 bg-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-60 lg:shrink-0 lg:flex-col lg:border-b-0 lg:border-r">
        <div className="flex items-center justify-between px-4 py-4">
          <Link href="/admin">
            <Logo className="text-lg" />
            <PoweredBy className="mt-0.5 text-[11px]" link={false} />
          </Link>
          <div className="flex items-center gap-2 lg:hidden">
            <SearchButton variant="icon" />
            <Link href="/till" className="btn-primary px-3 py-1.5 text-xs">{t("Till")}</Link>
            <form action={logout}><button className="btn-secondary px-3 py-1.5 text-xs">{t("Sign out")}</button></form>
          </div>
        </div>
        <div className="hidden px-4 pb-3 text-xs font-semibold text-slate-700 lg:block">{org?.name}</div>
        <div className="hidden px-3 pb-3 lg:block"><SearchButton label={t("Search")} /></div>
        <div className="lg:min-h-0 lg:flex-1 lg:overflow-y-auto"><AdminNav role={s.role} platform={platform} /></div>
        <div className="hidden border-t border-slate-100 p-4 lg:block">
          <Link href="/till" className="btn-primary mb-3 w-full">{t("Open till")}</Link>
          <Link href="/admin/account" className="block text-xs text-slate-500 hover:text-slate-900">{s.name} · {s.role.toLowerCase()} · {t("My account")}</Link>
          <LangSwitch className="mt-2 block text-xs font-semibold text-brand-700 hover:underline" />
          <form action={logout}><button className="btn-secondary mt-2 w-full py-1.5 text-sm">{t("Sign out")}</button></form>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
        {banner && (
          <div className={`mb-5 flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm ${banner.tone === "red" ? "border-red-200 bg-red-50 text-red-900" : banner.tone === "amber" ? "border-amber-200 bg-amber-50 text-amber-900" : "border-brand-100 bg-brand-50 text-brand-900"}`}>
            <span>{banner.text}</span>
            {s.role === "OWNER" && <Link href="/admin/billing" className="font-semibold underline">{t("Plan & billing")}</Link>}
          </div>
        )}
        {zatca && zatca.rejected + zatca.late > 0 && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">
            <span>
              {zatca.rejected > 0 && <>{t("E-invoices ZATCA rejected: {n}.", { n: zatca.rejected })} </>}
              {zatca.late > 0 && t("E-invoices not sent to ZATCA for over 12 hours: {n}.", { n: zatca.late })}
            </span>
            <Link href="/admin/sales/zatca" className="font-semibold underline">{t("Check them")}</Link>
          </div>
        )}
        {me?.email && !me.emailVerifiedAt && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
            <span>{t("Please confirm your email address. We sent a link to")} <b>{me.email}</b>.</span>
            <ResendVerification className="font-semibold underline" />
          </div>
        )}
        {s.role === "OWNER" && org && org.termsVersion !== LEGAL.version && (
          <form action={acceptTerms} className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-violet-200 bg-violet-50 p-3 text-sm text-violet-900">
            <span>
              {t("Please review and accept our")} <Link href="/terms" target="_blank" className="underline">{t("terms")}</Link>,{" "}
              <Link href="/privacy" target="_blank" className="underline">{t("privacy policy")}</Link> and{" "}
              <Link href="/dpa" target="_blank" className="underline">{t("data processing agreement")}</Link>.
            </span>
            <button className="btn-primary py-1.5 text-sm">{t("I accept")}</button>
          </form>
        )}
        {children}
      </main>
      <SearchPalette tone="brand" endpoint="/api/admin/search" userKey={s.userId} commands={shopCommands(s.role)} kinds={shopKinds(s)}
        placeholder={t("Search products, barcodes, receipts, customers…")} scopeHints={SHOP_SCOPE_HINTS} footnote={t("Only searches this business")}
        examples={<>Type a product name (typos are fine), scan or type a barcode or PLU, a receipt number like <code className="rounded bg-slate-100 px-1">LDN1-1-000123</code>, an amount like <code className="rounded bg-slate-100 px-1">£4.50</code>, or a customer&apos;s name, phone or loyalty card.</>} />
    </div>
  );
}
