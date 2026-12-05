-- HQ bank reconciliation: statements with closing balances, bank rules, and more about each statement line

-- AlterTable
ALTER TABLE "HqBankTxn" ADD COLUMN "reference" TEXT,
ADD COLUMN "balanceMinor" INTEGER,
ADD COLUMN "statementId" TEXT,
ADD COLUMN "matchedBy" TEXT;

-- Lines matched before this were matched by a person
UPDATE "HqBankTxn" SET "matchedBy" = 'USER' WHERE "status" = 'MATCHED';

-- CreateTable
CREATE TABLE "HqBankStatement" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "fileName" TEXT,
    "format" TEXT NOT NULL,
    "fromDate" TIMESTAMP(3),
    "toDate" TIMESTAMP(3),
    "closingDate" TIMESTAMP(3),
    "closingMinor" INTEGER,
    "lineCount" INTEGER NOT NULL DEFAULT 0,
    "added" INTEGER NOT NULL DEFAULT 0,
    "autoMatched" INTEGER NOT NULL DEFAULT 0,
    "userId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HqBankStatement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HqBankRule" (
    "id" TEXT NOT NULL,
    "contains" TEXT NOT NULL,
    "direction" TEXT NOT NULL DEFAULT 'ANY',
    "bankAccountId" TEXT,
    "targetAccountId" TEXT NOT NULL,
    "description" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "timesUsed" INTEGER NOT NULL DEFAULT 0,
    "lastUsedAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HqBankRule_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "HqBankStatement_accountId_closingDate_idx" ON "HqBankStatement"("accountId", "closingDate");

-- AddForeignKey
ALTER TABLE "HqBankTxn" ADD CONSTRAINT "HqBankTxn_statementId_fkey" FOREIGN KEY ("statementId") REFERENCES "HqBankStatement"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "HqBankStatement" ADD CONSTRAINT "HqBankStatement_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "HqAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HqBankRule" ADD CONSTRAINT "HqBankRule_targetAccountId_fkey" FOREIGN KEY ("targetAccountId") REFERENCES "HqAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;
