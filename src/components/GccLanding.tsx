import Link from "next/link";
import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "./marketing";
import { PricingCards } from "./Pricing";
import { LangProvider } from "./I18n";
import { JsonLd, SITE_NAME, SITE_URL } from "@/lib/site";
import { GCC_CONTACT, MARKET_ALTERNATES, MARKETS, marketPath, type GccMarket } from "@/lib/gcc";
import { planPrice, PLANS } from "@/lib/plans";
import { toDecimal } from "@/lib/region";
import type { Lang } from "@/lib/i18n";

export function gccMetadata(market: GccMarket, lang: Lang): Metadata {
  const m = MARKETS[market];
  const c = m.copy[lang];
  const url = marketPath(market, lang);
  return {
    title: { absolute: `${c.title} | ${SITE_NAME}` },
    description: c.description,
    alternates: { canonical: url, languages: MARKET_ALTERNATES },
    openGraph: {
      title: c.title, description: c.description, url, type: "website", locale: `${lang}_${market}`,
      images: [{ url: "/opengraph-image", width: 1200, height: 630 }],
    },
  };
}

/** schema.org data: the software with its local prices, and the FAQs. */
function jsonLd(market: GccMarket, lang: Lang) {
  const m = MARKETS[market];
  const c = m.copy[lang];
  const url = `${SITE_URL}${marketPath(market, lang)}`;
  return [
    {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: SITE_NAME,
      url,
      inLanguage: lang,
      description: c.description,
      applicationCategory: "BusinessApplication",
      applicationSubCategory: "Point of sale",
      operatingSystem: "Web browser, Windows, macOS, Android, iPadOS",
      areaServed: { "@type": "Country", name: m.name.en },
      publisher: { "@id": `${SITE_URL}/#organization` },
      offers: PLANS.map((p) => ({
        "@type": "Offer",
        name: `${p.name} plan`,
        price: toDecimal(planPrice(p.id, "MONTHLY", m.currency), m.currency),
        priceCurrency: m.currency,
        url: `${SITE_URL}/signup?plan=${p.id}&country=${market}`,
        availability: "https://schema.org/InStock",
      })),
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      inLanguage: lang,
      mainEntity: c.faqs.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
    },
  ];
}

/** The Saudi Arabia and UAE pages, in English (/sa, /ae) or Arabic (/sa/ar, /ae/ar). */
export function GccLanding({ market, lang }: { market: GccMarket; lang: Lang }) {
  const m = MARKETS[market];
  const c = m.copy[lang];
  const query = `&country=${market}&lang=${lang}`;
  return (
    <main className="min-h-screen bg-gradient-to-b from-white to-brand-50">
      <JsonLd data={jsonLd(market, lang)} />
      <SiteHeader market={market} lang={lang} />
      <section className="mx-auto max-w-6xl px-4 pb-12 pt-10 text-center sm:pt-20">
        <h1 className="mx-auto max-w-3xl text-4xl font-extrabold tracking-tight text-slate-900 sm:text-6xl">{c.h1}</h1>
        <p className="mx-auto mt-5 max-w-2xl text-lg text-slate-600">{c.intro}</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link href={`/signup?plan=BUSINESS${query}`} className="btn-primary px-6 py-3 text-base">{c.cta}</Link>
          <Link href="#pricing" className="btn-secondary px-6 py-3 text-base">{c.secondaryCta}</Link>
        </div>
        <p className="mt-4 text-sm text-slate-500">{c.priceNote}</p>
      </section>
      <section className="mx-auto max-w-6xl px-4 pb-20">
        <h2 className="mb-6 text-center text-2xl font-bold text-slate-900">{c.featuresH2}</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {c.features.map(([title, text], i) => (
            <div key={title} className={`card ${i === 0 ? "ring-2 ring-brand-600" : ""}`}>
              <h3 className="font-semibold text-slate-900">{title}</h3>
              <p className="mt-2 text-sm text-slate-600">{text}</p>
            </div>
          ))}
        </div>
      </section>
      <section id="pricing" className="scroll-mt-6 border-t border-slate-200 bg-white py-20">
        <div className="mx-auto max-w-6xl px-4">
          <div className="mx-auto mb-10 max-w-2xl text-center">
            <h2 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">{c.pricingH2}</h2>
            <p className="mt-3 text-slate-600">{c.pricingSub}</p>
          </div>
          {/* The page's own language, whatever the root layout was rendered with. */}
          <LangProvider lang={lang}>
            <PricingCards currency={m.currency} currencies={[m.currency, "USD", "GBP"]} country={m.country} signupQuery={query} />
          </LangProvider>
          <p className="mt-6 text-center text-xs text-slate-500">{c.pricingNote}</p>
        </div>
      </section>
      <section className="mx-auto max-w-4xl px-4 py-16">
        <h2 className="mb-6 text-center text-2xl font-bold text-slate-900">{c.stepsH2}</h2>
        <ol className="grid gap-4 sm:grid-cols-3">
          {c.steps.map((s, i) => (
            <li key={s} className="card">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-600 text-sm font-bold text-white">{i + 1}</span>
              <p className="mt-3 text-sm text-slate-700">{s}</p>
            </li>
          ))}
        </ol>
      </section>
      <section className="mx-auto max-w-4xl px-4 pb-16">
        <div className="card text-center">
          <h2 className="text-2xl font-bold text-slate-900">{c.contactH2}</h2>
          <p className="mx-auto mt-3 max-w-2xl text-slate-600">{c.contactText}</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <a href={GCC_CONTACT.whatsapp} className="btn-primary px-5 py-3" target="_blank" rel="noopener noreferrer">
              {c.contactWhatsapp} <span dir="ltr">{GCC_CONTACT.phone}</span>
            </a>
            <a href={GCC_CONTACT.phoneHref} className="btn-secondary px-5 py-3">
              {c.contactPhone} <span dir="ltr">{GCC_CONTACT.phone}</span>
            </a>
            <a href={`mailto:${GCC_CONTACT.partnerEmail}`} className="btn-secondary px-5 py-3">
              {c.contactEmail}: <span dir="ltr">{GCC_CONTACT.partnerEmail}</span>
            </a>
          </div>
        </div>
      </section>
      <section className="mx-auto max-w-3xl px-4 pb-16">
        <h2 className="mb-6 text-center text-2xl font-bold text-slate-900">{c.faqH2}</h2>
        <div className="space-y-3">
          {c.faqs.map(([q, a]) => (
            <details key={q} className="card">
              <summary className="cursor-pointer list-none font-semibold text-slate-900">{q}</summary>
              <p className="mt-2 text-sm text-slate-600">{a}</p>
            </details>
          ))}
        </div>
        <div className="mt-12 text-center">
          <h2 className="mb-4 text-2xl font-bold text-slate-900">{c.closingH2}</h2>
          <Link href={`/signup?plan=BUSINESS${query}`} className="btn-primary px-6 py-3 text-base">{c.cta}</Link>
        </div>
      </section>
      <SiteFooter market={market} lang={lang} note={c.footerNote} />
    </main>
  );
}
