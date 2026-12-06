-- CreateTable
CREATE TABLE "locales" (
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "locales_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "currencies" (
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "minor_unit" INTEGER NOT NULL DEFAULT 2,
    "is_base" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "currencies_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "countries" (
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "default_currency_code" TEXT NOT NULL,
    "default_locale" TEXT NOT NULL,
    "phone_code" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "countries_pkey" PRIMARY KEY ("code")
);

-- Seed baseline locales, currencies, and countries before enforcing FKs
INSERT INTO "locales" ("code", "name", "is_active") VALUES
    ('en', 'English', true),
    ('bn', 'Bengali', true)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "currencies" ("code", "name", "symbol", "minor_unit", "is_base", "is_active") VALUES
    ('BDT', 'Bangladeshi Taka', '৳', 2, true, true),
    ('USD', 'US Dollar', '$', 2, false, true)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "countries" ("code", "name", "default_currency_code", "default_locale", "phone_code", "is_active") VALUES
    ('BD', 'Bangladesh', 'BDT', 'en', '+880', true),
    ('US', 'United States', 'USD', 'en', '+1', true)
ON CONFLICT ("code") DO NOTHING;

-- AlterTable
ALTER TABLE "companies" ADD COLUMN     "country_code" TEXT NOT NULL DEFAULT 'BD',
ADD COLUMN     "default_currency_code" TEXT NOT NULL DEFAULT 'BDT',
ADD COLUMN     "default_locale" TEXT,
ADD COLUMN     "tax_exempt_reference" TEXT,
ADD COLUMN     "tax_exempt_until" DATE,
ADD COLUMN     "timezone" TEXT;

-- AlterTable
ALTER TABLE "permissions" ADD COLUMN     "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "role_permissions" ADD COLUMN     "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "seller_payout_methods" DROP COLUMN "routing_number",
ADD COLUMN     "account_currency_code" TEXT NOT NULL DEFAULT 'BDT',
ADD COLUMN     "bank_country_code" TEXT,
ADD COLUMN     "bank_name" TEXT,
ADD COLUMN     "iban" TEXT,
ADD COLUMN     "swift_bic" TEXT;

-- AlterTable: preserve existing district values by renaming to region
ALTER TABLE "sellers" RENAME COLUMN "district" TO "region";

ALTER TABLE "sellers" ADD COLUMN     "b2b_min_order_currency_code" TEXT NOT NULL DEFAULT 'BDT',
ADD COLUMN     "default_currency_code" TEXT NOT NULL DEFAULT 'BDT',
ADD COLUMN     "default_locale" TEXT,
ADD COLUMN     "timezone" TEXT,
ALTER COLUMN "b2b_min_order_value" SET DATA TYPE DECIMAL(20,4);

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "country_code" TEXT,
ADD COLUMN     "phone_country_code" TEXT,
ADD COLUMN     "timezone" TEXT;

-- Clean any stale audit_logs references before adding foreign keys
UPDATE "audit_logs" SET "seller_id" = NULL WHERE "seller_id" IS NOT NULL AND "seller_id" NOT IN (SELECT "id" FROM "sellers");
UPDATE "audit_logs" SET "company_id" = NULL WHERE "company_id" IS NOT NULL AND "company_id" NOT IN (SELECT "id" FROM "companies");

-- CreateIndex
CREATE INDEX "audit_logs_seller_id_idx" ON "audit_logs"("seller_id");

-- CreateIndex
CREATE INDEX "audit_logs_company_id_idx" ON "audit_logs"("company_id");

-- AddForeignKey
ALTER TABLE "countries" ADD CONSTRAINT "countries_default_currency_code_fkey" FOREIGN KEY ("default_currency_code") REFERENCES "currencies"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "countries" ADD CONSTRAINT "countries_default_locale_fkey" FOREIGN KEY ("default_locale") REFERENCES "locales"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_locale_fkey" FOREIGN KEY ("locale") REFERENCES "locales"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_country_code_fkey" FOREIGN KEY ("country_code") REFERENCES "countries"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_phone_country_code_fkey" FOREIGN KEY ("phone_country_code") REFERENCES "countries"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "sellers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "companies" ADD CONSTRAINT "companies_country_code_fkey" FOREIGN KEY ("country_code") REFERENCES "countries"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "companies" ADD CONSTRAINT "companies_default_currency_code_fkey" FOREIGN KEY ("default_currency_code") REFERENCES "currencies"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "companies" ADD CONSTRAINT "companies_default_locale_fkey" FOREIGN KEY ("default_locale") REFERENCES "locales"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sellers" ADD CONSTRAINT "sellers_country_code_fkey" FOREIGN KEY ("country_code") REFERENCES "countries"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sellers" ADD CONSTRAINT "sellers_default_currency_code_fkey" FOREIGN KEY ("default_currency_code") REFERENCES "currencies"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sellers" ADD CONSTRAINT "sellers_default_locale_fkey" FOREIGN KEY ("default_locale") REFERENCES "locales"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sellers" ADD CONSTRAINT "sellers_b2b_min_order_currency_code_fkey" FOREIGN KEY ("b2b_min_order_currency_code") REFERENCES "currencies"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_payout_methods" ADD CONSTRAINT "seller_payout_methods_bank_country_code_fkey" FOREIGN KEY ("bank_country_code") REFERENCES "countries"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_payout_methods" ADD CONSTRAINT "seller_payout_methods_account_currency_code_fkey" FOREIGN KEY ("account_currency_code") REFERENCES "currencies"("code") ON DELETE RESTRICT ON UPDATE CASCADE;
