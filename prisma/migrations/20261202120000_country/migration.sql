-- Each business trades in one country, which sets its VAT rates, currency and time zone.
ALTER TABLE "Organization" ADD COLUMN "country" TEXT NOT NULL DEFAULT 'GB';
