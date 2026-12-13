-- CreateTable
CREATE TABLE "price_tiers" (
    "id" BIGSERIAL NOT NULL,
    "listing_variant_id" BIGINT NOT NULL,
    "currency_code" TEXT NOT NULL,
    "min_qty" DECIMAL(14,3) NOT NULL,
    "unit_price" DECIMAL(20,4) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "price_tiers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "price_lists" (
    "id" BIGSERIAL NOT NULL,
    "seller_id" BIGINT NOT NULL,
    "name" TEXT NOT NULL,
    "currency_code" TEXT NOT NULL,
    "country_code" TEXT,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "starts_at" TIMESTAMPTZ(6),
    "ends_at" TIMESTAMPTZ(6),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "price_lists_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "price_list_companies" (
    "price_list_id" BIGINT NOT NULL,
    "company_id" BIGINT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "price_list_companies_pkey" PRIMARY KEY ("price_list_id","company_id")
);

-- CreateTable
CREATE TABLE "price_list_items" (
    "id" BIGSERIAL NOT NULL,
    "price_list_id" BIGINT NOT NULL,
    "seller_id" BIGINT NOT NULL,
    "listing_variant_id" BIGINT NOT NULL,
    "currency_code" TEXT NOT NULL,
    "min_qty" DECIMAL(14,3) NOT NULL DEFAULT 1,
    "unit_price" DECIMAL(20,4) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "price_list_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "price_tiers_listing_variant_id_idx" ON "price_tiers"("listing_variant_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_price_tiers_listing_variant_id_min_qty" ON "price_tiers"("listing_variant_id", "min_qty");

-- CreateIndex
CREATE INDEX "price_lists_seller_id_idx" ON "price_lists"("seller_id");

-- CreateIndex
CREATE INDEX "price_lists_currency_code_idx" ON "price_lists"("currency_code");

-- CreateIndex
CREATE INDEX "price_lists_country_code_idx" ON "price_lists"("country_code");

-- CreateIndex
CREATE UNIQUE INDEX "uq_price_lists_id_currency" ON "price_lists"("id", "currency_code");

-- CreateIndex
CREATE UNIQUE INDEX "uq_price_lists_id_seller_id" ON "price_lists"("id", "seller_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_price_lists_seller_id_name" ON "price_lists"("seller_id", "name");

-- CreateIndex
CREATE INDEX "price_list_companies_company_id_idx" ON "price_list_companies"("company_id");

-- CreateIndex
CREATE INDEX "price_list_items_price_list_id_idx" ON "price_list_items"("price_list_id");

-- CreateIndex
CREATE INDEX "price_list_items_seller_id_idx" ON "price_list_items"("seller_id");

-- CreateIndex
CREATE INDEX "price_list_items_listing_variant_id_idx" ON "price_list_items"("listing_variant_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_price_list_items_price_list_id_listing_variant_id_min_qty" ON "price_list_items"("price_list_id", "listing_variant_id", "min_qty");

-- AddForeignKey
ALTER TABLE "price_tiers" ADD CONSTRAINT "price_tiers_listing_variant_id_currency_code_fkey" FOREIGN KEY ("listing_variant_id", "currency_code") REFERENCES "listing_variants"("id", "currency_code") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "price_tiers" ADD CONSTRAINT "price_tiers_currency_code_fkey" FOREIGN KEY ("currency_code") REFERENCES "currencies"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "price_lists" ADD CONSTRAINT "price_lists_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "sellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "price_lists" ADD CONSTRAINT "price_lists_currency_code_fkey" FOREIGN KEY ("currency_code") REFERENCES "currencies"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "price_lists" ADD CONSTRAINT "price_lists_country_code_fkey" FOREIGN KEY ("country_code") REFERENCES "countries"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "price_list_companies" ADD CONSTRAINT "price_list_companies_price_list_id_fkey" FOREIGN KEY ("price_list_id") REFERENCES "price_lists"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "price_list_companies" ADD CONSTRAINT "price_list_companies_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "price_list_items" ADD CONSTRAINT "price_list_items_price_list_id_currency_code_fkey" FOREIGN KEY ("price_list_id", "currency_code") REFERENCES "price_lists"("id", "currency_code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "price_list_items" ADD CONSTRAINT "price_list_items_price_list_id_seller_id_fkey" FOREIGN KEY ("price_list_id", "seller_id") REFERENCES "price_lists"("id", "seller_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "price_list_items" ADD CONSTRAINT "price_list_items_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "sellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "price_list_items" ADD CONSTRAINT "price_list_items_listing_variant_id_seller_id_fkey" FOREIGN KEY ("listing_variant_id", "seller_id") REFERENCES "listing_variants"("id", "seller_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "price_list_items" ADD CONSTRAINT "price_list_items_currency_code_fkey" FOREIGN KEY ("currency_code") REFERENCES "currencies"("code") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Check constraints matching SQL reference
ALTER TABLE "price_tiers" ADD CONSTRAINT "chk_price_tier" CHECK ("min_qty" > 0 AND "unit_price" >= 0);
ALTER TABLE "price_list_items" ADD CONSTRAINT "chk_price_list_item" CHECK ("min_qty" > 0 AND "unit_price" >= 0);