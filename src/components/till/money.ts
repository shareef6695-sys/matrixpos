import { formatMoney, parseMoney, UK, type Region } from "@/lib/region";

/**
 * The till's currency and VAT rates. A till belongs to one business, so this is set once from the bootstrap
 * (setTillRegion) and every till screen formats with it. Defaults to the UK for bootstraps cached before
 * businesses had a country.
 */
let region: Region = UK;

export function setTillRegion(r: Region | null | undefined) {
  region = r ?? UK;
}
export const tillRegion = () => region;

/** Format minor units in the till's currency: £1.50, SAR 1.50, BHD 1.500. */
export const money = (minor: number) => formatMoney(minor, region.currency);

/**
 * An amount typed on the keypad. Digits alone are minor units, as on any till ("150" is 1.50);
 * with a decimal point it's read as written ("1.5" is 1.50).
 */
export function keyedAmount(v: string): number {
  if (!v) return 0;
  if (v.includes(".")) return parseMoney(v, region.currency) ?? 0;
  return parseInt(v, 10) || 0;
}
