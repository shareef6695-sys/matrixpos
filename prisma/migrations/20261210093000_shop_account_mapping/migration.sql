-- Shop account mapping: sales and cost of sales accounts per product and category, and each supplier's usual bill
-- account. Blank keeps today's defaults (Shop sales, Cost of goods sold), so nothing already posted moves.

-- AlterTable
ALTER TABLE "Category" ADD COLUMN     "salesAccountId" TEXT,
ADD COLUMN     "costAccountId" TEXT;

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "salesAccountId" TEXT,
ADD COLUMN     "costAccountId" TEXT;

-- AlterTable
ALTER TABLE "Supplier" ADD COLUMN     "billAccountId" TEXT;
