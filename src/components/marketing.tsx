import Link from "next/link";
import { Logo } from "./Logo";
import { PoweredBy } from "./PoweredBy";
import { LANDING_PAGES } from "@/lib/landing";
import { GCC_MARKETS, marketPath, type Market } from "@/lib/gcc";
import { translator, type Lang } from "@/lib/i18n";

const COUNTRIES: { market: Market; name: string; short: string }[] = [
  { market: "GB", name: "United Kingdom", short: "UK" },
  { market: "SA", name: "Saudi Arabia", short: "KSA" },
  { market: "AE", name: "UAE", short: "UAE" },
];

/**
 * The public site's header. `market` picks the country shown in the switcher and where the links point;
 * `lang` is the page's language. On GCC pages there's also a link to the same page in the other language.
 */
export function SiteHeader({ market = "GB", lang = "en" }: { market?: Market; lang?: Lang }) {
  const t = translator(lang);
  const home = marketPath(market, lang);
  const signup = market === "GB" ? "/signup" : `/signup?country=${market}&lang=${lang}`;
  const here = COUNTRIES.find((c) => c.market === market)!;
  return (
    <header className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-5">
      <Link href={home} aria-label="MatrixPOS home"><Logo className="text-lg sm:text-xl" /></Link>
      <nav className="flex items-center gap-1.5 whitespace-nowrap sm:gap-2">
        <details className="relative">
          <summary className="btn-secondary cursor-pointer list-none px-2.5 sm:px-3" aria-label={t("Country")}>
            {lang === "ar" ? t(here.name) : here.short} <span aria-hidden className="hidden text-xs text-slate-400 sm:inline">▾</span>
          </summary>
          <div className="absolute end-0 z-20 mt-2 w-48 rounded-lg bg-white p-1 shadow-lg ring-1 ring-slate-200">
            {/* Plain links, not <Link>: a change of language must reload the page so <html lang dir> and the
                client components' language follow it (a client-side navigation keeps the old root layout). */}
            {COUNTRIES.map((c) => (
              <a
                key={c.market}
                href={marketPath(c.market, c.market === "GB" ? "en" : lang)}
                hrefLang={c.market === "GB" ? "en-GB" : `${lang}-${c.market}`}
                className={`block rounded-md px-3 py-2 text-sm hover:bg-slate-50 ${c.market === market ? "font-semibold text-brand-700" : "text-slate-700"}`}
              >
                {t(c.name)}
              </a>
            ))}
          </div>
        </details>
        {market !== "GB" && (
          <a
            href={marketPath(market, lang === "ar" ? "en" : "ar")}
            hrefLang={`${lang === "ar" ? "en" : "ar"}-${market}`}
            lang={lang === "ar" ? "en" : "ar"}
            className="btn-secondary px-2.5 sm:px-3"
          >
            {lang === "ar" ? "English" : "العربية"}
          </a>
        )}
        <Link href={`${home === "/" ? "" : home}#pricing`} className="btn-secondary hidden md:inline-flex">{t("Pricing")}</Link>
        {market === "GB" && <Link href="/till" className="btn-secondary hidden sm:inline-flex">Open till</Link>}
        <Link href={market === "GB" ? "/login" : `/login?lang=${lang}`} className={market === "GB" ? "btn-secondary" : "btn-secondary hidden sm:inline-flex"}>{t("Sign in")}</Link>
        <Link href={signup} className={market === "GB" ? "btn-primary hidden sm:inline-flex" : "btn-primary px-3 sm:px-4"}>{t("Start free")}</Link>
      </nav>
    </header>
  );
}

export function SiteFooter({ market = "GB", lang = "en", note }: { market?: Market; lang?: Lang; note?: string }) {
  const t = translator(lang);
  return (
    <footer className="border-t border-slate-200 py-8 text-center text-xs text-slate-500">
      <nav aria-label={lang === "ar" ? "الدول" : "Who MatrixPOS is for"} className="mb-4 flex flex-wrap justify-center gap-x-5 gap-y-2 px-4 text-sm font-semibold text-slate-600">
        {market === "GB" && LANDING_PAGES.map((p) => (
          <Link key={p.slug} href={`/${p.slug}`} className="hover:text-slate-900">{p.navLabel}</Link>
        ))}
        {market === "GB" ? (
          GCC_MARKETS.map((m) => (
            <Link key={m.code} href={m.path} className="hover:text-slate-900">POS in {m.code === "AE" ? "the UAE" : m.name.en}</Link>
          ))
        ) : (
          COUNTRIES.map((c) => (
            <a key={c.market} href={marketPath(c.market, c.market === "GB" ? "en" : lang)} className="hover:text-slate-900">{t(c.name)}</a>
          ))
        )}
      </nav>
      {market === "GB" ? "MatrixPOS · Data hosted in the United Kingdom · UK GDPR ready" : `MatrixPOS · ${note ?? ""}`}
      <div className="mt-2 flex justify-center gap-4 font-semibold text-slate-600">
        <Link href="/privacy" className="hover:text-slate-900">{t("Privacy")}</Link>
        <Link href="/terms" className="hover:text-slate-900">{t("Terms")}</Link>
        <Link href="/dpa" className="hover:text-slate-900">{t("Data processing")}</Link>
      </div>
      <PoweredBy className="mt-1" />
    </footer>
  );
}
