-- AlterTable
ALTER TABLE "sellers" ALTER COLUMN "country_code" DROP DEFAULT,
ALTER COLUMN "b2b_min_order_currency_code" DROP DEFAULT,
ALTER COLUMN "default_currency_code" DROP DEFAULT;

-- CreateIndex
CREATE UNIQUE INDEX "uq_sellers_country_tax_id" ON "sellers"("country_code", "tax_id");
