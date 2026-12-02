-- Businesses can pay their subscription in GBP, USD or their local currency (SAR, AED).
ALTER TABLE "Organization" ADD COLUMN "billingCurrency" TEXT NOT NULL DEFAULT 'GBP';
ALTER TABLE "SubscriptionInvoice" ADD COLUMN "currency" TEXT NOT NULL DEFAULT 'GBP';
-- Saudi and UAE businesses start out paying in their own currency.
UPDATE "Organization" SET "billingCurrency" = "currency" WHERE "currency" IN ('SAR', 'AED');
