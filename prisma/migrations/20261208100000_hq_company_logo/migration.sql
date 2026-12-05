-- HQ company logo, printed on documents and shown in the HQ header
ALTER TABLE "HqSettings" ADD COLUMN "logo" BYTEA;
ALTER TABLE "HqSettings" ADD COLUMN "logoType" TEXT;
ALTER TABLE "HqSettings" ADD COLUMN "logoUpdatedAt" TIMESTAMP(3);
