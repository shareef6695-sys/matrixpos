/**
 * Which countries this copy of MatrixPOS hosts.
 *
 * MatrixPOS runs as two copies of the same code, each with its own database:
 *  - the UK site (Vercel, London; database on the UK VPS) for shops in the United Kingdom;
 *  - the GCC site (Riyadh VPS; its own database there) for shops in Saudi Arabia, the UAE and the rest of the Gulf,
 *    so their data stays in the Kingdom.
 *
 * MATRIXPOS_REGION picks which copy this is ("UK", the default, or "GCC"). A copy only creates or keeps businesses in
 * its own countries, and sends visitors from the other region to the other site (UK_APP_URL / GCC_APP_URL).
 *
 * Until GCC_APP_URL is set on the UK site, the UK site still accepts Gulf sign-ups as before, so nothing changes
 * for anyone until the Riyadh site is live.
 *
 * Pure (no server imports), so it runs in next.config.ts, the server and the tests. Never read it in the browser:
 * pass what a client component needs as props.
 */
import { COUNTRIES, LAUNCHED_COUNTRIES, type CountryCode } from "./region";

type Env = Record<string, string | undefined>;

export type Deployment = "UK" | "GCC";

export const GCC_COUNTRIES: CountryCode[] = ["SA", "AE", "BH", "OM", "QA", "KW"];

export function deployment(env: Env = process.env): Deployment {
  return env.MATRIXPOS_REGION?.trim().toUpperCase() === "GCC" ? "GCC" : "UK";
}

/** Which deployment a country's businesses belong to. */
export function deploymentFor(code: string): Deployment {
  return GCC_COUNTRIES.includes(code as CountryCode) ? "GCC" : "UK";
}

const clean = (u: string | undefined) => u?.trim().replace(/\/$/, "") || null;

/** The public address of the other site, or null if the split isn't switched on yet. */
export function otherSiteUrl(env: Env = process.env): string | null {
  return deployment(env) === "GCC" ? clean(env.UK_APP_URL) : clean(env.GCC_APP_URL);
}

/** True when this copy creates and keeps businesses in that country. */
export function hostsCountry(code: string, env: Env = process.env): boolean {
  const here = deployment(env);
  if (deploymentFor(code) === here) return true;
  // The UK site keeps serving Gulf countries until the Riyadh site exists.
  return here === "UK" && !clean(env.GCC_APP_URL);
}

/** Countries a business can sign up in, or switch to, on this copy. */
export function hostedCountries(env: Env = process.env) {
  return LAUNCHED_COUNTRIES.filter((c) => hostsCountry(c.code, env));
}

/**
 * Where a business in this country signs up, when it isn't here: the other site's sign-up page with the same
 * plan, country and language. Null when this copy hosts the country.
 */
export function remoteSignupUrl(code: string, params: Record<string, string | undefined>, env: Env = process.env): string | null {
  if (hostsCountry(code, env)) return null;
  const base = otherSiteUrl(env);
  if (!base) return null;
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
  q.set("country", code);
  return `${base}/signup?${q.toString()}`;
}

/** Countries this copy doesn't host, with the site that does, for the sign-up and login pages. */
export function otherRegion(env: Env = process.env) {
  const url = otherSiteUrl(env);
  if (!url) return null;
  const countries = LAUNCHED_COUNTRIES.filter((c) => !hostsCountry(c.code, env));
  if (!countries.length) return null;
  return { url, countries: countries.map((c) => ({ code: c.code, name: c.name, nameAr: c.nameAr })) };
}

export function isKnownCountry(code: string) {
  return code in COUNTRIES;
}
