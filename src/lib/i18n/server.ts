import "server-only";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { isLang, LANG_COOKIE, translator, type Lang } from ".";

/**
 * The page's language: set by the URL for marketing pages (middleware passes it as x-lang), otherwise the
 * language this browser chose with the language switch. English unless Arabic was picked.
 */
export const getLang = cache(async (): Promise<Lang> => {
  const fromPath = (await headers()).get("x-lang");
  if (isLang(fromPath)) return fromPath;
  const v = (await cookies()).get(LANG_COOKIE)?.value;
  return isLang(v) ? v : "en";
});

export async function getT() {
  return translator(await getLang());
}
