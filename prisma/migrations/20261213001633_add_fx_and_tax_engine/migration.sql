-- CreateTable
CREATE TABLE "exchange_rates" (
    "id" BIGSERIAL NOT NULL,
    "base_currency_code" TEXT NOT NULL,
    "quote_currency_code" TEXT NOT NULL,
    "rate" DECIMAL(20,10) NOT NULL,
    "effective_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "source" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "exchange_rates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tax_categories" (
    "id" BIGSERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tax_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tax_jurisdictions" (
    "id" BIGSERIAL NOT NULL,
    "country_code" TEXT NOT NULL,
    "region_id" BIGINT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tax_jurisdictions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tax_rates" (
    "id" BIGSERIAL NOT NULL,
    "tax_category_id" BIGINT NOT NULL,
    "country_code" TEXT NOT NULL,
    "jurisdiction_id" BIGINT NOT NULL,
    "tax_type" TEXT NOT NULL DEFAULT 'VAT',
    "rate" DECIMAL(7,6) NOT NULL,
    "is_inclusive" BOOLEAN NOT NULL DEFAULT false,
    "reverse_charge" BOOLEAN NOT NULL DEFAULT false,
    "valid_from" DATE NOT NULL,
    "valid_to" DATE,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tax_rates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "exchange_rates_base_currency_code_quote_currency_code_effec_idx" ON "exchange_rates"("base_currency_code", "quote_currency_code", "effective_at");

-- CreateIndex
CREATE UNIQUE INDEX "exchange_rates_base_currency_code_quote_currency_code_effec_key" ON "exchange_rates"("base_currency_code", "quote_currency_code", "effective_at");

-- CreateIndex
CREATE UNIQUE INDEX "tax_categories_code_key" ON "tax_categories"("code");

-- CreateIndex
CREATE INDEX "tax_jurisdictions_country_code_idx" ON "tax_jurisdictions"("country_code");

-- CreateIndex
CREATE UNIQUE INDEX "tax_jurisdictions_country_code_code_key" ON "tax_jurisdictions"("country_code", "code");

-- CreateIndex
CREATE UNIQUE INDEX "tax_jurisdictions_id_country_code_key" ON "tax_jurisdictions"("id", "country_code");

-- CreateIndex
CREATE INDEX "tax_rates_tax_category_id_idx" ON "tax_rates"("tax_category_id");

-- CreateIndex
CREATE INDEX "tax_rates_jurisdiction_id_country_code_idx" ON "tax_rates"("jurisdiction_id", "country_code");

-- AddForeignKey
ALTER TABLE "exchange_rates" ADD CONSTRAINT "exchange_rates_base_currency_code_fkey" FOREIGN KEY ("base_currency_code") REFERENCES "currencies"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exchange_rates" ADD CONSTRAINT "exchange_rates_quote_currency_code_fkey" FOREIGN KEY ("quote_currency_code") REFERENCES "currencies"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tax_jurisdictions" ADD CONSTRAINT "tax_jurisdictions_country_code_fkey" FOREIGN KEY ("country_code") REFERENCES "countries"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tax_jurisdictions" ADD CONSTRAINT "tax_jurisdictions_region_id_country_code_fkey" FOREIGN KEY ("region_id", "country_code") REFERENCES "country_regions"("id", "country_code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tax_rates" ADD CONSTRAINT "tax_rates_tax_category_id_fkey" FOREIGN KEY ("tax_category_id") REFERENCES "tax_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tax_rates" ADD CONSTRAINT "tax_rates_country_code_fkey" FOREIGN KEY ("country_code") REFERENCES "countries"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tax_rates" ADD CONSTRAINT "tax_rates_jurisdiction_id_country_code_fkey" FOREIGN KEY ("jurisdiction_id", "country_code") REFERENCES "tax_jurisdictions"("id", "country_code") ON DELETE RESTRICT ON UPDATE CASCADE;
