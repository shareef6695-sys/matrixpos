-- Horizon HQ: why an item carries no VAT, as a ZATCA VATEX code (zero-rated, exempt, out of scope). Blank = as before.
ALTER TABLE "HqItem" ADD COLUMN "vatCode" TEXT;
