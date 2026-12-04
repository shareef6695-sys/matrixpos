/**
 * The HQ books' home: which company's accounts these are, in which currency and on which clock.
 *
 * Each copy of MatrixPOS has its own HQ: Matrix HQ on the UK site (Matrix Infotech Ltd, GBP, London time, HMRC) and
 * Horizon HQ on the Riyadh site (Horizon Business Solutions Est., SAR, Riyadh time, ZATCA). It follows the seller's
 * country (SELLER_COUNTRY, or Saudi Arabia on the GCC site), the same setting that decides who bills the shops.
 *
 * Every journal amount is in the base currency's minor units (pence or halalas). The database columns still say
 * "perGbp" and "gbpPence" from before Horizon HQ existed: read them as "per one unit of the base currency" and
 * "amount in base minor units".
 *
 * Pure: reads the environment it's given, so it works on the server and in tests. Client components get the base
 * currency as a prop.
 */
import { formatMoney, toBaseMinor } from "./money";

type Env = Record<string, string | undefined>;

export type HqBaseCurrency = "GBP" | "SAR";
export interface HqBase {
  /** "GB" for Matrix HQ, "SA" for Horizon HQ. */
  country: "GB" | "SA";
  currency: HqBaseCurrency;
  timeZone: string;
  /** Who VAT returns go to. */
  taxAuthority: "HMRC" | "ZATCA";
  /** Standard VAT rate, in percent. */
  vatRate: number;
}

const UK: HqBase = { country: "GB", currency: "GBP", timeZone: "Europe/London", taxAuthority: "HMRC", vatRate: 20 };
const SA: HqBase = { country: "SA", currency: "SAR", timeZone: "Asia/Riyadh", taxAuthority: "ZATCA", vatRate: 15 };

export function hqBaseFrom(env: Env): HqBase {
  const c = env.SELLER_COUNTRY?.trim().toUpperCase();
  if (c === "SA") return SA;
  if (c) return UK;
  return env.MATRIXPOS_REGION?.trim().toUpperCase() === "GCC" ? SA : UK;
}

/** This site's HQ base. Server side only (the browser has no environment). */
export const hqBase = () => hqBaseFrom(process.env);
export const baseCurrency = () => hqBase().currency;
export const isSaudiHq = () => hqBase().country === "SA";
export const hqTz = () => hqBase().timeZone;

/** An amount in the base currency, e.g. "£1,250.00" or "SAR 1,250.00". */
export const fmtBase = (minor: number) => formatMoney(minor, baseCurrency());

/** Converts a document amount to base minor units, given how many units of its currency one base unit buys. */
export const toBase = (minor: number, currency: string, perBase: number) => toBaseMinor(minor, currency, perBase, baseCurrency());

/** "£1" or "SAR 1", for exchange rate labels. */
export const oneBase = (currency: string = baseCurrency()) => (currency === "GBP" ? "£1" : `1 ${currency}`);
