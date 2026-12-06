import "server-only";
import { db } from "./db";
import { appUrl } from "./email";
import { payGateway } from "./pay-gateway";
import { settleInvoice } from "./hq-docs";
import { bankAccount, bankAmount, postPayment } from "./hq-books";
import { hqKeyAccounts } from "./hq-mapping";
import { documentRate } from "./hq";
import { audit } from "./till";
import { toBase } from "@/lib/hq/base";
import { payable, payLink } from "@/lib/hq/online-pay";

/** Whether invoices carry a payment link: switched on under Company details, and a gateway is set up. */
export async function onlinePay() {
  const gateway = payGateway();
  const s = await db.hqSettings.findUnique({ where: { id: "hq" }, select: { payOnline: true, payOnlinePart: true } });
  return { gateway, on: !!gateway && !!s?.payOnline, wanted: !!s?.payOnline, part: !!s?.payOnlinePart };
}

/** The invoice's payment link, or null when it can't be paid online (payments off, draft, void or paid). */
export async function payUrlFor(inv: { status: string; totalMinor: number; paidMinor: number; publicToken: string }) {
  if (!payable(inv.status, inv.totalMinor, inv.paidMinor)) return null;
  if (!(await onlinePay()).on) return null;
  return payLink(await appUrl(), inv.publicToken);
}

/**
 * A payment the gateway confirmed (from its webhook). Recorded against the invoice once, however often the webhook
 * comes, as a STRIPE payment into the "Card and payment gateway balance" account (Accounts → Account mapping), and
 * posted to the books like any other receipt: Dr gateway balance, Cr the client's receivable. The gateway's fees are
 * booked when its payout is matched in Bank.
 *
 * A payment that would take the invoice over its total (two people paid at once) is still recorded, leaving the
 * client in credit, because the money has been taken. One on an invoice voided since the checkout started can't be
 * recorded: it is logged for a refund instead.
 */
export async function recordOnlinePayment(p: { invoiceId: string; amountMinor: number; currency: string; ref: string; paidAt: Date; method: "STRIPE" }) {
  if (await db.hqPayment.findUnique({ where: { gatewayRef: p.ref } })) return "already";
  const inv = await db.hqInvoice.findUnique({ where: { id: p.invoiceId } });
  if (!inv) return "no-invoice";
  const org = inv.createdById ? (await db.user.findUnique({ where: { id: inv.createdById }, select: { organizationId: true } }))?.organizationId : null;
  const log = (action: string, extra: Record<string, string | number> = {}) =>
    org ? audit(org, null, `hq.${action}`, { invoiceId: inv.id, number: inv.number, amount: p.amountMinor, currency: p.currency, ref: p.ref, ...extra }) : Promise.resolve();
  if (p.currency.toUpperCase() !== inv.currency || (inv.status !== "SENT" && inv.status !== "PARTIAL" && inv.status !== "PAID")) {
    await log("payment.online.unmatched", { status: inv.status });
    return "unmatched";
  }
  const rateOrMsg = await documentRate(inv.currency, "", p.paidAt);
  const rate = typeof rateOrMsg === "number" ? rateOrMsg : Number(inv.perGbp);
  const gbp = toBase(p.amountMinor, inv.currency, rate);
  // Into the gateway balance account; if that is in a currency that can't take this payment, the main bank account.
  const mapped = (await hqKeyAccounts(db)).get("PAYMENTS");
  let bank = mapped ? await db.hqAccount.findFirst({ where: { id: mapped, isBank: true } }) : null;
  if (!bank || bankAmount(bank.currency, inv.currency, p.amountMinor, gbp) === null) bank = await bankAccount(db, null);
  if (!bank) throw new Error("No bank account in the HQ books");
  const over = p.amountMinor > inv.totalMinor - inv.paidMinor;
  try {
    await db.$transaction(async (tx) => {
      const pay = await tx.hqPayment.create({
        data: { invoiceId: inv.id, date: p.paidAt, amountMinor: p.amountMinor, perGbp: rate, gbpPence: gbp, method: p.method, bankAccountId: bank.id, gatewayRef: p.ref, reference: p.ref.slice(0, 120), notes: "Paid online with the payment link" },
      });
      await settleInvoice(tx, inv.id);
      await postPayment(tx, pay.id, null);
    });
  } catch (e) {
    // The same payment recorded by a webhook delivered twice at the same moment.
    if ((e as { code?: string }).code === "P2002") return "already";
    throw e;
  }
  await log(over ? "payment.online.overpaid" : "payment.online");
  return "recorded";
}
