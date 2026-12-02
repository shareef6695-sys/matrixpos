import { describe, expect, it } from "vitest";
import sitemap from "../src/app/sitemap";
import { SITE_URL } from "../src/lib/site";
import { GCC_MARKETS, MARKETS, marketPath, pathLang } from "../src/lib/gcc";
import { AR } from "../src/lib/i18n/ar";
import { highlightsFor, PLANS } from "../src/lib/plans";

describe("Saudi Arabia and UAE pages", () => {
  it("lists both languages of each market in the sitemap, with hreflang alternates", () => {
    const entries = sitemap();
    for (const path of ["/sa", "/sa/ar", "/ae", "/ae/ar"]) {
      const e = entries.find((x) => x.url === `${SITE_URL}${path}`);
      expect(e?.alternates?.languages).toMatchObject({ "ar-SA": `${SITE_URL}/sa/ar`, "en-AE": `${SITE_URL}/ae` });
    }
  });

  it("takes the language from the URL on marketing pages only", () => {
    expect(pathLang("/sa/ar", [])).toBe("ar");
    expect(pathLang("/ae/ar/", [])).toBe("ar");
    expect(pathLang("/sa", [])).toBe("en");
    expect(pathLang("/", [])).toBe("en");
    expect(pathLang("/off-licence-epos", ["/off-licence-epos"])).toBe("en");
    expect(pathLang("/admin", [])).toBeNull();
    expect(pathLang("/signup", [])).toBeNull();
    expect(marketPath("SA", "ar")).toBe("/sa/ar");
    expect(marketPath("GB", "ar")).toBe("/");
  });

  it("has the same sections in English and Arabic, and sensible title and description lengths", () => {
    for (const m of GCC_MARKETS) {
      const { en, ar } = m.copy;
      expect(ar.features.length).toBe(en.features.length);
      expect(ar.faqs.length).toBe(en.faqs.length);
      expect(ar.steps.length).toBe(en.steps.length);
      for (const c of [en, ar]) {
        expect(c.title.length).toBeLessThanOrEqual(60);
        expect(c.description.length).toBeLessThanOrEqual(170);
      }
    }
  });

  it("quotes the real plan prices", () => {
    expect(MARKETS.SA.copy.en.priceNote).toContain("SAR 59");
    expect(MARKETS.AE.copy.en.priceNote).toContain("AED 59");
  });

  it("translates every plan card line shown on the Arabic pages", () => {
    for (const p of PLANS) {
      for (const country of ["SA", "AE"]) {
        for (const line of [p.name, p.tagline, ...highlightsFor(p, country)]) expect(AR[line], line).toBeTruthy();
      }
    }
  });
});
