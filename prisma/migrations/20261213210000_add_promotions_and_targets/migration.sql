-- CreateTable
CREATE TABLE "promotions" (
    "id" BIGSERIAL NOT NULL,
    "seller_id" BIGINT,
    "name" TEXT NOT NULL,
    "code" TEXT,
    "type" TEXT NOT NULL,
    "value" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "channel" TEXT NOT NULL DEFAULT 'all',
    "min_order_amount" DECIMAL(20,4) NOT NULL DEFAULT 0,
    "max_discount_amount" DECIMAL(20,4),
    "usage_limit" INTEGER,
    "usage_limit_per_user" INTEGER,
    "is_stackable" BOOLEAN NOT NULL DEFAULT false,
    "starts_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ends_at" TIMESTAMPTZ(6),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by_user_id" BIGINT NOT NULL,
    "currency_code" TEXT,
    "country_code" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "promotions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_promotion_type" CHECK ("type" IN ('percent', 'fixed', 'free_shipping')),
    CONSTRAINT "chk_promotion_channel" CHECK ("channel" IN ('all', 'b2c', 'b2b')),
    CONSTRAINT "chk_promotion_values" CHECK ("value" >= 0 AND "min_order_amount" >= 0),
    CONSTRAINT "chk_promotions_percent_max" CHECK ("type" <> 'percent' OR "value" <= 100),
    CONSTRAINT "chk_promotions_currency" CHECK ("currency_code" IS NOT NULL OR ("type" = 'percent' AND "min_order_amount" = 0 AND "max_discount_amount" IS NULL)),
    CONSTRAINT "chk_promotions_window" CHECK ("ends_at" IS NULL OR "ends_at" > "starts_at"),
    CONSTRAINT "chk_promotions_limits" CHECK (("usage_limit" IS NULL OR "usage_limit" > 0) AND ("usage_limit_per_user" IS NULL OR "usage_limit_per_user" > 0))
);

-- CreateTable
CREATE TABLE "promotion_targets" (
    "id" BIGSERIAL NOT NULL,
    "promotion_id" BIGINT NOT NULL,
    "category_id" BIGINT,
    "product_id" BIGINT,
    "listing_id" BIGINT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "promotion_targets_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_promotion_target_exactly_one" CHECK (
        (("category_id" IS NOT NULL)::int + ("product_id" IS NOT NULL)::int + ("listing_id" IS NOT NULL)::int) = 1
    )
);

-- CreateIndex
CREATE UNIQUE INDEX "uq_promotions_code" ON "promotions"("code");
CREATE INDEX "promotions_seller_id_idx" ON "promotions"("seller_id");
CREATE INDEX "promotions_created_by_user_id_idx" ON "promotions"("created_by_user_id");
CREATE INDEX "promotions_currency_code_idx" ON "promotions"("currency_code");
CREATE INDEX "promotions_country_code_idx" ON "promotions"("country_code");
CREATE INDEX "promotions_is_active_idx" ON "promotions"("is_active");

CREATE INDEX "promotion_targets_promotion_id_idx" ON "promotion_targets"("promotion_id");
CREATE INDEX "promotion_targets_category_id_idx" ON "promotion_targets"("category_id");
CREATE INDEX "promotion_targets_product_id_idx" ON "promotion_targets"("product_id");
CREATE INDEX "promotion_targets_listing_id_idx" ON "promotion_targets"("listing_id");

CREATE UNIQUE INDEX "uq_partial_promotion_targets_promotion_id_category_id"
    ON "promotion_targets"("promotion_id", "category_id") WHERE "category_id" IS NOT NULL;
CREATE UNIQUE INDEX "uq_partial_promotion_targets_promotion_id_product_id"
    ON "promotion_targets"("promotion_id", "product_id") WHERE "product_id" IS NOT NULL;
CREATE UNIQUE INDEX "uq_partial_promotion_targets_promotion_id_listing_id"
    ON "promotion_targets"("promotion_id", "listing_id") WHERE "listing_id" IS NOT NULL;

-- AddForeignKey
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_seller_id_fkey"
    FOREIGN KEY ("seller_id") REFERENCES "sellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_created_by_user_id_fkey"
    FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_currency_code_fkey"
    FOREIGN KEY ("currency_code") REFERENCES "currencies"("code") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_country_code_fkey"
    FOREIGN KEY ("country_code") REFERENCES "countries"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "promotion_targets" ADD CONSTRAINT "promotion_targets_promotion_id_fkey"
    FOREIGN KEY ("promotion_id") REFERENCES "promotions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "promotion_targets" ADD CONSTRAINT "promotion_targets_category_id_fkey"
    FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "promotion_targets" ADD CONSTRAINT "promotion_targets_product_id_fkey"
    FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "promotion_targets" ADD CONSTRAINT "promotion_targets_listing_id_fkey"
    FOREIGN KEY ("listing_id") REFERENCES "listings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
