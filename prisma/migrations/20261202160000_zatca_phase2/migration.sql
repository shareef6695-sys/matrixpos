-- ZATCA e-invoicing Phase 2: tills registered with ZATCA, and the signed invoice for each Saudi sale.
CREATE TYPE "ZatcaEnv" AS ENUM ('SANDBOX', 'SIMULATION', 'PRODUCTION');

ALTER TABLE "Store" ADD COLUMN "buildingNo" TEXT, ADD COLUMN "district" TEXT;

CREATE TABLE "ZatcaDevice" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "registerId" TEXT NOT NULL,
    "env" "ZatcaEnv" NOT NULL,
    "serial" TEXT NOT NULL,
    "privateKey" TEXT NOT NULL,
    "certificate" TEXT NOT NULL,
    "secret" TEXT NOT NULL,
    "complianceRequestId" TEXT,
    "icv" INTEGER NOT NULL DEFAULT 0,
    "lastHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "activatedAt" TIMESTAMP(3),
    CONSTRAINT "ZatcaDevice_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ZatcaDevice_registerId_key" ON "ZatcaDevice"("registerId");
ALTER TABLE "ZatcaDevice" ADD CONSTRAINT "ZatcaDevice_registerId_fkey" FOREIGN KEY ("registerId") REFERENCES "Register"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ZatcaInvoice" (
    "saleId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "profile" TEXT NOT NULL,
    "uuid" TEXT NOT NULL,
    "icv" INTEGER NOT NULL,
    "hash" TEXT NOT NULL,
    "qr" TEXT NOT NULL,
    "xml" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "messages" JSONB,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ZatcaInvoice_pkey" PRIMARY KEY ("saleId")
);
CREATE UNIQUE INDEX "ZatcaInvoice_deviceId_icv_key" ON "ZatcaInvoice"("deviceId", "icv");
CREATE INDEX "ZatcaInvoice_status_nextAttemptAt_idx" ON "ZatcaInvoice"("status", "nextAttemptAt");
CREATE INDEX "ZatcaInvoice_organizationId_status_idx" ON "ZatcaInvoice"("organizationId", "status");
ALTER TABLE "ZatcaInvoice" ADD CONSTRAINT "ZatcaInvoice_saleId_fkey" FOREIGN KEY ("saleId") REFERENCES "Sale"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ZatcaInvoice" ADD CONSTRAINT "ZatcaInvoice_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "ZatcaDevice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
