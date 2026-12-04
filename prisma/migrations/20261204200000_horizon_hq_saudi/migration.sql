-- Horizon HQ: Saudi VAT return, Zakat and ZATCA e-invoicing for HQ documents; Saudi national address on clients.
-- AlterTable
ALTER TABLE "HqBill" ADD COLUMN     "vatTreatment" TEXT NOT NULL DEFAULT 'STANDARD';

-- AlterTable
ALTER TABLE "HqClient" ADD COLUMN     "buildingNo" TEXT,
ADD COLUMN     "district" TEXT,
ADD COLUMN     "nameAr" TEXT;

-- AlterTable
ALTER TABLE "HqSettings" ADD COLUMN     "vatPeriodMonths" INTEGER,
ADD COLUMN     "zatcaBuilding" TEXT,
ADD COLUMN     "zatcaCity" TEXT,
ADD COLUMN     "zatcaDistrict" TEXT,
ADD COLUMN     "zatcaEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "zatcaPostcode" TEXT,
ADD COLUMN     "zatcaStreet" TEXT;

-- AlterTable
ALTER TABLE "HqVatReturn" ADD COLUMN     "boxes" JSONB,
ADD COLUMN     "reference" TEXT;

-- CreateTable
CREATE TABLE "HqZatcaDevice" (
    "id" TEXT NOT NULL DEFAULT 'hq',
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

    CONSTRAINT "HqZatcaDevice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HqZatcaDoc" (
    "id" TEXT NOT NULL,
    "docKind" TEXT NOT NULL,
    "docId" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "profile" TEXT NOT NULL,
    "uuid" TEXT NOT NULL,
    "icv" INTEGER NOT NULL,
    "hash" TEXT NOT NULL,
    "qr" TEXT NOT NULL,
    "xml" TEXT NOT NULL,
    "clearedXml" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "messages" JSONB,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HqZatcaDoc_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "HqZatcaDoc_uuid_key" ON "HqZatcaDoc"("uuid");

-- CreateIndex
CREATE UNIQUE INDEX "HqZatcaDoc_icv_key" ON "HqZatcaDoc"("icv");

-- CreateIndex
CREATE INDEX "HqZatcaDoc_docKind_docId_idx" ON "HqZatcaDoc"("docKind", "docId");

-- CreateIndex
CREATE INDEX "HqZatcaDoc_status_nextAttemptAt_idx" ON "HqZatcaDoc"("status", "nextAttemptAt");

