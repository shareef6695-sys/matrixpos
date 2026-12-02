import "server-only";
import { cache } from "react";
import { db } from "./db";
import { fmtDate, fmtDateTime, localDate, localRange } from "@/lib/dates";
import { getLang } from "@/lib/i18n/server";
import { country, formatMoney, parseMoney, regionFor, type Region } from "@/lib/region";

/** The business's country, currency, time zone and VAT rates. */
export const orgRegion = cache(async (orgId: string): Promise<Region> => {
  const org = await db.organization.findUnique({ where: { id: orgId }, select: { country: true, currency: true } });
  return regionFor(org?.country, org?.currency);
});

/** Formatting helpers bound to one business: its currency and its local time. */
export async function orgFormat(orgId: string) {
  const region = await orgRegion(orgId);
  const tz = region.timeZone;
  // Arabic month names with Western digits, as GCC businesses write dates.
  const locale = (await getLang()) === "ar" ? "ar-u-nu-latn" : "en-GB";
  return {
    region,
    country: country(region.country),
    tz,
    money: (minor: number) => formatMoney(minor, region.currency),
    parse: (input: string) => parseMoney(input, region.currency),
    today: () => localDate(new Date(), tz),
    range: (from: string, to: string) => localRange(from, to, tz),
    date: (d: Date | string) => fmtDate(d, tz, locale),
    dateTime: (d: Date | string) => fmtDateTime(d, tz, locale),
  };
}
