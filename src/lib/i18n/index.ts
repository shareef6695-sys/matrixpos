import { AR } from "./ar";
import { AR_ACCOUNTS } from "./ar-accounts";

/**
 * English and Arabic. Screens are written in English, and each English string is also its key: t("Products")
 * gives "المنتجات" in Arabic, and any string without a translation yet stays in English instead of breaking.
 * Placeholders use {name}: t("Change due {amount}", { amount }).
 */
export type Lang = "en" | "ar";
export const LANG_COOKIE = "lang";
export const LANGS: { code: Lang; label: string }[] = [{ code: "en", label: "English" }, { code: "ar", label: "العربية" }];

export const isLang = (v: unknown): v is Lang => v === "en" || v === "ar";
export const dirOf = (lang: Lang) => (lang === "ar" ? "rtl" : "ltr");

export type T = (en: string, vars?: Record<string, string | number>) => string;

export function translator(lang: Lang): T {
  return (en, vars) => {
    let s = lang === "ar" ? AR[en] ?? AR_ACCOUNTS[en] ?? en : en;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
    return s;
  };
}
