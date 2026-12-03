-- Imported from SQL
-- Generated for PostgreSQL on 2026-11-30T13:57:58.728Z

CREATE TABLE "currencies" (
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "symbol" TEXT NOT NULL,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  PRIMARY KEY ("code")
);

CREATE TABLE "units" (
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "allows_fraction" BOOLEAN NOT NULL DEFAULT false,
  PRIMARY KEY ("code")
);

CREATE TABLE "tax_categories" (
  "id" BIGSERIAL NOT NULL,
  "code" TEXT NOT NULL UNIQUE,
  "name" TEXT NOT NULL,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "tax_rates" (
  "id" BIGSERIAL NOT NULL,
  "tax_category_id" BIGINT NOT NULL UNIQUE,
  "country_code" TEXT NOT NULL DEFAULT BD UNIQUE,
  "rate" DECIMAL NOT NULL,
  "valid_from" DATE NOT NULL UNIQUE,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "users" (
  "id" BIGSERIAL NOT NULL,
  "email" TEXT UNIQUE,
  "phone" TEXT UNIQUE,
  "email_verified_at" TIMESTAMP,
  "phone_verified_at" TIMESTAMP,
  "password_hash" TEXT,
  "full_name" TEXT NOT NULL,
  "avatar_url" TEXT,
  "locale" TEXT NOT NULL DEFAULT en,
  "mfa_enabled" BOOLEAN NOT NULL DEFAULT false,
  "mfa_secret" TEXT,
  "referral_code" TEXT UNIQUE,
  "referred_by_user_id" BIGINT,
  "marketing_opt_in" BOOLEAN NOT NULL DEFAULT false,
  "terms_accepted_at" TIMESTAMP,
  "last_login_at" TIMESTAMP,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "otp_challenges" (
  "id" BIGSERIAL NOT NULL,
  "user_id" BIGINT,
  "identifier" TEXT NOT NULL,
  "code_hash" TEXT NOT NULL,
  "attempts" INT NOT NULL DEFAULT 0,
  "expires_at" TIMESTAMP NOT NULL,
  "consumed_at" TIMESTAMP,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "user_sessions" (
  "id" BIGSERIAL NOT NULL,
  "user_id" BIGINT NOT NULL,
  "refresh_token_hash" TEXT NOT NULL UNIQUE,
  "ip_address" VARCHAR,
  "user_agent" TEXT,
  "last_used_at" TIMESTAMP,
  "expires_at" TIMESTAMP NOT NULL,
  "revoked_at" TIMESTAMP,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "roles" (
  "id" BIGSERIAL NOT NULL UNIQUE,
  "scope" TEXT NOT NULL UNIQUE,
  "code" TEXT NOT NULL UNIQUE,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "is_system" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "permissions" (
  "id" BIGSERIAL NOT NULL,
  "code" TEXT NOT NULL UNIQUE,
  "description" TEXT NOT NULL,
  PRIMARY KEY ("id")
);

CREATE TABLE "role_permissions" (
  "role_id" BIGINT NOT NULL,
  "permission_id" BIGINT NOT NULL,
  PRIMARY KEY ("role_id", "permission_id")
);

CREATE TABLE "platform_staff" (
  "user_id" BIGINT NOT NULL,
  "role_id" BIGINT NOT NULL,
  "role_scope" TEXT NOT NULL DEFAULT platform,
  "status" TEXT NOT NULL DEFAULT active,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("user_id")
);

CREATE TABLE "organizations" (
  "id" BIGSERIAL NOT NULL,
  "legal_name" TEXT NOT NULL,
  "trading_name" TEXT,
  "tax_id" TEXT,
  "vat_number" TEXT,
  "trade_license_number" TEXT,
  "email" TEXT,
  "phone" TEXT,
  "is_tax_exempt" BOOLEAN NOT NULL DEFAULT false,
  "verified_by_user_id" BIGINT,
  "verified_at" TIMESTAMP,
  "created_by_user_id" BIGINT NOT NULL,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "organization_branches" (
  "id" BIGSERIAL NOT NULL UNIQUE,
  "organization_id" BIGINT NOT NULL UNIQUE,
  "name" TEXT NOT NULL UNIQUE,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "organization_members" (
  "id" BIGSERIAL NOT NULL,
  "organization_id" BIGINT NOT NULL UNIQUE,
  "user_id" BIGINT NOT NULL UNIQUE,
  "role_id" BIGINT NOT NULL,
  "role_scope" TEXT NOT NULL DEFAULT organization,
  "branch_id" BIGINT,
  "spending_limit" DECIMAL,
  "status" TEXT NOT NULL DEFAULT active,
  "joined_at" TIMESTAMP NOT NULL DEFAULT now(),
  "removed_at" TIMESTAMP,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "addresses" (
  "id" BIGSERIAL NOT NULL UNIQUE,
  "user_id" BIGINT,
  "organization_id" BIGINT UNIQUE,
  "branch_id" BIGINT,
  "label" TEXT,
  "contact_name" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "line1" TEXT NOT NULL,
  "line2" TEXT,
  "area" TEXT,
  "city" TEXT NOT NULL,
  "district" TEXT NOT NULL,
  "postal_code" TEXT,
  "country_code" TEXT NOT NULL DEFAULT BD,
  "is_default" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "approval_policies" (
  "id" BIGSERIAL NOT NULL UNIQUE,
  "organization_id" BIGINT NOT NULL UNIQUE,
  "version" INT NOT NULL UNIQUE,
  "name" TEXT NOT NULL,
  "is_active" BOOLEAN NOT NULL DEFAULT false,
  "created_by_user_id" BIGINT NOT NULL,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "approval_policy_steps" (
  "id" BIGSERIAL NOT NULL,
  "policy_id" BIGINT NOT NULL UNIQUE,
  "step_no" INT NOT NULL UNIQUE,
  "min_amount" DECIMAL NOT NULL DEFAULT 0,
  "approver_user_id" BIGINT,
  PRIMARY KEY ("id")
);

CREATE TABLE "approval_delegations" (
  "id" BIGSERIAL NOT NULL,
  "organization_id" BIGINT NOT NULL,
  "from_user_id" BIGINT NOT NULL,
  "to_user_id" BIGINT NOT NULL,
  "starts_at" TIMESTAMP NOT NULL,
  "ends_at" TIMESTAMP NOT NULL,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "sellers" (
  "id" BIGSERIAL NOT NULL,
  "legal_name" TEXT NOT NULL,
  "tax_id" TEXT,
  "vat_number" TEXT,
  "trade_license_number" TEXT,
  "email" TEXT,
  "phone" TEXT,
  "address_line1" TEXT,
  "address_line2" TEXT,
  "city" TEXT,
  "district" TEXT,
  "postal_code" TEXT,
  "country_code" TEXT NOT NULL DEFAULT BD,
  "store_name" TEXT NOT NULL,
  "store_slug" TEXT NOT NULL UNIQUE,
  "logo_url" TEXT,
  "banner_url" TEXT,
  "description" TEXT,
  "b2b_min_order_value" DECIMAL NOT NULL DEFAULT 0,
  "payout_hold" BOOLEAN NOT NULL DEFAULT false,
  "terms_accepted_at" TIMESTAMP,
  "approved_at" TIMESTAMP,
  "created_by_user_id" BIGINT NOT NULL,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "seller_members" (
  "id" BIGSERIAL NOT NULL,
  "seller_id" BIGINT NOT NULL UNIQUE,
  "user_id" BIGINT NOT NULL UNIQUE,
  "role_id" BIGINT NOT NULL,
  "role_scope" TEXT NOT NULL DEFAULT seller,
  "status" TEXT NOT NULL DEFAULT active,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "seller_verifications" (
  "id" BIGSERIAL NOT NULL,
  "seller_id" BIGINT NOT NULL,
  "profile_snapshot" JSON NOT NULL,
  "submitted_by_user_id" BIGINT NOT NULL,
  "submitted_at" TIMESTAMP NOT NULL DEFAULT now(),
  "reviewed_by_user_id" BIGINT,
  "reviewed_at" TIMESTAMP,
  "review_note" TEXT,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "seller_payout_methods" (
  "id" BIGSERIAL NOT NULL UNIQUE,
  "seller_id" BIGINT NOT NULL UNIQUE,
  "type" TEXT NOT NULL,
  "provider_name" TEXT NOT NULL,
  "account_holder_name" TEXT NOT NULL,
  "account_number_encrypted" TEXT NOT NULL,
  "account_last4" TEXT NOT NULL,
  "branch_name" TEXT,
  "routing_number" TEXT,
  "is_default" BOOLEAN NOT NULL DEFAULT false,
  "verified_by_user_id" BIGINT,
  "verified_at" TIMESTAMP,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "seller_policies" (
  "id" BIGSERIAL NOT NULL UNIQUE,
  "seller_id" BIGINT NOT NULL UNIQUE,
  "type" TEXT NOT NULL UNIQUE,
  "version" INT NOT NULL UNIQUE,
  "content" TEXT NOT NULL,
  "return_window_days" INT,
  "effective_from" TIMESTAMP NOT NULL DEFAULT now(),
  "created_by_user_id" BIGINT NOT NULL,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "invitations" (
  "id" BIGSERIAL NOT NULL,
  "organization_id" BIGINT,
  "seller_id" BIGINT,
  "role_id" BIGINT NOT NULL,
  "role_scope" TEXT NOT NULL,
  "email" TEXT,
  "phone" TEXT,
  "token_hash" TEXT NOT NULL UNIQUE,
  "invited_by_user_id" BIGINT NOT NULL,
  "accepted_by_user_id" BIGINT,
  "accepted_at" TIMESTAMP,
  "expires_at" TIMESTAMP NOT NULL,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "categories" (
  "id" BIGSERIAL NOT NULL,
  "parent_id" BIGINT,
  "name" TEXT NOT NULL,
  "name_bn" TEXT,
  "slug" TEXT NOT NULL UNIQUE,
  "sort_order" INT NOT NULL DEFAULT 0,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "brands" (
  "id" BIGSERIAL NOT NULL,
  "name" TEXT NOT NULL UNIQUE,
  "slug" TEXT NOT NULL UNIQUE,
  "logo_url" TEXT,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "attributes" (
  "id" BIGSERIAL NOT NULL,
  "code" TEXT NOT NULL UNIQUE,
  "name" TEXT NOT NULL,
  "name_bn" TEXT,
  "input_type" TEXT NOT NULL DEFAULT select,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "attribute_options" (
  "id" BIGSERIAL NOT NULL UNIQUE,
  "attribute_id" BIGINT NOT NULL UNIQUE,
  "value" TEXT NOT NULL UNIQUE,
  "sort_order" INT NOT NULL DEFAULT 0,
  PRIMARY KEY ("id")
);

CREATE TABLE "category_attributes" (
  "category_id" BIGINT NOT NULL,
  "attribute_id" BIGINT NOT NULL,
  "is_required" BOOLEAN NOT NULL DEFAULT false,
  "is_variant_axis" BOOLEAN NOT NULL DEFAULT false,
  "is_filterable" BOOLEAN NOT NULL DEFAULT false,
  "sort_order" INT NOT NULL DEFAULT 0,
  PRIMARY KEY ("category_id", "attribute_id")
);

CREATE TABLE "products" (
  "id" BIGSERIAL NOT NULL,
  "category_id" BIGINT NOT NULL,
  "brand_id" BIGINT,
  "tax_category_id" BIGINT NOT NULL,
  "name" TEXT NOT NULL,
  "name_bn" TEXT,
  "slug" TEXT NOT NULL UNIQUE,
  "description" TEXT,
  "description_bn" TEXT,
  "submitted_by_seller_id" BIGINT,
  "reviewed_by_user_id" BIGINT,
  "reviewed_at" TIMESTAMP,
  "review_note" TEXT,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "product_variants" (
  "id" BIGSERIAL NOT NULL UNIQUE,
  "product_id" BIGINT NOT NULL UNIQUE,
  "name" TEXT NOT NULL UNIQUE,
  "barcode" TEXT UNIQUE,
  "weight_grams" INT,
  "sort_order" INT NOT NULL DEFAULT 0,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "product_attribute_values" (
  "id" BIGSERIAL NOT NULL,
  "product_id" BIGINT NOT NULL,
  "variant_id" BIGINT,
  "attribute_id" BIGINT NOT NULL,
  "option_id" BIGINT,
  "value_text" TEXT,
  PRIMARY KEY ("id")
);

CREATE TABLE "product_media" (
  "id" BIGSERIAL NOT NULL,
  "product_id" BIGINT NOT NULL,
  "variant_id" BIGINT,
  "media_type" TEXT NOT NULL DEFAULT image,
  "url" TEXT NOT NULL,
  "alt_text" TEXT,
  "sort_order" INT NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "listings" (
  "id" BIGSERIAL NOT NULL UNIQUE,
  "seller_id" BIGINT NOT NULL UNIQUE,
  "product_id" BIGINT NOT NULL UNIQUE,
  "sells_b2c" BOOLEAN NOT NULL DEFAULT true,
  "sells_b2b" BOOLEAN NOT NULL DEFAULT false,
  "visibility" TEXT NOT NULL DEFAULT public,
  "seller_note" TEXT,
  "origin_country" TEXT,
  "warranty_months" INT,
  "dispatch_days" INT NOT NULL DEFAULT 1,
  "reviewed_by_user_id" BIGINT,
  "reviewed_at" TIMESTAMP,
  "review_note" TEXT,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "listing_variants" (
  "id" BIGSERIAL NOT NULL UNIQUE,
  "listing_id" BIGINT NOT NULL UNIQUE,
  "seller_id" BIGINT NOT NULL UNIQUE,
  "product_id" BIGINT NOT NULL,
  "product_variant_id" BIGINT NOT NULL UNIQUE,
  "sku" TEXT NOT NULL UNIQUE,
  "unit_code" TEXT NOT NULL DEFAULT pcs,
  "retail_price" DECIMAL,
  "wholesale_price" DECIMAL,
  "compare_at_price" DECIMAL,
  "min_order_qty" DECIMAL NOT NULL DEFAULT 1,
  "max_order_qty" DECIMAL,
  "order_increment" DECIMAL NOT NULL DEFAULT 1,
  "track_inventory" BOOLEAN NOT NULL DEFAULT true,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "price_tiers" (
  "id" BIGSERIAL NOT NULL,
  "listing_variant_id" BIGINT NOT NULL UNIQUE,
  "min_qty" DECIMAL NOT NULL UNIQUE,
  "unit_price" DECIMAL NOT NULL,
  PRIMARY KEY ("id")
);

CREATE TABLE "price_lists" (
  "id" BIGSERIAL NOT NULL UNIQUE,
  "seller_id" BIGINT NOT NULL UNIQUE,
  "name" TEXT NOT NULL UNIQUE,
  "priority" INT NOT NULL DEFAULT 0,
  "starts_at" TIMESTAMP,
  "ends_at" TIMESTAMP,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "price_list_organizations" (
  "price_list_id" BIGINT NOT NULL,
  "organization_id" BIGINT NOT NULL,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("price_list_id", "organization_id")
);

CREATE TABLE "price_list_items" (
  "id" BIGSERIAL NOT NULL,
  "price_list_id" BIGINT NOT NULL UNIQUE,
  "seller_id" BIGINT NOT NULL,
  "listing_variant_id" BIGINT NOT NULL UNIQUE,
  "min_qty" DECIMAL NOT NULL DEFAULT 1 UNIQUE,
  "unit_price" DECIMAL NOT NULL,
  PRIMARY KEY ("id")
);

CREATE TABLE "warehouses" (
  "id" BIGSERIAL NOT NULL UNIQUE,
  "seller_id" BIGINT NOT NULL UNIQUE,
  "name" TEXT NOT NULL,
  "code" TEXT NOT NULL UNIQUE,
  "phone" TEXT,
  "line1" TEXT NOT NULL,
  "line2" TEXT,
  "city" TEXT NOT NULL,
  "district" TEXT NOT NULL,
  "postal_code" TEXT,
  "country_code" TEXT NOT NULL DEFAULT BD,
  "is_default" BOOLEAN NOT NULL DEFAULT false,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "inventory_levels" (
  "id" BIGSERIAL NOT NULL,
  "seller_id" BIGINT NOT NULL,
  "warehouse_id" BIGINT NOT NULL UNIQUE,
  "listing_variant_id" BIGINT NOT NULL UNIQUE,
  "on_hand" DECIMAL NOT NULL DEFAULT 0,
  "reserved" DECIMAL NOT NULL DEFAULT 0,
  "available" DECIMAL,
  "reorder_point" DECIMAL,
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "suppliers" (
  "id" BIGSERIAL NOT NULL UNIQUE,
  "seller_id" BIGINT NOT NULL UNIQUE,
  "name" TEXT NOT NULL UNIQUE,
  "contact_name" TEXT,
  "email" TEXT,
  "phone" TEXT,
  "address" TEXT,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "supplier_purchase_orders" (
  "id" BIGSERIAL NOT NULL UNIQUE,
  "seller_id" BIGINT NOT NULL UNIQUE,
  "supplier_id" BIGINT NOT NULL,
  "warehouse_id" BIGINT NOT NULL,
  "po_number" TEXT NOT NULL UNIQUE,
  "currency_code" TEXT NOT NULL DEFAULT BDT,
  "total" DECIMAL NOT NULL DEFAULT 0,
  "expected_on" DATE,
  "supplier_invoice_number" TEXT,
  "notes" TEXT,
  "created_by_user_id" BIGINT NOT NULL,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "supplier_purchase_order_items" (
  "id" BIGSERIAL NOT NULL UNIQUE,
  "supplier_purchase_order_id" BIGINT NOT NULL UNIQUE,
  "seller_id" BIGINT NOT NULL,
  "listing_variant_id" BIGINT NOT NULL UNIQUE,
  "quantity" DECIMAL NOT NULL,
  "unit_cost" DECIMAL NOT NULL,
  PRIMARY KEY ("id")
);

CREATE TABLE "goods_receipts" (
  "id" BIGSERIAL NOT NULL UNIQUE,
  "seller_id" BIGINT NOT NULL UNIQUE,
  "supplier_purchase_order_id" BIGINT NOT NULL UNIQUE,
  "grn_number" TEXT NOT NULL UNIQUE,
  "received_at" TIMESTAMP NOT NULL DEFAULT now(),
  "received_by_user_id" BIGINT NOT NULL,
  "notes" TEXT,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "goods_receipt_items" (
  "id" BIGSERIAL NOT NULL,
  "goods_receipt_id" BIGINT NOT NULL UNIQUE,
  "supplier_purchase_order_id" BIGINT NOT NULL,
  "supplier_purchase_order_item_id" BIGINT NOT NULL UNIQUE,
  "received_qty" DECIMAL NOT NULL,
  "accepted_qty" DECIMAL NOT NULL,
  "rejected_qty" DECIMAL NOT NULL DEFAULT 0,
  "note" TEXT,
  PRIMARY KEY ("id")
);

CREATE TABLE "promotions" (
  "id" BIGSERIAL NOT NULL,
  "seller_id" BIGINT,
  "name" TEXT NOT NULL,
  "code" TEXT UNIQUE,
  "type" TEXT NOT NULL,
  "value" DECIMAL NOT NULL DEFAULT 0,
  "channel" TEXT NOT NULL DEFAULT all,
  "min_order_amount" DECIMAL NOT NULL DEFAULT 0,
  "max_discount_amount" DECIMAL,
  "usage_limit" INT,
  "usage_limit_per_user" INT,
  "is_stackable" BOOLEAN NOT NULL DEFAULT false,
  "starts_at" TIMESTAMP NOT NULL DEFAULT now(),
  "ends_at" TIMESTAMP,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_by_user_id" BIGINT NOT NULL,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "promotion_targets" (
  "id" BIGSERIAL NOT NULL,
  "promotion_id" BIGINT NOT NULL UNIQUE,
  "category_id" BIGINT UNIQUE,
  "product_id" BIGINT UNIQUE,
  "listing_id" BIGINT UNIQUE,
  PRIMARY KEY ("id")
);

CREATE TABLE "banners" (
  "id" BIGSERIAL NOT NULL,
  "title" TEXT NOT NULL,
  "image_url" TEXT NOT NULL,
  "link_url" TEXT,
  "placement" TEXT NOT NULL DEFAULT home_hero,
  "sort_order" INT NOT NULL DEFAULT 0,
  "starts_at" TIMESTAMP NOT NULL DEFAULT now(),
  "ends_at" TIMESTAMP,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "carriers" (
  "id" BIGSERIAL NOT NULL,
  "code" TEXT NOT NULL UNIQUE,
  "name" TEXT NOT NULL,
  "tracking_url_template" TEXT,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "shipping_zones" (
  "id" BIGSERIAL NOT NULL,
  "name" TEXT NOT NULL UNIQUE,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "shipping_zone_areas" (
  "district" TEXT NOT NULL,
  "zone_id" BIGINT NOT NULL,
  PRIMARY KEY ("district")
);

CREATE TABLE "shipping_methods" (
  "id" BIGSERIAL NOT NULL,
  "seller_id" BIGINT,
  "carrier_id" BIGINT,
  "name" TEXT NOT NULL,
  "type" TEXT NOT NULL DEFAULT courier,
  "supports_cod" BOOLEAN NOT NULL DEFAULT true,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "shipping_rates" (
  "id" BIGSERIAL NOT NULL,
  "shipping_method_id" BIGINT NOT NULL UNIQUE,
  "zone_id" BIGINT NOT NULL UNIQUE,
  "base_fee" DECIMAL NOT NULL,
  "fee_per_kg" DECIMAL NOT NULL DEFAULT 0,
  "free_shipping_min_amount" DECIMAL,
  "min_days" INT NOT NULL DEFAULT 1,
  "max_days" INT NOT NULL DEFAULT 3,
  PRIMARY KEY ("id")
);

CREATE TABLE "carts" (
  "id" BIGSERIAL NOT NULL,
  "user_id" BIGINT NOT NULL,
  "organization_id" BIGINT,
  "promotion_id" BIGINT,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "cart_items" (
  "id" BIGSERIAL NOT NULL,
  "cart_id" BIGINT NOT NULL UNIQUE,
  "listing_variant_id" BIGINT NOT NULL UNIQUE,
  "quantity" DECIMAL NOT NULL,
  "unit_price_when_added" DECIMAL,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "rfqs" (
  "id" BIGSERIAL NOT NULL,
  "organization_id" BIGINT NOT NULL UNIQUE,
  "created_by_user_id" BIGINT NOT NULL,
  "branch_id" BIGINT,
  "rfq_number" TEXT NOT NULL UNIQUE,
  "title" TEXT NOT NULL,
  "notes" TEXT,
  "needed_by" DATE,
  "closes_at" TIMESTAMP,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "rfq_addresses" (
  "rfq_id" BIGINT NOT NULL,
  "contact_name" TEXT NOT NULL,
  "company_name" TEXT,
  "phone" TEXT NOT NULL,
  "line1" TEXT NOT NULL,
  "line2" TEXT,
  "area" TEXT,
  "city" TEXT NOT NULL,
  "district" TEXT NOT NULL,
  "postal_code" TEXT,
  "country_code" TEXT NOT NULL DEFAULT BD,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("rfq_id")
);

CREATE TABLE "rfq_items" (
  "id" BIGSERIAL NOT NULL,
  "rfq_id" BIGINT NOT NULL,
  "product_variant_id" BIGINT,
  "description" TEXT,
  "quantity" DECIMAL NOT NULL,
  "unit_code" TEXT NOT NULL DEFAULT pcs,
  "target_unit_price" DECIMAL,
  PRIMARY KEY ("id")
);

CREATE TABLE "rfq_sellers" (
  "rfq_id" BIGINT NOT NULL,
  "seller_id" BIGINT NOT NULL,
  "status" TEXT NOT NULL DEFAULT invited,
  "invited_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("rfq_id", "seller_id")
);

CREATE TABLE "quotations" (
  "id" BIGSERIAL NOT NULL UNIQUE,
  "rfq_id" BIGINT NOT NULL UNIQUE,
  "seller_id" BIGINT NOT NULL UNIQUE,
  "quote_number" TEXT NOT NULL UNIQUE,
  "revision_no" INT NOT NULL DEFAULT 1 UNIQUE,
  "currency_code" TEXT NOT NULL DEFAULT BDT,
  "subtotal" DECIMAL NOT NULL DEFAULT 0,
  "shipping_total" DECIMAL NOT NULL DEFAULT 0,
  "tax_total" DECIMAL NOT NULL DEFAULT 0,
  "total" DECIMAL NOT NULL DEFAULT 0,
  "valid_until" TIMESTAMP NOT NULL,
  "lead_time_days" INT,
  "payment_terms_days" INT NOT NULL DEFAULT 0,
  "notes" TEXT,
  "created_by_user_id" BIGINT NOT NULL,
  "submitted_at" TIMESTAMP,
  "decided_by_user_id" BIGINT,
  "decided_at" TIMESTAMP,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "quotation_items" (
  "id" BIGSERIAL NOT NULL,
  "quotation_id" BIGINT NOT NULL UNIQUE,
  "seller_id" BIGINT NOT NULL,
  "rfq_item_id" BIGINT,
  "listing_variant_id" BIGINT NOT NULL UNIQUE,
  "product_name" TEXT NOT NULL,
  "variant_name" TEXT NOT NULL,
  "sku" TEXT NOT NULL,
  "unit_code" TEXT NOT NULL DEFAULT pcs,
  "quantity" DECIMAL NOT NULL,
  "unit_price" DECIMAL NOT NULL,
  "note" TEXT,
  PRIMARY KEY ("id")
);

CREATE TABLE "purchase_orders" (
  "id" BIGSERIAL NOT NULL UNIQUE,
  "organization_id" BIGINT NOT NULL UNIQUE,
  "created_by_user_id" BIGINT NOT NULL,
  "branch_id" BIGINT,
  "seller_id" BIGINT NOT NULL UNIQUE,
  "quotation_id" BIGINT,
  "po_number" TEXT NOT NULL UNIQUE,
  "payment_terms_days" INT NOT NULL DEFAULT 0,
  "currency_code" TEXT NOT NULL DEFAULT BDT,
  "subtotal" DECIMAL NOT NULL DEFAULT 0,
  "shipping_total" DECIMAL NOT NULL DEFAULT 0,
  "tax_total" DECIMAL NOT NULL DEFAULT 0,
  "total" DECIMAL NOT NULL DEFAULT 0,
  "notes" TEXT,
  "attachment_key" TEXT,
  "acknowledged_by_user_id" BIGINT,
  "acknowledged_at" TIMESTAMP,
  "decline_reason" TEXT,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "purchase_order_addresses" (
  "id" BIGSERIAL NOT NULL,
  "purchase_order_id" BIGINT NOT NULL UNIQUE,
  "type" TEXT NOT NULL UNIQUE,
  "contact_name" TEXT NOT NULL,
  "company_name" TEXT,
  "phone" TEXT NOT NULL,
  "line1" TEXT NOT NULL,
  "line2" TEXT,
  "area" TEXT,
  "city" TEXT NOT NULL,
  "district" TEXT NOT NULL,
  "postal_code" TEXT,
  "country_code" TEXT NOT NULL DEFAULT BD,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "purchase_order_items" (
  "id" BIGSERIAL NOT NULL,
  "purchase_order_id" BIGINT NOT NULL UNIQUE,
  "seller_id" BIGINT NOT NULL,
  "listing_variant_id" BIGINT NOT NULL UNIQUE,
  "product_name" TEXT NOT NULL,
  "variant_name" TEXT NOT NULL,
  "sku" TEXT NOT NULL,
  "unit_code" TEXT NOT NULL DEFAULT pcs,
  "quantity" DECIMAL NOT NULL,
  "unit_price" DECIMAL NOT NULL,
  PRIMARY KEY ("id")
);

CREATE TABLE "approval_requests" (
  "id" BIGSERIAL NOT NULL,
  "organization_id" BIGINT NOT NULL,
  "purchase_order_id" BIGINT NOT NULL,
  "policy_id" BIGINT NOT NULL,
  "requested_by_user_id" BIGINT NOT NULL,
  "amount" DECIMAL NOT NULL,
  "current_step_no" INT NOT NULL DEFAULT 1,
  "completed_at" TIMESTAMP,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "approval_decisions" (
  "id" BIGSERIAL NOT NULL,
  "approval_request_id" BIGINT NOT NULL UNIQUE,
  "step_no" INT NOT NULL UNIQUE,
  "approver_user_id" BIGINT NOT NULL,
  "on_behalf_of_user_id" BIGINT,
  "decision" TEXT NOT NULL,
  "comment" TEXT,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "orders" (
  "id" BIGSERIAL NOT NULL,
  "order_number" TEXT NOT NULL DEFAULT ('ORD- UNIQUE,
  "buyer_user_id" BIGINT NOT NULL UNIQUE,
  "organization_id" BIGINT,
  "branch_id" BIGINT,
  "channel" TEXT,
  "payment_method" TEXT NOT NULL,
  "currency_code" TEXT NOT NULL DEFAULT BDT,
  "subtotal" DECIMAL NOT NULL,
  "discount_total" DECIMAL NOT NULL DEFAULT 0,
  "shipping_total" DECIMAL NOT NULL DEFAULT 0,
  "tax_total" DECIMAL NOT NULL DEFAULT 0,
  "grand_total" DECIMAL NOT NULL,
  "idempotency_key" TEXT NOT NULL UNIQUE,
  "customer_note" TEXT,
  "placed_at" TIMESTAMP NOT NULL DEFAULT now(),
  "payment_due_at" TIMESTAMP,
  "confirmed_at" TIMESTAMP,
  "completed_at" TIMESTAMP,
  "cancelled_at" TIMESTAMP,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "order_addresses" (
  "id" BIGSERIAL NOT NULL,
  "order_id" BIGINT NOT NULL UNIQUE,
  "type" TEXT NOT NULL UNIQUE,
  "contact_name" TEXT NOT NULL,
  "company_name" TEXT,
  "phone" TEXT NOT NULL,
  "line1" TEXT NOT NULL,
  "line2" TEXT,
  "area" TEXT,
  "city" TEXT NOT NULL,
  "district" TEXT NOT NULL,
  "postal_code" TEXT,
  "country_code" TEXT NOT NULL DEFAULT BD,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "seller_orders" (
  "id" BIGSERIAL NOT NULL UNIQUE,
  "order_id" BIGINT NOT NULL UNIQUE,
  "seller_id" BIGINT NOT NULL UNIQUE,
  "seller_order_number" TEXT NOT NULL UNIQUE,
  "warehouse_id" BIGINT,
  "purchase_order_id" BIGINT UNIQUE,
  "external_po_number" TEXT,
  "shipping_method_id" BIGINT,
  "shipping_method_name" TEXT,
  "return_policy_id" BIGINT,
  "payment_terms_days" INT NOT NULL DEFAULT 0,
  "subtotal" DECIMAL NOT NULL,
  "discount_total" DECIMAL NOT NULL DEFAULT 0,
  "shipping_total" DECIMAL NOT NULL DEFAULT 0,
  "tax_total" DECIMAL NOT NULL DEFAULT 0,
  "total" DECIMAL NOT NULL,
  "commission_total" DECIMAL NOT NULL DEFAULT 0,
  "seller_note" TEXT,
  "accepted_at" TIMESTAMP,
  "delivered_at" TIMESTAMP,
  "closed_at" TIMESTAMP,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "order_items" (
  "id" BIGSERIAL NOT NULL UNIQUE,
  "seller_order_id" BIGINT NOT NULL UNIQUE,
  "seller_id" BIGINT NOT NULL,
  "listing_variant_id" BIGINT NOT NULL,
  "product_name" TEXT NOT NULL,
  "variant_name" TEXT NOT NULL,
  "sku" TEXT NOT NULL,
  "unit_code" TEXT NOT NULL,
  "quantity" DECIMAL NOT NULL,
  "unit_price" DECIMAL NOT NULL,
  "discount_amount" DECIMAL NOT NULL DEFAULT 0,
  "tax_rate" DECIMAL NOT NULL DEFAULT 0,
  "tax_amount" DECIMAL NOT NULL DEFAULT 0,
  "line_total" DECIMAL NOT NULL,
  "commission_rate" DECIMAL NOT NULL DEFAULT 0,
  "commission_amount" DECIMAL NOT NULL DEFAULT 0,
  "pricing_trace" JSON,
  "return_window_days" INT NOT NULL DEFAULT 0,
  "cancelled_qty" DECIMAL NOT NULL DEFAULT 0,
  "shipped_qty" DECIMAL NOT NULL DEFAULT 0,
  "returned_qty" DECIMAL NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "order_promotions" (
  "id" BIGSERIAL NOT NULL,
  "order_id" BIGINT NOT NULL,
  "seller_order_id" BIGINT,
  "promotion_id" BIGINT NOT NULL,
  "discount_amount" DECIMAL NOT NULL,
  "funded_by" TEXT NOT NULL,
  "reversed_at" TIMESTAMP,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "order_status_events" (
  "id" BIGSERIAL NOT NULL,
  "order_id" BIGINT NOT NULL,
  "seller_order_id" BIGINT,
  "from_status" TEXT,
  "to_status" TEXT NOT NULL,
  "reason" TEXT,
  "actor_user_id" BIGINT,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "cancellation_requests" (
  "id" BIGSERIAL NOT NULL,
  "order_item_id" BIGINT NOT NULL,
  "quantity" DECIMAL NOT NULL,
  "requested_by" TEXT NOT NULL,
  "requested_by_user_id" BIGINT,
  "reason" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT requested,
  "decided_by_user_id" BIGINT,
  "decided_at" TIMESTAMP,
  "decision_note" TEXT,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "stock_movements" (
  "id" BIGSERIAL NOT NULL,
  "seller_id" BIGINT NOT NULL,
  "warehouse_id" BIGINT NOT NULL,
  "listing_variant_id" BIGINT NOT NULL,
  "on_hand_delta" DECIMAL NOT NULL DEFAULT 0,
  "reserved_delta" DECIMAL NOT NULL DEFAULT 0,
  "order_item_id" BIGINT,
  "goods_receipt_item_id" BIGINT,
  "reason" TEXT,
  "created_by_user_id" BIGINT,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "payments" (
  "id" BIGSERIAL NOT NULL UNIQUE,
  "order_id" BIGINT NOT NULL UNIQUE,
  "seller_order_id" BIGINT,
  "payer_user_id" BIGINT NOT NULL,
  "method" TEXT NOT NULL,
  "gateway" TEXT UNIQUE,
  "gateway_reference" TEXT UNIQUE,
  "amount" DECIMAL NOT NULL,
  "refunded_amount" DECIMAL NOT NULL DEFAULT 0,
  "currency_code" TEXT NOT NULL DEFAULT BDT,
  "idempotency_key" TEXT NOT NULL UNIQUE,
  "failure_reason" TEXT,
  "gateway_payload" JSON,
  "captured_at" TIMESTAMP,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "shipments" (
  "id" BIGSERIAL NOT NULL UNIQUE,
  "seller_order_id" BIGINT NOT NULL UNIQUE,
  "carrier_id" BIGINT UNIQUE,
  "tracking_number" TEXT UNIQUE,
  "is_replacement" BOOLEAN NOT NULL DEFAULT false,
  "package_count" INT NOT NULL DEFAULT 1,
  "weight_grams" INT,
  "cod_amount" DECIMAL NOT NULL DEFAULT 0,
  "cod_collected_at" TIMESTAMP,
  "cod_remitted_at" TIMESTAMP,
  "shipped_at" TIMESTAMP,
  "delivered_at" TIMESTAMP,
  "received_by_name" TEXT,
  "proof_of_delivery_key" TEXT,
  "failure_reason" TEXT,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "shipment_items" (
  "id" BIGSERIAL NOT NULL,
  "shipment_id" BIGINT NOT NULL UNIQUE,
  "seller_order_id" BIGINT NOT NULL,
  "order_item_id" BIGINT NOT NULL UNIQUE,
  "quantity" DECIMAL NOT NULL,
  PRIMARY KEY ("id")
);

CREATE TABLE "shipment_events" (
  "id" BIGSERIAL NOT NULL,
  "shipment_id" BIGINT NOT NULL UNIQUE,
  "status" TEXT NOT NULL UNIQUE,
  "description" TEXT,
  "location" TEXT,
  "occurred_at" TIMESTAMP NOT NULL UNIQUE,
  "raw_payload" JSON,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "return_requests" (
  "id" BIGSERIAL NOT NULL UNIQUE,
  "seller_order_id" BIGINT NOT NULL UNIQUE,
  "rma_number" TEXT UNIQUE,
  "requested_by_user_id" BIGINT NOT NULL,
  "type" TEXT NOT NULL,
  "reason_detail" TEXT,
  "decided_by_user_id" BIGINT,
  "decided_at" TIMESTAMP,
  "decision_note" TEXT,
  "return_carrier_id" BIGINT,
  "return_tracking_number" TEXT,
  "received_at" TIMESTAMP,
  "replacement_shipment_id" BIGINT,
  "resolved_at" TIMESTAMP,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "return_items" (
  "id" BIGSERIAL NOT NULL,
  "return_request_id" BIGINT NOT NULL UNIQUE,
  "seller_order_id" BIGINT NOT NULL,
  "order_item_id" BIGINT NOT NULL UNIQUE,
  "quantity" DECIMAL NOT NULL,
  "accepted_qty" DECIMAL,
  "rejected_qty" DECIMAL,
  "disposition" TEXT,
  "inspection_note" TEXT,
  "inspected_by_user_id" BIGINT,
  "inspected_at" TIMESTAMP,
  PRIMARY KEY ("id")
);

CREATE TABLE "refunds" (
  "id" BIGSERIAL NOT NULL,
  "order_id" BIGINT NOT NULL,
  "payment_id" BIGINT NOT NULL,
  "seller_order_id" BIGINT NOT NULL,
  "return_request_id" BIGINT,
  "cancellation_request_id" BIGINT,
  "amount" DECIMAL NOT NULL,
  "currency_code" TEXT NOT NULL DEFAULT BDT,
  "reason" TEXT NOT NULL,
  "gateway_reference" TEXT,
  "idempotency_key" TEXT NOT NULL UNIQUE,
  "requested_by_user_id" BIGINT,
  "approved_by_user_id" BIGINT,
  "failure_reason" TEXT,
  "processed_at" TIMESTAMP,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "commission_rules" (
  "id" BIGSERIAL NOT NULL,
  "seller_id" BIGINT,
  "category_id" BIGINT,
  "rate" DECIMAL NOT NULL,
  "starts_at" TIMESTAMP NOT NULL DEFAULT now(),
  "ends_at" TIMESTAMP,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_by_user_id" BIGINT NOT NULL,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "payouts" (
  "id" BIGSERIAL NOT NULL UNIQUE,
  "seller_id" BIGINT NOT NULL UNIQUE,
  "payout_method_id" BIGINT NOT NULL,
  "amount" DECIMAL NOT NULL,
  "currency_code" TEXT NOT NULL DEFAULT BDT,
  "requested_by_user_id" BIGINT,
  "approved_by_user_id" BIGINT,
  "approved_at" TIMESTAMP,
  "provider_reference" TEXT,
  "attempt_count" INT NOT NULL DEFAULT 0,
  "failure_reason" TEXT,
  "idempotency_key" TEXT NOT NULL UNIQUE,
  "paid_at" TIMESTAMP,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "seller_ledger_entries" (
  "id" BIGSERIAL NOT NULL,
  "seller_id" BIGINT NOT NULL,
  "amount" DECIMAL NOT NULL,
  "currency_code" TEXT NOT NULL DEFAULT BDT,
  "seller_order_id" BIGINT,
  "refund_id" BIGINT,
  "payout_id" BIGINT,
  "description" TEXT,
  "available_at" TIMESTAMP NOT NULL DEFAULT now(),
  "created_by_user_id" BIGINT,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "credit_accounts" (
  "id" BIGSERIAL NOT NULL UNIQUE,
  "seller_id" BIGINT NOT NULL UNIQUE,
  "organization_id" BIGINT NOT NULL UNIQUE,
  "credit_limit" DECIMAL NOT NULL,
  "used_amount" DECIMAL NOT NULL DEFAULT 0,
  "payment_terms_days" INT NOT NULL DEFAULT 30,
  "currency_code" TEXT NOT NULL DEFAULT BDT,
  "approved_by_user_id" BIGINT,
  "approved_at" TIMESTAMP,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "receivables" (
  "id" BIGSERIAL NOT NULL,
  "credit_account_id" BIGINT NOT NULL,
  "seller_id" BIGINT NOT NULL,
  "seller_order_id" BIGINT NOT NULL UNIQUE,
  "amount" DECIMAL NOT NULL,
  "amount_paid" DECIMAL NOT NULL DEFAULT 0,
  "due_on" DATE NOT NULL,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "wallet_transactions" (
  "id" BIGSERIAL NOT NULL,
  "user_id" BIGINT NOT NULL,
  "type" TEXT NOT NULL,
  "amount" DECIMAL NOT NULL,
  "currency_code" TEXT NOT NULL DEFAULT BDT,
  "refund_id" BIGINT UNIQUE,
  "payment_id" BIGINT UNIQUE,
  "description" TEXT,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "loyalty_transactions" (
  "id" BIGSERIAL NOT NULL,
  "user_id" BIGINT NOT NULL,
  "type" TEXT NOT NULL,
  "points" INT NOT NULL,
  "order_id" BIGINT,
  "description" TEXT,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "document_types" (
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "applies_to" TEXT NOT NULL,
  "is_required" BOOLEAN NOT NULL DEFAULT false,
  "has_expiry" BOOLEAN NOT NULL DEFAULT false,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  PRIMARY KEY ("code")
);

CREATE TABLE "documents" (
  "id" BIGSERIAL NOT NULL,
  "document_type_code" TEXT NOT NULL,
  "user_id" BIGINT,
  "seller_id" BIGINT,
  "organization_id" BIGINT,
  "product_id" BIGINT,
  "reference_number" TEXT,
  "file_name" TEXT NOT NULL,
  "storage_key" TEXT NOT NULL UNIQUE,
  "mime_type" TEXT NOT NULL,
  "size_bytes" BIGINT NOT NULL,
  "checksum_sha256" TEXT NOT NULL,
  "issued_on" DATE,
  "expires_on" DATE,
  "reviewed_by_user_id" BIGINT,
  "reviewed_at" TIMESTAMP,
  "review_note" TEXT,
  "replaces_document_id" BIGINT,
  "uploaded_by_user_id" BIGINT NOT NULL,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "document_sequences" (
  "seller_id" BIGINT NOT NULL,
  "document_type" TEXT NOT NULL,
  "prefix" TEXT NOT NULL,
  "padding" INT NOT NULL DEFAULT 6,
  "next_number" BIGINT NOT NULL DEFAULT 1,
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("seller_id", "document_type")
);

CREATE TABLE "invoices" (
  "id" BIGSERIAL NOT NULL UNIQUE,
  "type" TEXT NOT NULL DEFAULT invoice,
  "seller_id" BIGINT NOT NULL UNIQUE,
  "seller_order_id" BIGINT NOT NULL,
  "original_invoice_id" BIGINT,
  "invoice_number" TEXT UNIQUE,
  "status" TEXT NOT NULL DEFAULT draft,
  "issuer_snapshot" JSON NOT NULL,
  "recipient_snapshot" JSON NOT NULL,
  "buyer_po_number" TEXT,
  "currency_code" TEXT NOT NULL DEFAULT BDT,
  "subtotal" DECIMAL NOT NULL,
  "discount_total" DECIMAL NOT NULL DEFAULT 0,
  "shipping_total" DECIMAL NOT NULL DEFAULT 0,
  "tax_total" DECIMAL NOT NULL DEFAULT 0,
  "total" DECIMAL NOT NULL,
  "reason" TEXT,
  "issued_at" TIMESTAMP,
  "due_on" DATE,
  "pdf_key" TEXT,
  "pdf_checksum_sha256" TEXT,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "invoice_lines" (
  "id" BIGSERIAL NOT NULL,
  "invoice_id" BIGINT NOT NULL,
  "order_item_id" BIGINT,
  "description" TEXT NOT NULL,
  "quantity" DECIMAL NOT NULL,
  "unit_price" DECIMAL NOT NULL,
  "discount_amount" DECIMAL NOT NULL DEFAULT 0,
  "tax_rate" DECIMAL NOT NULL DEFAULT 0,
  "tax_amount" DECIMAL NOT NULL DEFAULT 0,
  "line_total" DECIMAL NOT NULL,
  PRIMARY KEY ("id")
);

CREATE TABLE "reviews" (
  "id" BIGSERIAL NOT NULL,
  "order_item_id" BIGINT NOT NULL UNIQUE,
  "user_id" BIGINT NOT NULL,
  "product_id" BIGINT NOT NULL,
  "seller_id" BIGINT NOT NULL,
  "rating" INT NOT NULL,
  "seller_rating" INT,
  "title" TEXT,
  "body" TEXT,
  "status" TEXT NOT NULL DEFAULT pending,
  "seller_reply" TEXT,
  "seller_replied_at" TIMESTAMP,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "product_questions" (
  "id" BIGSERIAL NOT NULL,
  "listing_id" BIGINT NOT NULL,
  "user_id" BIGINT NOT NULL,
  "question" TEXT NOT NULL,
  "answer" TEXT,
  "answered_by_user_id" BIGINT,
  "answered_at" TIMESTAMP,
  "status" TEXT NOT NULL DEFAULT published,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "wishlist_items" (
  "user_id" BIGINT NOT NULL,
  "product_id" BIGINT NOT NULL,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("user_id", "product_id")
);

CREATE TABLE "product_alerts" (
  "id" BIGSERIAL NOT NULL,
  "user_id" BIGINT NOT NULL UNIQUE,
  "listing_variant_id" BIGINT NOT NULL UNIQUE,
  "type" TEXT NOT NULL UNIQUE,
  "target_price" DECIMAL,
  "notified_at" TIMESTAMP,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "tickets" (
  "id" BIGSERIAL NOT NULL,
  "ticket_number" TEXT NOT NULL DEFAULT ('TKT- UNIQUE,
  "type" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "opened_by_user_id" BIGINT NOT NULL,
  "organization_id" BIGINT,
  "seller_id" BIGINT,
  "order_id" BIGINT,
  "seller_order_id" BIGINT,
  "return_request_id" BIGINT,
  "quotation_id" BIGINT,
  "listing_id" BIGINT,
  "status" TEXT NOT NULL DEFAULT open,
  "priority" TEXT NOT NULL DEFAULT normal,
  "assigned_to_user_id" BIGINT,
  "resolution" TEXT,
  "resolved_by_user_id" BIGINT,
  "resolved_at" TIMESTAMP,
  "sla_due_at" TIMESTAMP,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "ticket_messages" (
  "id" BIGSERIAL NOT NULL,
  "ticket_id" BIGINT NOT NULL,
  "sender_user_id" BIGINT NOT NULL,
  "body" TEXT NOT NULL,
  "is_internal" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "notification_templates" (
  "id" BIGSERIAL NOT NULL,
  "code" TEXT NOT NULL UNIQUE,
  "channel" TEXT NOT NULL UNIQUE,
  "locale" TEXT NOT NULL DEFAULT en UNIQUE,
  "subject" TEXT,
  "body" TEXT NOT NULL,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "notifications" (
  "id" BIGSERIAL NOT NULL,
  "user_id" BIGINT NOT NULL,
  "channel" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "title" TEXT,
  "body" TEXT NOT NULL,
  "data" JSON NOT NULL DEFAULT {},
  "status" TEXT NOT NULL DEFAULT pending,
  "error" TEXT,
  "sent_at" TIMESTAMP,
  "read_at" TIMESTAMP,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "notification_preferences" (
  "user_id" BIGINT NOT NULL,
  "category" TEXT NOT NULL,
  "channel" TEXT NOT NULL,
  "is_enabled" BOOLEAN NOT NULL,
  PRIMARY KEY ("user_id", "category", "channel")
);

CREATE TABLE "platform_settings" (
  "value" JSON NOT NULL,
  "description" TEXT,
  "updated_by_user_id" BIGINT,
  "updated_at" TIMESTAMP NOT NULL DEFAULT now()
);

CREATE TABLE "audit_logs" (
  "id" BIGSERIAL NOT NULL,
  "actor_user_id" BIGINT,
  "action" TEXT NOT NULL,
  "entity_type" TEXT NOT NULL,
  "entity_id" TEXT NOT NULL,
  "seller_id" BIGINT,
  "organization_id" BIGINT,
  "old_values" JSON,
  "new_values" JSON,
  "ip_address" VARCHAR,
  "user_agent" TEXT,
  "request_id" TEXT,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  PRIMARY KEY ("id")
);

CREATE TABLE "outbox_events" (
  "id" BIGSERIAL NOT NULL,
  "event_type" TEXT NOT NULL,
  "aggregate_type" TEXT NOT NULL,
  "aggregate_id" TEXT NOT NULL,
  "payload" JSON NOT NULL,
  "status" TEXT NOT NULL DEFAULT pending,
  "attempts" INT NOT NULL DEFAULT 0,
  "last_error" TEXT,
  "created_at" TIMESTAMP NOT NULL DEFAULT now(),
  "published_at" TIMESTAMP,
  PRIMARY KEY ("id")
);

CREATE TABLE "webhook_events" (
  "id" BIGSERIAL NOT NULL,
  "provider" TEXT NOT NULL UNIQUE,
  "external_event_id" TEXT NOT NULL UNIQUE,
  "event_type" TEXT,
  "payload" JSON NOT NULL,
  "signature_valid" BOOLEAN NOT NULL,
  "status" TEXT NOT NULL DEFAULT received,
  "attempts" INT NOT NULL DEFAULT 0,
  "last_error" TEXT,
  "received_at" TIMESTAMP NOT NULL DEFAULT now(),
  "processed_at" TIMESTAMP,
  PRIMARY KEY ("id")
);

ALTER TABLE "tax_rates"
ADD CONSTRAINT fk_tax_rates_tax_category_id
FOREIGN KEY ("tax_category_id")
REFERENCES "tax_categories"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "users"
ADD CONSTRAINT fk_users_referred_by_user_id
FOREIGN KEY ("referred_by_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "otp_challenges"
ADD CONSTRAINT fk_otp_challenges_user_id
FOREIGN KEY ("user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "user_sessions"
ADD CONSTRAINT fk_user_sessions_user_id
FOREIGN KEY ("user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "role_permissions"
ADD CONSTRAINT fk_role_permissions_role_id
FOREIGN KEY ("role_id")
REFERENCES "roles"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "role_permissions"
ADD CONSTRAINT fk_role_permissions_permission_id
FOREIGN KEY ("permission_id")
REFERENCES "permissions"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "platform_staff"
ADD CONSTRAINT fk_platform_staff_user_id
FOREIGN KEY ("user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "platform_staff"
ADD CONSTRAINT fk_platform_staff_role_id
FOREIGN KEY ("role_id")
REFERENCES "roles"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "platform_staff"
ADD CONSTRAINT fk_platform_staff_role_scope
FOREIGN KEY ("role_scope")
REFERENCES "roles"("scope")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "organizations"
ADD CONSTRAINT fk_organizations_verified_by_user_id
FOREIGN KEY ("verified_by_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "organizations"
ADD CONSTRAINT fk_organizations_created_by_user_id
FOREIGN KEY ("created_by_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "organization_branches"
ADD CONSTRAINT fk_organization_branches_organization_id
FOREIGN KEY ("organization_id")
REFERENCES "organizations"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "organization_members"
ADD CONSTRAINT fk_organization_members_organization_id
FOREIGN KEY ("organization_id")
REFERENCES "organizations"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "organization_members"
ADD CONSTRAINT fk_organization_members_user_id
FOREIGN KEY ("user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "organization_members"
ADD CONSTRAINT fk_organization_members_role_id
FOREIGN KEY ("role_id")
REFERENCES "roles"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "organization_members"
ADD CONSTRAINT fk_organization_members_role_scope
FOREIGN KEY ("role_scope")
REFERENCES "roles"("scope")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "organization_members"
ADD CONSTRAINT fk_organization_members_branch_id
FOREIGN KEY ("branch_id")
REFERENCES "organization_branches"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "organization_members"
ADD CONSTRAINT fk_organization_members_organization_id
FOREIGN KEY ("organization_id")
REFERENCES "organization_branches"("organization_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "addresses"
ADD CONSTRAINT fk_addresses_user_id
FOREIGN KEY ("user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "addresses"
ADD CONSTRAINT fk_addresses_organization_id
FOREIGN KEY ("organization_id")
REFERENCES "organizations"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "addresses"
ADD CONSTRAINT fk_addresses_branch_id
FOREIGN KEY ("branch_id")
REFERENCES "organization_branches"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "addresses"
ADD CONSTRAINT fk_addresses_organization_id
FOREIGN KEY ("organization_id")
REFERENCES "organization_branches"("organization_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "approval_policies"
ADD CONSTRAINT fk_approval_policies_organization_id
FOREIGN KEY ("organization_id")
REFERENCES "organizations"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "approval_policies"
ADD CONSTRAINT fk_approval_policies_created_by_user_id
FOREIGN KEY ("created_by_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "approval_policy_steps"
ADD CONSTRAINT fk_approval_policy_steps_policy_id
FOREIGN KEY ("policy_id")
REFERENCES "approval_policies"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "approval_policy_steps"
ADD CONSTRAINT fk_approval_policy_steps_approver_user_id
FOREIGN KEY ("approver_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "approval_delegations"
ADD CONSTRAINT fk_approval_delegations_organization_id
FOREIGN KEY ("organization_id")
REFERENCES "organizations"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "approval_delegations"
ADD CONSTRAINT fk_approval_delegations_organization_id
FOREIGN KEY ("organization_id")
REFERENCES "organization_members"("organization_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "approval_delegations"
ADD CONSTRAINT fk_approval_delegations_from_user_id
FOREIGN KEY ("from_user_id")
REFERENCES "organization_members"("user_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "approval_delegations"
ADD CONSTRAINT fk_approval_delegations_to_user_id
FOREIGN KEY ("to_user_id")
REFERENCES "organization_members"("user_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "sellers"
ADD CONSTRAINT fk_sellers_created_by_user_id
FOREIGN KEY ("created_by_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "seller_members"
ADD CONSTRAINT fk_seller_members_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "sellers"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "seller_members"
ADD CONSTRAINT fk_seller_members_user_id
FOREIGN KEY ("user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "seller_members"
ADD CONSTRAINT fk_seller_members_role_id
FOREIGN KEY ("role_id")
REFERENCES "roles"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "seller_members"
ADD CONSTRAINT fk_seller_members_role_scope
FOREIGN KEY ("role_scope")
REFERENCES "roles"("scope")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "seller_verifications"
ADD CONSTRAINT fk_seller_verifications_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "sellers"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "seller_verifications"
ADD CONSTRAINT fk_seller_verifications_submitted_by_user_id
FOREIGN KEY ("submitted_by_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "seller_verifications"
ADD CONSTRAINT fk_seller_verifications_reviewed_by_user_id
FOREIGN KEY ("reviewed_by_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "seller_payout_methods"
ADD CONSTRAINT fk_seller_payout_methods_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "sellers"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "seller_payout_methods"
ADD CONSTRAINT fk_seller_payout_methods_verified_by_user_id
FOREIGN KEY ("verified_by_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "seller_policies"
ADD CONSTRAINT fk_seller_policies_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "sellers"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "seller_policies"
ADD CONSTRAINT fk_seller_policies_created_by_user_id
FOREIGN KEY ("created_by_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "invitations"
ADD CONSTRAINT fk_invitations_organization_id
FOREIGN KEY ("organization_id")
REFERENCES "organizations"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "invitations"
ADD CONSTRAINT fk_invitations_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "sellers"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "invitations"
ADD CONSTRAINT fk_invitations_invited_by_user_id
FOREIGN KEY ("invited_by_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "invitations"
ADD CONSTRAINT fk_invitations_accepted_by_user_id
FOREIGN KEY ("accepted_by_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "invitations"
ADD CONSTRAINT fk_invitations_role_id
FOREIGN KEY ("role_id")
REFERENCES "roles"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "invitations"
ADD CONSTRAINT fk_invitations_role_scope
FOREIGN KEY ("role_scope")
REFERENCES "roles"("scope")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "categories"
ADD CONSTRAINT fk_categories_parent_id
FOREIGN KEY ("parent_id")
REFERENCES "categories"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "attribute_options"
ADD CONSTRAINT fk_attribute_options_attribute_id
FOREIGN KEY ("attribute_id")
REFERENCES "attributes"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "category_attributes"
ADD CONSTRAINT fk_category_attributes_category_id
FOREIGN KEY ("category_id")
REFERENCES "categories"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "category_attributes"
ADD CONSTRAINT fk_category_attributes_attribute_id
FOREIGN KEY ("attribute_id")
REFERENCES "attributes"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "products"
ADD CONSTRAINT fk_products_category_id
FOREIGN KEY ("category_id")
REFERENCES "categories"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "products"
ADD CONSTRAINT fk_products_brand_id
FOREIGN KEY ("brand_id")
REFERENCES "brands"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "products"
ADD CONSTRAINT fk_products_tax_category_id
FOREIGN KEY ("tax_category_id")
REFERENCES "tax_categories"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "products"
ADD CONSTRAINT fk_products_submitted_by_seller_id
FOREIGN KEY ("submitted_by_seller_id")
REFERENCES "sellers"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "products"
ADD CONSTRAINT fk_products_reviewed_by_user_id
FOREIGN KEY ("reviewed_by_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "product_variants"
ADD CONSTRAINT fk_product_variants_product_id
FOREIGN KEY ("product_id")
REFERENCES "products"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "product_attribute_values"
ADD CONSTRAINT fk_product_attribute_values_product_id
FOREIGN KEY ("product_id")
REFERENCES "products"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "product_attribute_values"
ADD CONSTRAINT fk_product_attribute_values_attribute_id
FOREIGN KEY ("attribute_id")
REFERENCES "attributes"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "product_attribute_values"
ADD CONSTRAINT fk_product_attribute_values_variant_id
FOREIGN KEY ("variant_id")
REFERENCES "product_variants"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "product_attribute_values"
ADD CONSTRAINT fk_product_attribute_values_product_id
FOREIGN KEY ("product_id")
REFERENCES "product_variants"("product_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "product_attribute_values"
ADD CONSTRAINT fk_product_attribute_values_option_id
FOREIGN KEY ("option_id")
REFERENCES "attribute_options"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "product_attribute_values"
ADD CONSTRAINT fk_product_attribute_values_attribute_id
FOREIGN KEY ("attribute_id")
REFERENCES "attribute_options"("attribute_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "product_media"
ADD CONSTRAINT fk_product_media_product_id
FOREIGN KEY ("product_id")
REFERENCES "products"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "product_media"
ADD CONSTRAINT fk_product_media_variant_id
FOREIGN KEY ("variant_id")
REFERENCES "product_variants"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "product_media"
ADD CONSTRAINT fk_product_media_product_id
FOREIGN KEY ("product_id")
REFERENCES "product_variants"("product_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "listings"
ADD CONSTRAINT fk_listings_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "sellers"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "listings"
ADD CONSTRAINT fk_listings_product_id
FOREIGN KEY ("product_id")
REFERENCES "products"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "listings"
ADD CONSTRAINT fk_listings_reviewed_by_user_id
FOREIGN KEY ("reviewed_by_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "listing_variants"
ADD CONSTRAINT fk_listing_variants_unit_code
FOREIGN KEY ("unit_code")
REFERENCES "units"("code")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "listing_variants"
ADD CONSTRAINT fk_listing_variants_listing_id
FOREIGN KEY ("listing_id")
REFERENCES "listings"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "listing_variants"
ADD CONSTRAINT fk_listing_variants_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "listings"("seller_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "listing_variants"
ADD CONSTRAINT fk_listing_variants_product_id
FOREIGN KEY ("product_id")
REFERENCES "listings"("product_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "listing_variants"
ADD CONSTRAINT fk_listing_variants_product_variant_id
FOREIGN KEY ("product_variant_id")
REFERENCES "product_variants"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "listing_variants"
ADD CONSTRAINT fk_listing_variants_product_id
FOREIGN KEY ("product_id")
REFERENCES "product_variants"("product_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "price_tiers"
ADD CONSTRAINT fk_price_tiers_listing_variant_id
FOREIGN KEY ("listing_variant_id")
REFERENCES "listing_variants"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "price_lists"
ADD CONSTRAINT fk_price_lists_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "sellers"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "price_list_organizations"
ADD CONSTRAINT fk_price_list_organizations_price_list_id
FOREIGN KEY ("price_list_id")
REFERENCES "price_lists"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "price_list_organizations"
ADD CONSTRAINT fk_price_list_organizations_organization_id
FOREIGN KEY ("organization_id")
REFERENCES "organizations"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "price_list_items"
ADD CONSTRAINT fk_price_list_items_price_list_id
FOREIGN KEY ("price_list_id")
REFERENCES "price_lists"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "price_list_items"
ADD CONSTRAINT fk_price_list_items_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "price_lists"("seller_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "price_list_items"
ADD CONSTRAINT fk_price_list_items_listing_variant_id
FOREIGN KEY ("listing_variant_id")
REFERENCES "listing_variants"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "price_list_items"
ADD CONSTRAINT fk_price_list_items_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "listing_variants"("seller_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "warehouses"
ADD CONSTRAINT fk_warehouses_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "sellers"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "inventory_levels"
ADD CONSTRAINT fk_inventory_levels_warehouse_id
FOREIGN KEY ("warehouse_id")
REFERENCES "warehouses"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "inventory_levels"
ADD CONSTRAINT fk_inventory_levels_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "warehouses"("seller_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "inventory_levels"
ADD CONSTRAINT fk_inventory_levels_listing_variant_id
FOREIGN KEY ("listing_variant_id")
REFERENCES "listing_variants"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "inventory_levels"
ADD CONSTRAINT fk_inventory_levels_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "listing_variants"("seller_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "suppliers"
ADD CONSTRAINT fk_suppliers_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "sellers"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "supplier_purchase_orders"
ADD CONSTRAINT fk_supplier_purchase_orders_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "sellers"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "supplier_purchase_orders"
ADD CONSTRAINT fk_supplier_purchase_orders_currency_code
FOREIGN KEY ("currency_code")
REFERENCES "currencies"("code")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "supplier_purchase_orders"
ADD CONSTRAINT fk_supplier_purchase_orders_created_by_user_id
FOREIGN KEY ("created_by_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "supplier_purchase_orders"
ADD CONSTRAINT fk_supplier_purchase_orders_supplier_id
FOREIGN KEY ("supplier_id")
REFERENCES "suppliers"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "supplier_purchase_orders"
ADD CONSTRAINT fk_supplier_purchase_orders_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "suppliers"("seller_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "supplier_purchase_orders"
ADD CONSTRAINT fk_supplier_purchase_orders_warehouse_id
FOREIGN KEY ("warehouse_id")
REFERENCES "warehouses"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "supplier_purchase_orders"
ADD CONSTRAINT fk_supplier_purchase_orders_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "warehouses"("seller_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "supplier_purchase_order_items"
ADD CONSTRAINT fk_supplier_purchase_order_items_supplier_purchase_order_id
FOREIGN KEY ("supplier_purchase_order_id")
REFERENCES "supplier_purchase_orders"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "supplier_purchase_order_items"
ADD CONSTRAINT fk_supplier_purchase_order_items_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "supplier_purchase_orders"("seller_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "supplier_purchase_order_items"
ADD CONSTRAINT fk_supplier_purchase_order_items_listing_variant_id
FOREIGN KEY ("listing_variant_id")
REFERENCES "listing_variants"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "supplier_purchase_order_items"
ADD CONSTRAINT fk_supplier_purchase_order_items_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "listing_variants"("seller_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "goods_receipts"
ADD CONSTRAINT fk_goods_receipts_received_by_user_id
FOREIGN KEY ("received_by_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "goods_receipts"
ADD CONSTRAINT fk_goods_receipts_supplier_purchase_order_id
FOREIGN KEY ("supplier_purchase_order_id")
REFERENCES "supplier_purchase_orders"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "goods_receipts"
ADD CONSTRAINT fk_goods_receipts_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "supplier_purchase_orders"("seller_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "goods_receipt_items"
ADD CONSTRAINT fk_goods_receipt_items_goods_receipt_id
FOREIGN KEY ("goods_receipt_id")
REFERENCES "goods_receipts"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "goods_receipt_items"
ADD CONSTRAINT fk_goods_receipt_items_supplier_purchase_order_id
FOREIGN KEY ("supplier_purchase_order_id")
REFERENCES "goods_receipts"("supplier_purchase_order_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "goods_receipt_items"
ADD CONSTRAINT fk_goods_receipt_items_supplier_purchase_order_item_id
FOREIGN KEY ("supplier_purchase_order_item_id")
REFERENCES "supplier_purchase_order_items"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "goods_receipt_items"
ADD CONSTRAINT fk_goods_receipt_items_supplier_purchase_order_id
FOREIGN KEY ("supplier_purchase_order_id")
REFERENCES "supplier_purchase_order_items"("supplier_purchase_order_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "promotions"
ADD CONSTRAINT fk_promotions_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "sellers"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "promotions"
ADD CONSTRAINT fk_promotions_created_by_user_id
FOREIGN KEY ("created_by_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "promotion_targets"
ADD CONSTRAINT fk_promotion_targets_promotion_id
FOREIGN KEY ("promotion_id")
REFERENCES "promotions"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "promotion_targets"
ADD CONSTRAINT fk_promotion_targets_category_id
FOREIGN KEY ("category_id")
REFERENCES "categories"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "promotion_targets"
ADD CONSTRAINT fk_promotion_targets_product_id
FOREIGN KEY ("product_id")
REFERENCES "products"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "promotion_targets"
ADD CONSTRAINT fk_promotion_targets_listing_id
FOREIGN KEY ("listing_id")
REFERENCES "listings"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "shipping_zone_areas"
ADD CONSTRAINT fk_shipping_zone_areas_zone_id
FOREIGN KEY ("zone_id")
REFERENCES "shipping_zones"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "shipping_methods"
ADD CONSTRAINT fk_shipping_methods_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "sellers"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "shipping_methods"
ADD CONSTRAINT fk_shipping_methods_carrier_id
FOREIGN KEY ("carrier_id")
REFERENCES "carriers"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "shipping_rates"
ADD CONSTRAINT fk_shipping_rates_shipping_method_id
FOREIGN KEY ("shipping_method_id")
REFERENCES "shipping_methods"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "shipping_rates"
ADD CONSTRAINT fk_shipping_rates_zone_id
FOREIGN KEY ("zone_id")
REFERENCES "shipping_zones"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "carts"
ADD CONSTRAINT fk_carts_user_id
FOREIGN KEY ("user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "carts"
ADD CONSTRAINT fk_carts_promotion_id
FOREIGN KEY ("promotion_id")
REFERENCES "promotions"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "carts"
ADD CONSTRAINT fk_carts_organization_id
FOREIGN KEY ("organization_id")
REFERENCES "organization_members"("organization_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "carts"
ADD CONSTRAINT fk_carts_user_id
FOREIGN KEY ("user_id")
REFERENCES "organization_members"("user_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "cart_items"
ADD CONSTRAINT fk_cart_items_cart_id
FOREIGN KEY ("cart_id")
REFERENCES "carts"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "cart_items"
ADD CONSTRAINT fk_cart_items_listing_variant_id
FOREIGN KEY ("listing_variant_id")
REFERENCES "listing_variants"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "rfqs"
ADD CONSTRAINT fk_rfqs_organization_id
FOREIGN KEY ("organization_id")
REFERENCES "organizations"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "rfqs"
ADD CONSTRAINT fk_rfqs_organization_id
FOREIGN KEY ("organization_id")
REFERENCES "organization_members"("organization_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "rfqs"
ADD CONSTRAINT fk_rfqs_created_by_user_id
FOREIGN KEY ("created_by_user_id")
REFERENCES "organization_members"("user_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "rfqs"
ADD CONSTRAINT fk_rfqs_branch_id
FOREIGN KEY ("branch_id")
REFERENCES "organization_branches"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "rfqs"
ADD CONSTRAINT fk_rfqs_organization_id
FOREIGN KEY ("organization_id")
REFERENCES "organization_branches"("organization_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "rfq_addresses"
ADD CONSTRAINT fk_rfq_addresses_rfq_id
FOREIGN KEY ("rfq_id")
REFERENCES "rfqs"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "rfq_items"
ADD CONSTRAINT fk_rfq_items_rfq_id
FOREIGN KEY ("rfq_id")
REFERENCES "rfqs"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "rfq_items"
ADD CONSTRAINT fk_rfq_items_product_variant_id
FOREIGN KEY ("product_variant_id")
REFERENCES "product_variants"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "rfq_items"
ADD CONSTRAINT fk_rfq_items_unit_code
FOREIGN KEY ("unit_code")
REFERENCES "units"("code")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "rfq_sellers"
ADD CONSTRAINT fk_rfq_sellers_rfq_id
FOREIGN KEY ("rfq_id")
REFERENCES "rfqs"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "rfq_sellers"
ADD CONSTRAINT fk_rfq_sellers_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "sellers"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "quotations"
ADD CONSTRAINT fk_quotations_currency_code
FOREIGN KEY ("currency_code")
REFERENCES "currencies"("code")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "quotations"
ADD CONSTRAINT fk_quotations_created_by_user_id
FOREIGN KEY ("created_by_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "quotations"
ADD CONSTRAINT fk_quotations_decided_by_user_id
FOREIGN KEY ("decided_by_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "quotations"
ADD CONSTRAINT fk_quotations_rfq_id
FOREIGN KEY ("rfq_id")
REFERENCES "rfq_sellers"("rfq_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "quotations"
ADD CONSTRAINT fk_quotations_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "rfq_sellers"("seller_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "quotation_items"
ADD CONSTRAINT fk_quotation_items_rfq_item_id
FOREIGN KEY ("rfq_item_id")
REFERENCES "rfq_items"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "quotation_items"
ADD CONSTRAINT fk_quotation_items_unit_code
FOREIGN KEY ("unit_code")
REFERENCES "units"("code")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "quotation_items"
ADD CONSTRAINT fk_quotation_items_quotation_id
FOREIGN KEY ("quotation_id")
REFERENCES "quotations"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "quotation_items"
ADD CONSTRAINT fk_quotation_items_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "quotations"("seller_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "quotation_items"
ADD CONSTRAINT fk_quotation_items_listing_variant_id
FOREIGN KEY ("listing_variant_id")
REFERENCES "listing_variants"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "quotation_items"
ADD CONSTRAINT fk_quotation_items_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "listing_variants"("seller_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "purchase_orders"
ADD CONSTRAINT fk_purchase_orders_organization_id
FOREIGN KEY ("organization_id")
REFERENCES "organizations"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "purchase_orders"
ADD CONSTRAINT fk_purchase_orders_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "sellers"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "purchase_orders"
ADD CONSTRAINT fk_purchase_orders_currency_code
FOREIGN KEY ("currency_code")
REFERENCES "currencies"("code")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "purchase_orders"
ADD CONSTRAINT fk_purchase_orders_acknowledged_by_user_id
FOREIGN KEY ("acknowledged_by_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "purchase_orders"
ADD CONSTRAINT fk_purchase_orders_organization_id
FOREIGN KEY ("organization_id")
REFERENCES "organization_members"("organization_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "purchase_orders"
ADD CONSTRAINT fk_purchase_orders_created_by_user_id
FOREIGN KEY ("created_by_user_id")
REFERENCES "organization_members"("user_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "purchase_orders"
ADD CONSTRAINT fk_purchase_orders_branch_id
FOREIGN KEY ("branch_id")
REFERENCES "organization_branches"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "purchase_orders"
ADD CONSTRAINT fk_purchase_orders_organization_id
FOREIGN KEY ("organization_id")
REFERENCES "organization_branches"("organization_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "purchase_orders"
ADD CONSTRAINT fk_purchase_orders_quotation_id
FOREIGN KEY ("quotation_id")
REFERENCES "quotations"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "purchase_orders"
ADD CONSTRAINT fk_purchase_orders_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "quotations"("seller_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "purchase_order_addresses"
ADD CONSTRAINT fk_purchase_order_addresses_purchase_order_id
FOREIGN KEY ("purchase_order_id")
REFERENCES "purchase_orders"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "purchase_order_items"
ADD CONSTRAINT fk_purchase_order_items_unit_code
FOREIGN KEY ("unit_code")
REFERENCES "units"("code")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "purchase_order_items"
ADD CONSTRAINT fk_purchase_order_items_purchase_order_id
FOREIGN KEY ("purchase_order_id")
REFERENCES "purchase_orders"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "purchase_order_items"
ADD CONSTRAINT fk_purchase_order_items_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "purchase_orders"("seller_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "purchase_order_items"
ADD CONSTRAINT fk_purchase_order_items_listing_variant_id
FOREIGN KEY ("listing_variant_id")
REFERENCES "listing_variants"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "purchase_order_items"
ADD CONSTRAINT fk_purchase_order_items_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "listing_variants"("seller_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "approval_requests"
ADD CONSTRAINT fk_approval_requests_requested_by_user_id
FOREIGN KEY ("requested_by_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "approval_requests"
ADD CONSTRAINT fk_approval_requests_purchase_order_id
FOREIGN KEY ("purchase_order_id")
REFERENCES "purchase_orders"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "approval_requests"
ADD CONSTRAINT fk_approval_requests_organization_id
FOREIGN KEY ("organization_id")
REFERENCES "purchase_orders"("organization_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "approval_requests"
ADD CONSTRAINT fk_approval_requests_policy_id
FOREIGN KEY ("policy_id")
REFERENCES "approval_policies"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "approval_requests"
ADD CONSTRAINT fk_approval_requests_organization_id
FOREIGN KEY ("organization_id")
REFERENCES "approval_policies"("organization_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "approval_decisions"
ADD CONSTRAINT fk_approval_decisions_approval_request_id
FOREIGN KEY ("approval_request_id")
REFERENCES "approval_requests"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "approval_decisions"
ADD CONSTRAINT fk_approval_decisions_approver_user_id
FOREIGN KEY ("approver_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "approval_decisions"
ADD CONSTRAINT fk_approval_decisions_on_behalf_of_user_id
FOREIGN KEY ("on_behalf_of_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "orders"
ADD CONSTRAINT fk_orders_buyer_user_id
FOREIGN KEY ("buyer_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "orders"
ADD CONSTRAINT fk_orders_currency_code
FOREIGN KEY ("currency_code")
REFERENCES "currencies"("code")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "orders"
ADD CONSTRAINT fk_orders_organization_id
FOREIGN KEY ("organization_id")
REFERENCES "organization_members"("organization_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "orders"
ADD CONSTRAINT fk_orders_buyer_user_id
FOREIGN KEY ("buyer_user_id")
REFERENCES "organization_members"("user_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "orders"
ADD CONSTRAINT fk_orders_branch_id
FOREIGN KEY ("branch_id")
REFERENCES "organization_branches"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "orders"
ADD CONSTRAINT fk_orders_organization_id
FOREIGN KEY ("organization_id")
REFERENCES "organization_branches"("organization_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "order_addresses"
ADD CONSTRAINT fk_order_addresses_order_id
FOREIGN KEY ("order_id")
REFERENCES "orders"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "seller_orders"
ADD CONSTRAINT fk_seller_orders_order_id
FOREIGN KEY ("order_id")
REFERENCES "orders"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "seller_orders"
ADD CONSTRAINT fk_seller_orders_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "sellers"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "seller_orders"
ADD CONSTRAINT fk_seller_orders_shipping_method_id
FOREIGN KEY ("shipping_method_id")
REFERENCES "shipping_methods"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "seller_orders"
ADD CONSTRAINT fk_seller_orders_warehouse_id
FOREIGN KEY ("warehouse_id")
REFERENCES "warehouses"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "seller_orders"
ADD CONSTRAINT fk_seller_orders_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "warehouses"("seller_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "seller_orders"
ADD CONSTRAINT fk_seller_orders_purchase_order_id
FOREIGN KEY ("purchase_order_id")
REFERENCES "purchase_orders"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "seller_orders"
ADD CONSTRAINT fk_seller_orders_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "purchase_orders"("seller_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "seller_orders"
ADD CONSTRAINT fk_seller_orders_return_policy_id
FOREIGN KEY ("return_policy_id")
REFERENCES "seller_policies"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "seller_orders"
ADD CONSTRAINT fk_seller_orders_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "seller_policies"("seller_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "order_items"
ADD CONSTRAINT fk_order_items_unit_code
FOREIGN KEY ("unit_code")
REFERENCES "units"("code")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "order_items"
ADD CONSTRAINT fk_order_items_seller_order_id
FOREIGN KEY ("seller_order_id")
REFERENCES "seller_orders"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "order_items"
ADD CONSTRAINT fk_order_items_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "seller_orders"("seller_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "order_items"
ADD CONSTRAINT fk_order_items_listing_variant_id
FOREIGN KEY ("listing_variant_id")
REFERENCES "listing_variants"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "order_items"
ADD CONSTRAINT fk_order_items_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "listing_variants"("seller_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "order_promotions"
ADD CONSTRAINT fk_order_promotions_order_id
FOREIGN KEY ("order_id")
REFERENCES "orders"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "order_promotions"
ADD CONSTRAINT fk_order_promotions_promotion_id
FOREIGN KEY ("promotion_id")
REFERENCES "promotions"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "order_promotions"
ADD CONSTRAINT fk_order_promotions_seller_order_id
FOREIGN KEY ("seller_order_id")
REFERENCES "seller_orders"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "order_promotions"
ADD CONSTRAINT fk_order_promotions_order_id
FOREIGN KEY ("order_id")
REFERENCES "seller_orders"("order_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "order_status_events"
ADD CONSTRAINT fk_order_status_events_order_id
FOREIGN KEY ("order_id")
REFERENCES "orders"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "order_status_events"
ADD CONSTRAINT fk_order_status_events_actor_user_id
FOREIGN KEY ("actor_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "order_status_events"
ADD CONSTRAINT fk_order_status_events_seller_order_id
FOREIGN KEY ("seller_order_id")
REFERENCES "seller_orders"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "order_status_events"
ADD CONSTRAINT fk_order_status_events_order_id
FOREIGN KEY ("order_id")
REFERENCES "seller_orders"("order_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "cancellation_requests"
ADD CONSTRAINT fk_cancellation_requests_order_item_id
FOREIGN KEY ("order_item_id")
REFERENCES "order_items"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "cancellation_requests"
ADD CONSTRAINT fk_cancellation_requests_requested_by_user_id
FOREIGN KEY ("requested_by_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "cancellation_requests"
ADD CONSTRAINT fk_cancellation_requests_decided_by_user_id
FOREIGN KEY ("decided_by_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "stock_movements"
ADD CONSTRAINT fk_stock_movements_order_item_id
FOREIGN KEY ("order_item_id")
REFERENCES "order_items"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "stock_movements"
ADD CONSTRAINT fk_stock_movements_goods_receipt_item_id
FOREIGN KEY ("goods_receipt_item_id")
REFERENCES "goods_receipt_items"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "stock_movements"
ADD CONSTRAINT fk_stock_movements_created_by_user_id
FOREIGN KEY ("created_by_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "stock_movements"
ADD CONSTRAINT fk_stock_movements_warehouse_id
FOREIGN KEY ("warehouse_id")
REFERENCES "warehouses"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "stock_movements"
ADD CONSTRAINT fk_stock_movements_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "warehouses"("seller_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "stock_movements"
ADD CONSTRAINT fk_stock_movements_listing_variant_id
FOREIGN KEY ("listing_variant_id")
REFERENCES "listing_variants"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "stock_movements"
ADD CONSTRAINT fk_stock_movements_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "listing_variants"("seller_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "payments"
ADD CONSTRAINT fk_payments_order_id
FOREIGN KEY ("order_id")
REFERENCES "orders"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "payments"
ADD CONSTRAINT fk_payments_payer_user_id
FOREIGN KEY ("payer_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "payments"
ADD CONSTRAINT fk_payments_currency_code
FOREIGN KEY ("currency_code")
REFERENCES "currencies"("code")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "payments"
ADD CONSTRAINT fk_payments_seller_order_id
FOREIGN KEY ("seller_order_id")
REFERENCES "seller_orders"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "payments"
ADD CONSTRAINT fk_payments_order_id
FOREIGN KEY ("order_id")
REFERENCES "seller_orders"("order_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "shipments"
ADD CONSTRAINT fk_shipments_seller_order_id
FOREIGN KEY ("seller_order_id")
REFERENCES "seller_orders"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "shipments"
ADD CONSTRAINT fk_shipments_carrier_id
FOREIGN KEY ("carrier_id")
REFERENCES "carriers"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "shipment_items"
ADD CONSTRAINT fk_shipment_items_shipment_id
FOREIGN KEY ("shipment_id")
REFERENCES "shipments"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "shipment_items"
ADD CONSTRAINT fk_shipment_items_seller_order_id
FOREIGN KEY ("seller_order_id")
REFERENCES "shipments"("seller_order_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "shipment_items"
ADD CONSTRAINT fk_shipment_items_order_item_id
FOREIGN KEY ("order_item_id")
REFERENCES "order_items"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "shipment_items"
ADD CONSTRAINT fk_shipment_items_seller_order_id
FOREIGN KEY ("seller_order_id")
REFERENCES "order_items"("seller_order_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "shipment_events"
ADD CONSTRAINT fk_shipment_events_shipment_id
FOREIGN KEY ("shipment_id")
REFERENCES "shipments"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "return_requests"
ADD CONSTRAINT fk_return_requests_seller_order_id
FOREIGN KEY ("seller_order_id")
REFERENCES "seller_orders"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "return_requests"
ADD CONSTRAINT fk_return_requests_requested_by_user_id
FOREIGN KEY ("requested_by_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "return_requests"
ADD CONSTRAINT fk_return_requests_decided_by_user_id
FOREIGN KEY ("decided_by_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "return_requests"
ADD CONSTRAINT fk_return_requests_return_carrier_id
FOREIGN KEY ("return_carrier_id")
REFERENCES "carriers"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "return_requests"
ADD CONSTRAINT fk_return_requests_replacement_shipment_id
FOREIGN KEY ("replacement_shipment_id")
REFERENCES "shipments"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "return_requests"
ADD CONSTRAINT fk_return_requests_seller_order_id
FOREIGN KEY ("seller_order_id")
REFERENCES "shipments"("seller_order_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "return_items"
ADD CONSTRAINT fk_return_items_inspected_by_user_id
FOREIGN KEY ("inspected_by_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "return_items"
ADD CONSTRAINT fk_return_items_return_request_id
FOREIGN KEY ("return_request_id")
REFERENCES "return_requests"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "return_items"
ADD CONSTRAINT fk_return_items_seller_order_id
FOREIGN KEY ("seller_order_id")
REFERENCES "return_requests"("seller_order_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "return_items"
ADD CONSTRAINT fk_return_items_order_item_id
FOREIGN KEY ("order_item_id")
REFERENCES "order_items"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "return_items"
ADD CONSTRAINT fk_return_items_seller_order_id
FOREIGN KEY ("seller_order_id")
REFERENCES "order_items"("seller_order_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "refunds"
ADD CONSTRAINT fk_refunds_cancellation_request_id
FOREIGN KEY ("cancellation_request_id")
REFERENCES "cancellation_requests"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "refunds"
ADD CONSTRAINT fk_refunds_currency_code
FOREIGN KEY ("currency_code")
REFERENCES "currencies"("code")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "refunds"
ADD CONSTRAINT fk_refunds_requested_by_user_id
FOREIGN KEY ("requested_by_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "refunds"
ADD CONSTRAINT fk_refunds_approved_by_user_id
FOREIGN KEY ("approved_by_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "refunds"
ADD CONSTRAINT fk_refunds_payment_id
FOREIGN KEY ("payment_id")
REFERENCES "payments"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "refunds"
ADD CONSTRAINT fk_refunds_order_id
FOREIGN KEY ("order_id")
REFERENCES "payments"("order_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "refunds"
ADD CONSTRAINT fk_refunds_seller_order_id
FOREIGN KEY ("seller_order_id")
REFERENCES "seller_orders"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "refunds"
ADD CONSTRAINT fk_refunds_order_id
FOREIGN KEY ("order_id")
REFERENCES "seller_orders"("order_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "refunds"
ADD CONSTRAINT fk_refunds_return_request_id
FOREIGN KEY ("return_request_id")
REFERENCES "return_requests"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "refunds"
ADD CONSTRAINT fk_refunds_seller_order_id
FOREIGN KEY ("seller_order_id")
REFERENCES "return_requests"("seller_order_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "commission_rules"
ADD CONSTRAINT fk_commission_rules_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "sellers"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "commission_rules"
ADD CONSTRAINT fk_commission_rules_category_id
FOREIGN KEY ("category_id")
REFERENCES "categories"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "commission_rules"
ADD CONSTRAINT fk_commission_rules_created_by_user_id
FOREIGN KEY ("created_by_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "payouts"
ADD CONSTRAINT fk_payouts_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "sellers"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "payouts"
ADD CONSTRAINT fk_payouts_currency_code
FOREIGN KEY ("currency_code")
REFERENCES "currencies"("code")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "payouts"
ADD CONSTRAINT fk_payouts_requested_by_user_id
FOREIGN KEY ("requested_by_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "payouts"
ADD CONSTRAINT fk_payouts_approved_by_user_id
FOREIGN KEY ("approved_by_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "payouts"
ADD CONSTRAINT fk_payouts_payout_method_id
FOREIGN KEY ("payout_method_id")
REFERENCES "seller_payout_methods"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "payouts"
ADD CONSTRAINT fk_payouts_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "seller_payout_methods"("seller_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "seller_ledger_entries"
ADD CONSTRAINT fk_seller_ledger_entries_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "sellers"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "seller_ledger_entries"
ADD CONSTRAINT fk_seller_ledger_entries_currency_code
FOREIGN KEY ("currency_code")
REFERENCES "currencies"("code")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "seller_ledger_entries"
ADD CONSTRAINT fk_seller_ledger_entries_refund_id
FOREIGN KEY ("refund_id")
REFERENCES "refunds"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "seller_ledger_entries"
ADD CONSTRAINT fk_seller_ledger_entries_created_by_user_id
FOREIGN KEY ("created_by_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "seller_ledger_entries"
ADD CONSTRAINT fk_seller_ledger_entries_seller_order_id
FOREIGN KEY ("seller_order_id")
REFERENCES "seller_orders"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "seller_ledger_entries"
ADD CONSTRAINT fk_seller_ledger_entries_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "seller_orders"("seller_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "seller_ledger_entries"
ADD CONSTRAINT fk_seller_ledger_entries_payout_id
FOREIGN KEY ("payout_id")
REFERENCES "payouts"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "seller_ledger_entries"
ADD CONSTRAINT fk_seller_ledger_entries_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "payouts"("seller_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "credit_accounts"
ADD CONSTRAINT fk_credit_accounts_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "sellers"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "credit_accounts"
ADD CONSTRAINT fk_credit_accounts_organization_id
FOREIGN KEY ("organization_id")
REFERENCES "organizations"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "credit_accounts"
ADD CONSTRAINT fk_credit_accounts_currency_code
FOREIGN KEY ("currency_code")
REFERENCES "currencies"("code")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "credit_accounts"
ADD CONSTRAINT fk_credit_accounts_approved_by_user_id
FOREIGN KEY ("approved_by_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "receivables"
ADD CONSTRAINT fk_receivables_credit_account_id
FOREIGN KEY ("credit_account_id")
REFERENCES "credit_accounts"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "receivables"
ADD CONSTRAINT fk_receivables_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "credit_accounts"("seller_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "receivables"
ADD CONSTRAINT fk_receivables_seller_order_id
FOREIGN KEY ("seller_order_id")
REFERENCES "seller_orders"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "receivables"
ADD CONSTRAINT fk_receivables_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "seller_orders"("seller_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "wallet_transactions"
ADD CONSTRAINT fk_wallet_transactions_user_id
FOREIGN KEY ("user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "wallet_transactions"
ADD CONSTRAINT fk_wallet_transactions_currency_code
FOREIGN KEY ("currency_code")
REFERENCES "currencies"("code")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "wallet_transactions"
ADD CONSTRAINT fk_wallet_transactions_refund_id
FOREIGN KEY ("refund_id")
REFERENCES "refunds"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "wallet_transactions"
ADD CONSTRAINT fk_wallet_transactions_payment_id
FOREIGN KEY ("payment_id")
REFERENCES "payments"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "loyalty_transactions"
ADD CONSTRAINT fk_loyalty_transactions_user_id
FOREIGN KEY ("user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "loyalty_transactions"
ADD CONSTRAINT fk_loyalty_transactions_order_id
FOREIGN KEY ("order_id")
REFERENCES "orders"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "documents"
ADD CONSTRAINT fk_documents_document_type_code
FOREIGN KEY ("document_type_code")
REFERENCES "document_types"("code")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "documents"
ADD CONSTRAINT fk_documents_user_id
FOREIGN KEY ("user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "documents"
ADD CONSTRAINT fk_documents_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "sellers"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "documents"
ADD CONSTRAINT fk_documents_organization_id
FOREIGN KEY ("organization_id")
REFERENCES "organizations"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "documents"
ADD CONSTRAINT fk_documents_product_id
FOREIGN KEY ("product_id")
REFERENCES "products"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "documents"
ADD CONSTRAINT fk_documents_reviewed_by_user_id
FOREIGN KEY ("reviewed_by_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "documents"
ADD CONSTRAINT fk_documents_replaces_document_id
FOREIGN KEY ("replaces_document_id")
REFERENCES "documents"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "documents"
ADD CONSTRAINT fk_documents_uploaded_by_user_id
FOREIGN KEY ("uploaded_by_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "document_sequences"
ADD CONSTRAINT fk_document_sequences_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "sellers"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "invoices"
ADD CONSTRAINT fk_invoices_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "sellers"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "invoices"
ADD CONSTRAINT fk_invoices_currency_code
FOREIGN KEY ("currency_code")
REFERENCES "currencies"("code")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "invoices"
ADD CONSTRAINT fk_invoices_seller_order_id
FOREIGN KEY ("seller_order_id")
REFERENCES "seller_orders"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "invoices"
ADD CONSTRAINT fk_invoices_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "seller_orders"("seller_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "invoices"
ADD CONSTRAINT fk_invoices_original_invoice_id
FOREIGN KEY ("original_invoice_id")
REFERENCES "invoices"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "invoices"
ADD CONSTRAINT fk_invoices_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "invoices"("seller_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "invoice_lines"
ADD CONSTRAINT fk_invoice_lines_invoice_id
FOREIGN KEY ("invoice_id")
REFERENCES "invoices"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "invoice_lines"
ADD CONSTRAINT fk_invoice_lines_order_item_id
FOREIGN KEY ("order_item_id")
REFERENCES "order_items"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "reviews"
ADD CONSTRAINT fk_reviews_order_item_id
FOREIGN KEY ("order_item_id")
REFERENCES "order_items"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "reviews"
ADD CONSTRAINT fk_reviews_user_id
FOREIGN KEY ("user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "reviews"
ADD CONSTRAINT fk_reviews_product_id
FOREIGN KEY ("product_id")
REFERENCES "products"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "reviews"
ADD CONSTRAINT fk_reviews_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "sellers"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "product_questions"
ADD CONSTRAINT fk_product_questions_listing_id
FOREIGN KEY ("listing_id")
REFERENCES "listings"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "product_questions"
ADD CONSTRAINT fk_product_questions_user_id
FOREIGN KEY ("user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "product_questions"
ADD CONSTRAINT fk_product_questions_answered_by_user_id
FOREIGN KEY ("answered_by_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "wishlist_items"
ADD CONSTRAINT fk_wishlist_items_user_id
FOREIGN KEY ("user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "wishlist_items"
ADD CONSTRAINT fk_wishlist_items_product_id
FOREIGN KEY ("product_id")
REFERENCES "products"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "product_alerts"
ADD CONSTRAINT fk_product_alerts_user_id
FOREIGN KEY ("user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "product_alerts"
ADD CONSTRAINT fk_product_alerts_listing_variant_id
FOREIGN KEY ("listing_variant_id")
REFERENCES "listing_variants"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "tickets"
ADD CONSTRAINT fk_tickets_opened_by_user_id
FOREIGN KEY ("opened_by_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "tickets"
ADD CONSTRAINT fk_tickets_organization_id
FOREIGN KEY ("organization_id")
REFERENCES "organizations"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "tickets"
ADD CONSTRAINT fk_tickets_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "sellers"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "tickets"
ADD CONSTRAINT fk_tickets_order_id
FOREIGN KEY ("order_id")
REFERENCES "orders"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "tickets"
ADD CONSTRAINT fk_tickets_seller_order_id
FOREIGN KEY ("seller_order_id")
REFERENCES "seller_orders"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "tickets"
ADD CONSTRAINT fk_tickets_return_request_id
FOREIGN KEY ("return_request_id")
REFERENCES "return_requests"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "tickets"
ADD CONSTRAINT fk_tickets_quotation_id
FOREIGN KEY ("quotation_id")
REFERENCES "quotations"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "tickets"
ADD CONSTRAINT fk_tickets_listing_id
FOREIGN KEY ("listing_id")
REFERENCES "listings"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "tickets"
ADD CONSTRAINT fk_tickets_assigned_to_user_id
FOREIGN KEY ("assigned_to_user_id")
REFERENCES "platform_staff"("user_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "tickets"
ADD CONSTRAINT fk_tickets_resolved_by_user_id
FOREIGN KEY ("resolved_by_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "tickets"
ADD CONSTRAINT fk_tickets_order_id
FOREIGN KEY ("order_id")
REFERENCES "seller_orders"("order_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "tickets"
ADD CONSTRAINT fk_tickets_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "seller_orders"("seller_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "tickets"
ADD CONSTRAINT fk_tickets_seller_order_id
FOREIGN KEY ("seller_order_id")
REFERENCES "return_requests"("seller_order_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "tickets"
ADD CONSTRAINT fk_tickets_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "quotations"("seller_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "tickets"
ADD CONSTRAINT fk_tickets_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "listings"("seller_id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "ticket_messages"
ADD CONSTRAINT fk_ticket_messages_ticket_id
FOREIGN KEY ("ticket_id")
REFERENCES "tickets"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "ticket_messages"
ADD CONSTRAINT fk_ticket_messages_sender_user_id
FOREIGN KEY ("sender_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "notifications"
ADD CONSTRAINT fk_notifications_user_id
FOREIGN KEY ("user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "notification_preferences"
ADD CONSTRAINT fk_notification_preferences_user_id
FOREIGN KEY ("user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "platform_settings"
ADD CONSTRAINT fk_platform_settings_updated_by_user_id
FOREIGN KEY ("updated_by_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "audit_logs"
ADD CONSTRAINT fk_audit_logs_actor_user_id
FOREIGN KEY ("actor_user_id")
REFERENCES "users"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "audit_logs"
ADD CONSTRAINT fk_audit_logs_seller_id
FOREIGN KEY ("seller_id")
REFERENCES "sellers"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

ALTER TABLE "audit_logs"
ADD CONSTRAINT fk_audit_logs_organization_id
FOREIGN KEY ("organization_id")
REFERENCES "organizations"("id")
ON UPDATE CASCADE
ON DELETE CASCADE;

