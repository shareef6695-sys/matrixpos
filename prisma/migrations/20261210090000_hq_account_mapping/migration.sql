-- HQ account mapping: company defaults per automatic posting, item groups, asset classes, and the account
-- each item, client, supplier and warehouse posts to. Blank fields keep today's defaults, so nothing moves.

-- AlterTable
ALTER TABLE "HqItem" ADD COLUMN     "purchaseAccountId" TEXT,
ADD COLUMN     "stockAccountId" TEXT,
ADD COLUMN     "cogsAccountId" TEXT,
ADD COLUMN     "groupId" TEXT;

-- AlterTable
ALTER TABLE "HqClient" ADD COLUMN     "receivableAccountId" TEXT;

-- AlterTable
ALTER TABLE "HqSupplier" ADD COLUMN     "payableAccountId" TEXT,
ADD COLUMN     "expenseAccountId" TEXT;

-- AlterTable
ALTER TABLE "HqWarehouse" ADD COLUMN     "stockAccountId" TEXT;

-- AlterTable
ALTER TABLE "HqAsset" ADD COLUMN     "classId" TEXT;

-- CreateTable
CREATE TABLE "HqAccountMap" (
    "key" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HqAccountMap_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "HqItemGroup" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameAr" TEXT,
    "incomeAccountId" TEXT,
    "purchaseAccountId" TEXT,
    "stockAccountId" TEXT,
    "cogsAccountId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HqItemGroup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HqAssetClass" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "costAccountId" TEXT NOT NULL,
    "depAccountId" TEXT NOT NULL,
    "expenseAccountId" TEXT,
    "disposalAccountId" TEXT,
    "lifeMonths" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HqAssetClass_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "HqItemGroup_name_key" ON "HqItemGroup"("name");

-- CreateIndex
CREATE UNIQUE INDEX "HqAssetClass_name_key" ON "HqAssetClass"("name");

-- AddForeignKey
ALTER TABLE "HqItem" ADD CONSTRAINT "HqItem_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "HqItemGroup"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HqAsset" ADD CONSTRAINT "HqAsset_classId_fkey" FOREIGN KEY ("classId") REFERENCES "HqAssetClass"("id") ON DELETE SET NULL ON UPDATE CASCADE;
