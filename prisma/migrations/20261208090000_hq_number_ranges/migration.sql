-- Document number ranges (Setup → Number ranges)
CREATE TABLE "HqNumberSeries" (
    "kind" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "separator" TEXT NOT NULL DEFAULT '-',
    "yearFormat" TEXT NOT NULL DEFAULT 'YYYY',
    "withMonth" BOOLEAN NOT NULL DEFAULT false,
    "digits" INTEGER NOT NULL DEFAULT 5,
    "reset" TEXT NOT NULL DEFAULT 'YEARLY',
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "HqNumberSeries_pkey" PRIMARY KEY ("kind")
);

CREATE TABLE "HqNumberCounter" (
    "kind" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "next" INTEGER NOT NULL DEFAULT 1,
    "issued" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "HqNumberCounter_pkey" PRIMARY KEY ("kind","period")
);

-- Invoices: when the number was issued. Invoices already sent count as issued, so they still can't be deleted.
ALTER TABLE "HqInvoice" ADD COLUMN "numberIssuedAt" TIMESTAMP(3);
UPDATE "HqInvoice" SET "numberIssuedAt" = COALESCE("sentAt", "createdAt") WHERE "status" <> 'DRAFT';

-- Our own numbers for bills and payslips
ALTER TABLE "HqBill" ADD COLUMN "number" TEXT;
CREATE UNIQUE INDEX "HqBill_number_key" ON "HqBill"("number");
ALTER TABLE "HqPayslip" ADD COLUMN "number" TEXT;
CREATE UNIQUE INDEX "HqPayslip_number_key" ON "HqPayslip"("number");
