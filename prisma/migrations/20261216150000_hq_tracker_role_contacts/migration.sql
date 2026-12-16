-- A staff role that opens only the project tracker, and public company contacts on tracked projects.

-- AlterEnum
ALTER TYPE "HqRole" ADD VALUE 'TRACKER';

-- CreateTable
CREATE TABLE "HqMarketContact" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "company" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'OTHER',
    "phone" TEXT,
    "email" TEXT,
    "website" TEXT,
    "vendorUrl" TEXT,
    "sourceUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HqMarketContact_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "HqMarketContact_projectId_idx" ON "HqMarketContact"("projectId");

-- AddForeignKey
ALTER TABLE "HqMarketContact" ADD CONSTRAINT "HqMarketContact_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "HqMarketProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Defence in depth, as for every table (see 20261128100000_row_level_security).
ALTER TABLE "HqMarketContact" ENABLE ROW LEVEL SECURITY;
