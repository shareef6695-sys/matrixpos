-- CreateEnum
CREATE TYPE "HqAssetStatus" AS ENUM ('ACTIVE', 'DISPOSED');

-- CreateTable
CREATE TABLE "HqAsset" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "costAccountId" TEXT NOT NULL,
    "depAccountId" TEXT NOT NULL,
    "purchaseDate" TIMESTAMP(3) NOT NULL,
    "inServiceDate" TIMESTAMP(3) NOT NULL,
    "costMinor" INTEGER NOT NULL,
    "residualMinor" INTEGER NOT NULL DEFAULT 0,
    "lifeMonths" INTEGER NOT NULL,
    "openingDepMinor" INTEGER NOT NULL DEFAULT 0,
    "serialNo" TEXT,
    "location" TEXT,
    "supplierName" TEXT,
    "billId" TEXT,
    "status" "HqAssetStatus" NOT NULL DEFAULT 'ACTIVE',
    "disposedOn" TIMESTAMP(3),
    "proceedsMinor" INTEGER,
    "disposalBankId" TEXT,
    "disposalNote" TEXT,
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HqAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HqDepreciationRun" (
    "id" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "totalMinor" INTEGER NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HqDepreciationRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HqDepreciationLine" (
    "id" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "amountMinor" INTEGER NOT NULL,

    CONSTRAINT "HqDepreciationLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HqBudget" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "startPeriod" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HqBudget_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HqBudgetLine" (
    "id" TEXT NOT NULL,
    "budgetId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "amountMinor" INTEGER NOT NULL,

    CONSTRAINT "HqBudgetLine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "HqAsset_number_key" ON "HqAsset"("number");

-- CreateIndex
CREATE INDEX "HqAsset_status_idx" ON "HqAsset"("status");

-- CreateIndex
CREATE UNIQUE INDEX "HqDepreciationRun_period_key" ON "HqDepreciationRun"("period");

-- CreateIndex
CREATE INDEX "HqDepreciationLine_assetId_idx" ON "HqDepreciationLine"("assetId");

-- CreateIndex
CREATE UNIQUE INDEX "HqDepreciationLine_runId_assetId_key" ON "HqDepreciationLine"("runId", "assetId");

-- CreateIndex
CREATE UNIQUE INDEX "HqBudget_name_startPeriod_key" ON "HqBudget"("name", "startPeriod");

-- CreateIndex
CREATE UNIQUE INDEX "HqBudgetLine_budgetId_accountId_period_key" ON "HqBudgetLine"("budgetId", "accountId", "period");

-- AddForeignKey
ALTER TABLE "HqDepreciationLine" ADD CONSTRAINT "HqDepreciationLine_runId_fkey" FOREIGN KEY ("runId") REFERENCES "HqDepreciationRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HqDepreciationLine" ADD CONSTRAINT "HqDepreciationLine_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "HqAsset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HqBudgetLine" ADD CONSTRAINT "HqBudgetLine_budgetId_fkey" FOREIGN KEY ("budgetId") REFERENCES "HqBudget"("id") ON DELETE CASCADE ON UPDATE CASCADE;

