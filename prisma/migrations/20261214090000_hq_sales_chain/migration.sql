-- Sales follow the accepted quote: quote → sales order → delivery note → invoice.
ALTER TABLE "HqSettings" ADD COLUMN "salesFromQuote" BOOLEAN NOT NULL DEFAULT true;

-- Which invoice billed a delivery note.
ALTER TABLE "HqDeliveryNote" ADD COLUMN "invoiceId" TEXT;
CREATE INDEX "HqDeliveryNote_invoiceId_idx" ON "HqDeliveryNote"("invoiceId");
ALTER TABLE "HqDeliveryNote" ADD CONSTRAINT "HqDeliveryNote_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "HqInvoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Delivery notes already invoiced: link each delivered note to the one live invoice on its order, where there is exactly one.
UPDATE "HqDeliveryNote" d SET "invoiceId" = i."id"
FROM "HqInvoice" i
WHERE d."status" = 'DELIVERED' AND d."invoiceId" IS NULL AND i."salesOrderId" = d."salesOrderId" AND i."status" <> 'VOID'
  AND (SELECT COUNT(*) FROM "HqInvoice" x WHERE x."salesOrderId" = d."salesOrderId" AND x."status" <> 'VOID') = 1;
