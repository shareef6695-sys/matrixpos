import "server-only";
import { db } from "./db";
import { appUrl } from "./email";
import { payGateway } from "./pay-gateway";
import { settleInvoice } from "./hq-docs";
import { bankAccount, bankAmount, HqLockedError, postHq, postPayment } from "./hq-books";
import { hqKeyAccounts } from "./hq-mapping";
import { documentRate, rateFor } from "./hq";
import { audit } from "./till";
import { baseCurrency, toBase } from "@/lib/hq/base";
import { gatewayFeeJournal } from "@/lib/hq/books";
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
 * posted to the books like any other receipt: Dr gateway balance, Cr the client's receivable. The gateway's fee is
 * booked on its own with bookGatewayFee() below, so the gateway balance ends up at what the gateway pays out.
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

/**
 * Books the gateway's fee on an online payment: Dr Bank and payment fees, Cr the account the payment went into
 * (the gateway balance), dated with the payment, as its own journal (PAYMENT_FEE). The amount is what the gateway
 * says it kept, never an estimate. The payment and the invoice are untouched, so the invoice stays paid.
 * Booked once per payment, however often it is called.
 */
export async function bookGatewayFee(paymentId: string) {
  const pay = await db.hqPayment.findUnique({ where: { id: paymentId }, include: { invoice: { select: { number: true } } } });
  if (!pay?.gatewayRef || pay.method !== "STRIPE") return "not-online";
  if (await db.hqJournal.findUnique({ where: { source_sourceId: { source: "PAYMENT_FEE", sourceId: pay.id } } })) return "already";
  const gateway = payGateway();
  if (!gateway) return "no-gateway";
  const fee = await gateway.fee(pay.gatewayRef);
  if (!fee) return "pending";
  if (fee.feeMinor <= 0) return "no-fee";
  const base = baseCurrency();
  const rate = fee.currency === base ? 1 : await rateFor(fee.currency, pay.date);
  if (!rate) return "no-rate";
  const feePence = toBase(fee.feeMinor, fee.currency, rate);
  const bank = await bankAccount(db, pay.bankAccountId);
  if (!bank) return "no-bank";
  const foreign = bankAmount(bank.currency, fee.currency, fee.feeMinor, feePence) ?? feePence;
  try {
    await db.$transaction((tx) => postHq(tx, {
      date: pay.date, source: "PAYMENT_FEE", sourceId: pay.id, reference: pay.invoice.number,
      memo: `${gateway.name} fee on ${pay.invoice.number} (${fee.feeRef})`,
      lines: gatewayFeeJournal({ feePence, bank: { id: bank.id }, bankForeignMinor: foreign }),
    }));
  } catch (e) {
    if (e instanceof HqLockedError) return "locked";
    if ((e as { code?: string }).code === "P2002") return "already";
    throw e;
  }
  return "booked";
}

/** The fee on the payment recorded under this gateway ref (a Stripe payment intent), if there is one. */
export async function bookGatewayFeeFor(ref: string) {
  const pay = await db.hqPayment.findUnique({ where: { gatewayRef: ref }, select: { id: true } });
  return pay ? bookGatewayFee(pay.id) : "no-payment";
}

/**
 * Books the fee on every online payment that doesn't have one yet: payments taken before fees were booked by
 * themselves, and any whose fee the gateway didn't know when the payment came in. Returns how many were booked and
 * how many are left (the gateway doesn't know yet, there's no exchange rate, or the month is locked).
 */
export async function bookMissingGatewayFees() {
  const done = new Set((await db.hqJournal.findMany({ where: { source: "PAYMENT_FEE" }, select: { sourceId: true } })).map((j) => j.sourceId));
  const pays = await db.hqPayment.findMany({ where: { method: "STRIPE", gatewayRef: { not: null } }, select: { id: true }, orderBy: { date: "asc" } });
  let booked = 0, left = 0;
  for (const p of pays.filter((x) => !done.has(x.id))) {
    const r = await bookGatewayFee(p.id);
    if (r === "booked") booked++;
    else if (r !== "already" && r !== "no-fee") left++;
  }
  return { booked, left };
}
