-- Arabic names for bilingual receipts and invoices in the GCC.
ALTER TABLE "Organization" ADD COLUMN "nameAr" TEXT;
ALTER TABLE "Product" ADD COLUMN "nameAr" TEXT;
ALTER TABLE "SaleLine" ADD COLUMN "nameAr" TEXT;
