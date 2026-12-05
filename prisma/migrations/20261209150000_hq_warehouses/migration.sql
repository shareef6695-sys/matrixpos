-- HQ multi-location stock: warehouses, branches and vans, stock per place, and transfers between them

-- CreateEnum
CREATE TYPE "HqWarehouseKind" AS ENUM ('WAREHOUSE', 'BRANCH', 'VAN', 'TRANSIT');

-- AlterEnum
ALTER TYPE "HqStockMoveKind" ADD VALUE 'TRANSFER';

-- AlterTable
ALTER TABLE "HqDeliveryNote" ADD COLUMN     "warehouseId" TEXT;

-- AlterTable
ALTER TABLE "HqReceipt" ADD COLUMN     "warehouseId" TEXT;

-- AlterTable
ALTER TABLE "HqSerial" ADD COLUMN     "warehouseId" TEXT;

-- AlterTable
ALTER TABLE "HqStockMove" ADD COLUMN     "warehouseId" TEXT;

-- CreateTable
CREATE TABLE "HqWarehouse" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "HqWarehouseKind" NOT NULL DEFAULT 'WAREHOUSE',
    "address" TEXT,
    "keeperId" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HqWarehouse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HqItemStock" (
    "itemId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "onHand" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "reorderLevel" DECIMAL(12,3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HqItemStock_pkey" PRIMARY KEY ("itemId","warehouseId")
);

-- CreateTable
CREATE TABLE "HqTransfer" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "fromId" TEXT NOT NULL,
    "toId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "date" TIMESTAMP(3) NOT NULL,
    "notes" TEXT,
    "sentAt" TIMESTAMP(3),
    "sentById" TEXT,
    "receivedAt" TIMESTAMP(3),
    "receivedById" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HqTransfer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HqTransferLine" (
    "id" TEXT NOT NULL,
    "transferId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "quantity" DECIMAL(12,3) NOT NULL,
    "serials" TEXT[] DEFAULT ARRAY[]::TEXT[],

    CONSTRAINT "HqTransferLine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "HqWarehouse_code_key" ON "HqWarehouse"("code");

-- CreateIndex
CREATE INDEX "HqItemStock_warehouseId_idx" ON "HqItemStock"("warehouseId");

-- CreateIndex
CREATE UNIQUE INDEX "HqTransfer_number_key" ON "HqTransfer"("number");

-- CreateIndex
CREATE INDEX "HqTransfer_status_date_idx" ON "HqTransfer"("status", "date");

-- CreateIndex
CREATE INDEX "HqTransferLine_transferId_idx" ON "HqTransferLine"("transferId");

-- CreateIndex
CREATE INDEX "HqStockMove_warehouseId_date_idx" ON "HqStockMove"("warehouseId", "date");

-- AddForeignKey
ALTER TABLE "HqDeliveryNote" ADD CONSTRAINT "HqDeliveryNote_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "HqWarehouse"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HqReceipt" ADD CONSTRAINT "HqReceipt_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "HqWarehouse"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HqStockMove" ADD CONSTRAINT "HqStockMove_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "HqWarehouse"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HqSerial" ADD CONSTRAINT "HqSerial_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "HqWarehouse"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HqItemStock" ADD CONSTRAINT "HqItemStock_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "HqItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HqItemStock" ADD CONSTRAINT "HqItemStock_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "HqWarehouse"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HqTransfer" ADD CONSTRAINT "HqTransfer_fromId_fkey" FOREIGN KEY ("fromId") REFERENCES "HqWarehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HqTransfer" ADD CONSTRAINT "HqTransfer_toId_fkey" FOREIGN KEY ("toId") REFERENCES "HqWarehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HqTransferLine" ADD CONSTRAINT "HqTransferLine_transferId_fkey" FOREIGN KEY ("transferId") REFERENCES "HqTransfer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HqTransferLine" ADD CONSTRAINT "HqTransferLine_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "HqItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Every HQ starts with its main warehouse (where all stock so far is) and the in-transit place used by transfers.
INSERT INTO "HqWarehouse" ("id", "code", "name", "kind", "isDefault") VALUES
  ('wh_main', 'MAIN', 'Main warehouse', 'WAREHOUSE', true),
  ('wh_transit', 'TRANSIT', 'In transit', 'TRANSIT', false);

INSERT INTO "HqItemStock" ("itemId", "warehouseId", "onHand", "reorderLevel", "updatedAt")
  SELECT "id", 'wh_main', "onHand", NULL, CURRENT_TIMESTAMP FROM "HqItem" WHERE "trackStock" = true AND "onHand" <> 0;

UPDATE "HqStockMove" SET "warehouseId" = 'wh_main';
UPDATE "HqSerial" SET "warehouseId" = 'wh_main' WHERE "status" = 'IN_STOCK';
UPDATE "HqReceipt" SET "warehouseId" = 'wh_main';
UPDATE "HqDeliveryNote" SET "warehouseId" = 'wh_main';
