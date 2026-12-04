/**
 * A business day runs on the shop's own local time, whatever timezone the server is in: London (GMT/BST) for UK
 * shops, Riyadh or Dubai for GCC shops. Every function takes the time zone (regionFor(country).timeZone) and
 * defaults to the HQ's own time zone, which HQ and older code use: London on the UK site (Matrix HQ), Riyadh on
 * the GCC site (Horizon HQ). The browser has no environment, so there it is always London: client components
 * pass the time zone explicitly.
 */
const TZ = defaultTimeZone();

function defaultTimeZone(): string {
  const env: Record<string, string | undefined> = typeof process !== "undefined" && process.env ? process.env : {};
  const seller = env.SELLER_COUNTRY?.trim().toUpperCase();
  if (seller === "SA") return "Asia/Riyadh";
  if (!seller && env.MATRIXPOS_REGION?.trim().toUpperCase() === "GCC") return "Asia/Riyadh";
  return "Europe/London";
}

function offsetMinutes(at: Date, tz = TZ): number {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: tz, timeZoneName: "shortOffset" }).formatToParts(at);
  const name = parts.find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  const m = name.match(/GMT([+-]\d+)(?::(\d+))?/);
  return m ? parseInt(m[1], 10) * 60 + Math.sign(parseInt(m[1], 10)) * parseInt(m[2] ?? "0", 10) : 0;
}

/** "YYYY-MM-DD" for a moment, in the shop's local time (London by default). */
export function londonDate(at = new Date(), tz = TZ): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
}

/** UTC instant when the given local calendar day starts. */
export function londonDayStart(ymd: string, tz = TZ): Date {
  const [y, m, d] = ymd.split("-").map(Number);
  const guess = new Date(Date.UTC(y, m - 1, d));
  return new Date(guess.getTime() - offsetMinutes(guess, tz) * 60_000);
}

export function addDays(ymd: string, n: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** [start, end) for a local date range, inclusive of both calendar days. */
export function londonRange(from: string, to: string, tz = TZ) {
  return { gte: londonDayStart(from, tz), lt: londonDayStart(addDays(to, 1), tz) };
}

export const fmtDateTime = (d: Date | string, tz = TZ, locale = "en-GB") =>
  new Date(d).toLocaleString(locale, { timeZone: tz, day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
export const fmtDate = (d: Date | string, tz = TZ, locale = "en-GB") => new Date(d).toLocaleDateString(locale, { timeZone: tz, day: "2-digit", month: "short", year: "numeric" });

/** Shop-local names for the functions above; they read better outside the UK. */
export const localDate = londonDate;
export const localDayStart = londonDayStart;
export const localRange = londonRange;
