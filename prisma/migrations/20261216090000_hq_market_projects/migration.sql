-- Project tracker: construction projects in the market that may need what HQ sells (like a MEED Projects list),
-- with HQ's own follow-up, a timeline (HqNote) and a link to the lead made from each one.

-- CreateEnum
CREATE TYPE "HqMarketStage" AS ENUM ('PLANNING', 'DESIGN', 'TENDER', 'AWARDED', 'CONSTRUCTION', 'COMPLETED', 'ON_HOLD');

-- CreateEnum
CREATE TYPE "HqMarketStatus" AS ENUM ('NOT_STARTED', 'RESEARCHING', 'CONTACTED', 'APPROVED', 'QUOTED', 'SUPPLYING', 'LOST', 'NOT_RELEVANT');

-- AlterTable
ALTER TABLE "HqNote" ADD COLUMN     "marketProjectId" TEXT;

-- CreateTable
CREATE TABLE "HqMarketProject" (
    "id" TEXT NOT NULL,
    "ref" TEXT,
    "name" TEXT NOT NULL,
    "city" TEXT,
    "region" TEXT,
    "sector" TEXT,
    "stage" "HqMarketStage" NOT NULL DEFAULT 'CONSTRUCTION',
    "owner" TEXT,
    "mainContractor" TEXT,
    "mepContractor" TEXT,
    "consultant" TEXT,
    "valueText" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'SAR',
    "valueMinor" BIGINT NOT NULL DEFAULT 0,
    "keyDate" TEXT,
    "scope" TEXT,
    "sourceUrl" TEXT,
    "products" TEXT[],
    "status" "HqMarketStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "assignedToId" TEXT,
    "nextAction" TEXT,
    "nextActionAt" TIMESTAMP(3),
    "leadId" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HqMarketProject_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "HqMarketProject_ref_key" ON "HqMarketProject"("ref");

-- CreateIndex
CREATE INDEX "HqMarketProject_stage_idx" ON "HqMarketProject"("stage");

-- CreateIndex
CREATE INDEX "HqMarketProject_status_idx" ON "HqMarketProject"("status");

-- CreateIndex
CREATE INDEX "HqMarketProject_leadId_idx" ON "HqMarketProject"("leadId");

-- CreateIndex
CREATE INDEX "HqNote_marketProjectId_createdAt_idx" ON "HqNote"("marketProjectId", "createdAt");

-- AddForeignKey
ALTER TABLE "HqMarketProject" ADD CONSTRAINT "HqMarketProject_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "HqLead"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HqNote" ADD CONSTRAINT "HqNote_marketProjectId_fkey" FOREIGN KEY ("marketProjectId") REFERENCES "HqMarketProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Defence in depth, as for every table (see 20261128100000_row_level_security).
ALTER TABLE "HqMarketProject" ENABLE ROW LEVEL SECURITY;
