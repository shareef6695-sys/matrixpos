-- Customer portal: one-time sign-in links and sessions for client contacts, and warranty length on items.
ALTER TABLE "HqContact" ADD COLUMN "portalEnabled" BOOLEAN NOT NULL DEFAULT true, ADD COLUMN "portalLastSeenAt" TIMESTAMP(3);
ALTER TABLE "HqItem" ADD COLUMN "warrantyMonths" INTEGER;

CREATE TABLE "HqPortalLink" (
    "id" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "sentById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "HqPortalLink_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "HqPortalLink_tokenHash_key" ON "HqPortalLink"("tokenHash");
CREATE INDEX "HqPortalLink_contactId_idx" ON "HqPortalLink"("contactId");
ALTER TABLE "HqPortalLink" ADD CONSTRAINT "HqPortalLink_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "HqContact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "HqPortalSession" (
    "id" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "HqPortalSession_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "HqPortalSession_tokenHash_key" ON "HqPortalSession"("tokenHash");
CREATE INDEX "HqPortalSession_contactId_idx" ON "HqPortalSession"("contactId");
ALTER TABLE "HqPortalSession" ADD CONSTRAINT "HqPortalSession_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "HqContact"("id") ON DELETE CASCADE ON UPDATE CASCADE;
