import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import { isLang, LANG_COOKIE, translator, type Lang } from ".";

/** The language this browser chose with the language switch. English unless Arabic was picked. */
export const getLang = cache(async (): Promise<Lang> => {
  const v = (await cookies()).get(LANG_COOKIE)?.value;
  return isLang(v) ? v : "en";
});

export async function getT() {
  return translator(await getLang());
}
