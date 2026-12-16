import "server-only";
import { stripe, stripeBillingEnabled, stripeMode } from "./stripe-billing";

/**
 * The card gateway clients pay HQ invoices through, from the payment link.
 *
 * Stripe is built in and uses the same account as MatrixPOS subscriptions (STRIPE_BILLING_SECRET_KEY, and the same
 * webhook at /api/stripe/webhook). Stripe doesn't open accounts for Saudi companies, so Horizon HQ will need a
 * Saudi gateway such as Moyasar or Tap. To add one:
 *   1. write a PayGateway for it below (its hosted checkout page, with the invoice id in the payment's metadata),
 *   2. add a webhook route for it that checks the gateway's signature and calls recordOnlinePayment()
 *      (src/lib/server/hq-online-pay.ts) with the gateway's payment id as the ref,
 *   3. add its checkout host to form-action in src/middleware.ts, and pick it with INVOICE_PAY_GATEWAY.
 * Nothing else changes: the link, the pages, the PDF, the email and the bookkeeping are the same for every gateway.
 */
export interface PayGateway {
  id: "stripe";
  name: string;
  /** "test" or "live", shown to HQ staff so nobody sends a test link to a real client. */
  mode: "test" | "live";
  /** Starts a hosted checkout for one payment against an invoice, and returns the page to send the client to. */
  checkout(p: {
    invoiceId: string; number: string; companyName: string; currency: string; amountMinor: number; email: string | null;
    successUrl: string; cancelUrl: string;
  }): Promise<string>;
  /**
   * What the gateway kept from a payment (by the ref recordOnlinePayment was given), in the currency it pays out in,
   * read from the gateway itself rather than estimated. Null while it doesn't know yet.
   */
  fee(ref: string): Promise<GatewayFee | null>;
}

/** A gateway's fee on one payment, in minor units of the currency the gateway settles to the bank in. */
export interface GatewayFee { feeMinor: number; currency: string; grossMinor: number; netMinor: number; feeRef: string }

const stripeGateway: PayGateway = {
  id: "stripe",
  name: "Stripe",
  get mode() { return stripeMode() ?? "test"; },
  async checkout(p) {
    const meta = { hqInvoiceId: p.invoiceId, hqInvoiceNumber: p.number };
    const s = await stripe().checkout.sessions.create({
      mode: "payment",
      client_reference_id: p.invoiceId,
      line_items: [{
        quantity: 1,
        price_data: { currency: p.currency.toLowerCase(), unit_amount: p.amountMinor, product_data: { name: `Invoice ${p.number}`, description: `Payment to ${p.companyName}` } },
      }],
      ...(p.email ? { customer_email: p.email } : {}),
      metadata: meta,
      payment_intent_data: { metadata: meta, description: `Invoice ${p.number}` },
      // A session left open is no use once the balance changes, so it expires quickly (Stripe's shortest is 30 minutes).
      expires_at: Math.floor(Date.now() / 1000) + 60 * 60,
      success_url: p.successUrl,
      cancel_url: p.cancelUrl,
    });
    if (!s.url) throw new Error("Stripe returned no checkout page");
    return s.url;
  },
  // The fee is on the charge's balance transaction, which Stripe adds once the money is in the balance (straight away
  // for cards; it can come a moment later, with a charge.updated event).
  async fee(ref) {
    if (!ref.startsWith("pi_")) return null;
    const pi = await stripe().paymentIntents.retrieve(ref, { expand: ["latest_charge.balance_transaction"] });
    const charge = pi.latest_charge;
    const bt = charge && typeof charge !== "string" ? charge.balance_transaction : null;
    if (!bt || typeof bt === "string") return null;
    return { feeMinor: bt.fee, currency: bt.currency.toUpperCase(), grossMinor: bt.amount, netMinor: bt.net, feeRef: bt.id };
  },
};

/** The gateway in use, or null when none is set up. INVOICE_PAY_GATEWAY picks one; blank means Stripe if it is set up. */
export function payGateway(): PayGateway | null {
  const want = (process.env.INVOICE_PAY_GATEWAY ?? "").trim().toLowerCase();
  if ((want === "" || want === "stripe") && stripeBillingEnabled() && process.env.STRIPE_WEBHOOK_SECRET) return stripeGateway;
  return null;
}
