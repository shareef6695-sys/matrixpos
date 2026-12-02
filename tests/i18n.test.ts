import { describe, expect, it } from "vitest";
import { translator, dirOf } from "../src/lib/i18n";
import { AR } from "../src/lib/i18n/ar";

describe("Arabic translations", () => {
  it("translates, fills placeholders and falls back to English", () => {
    const t = translator("ar");
    expect(t("Products")).toBe("المنتجات");
    expect(t("Change due {amount}", { amount: "SAR 2.30" })).toBe("الباقي للعميل SAR 2.30");
    expect(t("Not translated yet")).toBe("Not translated yet");
    expect(translator("en")("Change due {amount}", { amount: "£1" })).toBe("Change due £1");
    expect(dirOf("ar")).toBe("rtl");
  });

  it("keeps every placeholder in every translation", () => {
    const names = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
    const broken = Object.entries(AR).filter(([en, ar]) => names(en) !== names(ar)).map(([en]) => en);
    expect(broken).toEqual([]);
  });

  it("has no empty translations", () => {
    expect(Object.entries(AR).filter(([, ar]) => !ar.trim())).toEqual([]);
  });
});
