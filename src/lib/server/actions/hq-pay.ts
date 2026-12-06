"use server";
import { redirect } from "next/navigation";
import { db } from "@/lib/server/db";
import { appUrl } from "@/lib/server/email";
import { companyDetails } from "@/lib/server/company";
import { logError } from "@/lib/server/errors";
import { clientIp, overLimit } from "@/lib/server/ratelimit";
import { onlinePay } from "@/lib/server/hq-online-pay";
import { chargeAmount, payable } from "@/lib/hq/online-pay";
import type { FormState } from "./auth";

/**
 * "Pay now" on an invoice's payment link: starts the gateway's checkout for what's left to pay (or the part the
 * client chose) and sends them to it. The link's secret is the only key, so this is rate limited per connection.
 */
export async function startOnlinePayment(_: FormState, f: FormData): Promise<FormState> {
  const token = String(f.get("token") ?? "").slice(0, 100);
  if (await overLimit(`pay-start:${await clientIp()}`, 20, 60)) return { error: "Too many tries. Please wait a few minutes and try again." };
  const inv = await db.hqInvoice.findUnique({ where: { publicToken: token } });
  if (!inv || !payable(inv.status, inv.totalMinor, inv.paidMinor)) return { error: "This invoice has nothing left to pay." };
  const pay = await onlinePay();
  if (!pay.on || !pay.gateway) return { error: "Online payment isn't available for this invoice. Please pay by bank transfer." };
  const amount = chargeAmount({ left: inv.totalMinor - inv.paidMinor, currency: inv.currency, allowPart: pay.part, typed: String(f.get("amount") ?? "") });
  if (typeof amount === "string") return { error: amount };
  const base = await appUrl();
  let url: string;
  try {
    url = await pay.gateway.checkout({
      invoiceId: inv.id, number: inv.number, companyName: (await companyDetails()).name, currency: inv.currency, amountMinor: amount, email: inv.billToEmail,
      successUrl: `${base}/pay/${token}?paid=1`, cancelUrl: `${base}/pay/${token}`,
    });
  } catch (e) {
    const ref = await logError("Invoice payment checkout", e);
    return { error: `The payment page couldn't open. Please try again, or pay by bank transfer. Error reference: ${ref}` };
  }
  redirect(url);
}
