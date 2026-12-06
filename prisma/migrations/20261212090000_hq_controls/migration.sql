-- Phase 1 controls: two people for bills, two-step sign-in for finance roles.
ALTER TABLE "HqSettings" ADD COLUMN "billTwoPeople" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "HqSettings" ADD COLUMN "require2fa" BOOLEAN NOT NULL DEFAULT true;
