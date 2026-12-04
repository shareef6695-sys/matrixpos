-- CreateEnum
CREATE TYPE "HqOrderStatus" AS ENUM ('DRAFT', 'CONFIRMED', 'PARTLY_DELIVERED', 'DELIVERED', 'CLOSED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "HqDeliveryStatus" AS ENUM ('DRAFT', 'DELIVERED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "HqReceiptKind" AS ENUM ('PURCHASE', 'OPENING');

-- CreateEnum
CREATE TYPE "HqStockMoveKind" AS ENUM ('RECEIPT', 'OPENING', 'DELIVERY', 'ADJUST', 'CANCEL');

-- CreateEnum
CREATE TYPE "HqSerialStatus" AS ENUM ('IN_STOCK', 'DELIVERED', 'WRITTEN_OFF');

-- AlterEnum
ALTER TYPE "HqQuoteStatus" ADD VALUE 'ORDERED';

-- AlterTable
ALTER TABLE "HqInvoice" ADD COLUMN     "salesOrderId" TEXT;

-- AlterTable
ALTER TABLE "HqItem" ADD COLUMN     "avgCostMinor" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "onHand" DECIMAL(12,3) NOT NULL DEFAULT 0,
ADD COLUMN     "reorderLevel" DECIMAL(12,3),
ADD COLUMN     "serialized" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "trackStock" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "HqLine" ADD COLUMN     "deliveredQty" DECIMAL(12,3) NOT NULL DEFAULT 0,
ADD COLUMN     "invoicedQty" DECIMAL(12,3) NOT NULL DEFAULT 0,
ADD COLUMN     "orderLineId" TEXT,
ADD COLUMN     "salesOrderId" TEXT;

-- CreateTable
CREATE TABLE "HqSalesOrder" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "quoteId" TEXT,
    "title" TEXT,
    "clientRef" TEXT,
    "status" "HqOrderStatus" NOT NULL DEFAULT 'DRAFT',
    "orderDate" TIMESTAMP(3) NOT NULL,
    "deliveryDate" TIMESTAMP(3),
    "deliveryAddress" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'GBP',
    "perGbp" DECIMAL(18,8) NOT NULL DEFAULT 1,
    "subtotalMinor" INTEGER NOT NULL DEFAULT 0,
    "discountMinor" INTEGER NOT NULL DEFAULT 0,
    "taxMinor" INTEGER NOT NULL DEFAULT 0,
    "totalMinor" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "terms" TEXT,
    "confirmedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HqSalesOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HqDeliveryNote" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "salesOrderId" TEXT NOT NULL,
    "status" "HqDeliveryStatus" NOT NULL DEFAULT 'DRAFT',
    "date" TIMESTAMP(3) NOT NULL,
    "deliverTo" TEXT,
    "carrier" TEXT,
    "receivedBy" TEXT,
    "notes" TEXT,
    "deliveredAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HqDeliveryNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HqDeliveryLine" (
    "id" TEXT NOT NULL,
    "deliveryId" TEXT NOT NULL,
    "orderLineId" TEXT NOT NULL,
    "itemId" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "description" TEXT NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL,
    "unitCostMinor" INTEGER NOT NULL DEFAULT 0,
    "serials" TEXT[] DEFAULT ARRAY[]::TEXT[],

    CONSTRAINT "HqDeliveryLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HqReceipt" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "kind" "HqReceiptKind" NOT NULL DEFAULT 'PURCHASE',
    "supplierId" TEXT,
    "reference" TEXT,
    "date" TIMESTAMP(3) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'GBP',
    "perGbp" DECIMAL(18,8) NOT NULL DEFAULT 1,
    "totalMinor" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "status" TEXT NOT NULL DEFAULT 'RECEIVED',
    "cancelledAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HqReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HqReceiptLine" (
    "id" TEXT NOT NULL,
    "receiptId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "quantity" DECIMAL(12,3) NOT NULL,
    "unitCostMinor" INTEGER NOT NULL,
    "serials" TEXT[] DEFAULT ARRAY[]::TEXT[],

    CONSTRAINT "HqReceiptLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HqStockMove" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "kind" "HqStockMoveKind" NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL,
    "unitCostMinor" INTEGER NOT NULL,
    "valueMinor" INTEGER NOT NULL,
    "onHandAfter" DECIMAL(12,3) NOT NULL,
    "source" TEXT,
    "sourceId" TEXT,
    "reference" TEXT,
    "reason" TEXT,
    "serials" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HqStockMove_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HqSerial" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "serial" TEXT NOT NULL,
    "status" "HqSerialStatus" NOT NULL DEFAULT 'IN_STOCK',
    "receiptId" TEXT,
    "deliveryId" TEXT,
    "clientId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HqSerial_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "HqSalesOrder_number_key" ON "HqSalesOrder"("number");

-- CreateIndex
CREATE UNIQUE INDEX "HqSalesOrder_quoteId_key" ON "HqSalesOrder"("quoteId");

-- CreateIndex
CREATE INDEX "HqSalesOrder_status_idx" ON "HqSalesOrder"("status");

-- CreateIndex
CREATE INDEX "HqSalesOrder_clientId_idx" ON "HqSalesOrder"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "HqDeliveryNote_number_key" ON "HqDeliveryNote"("number");

-- CreateIndex
CREATE INDEX "HqDeliveryNote_salesOrderId_idx" ON "HqDeliveryNote"("salesOrderId");

-- CreateIndex
CREATE INDEX "HqDeliveryNote_status_date_idx" ON "HqDeliveryNote"("status", "date");

-- CreateIndex
CREATE INDEX "HqDeliveryLine_deliveryId_idx" ON "HqDeliveryLine"("deliveryId");

-- CreateIndex
CREATE INDEX "HqDeliveryLine_orderLineId_idx" ON "HqDeliveryLine"("orderLineId");

-- CreateIndex
CREATE UNIQUE INDEX "HqReceipt_number_key" ON "HqReceipt"("number");

-- CreateIndex
CREATE INDEX "HqReceipt_date_idx" ON "HqReceipt"("date");

-- CreateIndex
CREATE INDEX "HqReceiptLine_receiptId_idx" ON "HqReceiptLine"("receiptId");

-- CreateIndex
CREATE INDEX "HqStockMove_itemId_date_idx" ON "HqStockMove"("itemId", "date");

-- CreateIndex
CREATE INDEX "HqStockMove_source_sourceId_idx" ON "HqStockMove"("source", "sourceId");

-- CreateIndex
CREATE INDEX "HqSerial_serial_idx" ON "HqSerial"("serial");

-- CreateIndex
CREATE UNIQUE INDEX "HqSerial_itemId_serial_key" ON "HqSerial"("itemId", "serial");

-- CreateIndex
CREATE INDEX "HqLine_salesOrderId_idx" ON "HqLine"("salesOrderId");

-- CreateIndex
CREATE INDEX "HqLine_orderLineId_idx" ON "HqLine"("orderLineId");

-- AddForeignKey
ALTER TABLE "HqInvoice" ADD CONSTRAINT "HqInvoice_salesOrderId_fkey" FOREIGN KEY ("salesOrderId") REFERENCES "HqSalesOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HqLine" ADD CONSTRAINT "HqLine_salesOrderId_fkey" FOREIGN KEY ("salesOrderId") REFERENCES "HqSalesOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HqSalesOrder" ADD CONSTRAINT "HqSalesOrder_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "HqClient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HqSalesOrder" ADD CONSTRAINT "HqSalesOrder_quoteId_fkey" FOREIGN KEY ("quoteId") REFERENCES "HqQuote"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HqDeliveryNote" ADD CONSTRAINT "HqDeliveryNote_salesOrderId_fkey" FOREIGN KEY ("salesOrderId") REFERENCES "HqSalesOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HqDeliveryLine" ADD CONSTRAINT "HqDeliveryLine_deliveryId_fkey" FOREIGN KEY ("deliveryId") REFERENCES "HqDeliveryNote"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HqDeliveryLine" ADD CONSTRAINT "HqDeliveryLine_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "HqItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HqReceipt" ADD CONSTRAINT "HqReceipt_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "HqSupplier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HqReceiptLine" ADD CONSTRAINT "HqReceiptLine_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "HqReceipt"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HqReceiptLine" ADD CONSTRAINT "HqReceiptLine_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "HqItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HqStockMove" ADD CONSTRAINT "HqStockMove_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "HqItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HqSerial" ADD CONSTRAINT "HqSerial_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "HqItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

