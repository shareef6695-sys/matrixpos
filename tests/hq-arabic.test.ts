import { describe, expect, it } from "vitest";
import { compile, normKey, translateText } from "@/lib/i18n/dom-translate";
import { HQ_AR } from "@/lib/i18n/hq-ar";

const d = compile({ "Invoices": "الفواتير", "Save": "حفظ", "{a} items": "{a} أصناف", "Invoice {a} is overdue": "الفاتورة {a} متأخرة", "Don't do it": "لا تفعل", "← {a}": "→ {a}" });

describe("Arabic layer", () => {
  it("translates exact text, keeping its spaces", () => expect(translateText(d, "  Invoices ")).toBe("  الفواتير "));
  it("fills placeholders, translating what's in them when it can", () => {
    expect(translateText(d, "12 items")).toBe("12 أصناف");
    expect(translateText(d, "← Invoices")).toBe("→ الفواتير");
    expect(translateText(d, "Invoice INV-1 is overdue")).toBe("الفاتورة INV-1 متأخرة");
  });
  it("lets a plural ending be empty", () => {
    const p = compile({ "{a} line{b} left": "{a} سطر متبقٍ" });
    expect(translateText(p, "1 line left")).toBe("1 سطر متبقٍ");
    expect(translateText(p, "3 lines left")).toBe("3 سطر متبقٍ");
  });
  it("matches JSX entities and collapses whitespace", () => {
    expect(normKey("Don&apos;t   do\n it")).toBe("Don't do it");
    expect(translateText(d, "Don't do it")).toBe("لا تفعل");
  });
  it("puts month names into Arabic in dates", () => {
    expect(translateText(d, "05 Dec 2026")).toBe("05 ديسمبر 2026");
    expect(translateText(d, "Something else")).toBeNull();
  });
  it("leaves numbers, codes and Arabic alone", () => {
    expect(translateText(d, "£1,200.00")).toBeNull();
    expect(translateText(d, "الفواتير")).toBeNull();
  });
  it("has a sound dictionary: no unknown placeholders, no empty Arabic", () => {
    // Arabic may drop an English placeholder (e.g. a plural "s"), never invent one.
    for (const [en, ar] of Object.entries(HQ_AR)) {
      expect(ar.trim(), en).not.toBe("");
      const known = new Set(en.match(/\{[a-z]\w*\}/g) ?? []);
      for (const p of ar.match(/\{[a-z]\w*\}/g) ?? []) expect(known.has(p), `${en} → ${p}`).toBe(true);
    }
    expect(Object.keys(HQ_AR).length).toBeGreaterThan(2000);
  });
});
