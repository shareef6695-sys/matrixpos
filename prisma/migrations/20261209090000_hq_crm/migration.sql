-- HQ CRM: follow-ups, win chance, close dates and quotes linked to their lead

-- CreateEnum
CREATE TYPE "HqFollowUpKind" AS ENUM ('CALL', 'EMAIL', 'WHATSAPP', 'MEETING', 'VISIT', 'TASK');

-- AlterTable
ALTER TABLE "HqLead" ADD COLUMN "probability" INTEGER,
ADD COLUMN "closedAt" TIMESTAMP(3);

-- Leads already won or lost count as closed on the day they were last changed
UPDATE "HqLead" SET "closedAt" = "updatedAt" WHERE "stage" IN ('WON', 'LOST');

-- AlterTable
ALTER TABLE "HqQuote" ADD COLUMN "leadId" TEXT;

-- CreateTable
CREATE TABLE "HqFollowUp" (
    "id" TEXT NOT NULL,
    "leadId" TEXT,
    "clientId" TEXT,
    "kind" "HqFollowUpKind" NOT NULL DEFAULT 'CALL',
    "subject" TEXT NOT NULL,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "assignedToId" TEXT,
    "doneAt" TIMESTAMP(3),
    "doneById" TEXT,
    "outcome" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HqFollowUp_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "HqLead_closedAt_idx" ON "HqLead"("closedAt");
CREATE INDEX "HqQuote_leadId_idx" ON "HqQuote"("leadId");
CREATE INDEX "HqFollowUp_doneAt_dueAt_idx" ON "HqFollowUp"("doneAt", "dueAt");
CREATE INDEX "HqFollowUp_assignedToId_doneAt_idx" ON "HqFollowUp"("assignedToId", "doneAt");
CREATE INDEX "HqFollowUp_leadId_idx" ON "HqFollowUp"("leadId");
CREATE INDEX "HqFollowUp_clientId_idx" ON "HqFollowUp"("clientId");

-- AddForeignKey
ALTER TABLE "HqQuote" ADD CONSTRAINT "HqQuote_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "HqLead"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "HqFollowUp" ADD CONSTRAINT "HqFollowUp_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "HqLead"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "HqFollowUp" ADD CONSTRAINT "HqFollowUp_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "HqClient"("id") ON DELETE CASCADE ON UPDATE CASCADE;
