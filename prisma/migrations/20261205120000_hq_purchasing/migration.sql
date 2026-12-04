-- CreateEnum
CREATE TYPE "HqPurchaseStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'ORDERED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "HqPoStatus" AS ENUM ('DRAFT', 'AWAITING_APPROVAL', 'APPROVED', 'SENT', 'PARTLY_RECEIVED', 'RECEIVED', 'CLOSED', 'CANCELLED');

-- AlterTable
ALTER TABLE "HqBill" ADD COLUMN     "matchNotes" TEXT,
ADD COLUMN     "matchStatus" TEXT,
ADD COLUMN     "purchaseOrderId" TEXT,
ADD COLUMN     "releasedAt" TIMESTAMP(3),
ADD COLUMN     "releasedById" TEXT;

-- AlterTable
ALTER TABLE "HqBillLine" ADD COLUMN     "poLineId" TEXT,
ADD COLUMN     "quantity" DECIMAL(12,3),
ADD COLUMN     "unitMinor" INTEGER;

-- AlterTable
ALTER TABLE "HqReceipt" ADD COLUMN     "purchaseOrderId" TEXT;

-- AlterTable
ALTER TABLE "HqReceiptLine" ADD COLUMN     "poLineId" TEXT;

-- AlterTable
ALTER TABLE "HqSettings" ADD COLUMN     "approvalLimitMinor" INTEGER,
ADD COLUMN     "priceTolerancePct" DECIMAL(5,2);

-- CreateTable
CREATE TABLE "HqPurchaseRequest" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "reason" TEXT,
    "status" "HqPurchaseStatus" NOT NULL DEFAULT 'DRAFT',
    "supplierId" TEXT,
    "neededBy" TIMESTAMP(3),
    "currency" TEXT NOT NULL DEFAULT 'GBP',
    "perGbp" DECIMAL(18,8) NOT NULL DEFAULT 1,
    "netMinor" INTEGER NOT NULL DEFAULT 0,
    "taxMinor" INTEGER NOT NULL DEFAULT 0,
    "totalMinor" INTEGER NOT NULL DEFAULT 0,
    "baseMinor" INTEGER NOT NULL DEFAULT 0,
    "requestedById" TEXT,
    "submittedAt" TIMESTAMP(3),
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HqPurchaseRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HqPurchaseOrder" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "requestId" TEXT,
    "status" "HqPoStatus" NOT NULL DEFAULT 'DRAFT',
    "orderDate" TIMESTAMP(3) NOT NULL,
    "expectedDate" TIMESTAMP(3),
    "deliverTo" TEXT,
    "vatTreatment" TEXT NOT NULL DEFAULT 'STANDARD',
    "currency" TEXT NOT NULL DEFAULT 'GBP',
    "perGbp" DECIMAL(18,8) NOT NULL DEFAULT 1,
    "netMinor" INTEGER NOT NULL DEFAULT 0,
    "taxMinor" INTEGER NOT NULL DEFAULT 0,
    "totalMinor" INTEGER NOT NULL DEFAULT 0,
    "baseMinor" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "terms" TEXT,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HqPurchaseOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HqPurchaseLine" (
    "id" TEXT NOT NULL,
    "requestId" TEXT,
    "orderId" TEXT,
    "itemId" TEXT,
    "accountId" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "description" TEXT NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL,
    "unitMinor" INTEGER NOT NULL,
    "taxPct" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "netMinor" INTEGER NOT NULL,
    "taxMinor" INTEGER NOT NULL DEFAULT 0,
    "receivedQty" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "receivedBase" INTEGER NOT NULL DEFAULT 0,
    "billedQty" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "billedBase" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "HqPurchaseLine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "HqPurchaseRequest_number_key" ON "HqPurchaseRequest"("number");

-- CreateIndex
CREATE INDEX "HqPurchaseRequest_status_idx" ON "HqPurchaseRequest"("status");

-- CreateIndex
CREATE UNIQUE INDEX "HqPurchaseOrder_number_key" ON "HqPurchaseOrder"("number");

-- CreateIndex
CREATE UNIQUE INDEX "HqPurchaseOrder_requestId_key" ON "HqPurchaseOrder"("requestId");

-- CreateIndex
CREATE INDEX "HqPurchaseOrder_status_idx" ON "HqPurchaseOrder"("status");

-- CreateIndex
CREATE INDEX "HqPurchaseOrder_supplierId_idx" ON "HqPurchaseOrder"("supplierId");

-- CreateIndex
CREATE INDEX "HqPurchaseLine_requestId_idx" ON "HqPurchaseLine"("requestId");

-- CreateIndex
CREATE INDEX "HqPurchaseLine_orderId_idx" ON "HqPurchaseLine"("orderId");

-- AddForeignKey
ALTER TABLE "HqBill" ADD CONSTRAINT "HqBill_purchaseOrderId_fkey" FOREIGN KEY ("purchaseOrderId") REFERENCES "HqPurchaseOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HqReceipt" ADD CONSTRAINT "HqReceipt_purchaseOrderId_fkey" FOREIGN KEY ("purchaseOrderId") REFERENCES "HqPurchaseOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HqPurchaseRequest" ADD CONSTRAINT "HqPurchaseRequest_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "HqSupplier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HqPurchaseOrder" ADD CONSTRAINT "HqPurchaseOrder_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "HqSupplier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HqPurchaseOrder" ADD CONSTRAINT "HqPurchaseOrder_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "HqPurchaseRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HqPurchaseLine" ADD CONSTRAINT "HqPurchaseLine_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "HqPurchaseRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HqPurchaseLine" ADD CONSTRAINT "HqPurchaseLine_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "HqPurchaseOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- DropForeignKey
ALTER TABLE "HqReceiptLine" DROP CONSTRAINT "HqReceiptLine_itemId_fkey";

-- AlterTable
ALTER TABLE "HqReceiptLine" ADD COLUMN     "description" TEXT,
ALTER COLUMN "itemId" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "HqReceiptLine" ADD CONSTRAINT "HqReceiptLine_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "HqItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE "HqBillLine" ADD COLUMN     "grniBase" INTEGER;

