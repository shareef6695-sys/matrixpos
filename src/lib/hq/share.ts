// Sharing a document by WhatsApp: the pure parts, unit tested.

/** Dialling codes for the countries HQ's clients, suppliers and staff are usually in. */
export const CALLING_CODES: Record<string, string> = {
  GB: "44", IE: "353", SA: "966", AE: "971", BH: "973", KW: "965", OM: "968", QA: "974", EG: "20", JO: "962",
  LB: "961", IN: "91", PK: "92", BD: "880", PH: "63", LK: "94", NP: "977", US: "1", CA: "1",
};

const COUNTRY_NAMES: Record<string, string> = {
  "united kingdom": "GB", uk: "GB", "great britain": "GB", england: "GB", scotland: "GB", wales: "GB", "northern ireland": "GB", ireland: "IE",
  "saudi arabia": "SA", ksa: "SA", "united arab emirates": "AE", uae: "AE", bahrain: "BH", kuwait: "KW", oman: "OM", qatar: "QA",
  egypt: "EG", jordan: "JO", lebanon: "LB", india: "IN", pakistan: "PK", bangladesh: "BD", philippines: "PH", "sri lanka": "LK", nepal: "NP",
  "united states": "US", usa: "US", canada: "CA",
};
/** A country as a two-letter code, from either a code or a name as typed on a client ("Saudi Arabia"). */
export function countryCode(c: string | null | undefined): string | null {
  if (!c) return null;
  const t = c.trim();
  if (/^[A-Za-z]{2}$/.test(t)) return t.toUpperCase();
  return COUNTRY_NAMES[t.toLowerCase()] ?? null;
}

/**
 * A phone number as WhatsApp's link wants it: country code and digits only. A number typed the local way gets the
 * country's code in front: the client's country if known, otherwise the HQ's (07700 900123 in the UK becomes
 * 447700900123, 050 123 4567 in Saudi Arabia becomes 966501234567). Returns null if it doesn't look like a phone
 * number.
 */
export function waNumber(phone: string | null | undefined, country = "GB"): string | null {
  if (!phone) return null;
  const cc = CALLING_CODES[country.toUpperCase()] ?? "44";
  // "(0)" in "+44 (0)7700 900123" is not dialled from abroad.
  let d = phone.trim().replace(/\(0\)/g, "").replace(/[^\d+]/g, "");
  if (d.startsWith("+")) d = d.slice(1);
  else if (d.startsWith("00")) d = d.slice(2);
  else if (d.startsWith("0")) d = `${cc}${d.slice(1)}`;
  // Saudi mobiles are often written without the 0: 5X XXX XXXX.
  else if (cc === "966" && /^5\d{8}$/.test(d)) d = `966${d}`;
  d = d.replace(/\D/g, "");
  return d.length >= 8 && d.length <= 15 ? d : null;
}

/** A wa.me link that opens WhatsApp with the message typed in. Without a number, WhatsApp asks who to send it to. */
export const waLink = (phone: string | null | undefined, text: string, country?: string) => {
  const n = waNumber(phone, country);
  return `https://wa.me/${n ?? ""}?text=${encodeURIComponent(text)}`;
};

/** The WhatsApp message for a document, with its link. */
export function shareText(p: { kind: "quote" | "invoice" | "credit"; number: string; to: string; amount: string; date?: string | null; paid?: boolean; from: string; link: string; payLink?: string | null }) {
  const what = p.kind === "quote" ? `our quote ${p.number} for ${p.amount}${p.date ? `, valid until ${p.date}` : ""}`
    : p.kind === "credit" ? `credit note ${p.number} for ${p.amount}`
    : p.paid ? `your receipt for invoice ${p.number} (${p.amount}, paid in full)`
    : `invoice ${p.number} for ${p.amount}${p.date ? `, due by ${p.date}` : ""}`;
  const pay = p.payLink && p.kind === "invoice" && !p.paid ? `\n\nPay online by card: ${p.payLink}` : "";
  return `Hello ${p.to}, here is ${what}. View or download it here: ${p.link}${pay}\n\nThank you, ${p.from}`;
}
