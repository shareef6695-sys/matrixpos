"use client";
import { createContext, useContext, useMemo } from "react";
import { LANGS, LANG_COOKIE, translator, type Lang, type T } from "@/lib/i18n";

const Ctx = createContext<Lang>("en");

/** Gives client screens the language the server rendered the page in. */
export function LangProvider({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  return <Ctx.Provider value={lang}>{children}</Ctx.Provider>;
}

export const useLang = () => useContext(Ctx);
export function useT(): T {
  const lang = useLang();
  return useMemo(() => translator(lang), [lang]);
}

/** Switches the whole app between English and Arabic for this browser (a year-long cookie), then reloads. */
export function LangSwitch({ className = "" }: { className?: string }) {
  const lang = useLang();
  const next = LANGS.find((l) => l.code !== lang)!;
  return (
    <button
      type="button"
      className={className || "text-xs font-semibold text-brand-700 hover:underline"}
      onClick={() => {
        document.cookie = `${LANG_COOKIE}=${next.code}; path=/; max-age=31536000; samesite=lax`;
        // A ?lang= in the address would switch it straight back, so drop it.
        const url = new URL(location.href);
        if (url.searchParams.has("lang")) {
          url.searchParams.delete("lang");
          location.replace(url);
        } else location.reload();
      }}
    >
      {next.label}
    </button>
  );
}
