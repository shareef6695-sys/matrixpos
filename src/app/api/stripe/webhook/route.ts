import type Stripe from "stripe";
import { stripe, syncSubscription } from "@/lib/server/stripe-billing";
import { audit } from "@/lib/server/till";
import { saveStripeInvoice } from "@/lib/server/invoices";
import { apiRoute } from "@/lib/server/errors";
import { bookGatewayFeeFor, recordOnlinePayment } from "@/lib/server/hq-online-pay";

/** A client paid an HQ invoice from its payment link: record the payment once Stripe says the money is in. */
async function invoicePaid(cs: Stripe.Checkout.Session, at: number) {
  const invoiceId = cs.metadata?.hqInvoiceId;
  if (cs.mode !== "payment" || !invoiceId || cs.payment_status !== "paid" || !cs.amount_total || !cs.currency) return;
  const ref = typeof cs.payment_intent === "string" ? cs.payment_intent : cs.payment_intent?.id ?? cs.id;
  await recordOnlinePayment({ invoiceId, amountMinor: cs.amount_total, currency: cs.currency.toUpperCase(), ref, paidAt: new Date(at * 1000), method: "STRIPE" });
  await bookFee(ref);
}

/**
 * Books Stripe's fee on a recorded invoice payment, from the charge's balance transaction. A failure here is logged and
 * left for the "Book missing card fees" button under Company details: the payment itself is already safe.
 */
async function bookFee(ref: string) {
  try {
    await bookGatewayFeeFor(ref);
  } catch (e) {
    console.error("Stripe fee not booked", ref, e);
  }
}

/** Stripe tells us about subscription payments, and invoices paid from their payment link, here. Add this URL as a webhook endpoint in Stripe. */
export const POST = apiRoute("POST /api/stripe/webhook", async (req: Request) => {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret || !process.env.STRIPE_BILLING_SECRET_KEY) return new Response("Stripe billing is not set up", { status: 503 });
  const body = await req.text();
  let event: Stripe.Event;
  try {
    event = await stripe().webhooks.constructEventAsync(body, req.headers.get("stripe-signature") ?? "", secret);
  } catch {
    return new Response("Bad signature", { status: 400 });
  }

  const s = stripe();
  switch (event.type) {
    case "checkout.session.completed": {
      const cs = event.data.object;
      if (cs.mode === "subscription" && cs.subscription) {
        const orgId = cs.client_reference_id ?? cs.metadata?.orgId ?? undefined;
        const sub = await s.subscriptions.retrieve(typeof cs.subscription === "string" ? cs.subscription : cs.subscription.id);
        const id = await syncSubscription(sub, orgId);
        if (id) await audit(id, null, "billing.card.subscribed", { subscription: sub.id });
      }
      await invoicePaid(cs, event.created);
      break;
    }
    // A bank payment method (not cards) confirms after the checkout ends.
    case "checkout.session.async_payment_succeeded":
      await invoicePaid(event.data.object, event.created);
      break;
    // The charge's balance transaction (and so the fee) can arrive after the checkout completed. Charges that aren't an
    // invoice payment (MatrixPOS plans) find no payment and are left alone.
    case "charge.succeeded":
    case "charge.updated": {
      const ch = event.data.object;
      const pi = typeof ch.payment_intent === "string" ? ch.payment_intent : ch.payment_intent?.id;
      if (pi && ch.balance_transaction) await bookFee(pi);
      break;
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      // Stripe can deliver events late or out of order, so act on the subscription as it is now, not as it was in the event.
      const sub = await s.subscriptions.retrieve(event.data.object.id).catch(() => event.data.object);
      await syncSubscription(sub);
      break;
    }
    case "invoice.paid":
    case "invoice.payment_failed": {
      const inv = event.data.object;
      const subId = typeof inv.subscription === "string" ? inv.subscription : inv.subscription?.id;
      if (subId) {
        const id = await syncSubscription(await s.subscriptions.retrieve(subId));
        if (id) await saveStripeInvoice(inv, id);
        if (id) await audit(id, null, event.type === "invoice.paid" ? "billing.card.paid" : "billing.card.failed", { invoice: inv.id, amount: inv.amount_paid || inv.amount_due });
      }
      break;
    }
  }
  return Response.json({ received: true });
});
