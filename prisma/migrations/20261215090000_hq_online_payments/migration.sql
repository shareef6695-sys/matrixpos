-- Online payments: a payment link on invoices, paid through a gateway (Stripe today).
ALTER TABLE "HqSettings" ADD COLUMN "payOnline" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "HqSettings" ADD COLUMN "payOnlinePart" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "HqPayment" ADD COLUMN "gatewayRef" TEXT;
CREATE UNIQUE INDEX "HqPayment_gatewayRef_key" ON "HqPayment"("gatewayRef");
