-- ZATCA: why a zero-rated or exempt product carries no VAT.
ALTER TABLE "Product" ADD COLUMN "vatReason" TEXT;

-- Each e-invoice remembers the environment it was signed for, so a test invoice can never be sent as a real one.
ALTER TABLE "ZatcaInvoice" ADD COLUMN "env" "ZatcaEnv";
UPDATE "ZatcaInvoice" i SET "env" = d."env" FROM "ZatcaDevice" d WHERE d."id" = i."deviceId";
ALTER TABLE "ZatcaInvoice" ALTER COLUMN "env" SET NOT NULL;
DROP INDEX "ZatcaInvoice_deviceId_icv_key";
CREATE UNIQUE INDEX "ZatcaInvoice_deviceId_env_icv_key" ON "ZatcaInvoice"("deviceId", "env", "icv");

ALTER TABLE "HqZatcaDoc" ADD COLUMN "env" "ZatcaEnv";
UPDATE "HqZatcaDoc" SET "env" = COALESCE((SELECT "env" FROM "HqZatcaDevice" WHERE "id" = 'hq'), 'SANDBOX'::"ZatcaEnv");
ALTER TABLE "HqZatcaDoc" ALTER COLUMN "env" SET NOT NULL;
DROP INDEX "HqZatcaDoc_icv_key";
CREATE UNIQUE INDEX "HqZatcaDoc_env_icv_key" ON "HqZatcaDoc"("env", "icv");

-- Rejected e-invoices that were corrected and sent again.
CREATE TABLE "ZatcaRejected" (
    "id" TEXT NOT NULL,
    "saleId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "env" "ZatcaEnv" NOT NULL,
    "uuid" TEXT NOT NULL,
    "icv" INTEGER NOT NULL,
    "hash" TEXT NOT NULL,
    "qr" TEXT NOT NULL,
    "xml" TEXT NOT NULL,
    "messages" JSONB,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL,
    "replacedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ZatcaRejected_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ZatcaRejected_saleId_idx" ON "ZatcaRejected"("saleId");
CREATE INDEX "ZatcaRejected_organizationId_idx" ON "ZatcaRejected"("organizationId");
ALTER TABLE "ZatcaRejected" ADD CONSTRAINT "ZatcaRejected_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "Sale"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ZatcaRejected" ENABLE ROW LEVEL SECURITY;
