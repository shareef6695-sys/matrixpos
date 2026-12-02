import { translator, type Lang, type T } from "@/lib/i18n";

/**
 * The till's language. Like the till's currency (./money.ts), it's set once from the page's language when the
 * till renders (setTillLang), so every till screen can call t() without passing the language around.
 */
let current: T = translator("en");
let lang: Lang = "en";

export function setTillLang(l: Lang) {
  if (l !== lang) { lang = l; current = translator(l); }
}
export const t: T = (en, vars) => current(en, vars);
