-- CreateTable
CREATE TABLE "listing_variants" (
    "id" BIGSERIAL NOT NULL,
    "listing_id" BIGINT NOT NULL,
    "seller_id" BIGINT NOT NULL,
    "product_id" BIGINT NOT NULL,
    "product_variant_id" BIGINT NOT NULL,
    "sku" TEXT NOT NULL,
    "unit_code" TEXT NOT NULL DEFAULT 'pcs',
    "currency_code" TEXT NOT NULL,
    "retail_price" DECIMAL(20,4),
    "wholesale_price" DECIMAL(20,4),
    "compare_at_price" DECIMAL(20,4),
    "min_order_qty" DECIMAL(14,3) NOT NULL DEFAULT 1,
    "max_order_qty" DECIMAL(14,3),
    "order_increment" DECIMAL(14,3) NOT NULL DEFAULT 1,
    "tax_inclusive" BOOLEAN NOT NULL DEFAULT false,
    "track_inventory" BOOLEAN NOT NULL DEFAULT true,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "listing_variants_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_listing_variant_prices" CHECK (
        ("retail_price" IS NULL OR "retail_price" >= 0)
        AND ("wholesale_price" IS NULL OR "wholesale_price" >= 0)
        AND ("compare_at_price" IS NULL OR "compare_at_price" >= 0)
    ),
    CONSTRAINT "chk_listing_variant_qty" CHECK (
        "min_order_qty" > 0
        AND "order_increment" > 0
        AND ("max_order_qty" IS NULL OR "max_order_qty" >= "min_order_qty")
    )
);

-- CreateIndex
CREATE INDEX "listing_variants_listing_id_idx" ON "listing_variants"("listing_id");

-- CreateIndex
CREATE INDEX "listing_variants_seller_id_idx" ON "listing_variants"("seller_id");

-- CreateIndex
CREATE INDEX "listing_variants_product_id_idx" ON "listing_variants"("product_id");

-- CreateIndex
CREATE INDEX "listing_variants_product_variant_id_idx" ON "listing_variants"("product_variant_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_listing_variants_id_currency" ON "listing_variants"("id", "currency_code");

-- CreateIndex
CREATE UNIQUE INDEX "uq_listing_variants_id_seller_id" ON "listing_variants"("id", "seller_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_listing_variants_listing_id_product_variant_id" ON "listing_variants"("listing_id", "product_variant_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_listing_variants_seller_id_sku" ON "listing_variants"("seller_id", "sku");

-- CreateIndex
CREATE UNIQUE INDEX "uq_listings_id_seller_id" ON "listings"("id", "seller_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_product_variants_id_product_id" ON "product_variants"("id", "product_id");

-- AddForeignKey
ALTER TABLE "listing_variants" ADD CONSTRAINT "listing_variants_listing_id_seller_id_fkey" FOREIGN KEY ("listing_id", "seller_id") REFERENCES "listings"("id", "seller_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "listing_variants" ADD CONSTRAINT "listing_variants_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "sellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "listing_variants" ADD CONSTRAINT "listing_variants_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "listing_variants" ADD CONSTRAINT "listing_variants_product_variant_id_product_id_fkey" FOREIGN KEY ("product_variant_id", "product_id") REFERENCES "product_variants"("id", "product_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "listing_variants" ADD CONSTRAINT "listing_variants_unit_code_fkey" FOREIGN KEY ("unit_code") REFERENCES "units"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "listing_variants" ADD CONSTRAINT "listing_variants_currency_code_fkey" FOREIGN KEY ("currency_code") REFERENCES "currencies"("code") ON DELETE RESTRICT ON UPDATE CASCADE;
