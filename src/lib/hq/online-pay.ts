// Paying an HQ invoice online through a payment link: the pure parts, unit tested.
//
// The link (/pay/<the invoice's public token>) never goes stale: each time the client opens it, it asks the gateway
// for a fresh checkout for whatever is left to pay at that moment. So an invoice part paid by bank transfer charges
// only the rest, and a paid or cancelled invoice charges nothing.

import { minorDigits, parseMoney } from "./money";

/** Invoices that can still be paid: sent and not fully paid. */
export const payable = (status: string, totalMinor: number, paidMinor: number) =>
  (status === "SENT" || status === "PARTIAL") && totalMinor - paidMinor > 0;

/**
 * Card gateways take 3-decimal currencies (KWD, BHD, OMR) in whole tens of fils, so the amount is rounded down to
 * one they accept. Every other currency is charged as it is.
 */
export function gatewayMinor(minor: number, currency: string) {
  return minorDigits(currency) === 3 ? Math.floor(minor / 10) * 10 : minor;
}

/** The smallest part payment, so a client can't run up card fees with tiny amounts: 1 in the currency, or what's left. */
export const minPart = (left: number, currency: string) => Math.min(left, 10 ** minorDigits(currency));

/**
 * How much to charge: everything left, or (when part payments are allowed and the client typed an amount) that
 * amount. Returns a message the client can read when the amount won't do.
 */
export function chargeAmount(p: { left: number; currency: string; allowPart: boolean; typed?: string | null }): number | string {
  if (p.left <= 0) return "Nothing is left to pay on this invoice.";
  const typed = (p.typed ?? "").trim();
  let amount = p.left;
  if (p.allowPart && typed) {
    const a = parseMoney(typed, p.currency);
    if (a === null || a <= 0) return "Enter the amount you want to pay.";
    if (a > p.left) return "That's more than is left to pay on this invoice.";
    if (a < minPart(p.left, p.currency)) return "That amount is too small to pay by card.";
    amount = a;
  }
  const charged = gatewayMinor(amount, p.currency);
  return charged > 0 ? charged : "That amount is too small to pay by card.";
}

/** The payment link for an invoice. */
export const payLink = (base: string, publicToken: string) => `${base.replace(/\/$/, "")}/pay/${publicToken}`;
