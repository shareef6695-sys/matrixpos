-- Credit limits: a client's limit and "on stop", and a manager's approval to go over it on an order or invoice.
ALTER TABLE "HqClient" ADD COLUMN "creditLimitMinor" INTEGER, ADD COLUMN "onStop" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "HqInvoice" ADD COLUMN "creditOkById" TEXT, ADD COLUMN "creditOkAt" TIMESTAMP(3), ADD COLUMN "creditOkNote" TEXT;
ALTER TABLE "HqSalesOrder" ADD COLUMN "creditOkById" TEXT, ADD COLUMN "creditOkAt" TIMESTAMP(3), ADD COLUMN "creditOkNote" TEXT;
