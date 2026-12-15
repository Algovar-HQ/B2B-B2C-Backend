-- CreateTable
CREATE TABLE "inventory_levels" (
    "id" BIGSERIAL NOT NULL,
    "seller_id" BIGINT NOT NULL,
    "warehouse_id" BIGINT NOT NULL,
    "listing_variant_id" BIGINT NOT NULL,
    "on_hand" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "reserved" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "available" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "reorder_point" DECIMAL(14,3),
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "inventory_levels_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_purchase_orders" (
    "id" BIGSERIAL NOT NULL,
    "seller_id" BIGINT NOT NULL,
    "supplier_id" BIGINT NOT NULL,
    "warehouse_id" BIGINT NOT NULL,
    "po_number" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "currency_code" TEXT NOT NULL,
    "total" DECIMAL(20,4) NOT NULL DEFAULT 0,
    "base_currency_code" TEXT NOT NULL,
    "exchange_rate" DECIMAL(20,10) NOT NULL,
    "base_total" DECIMAL(20,4) NOT NULL,
    "expected_on" DATE,
    "supplier_invoice_number" TEXT,
    "notes" TEXT,
    "created_by_user_id" BIGINT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "supplier_purchase_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_purchase_order_items" (
    "id" BIGSERIAL NOT NULL,
    "supplier_purchase_order_id" BIGINT NOT NULL,
    "seller_id" BIGINT NOT NULL,
    "listing_variant_id" BIGINT NOT NULL,
    "currency_code" TEXT NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL,
    "unit_cost" DECIMAL(20,4) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplier_purchase_order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "goods_receipts" (
    "id" BIGSERIAL NOT NULL,
    "seller_id" BIGINT NOT NULL,
    "supplier_purchase_order_id" BIGINT NOT NULL,
    "grn_number" TEXT NOT NULL,
    "received_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "received_by_user_id" BIGINT NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "goods_receipts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "goods_receipt_items" (
    "id" BIGSERIAL NOT NULL,
    "goods_receipt_id" BIGINT NOT NULL,
    "supplier_purchase_order_id" BIGINT NOT NULL,
    "supplier_purchase_order_item_id" BIGINT NOT NULL,
    "received_qty" DECIMAL(14,3) NOT NULL,
    "accepted_qty" DECIMAL(14,3) NOT NULL,
    "rejected_qty" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "goods_receipt_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_movements" (
    "id" BIGSERIAL NOT NULL,
    "seller_id" BIGINT NOT NULL,
    "warehouse_id" BIGINT NOT NULL,
    "listing_variant_id" BIGINT NOT NULL,
    "on_hand_delta" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "reserved_delta" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "order_item_id" BIGINT,
    "goods_receipt_item_id" BIGINT,
    "reason" TEXT,
    "created_by_user_id" BIGINT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_movements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "inventory_levels_seller_id_idx" ON "inventory_levels"("seller_id");

-- CreateIndex
CREATE INDEX "inventory_levels_warehouse_id_idx" ON "inventory_levels"("warehouse_id");

-- CreateIndex
CREATE INDEX "inventory_levels_listing_variant_id_idx" ON "inventory_levels"("listing_variant_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_inventory_levels_warehouse_id_listing_variant_id" ON "inventory_levels"("warehouse_id", "listing_variant_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_supplier_purchase_orders_po_number" ON "supplier_purchase_orders"("po_number");

-- CreateIndex
CREATE INDEX "supplier_purchase_orders_seller_id_idx" ON "supplier_purchase_orders"("seller_id");

-- CreateIndex
CREATE INDEX "supplier_purchase_orders_supplier_id_idx" ON "supplier_purchase_orders"("supplier_id");

-- CreateIndex
CREATE INDEX "supplier_purchase_orders_warehouse_id_idx" ON "supplier_purchase_orders"("warehouse_id");

-- CreateIndex
CREATE INDEX "supplier_purchase_orders_status_idx" ON "supplier_purchase_orders"("status");

-- CreateIndex
CREATE UNIQUE INDEX "uq_supplier_purchase_orders_id_currency" ON "supplier_purchase_orders"("id", "currency_code");

-- CreateIndex
CREATE UNIQUE INDEX "uq_supplier_purchase_orders_id_seller_id" ON "supplier_purchase_orders"("id", "seller_id");

-- CreateIndex
CREATE INDEX "supplier_purchase_order_items_supplier_purchase_order_id_idx" ON "supplier_purchase_order_items"("supplier_purchase_order_id");

-- CreateIndex
CREATE INDEX "supplier_purchase_order_items_seller_id_idx" ON "supplier_purchase_order_items"("seller_id");

-- CreateIndex
CREATE INDEX "supplier_purchase_order_items_listing_variant_id_idx" ON "supplier_purchase_order_items"("listing_variant_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_supplier_purchase_order_items_po_variant" ON "supplier_purchase_order_items"("supplier_purchase_order_id", "listing_variant_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_goods_receipts_grn_number" ON "goods_receipts"("grn_number");

-- CreateIndex
CREATE INDEX "goods_receipts_seller_id_idx" ON "goods_receipts"("seller_id");

-- CreateIndex
CREATE INDEX "goods_receipts_supplier_purchase_order_id_idx" ON "goods_receipts"("supplier_purchase_order_id");

-- CreateIndex
CREATE INDEX "goods_receipt_items_goods_receipt_id_idx" ON "goods_receipt_items"("goods_receipt_id");

-- CreateIndex
CREATE INDEX "goods_receipt_items_supplier_purchase_order_item_id_idx" ON "goods_receipt_items"("supplier_purchase_order_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_goods_receipt_items_grn_po_item" ON "goods_receipt_items"("goods_receipt_id", "supplier_purchase_order_item_id");

-- CreateIndex
CREATE INDEX "stock_movements_seller_id_idx" ON "stock_movements"("seller_id");

-- CreateIndex
CREATE INDEX "stock_movements_warehouse_id_idx" ON "stock_movements"("warehouse_id");

-- CreateIndex
CREATE INDEX "stock_movements_listing_variant_id_idx" ON "stock_movements"("listing_variant_id");

-- CreateIndex
CREATE INDEX "stock_movements_goods_receipt_item_id_idx" ON "stock_movements"("goods_receipt_item_id");

-- AddForeignKey
ALTER TABLE "inventory_levels" ADD CONSTRAINT "inventory_levels_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "sellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_levels" ADD CONSTRAINT "inventory_levels_warehouse_id_seller_id_fkey" FOREIGN KEY ("warehouse_id", "seller_id") REFERENCES "warehouses"("id", "seller_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_levels" ADD CONSTRAINT "inventory_levels_listing_variant_id_seller_id_fkey" FOREIGN KEY ("listing_variant_id", "seller_id") REFERENCES "listing_variants"("id", "seller_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_purchase_orders" ADD CONSTRAINT "supplier_purchase_orders_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "sellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_purchase_orders" ADD CONSTRAINT "supplier_purchase_orders_supplier_id_seller_id_fkey" FOREIGN KEY ("supplier_id", "seller_id") REFERENCES "suppliers"("id", "seller_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_purchase_orders" ADD CONSTRAINT "supplier_purchase_orders_warehouse_id_seller_id_fkey" FOREIGN KEY ("warehouse_id", "seller_id") REFERENCES "warehouses"("id", "seller_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_purchase_orders" ADD CONSTRAINT "supplier_purchase_orders_currency_code_fkey" FOREIGN KEY ("currency_code") REFERENCES "currencies"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_purchase_orders" ADD CONSTRAINT "supplier_purchase_orders_base_currency_code_fkey" FOREIGN KEY ("base_currency_code") REFERENCES "currencies"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_purchase_orders" ADD CONSTRAINT "supplier_purchase_orders_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_purchase_order_items" ADD CONSTRAINT "supplier_purchase_order_items_supplier_purchase_order_id_s_fkey" FOREIGN KEY ("supplier_purchase_order_id", "seller_id") REFERENCES "supplier_purchase_orders"("id", "seller_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_purchase_order_items" ADD CONSTRAINT "supplier_purchase_order_items_supplier_purchase_order_id_c_fkey" FOREIGN KEY ("supplier_purchase_order_id", "currency_code") REFERENCES "supplier_purchase_orders"("id", "currency_code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_purchase_order_items" ADD CONSTRAINT "supplier_purchase_order_items_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "sellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_purchase_order_items" ADD CONSTRAINT "supplier_purchase_order_items_listing_variant_id_seller_id_fkey" FOREIGN KEY ("listing_variant_id", "seller_id") REFERENCES "listing_variants"("id", "seller_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_purchase_order_items" ADD CONSTRAINT "supplier_purchase_order_items_currency_code_fkey" FOREIGN KEY ("currency_code") REFERENCES "currencies"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "sellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_supplier_purchase_order_id_seller_id_fkey" FOREIGN KEY ("supplier_purchase_order_id", "seller_id") REFERENCES "supplier_purchase_orders"("id", "seller_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_received_by_user_id_fkey" FOREIGN KEY ("received_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_receipt_items" ADD CONSTRAINT "goods_receipt_items_goods_receipt_id_fkey" FOREIGN KEY ("goods_receipt_id") REFERENCES "goods_receipts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_receipt_items" ADD CONSTRAINT "goods_receipt_items_supplier_purchase_order_item_id_fkey" FOREIGN KEY ("supplier_purchase_order_item_id") REFERENCES "supplier_purchase_order_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "sellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_warehouse_id_seller_id_fkey" FOREIGN KEY ("warehouse_id", "seller_id") REFERENCES "warehouses"("id", "seller_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_listing_variant_id_seller_id_fkey" FOREIGN KEY ("listing_variant_id", "seller_id") REFERENCES "listing_variants"("id", "seller_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_goods_receipt_item_id_fkey" FOREIGN KEY ("goods_receipt_item_id") REFERENCES "goods_receipt_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Check constraints matching SQL reference
ALTER TABLE "inventory_levels" ADD CONSTRAINT "chk_inventory_qty" CHECK ("on_hand" >= 0 AND "reserved" >= 0 AND "reserved" <= "on_hand");
ALTER TABLE "supplier_purchase_orders" ADD CONSTRAINT "chk_supplier_purchase_orders_base_fx" CHECK ("exchange_rate" > 0 AND "total" >= 0 AND "base_total" >= 0);
ALTER TABLE "supplier_purchase_order_items" ADD CONSTRAINT "chk_supplier_po_item_qty" CHECK ("quantity" > 0 AND "unit_cost" >= 0);
ALTER TABLE "goods_receipt_items" ADD CONSTRAINT "chk_receipt_qty" CHECK ("received_qty" >= 0 AND "accepted_qty" >= 0 AND "rejected_qty" >= 0 AND "received_qty" = "accepted_qty" + "rejected_qty");