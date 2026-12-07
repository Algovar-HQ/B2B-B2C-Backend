-- International marketplace schema
-- Direct schema definition: every column, constraint and foreign key is declared inside CREATE TABLE.
-- Money is NUMERIC(20,4); currency triggers enforce per-currency minor units.
-- Seed locales, currencies, countries, country_regions and tax_jurisdictions
-- before inserting application data. Foreign keys enforce them.

BEGIN;

CREATE SEQUENCE IF NOT EXISTS order_number_seq START 1;
CREATE SEQUENCE IF NOT EXISTS ticket_number_seq START 1;

CREATE TABLE "attributes" (
  "id" BIGSERIAL NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "input_type" TEXT NOT NULL DEFAULT 'select',
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_attributes_code" UNIQUE ("code")
);

CREATE TABLE "attribute_options" (
  "id" BIGSERIAL NOT NULL,
  "attribute_id" BIGINT NOT NULL,
  "value" TEXT NOT NULL,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_attribute_options_attribute_id_value" UNIQUE ("attribute_id", "value"),
  CONSTRAINT "uq_attribute_options_id_attribute_id" UNIQUE ("id", "attribute_id"),
  CONSTRAINT "fk_attribute_options_attribute_id" FOREIGN KEY ("attribute_id") REFERENCES "attributes" ("id") ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE "brands" (
  "id" BIGSERIAL NOT NULL,
  "name" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "logo_url" TEXT,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_brands_name" UNIQUE ("name"),
  CONSTRAINT "uq_brands_slug" UNIQUE ("slug")
);

CREATE TABLE "carriers" (
  "id" BIGSERIAL NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "tracking_url_template" TEXT,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_carriers_code" UNIQUE ("code")
);

CREATE TABLE "categories" (
  "id" BIGSERIAL NOT NULL,
  "parent_id" BIGINT,
  "name" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_categories_slug" UNIQUE ("slug"),
  CONSTRAINT "chk_category_parent" CHECK (parent_id IS NULL OR parent_id <> id),
  CONSTRAINT "fk_categories_parent_id" FOREIGN KEY ("parent_id") REFERENCES "categories" ("id") ON UPDATE CASCADE ON DELETE SET NULL
);

CREATE TABLE "category_attributes" (
  "category_id" BIGINT NOT NULL,
  "attribute_id" BIGINT NOT NULL,
  "is_required" BOOLEAN NOT NULL DEFAULT false,
  "is_variant_axis" BOOLEAN NOT NULL DEFAULT false,
  "is_filterable" BOOLEAN NOT NULL DEFAULT false,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("category_id", "attribute_id"),
  CONSTRAINT "fk_category_attributes_attribute_id" FOREIGN KEY ("attribute_id") REFERENCES "attributes" ("id") ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "fk_category_attributes_category_id" FOREIGN KEY ("category_id") REFERENCES "categories" ("id") ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE "currencies" (
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "symbol" TEXT NOT NULL,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "minor_unit" INTEGER NOT NULL DEFAULT 2,
  "is_base" BOOLEAN NOT NULL DEFAULT false,
  PRIMARY KEY ("code"),
  CONSTRAINT "chk_currencies_code" CHECK ("code" ~ '^[A-Z]{3}$'),
  CONSTRAINT "chk_currencies_minor_unit" CHECK ("minor_unit" BETWEEN 0 AND 4)
);

CREATE TABLE "exchange_rates" (
  "id" BIGSERIAL NOT NULL,
  "base_currency_code" TEXT NOT NULL,
  "quote_currency_code" TEXT NOT NULL,
  "rate" NUMERIC(20,10) NOT NULL,
  "effective_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "source" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_exchange_rates_pair_time" UNIQUE ("base_currency_code", "quote_currency_code", "effective_at"),
  CONSTRAINT "chk_exchange_rates_pair" CHECK ("base_currency_code" <> "quote_currency_code"),
  CONSTRAINT "chk_exchange_rates_rate" CHECK ("rate" > 0),
  CONSTRAINT "fk_exchange_rates_base" FOREIGN KEY ("base_currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_exchange_rates_quote" FOREIGN KEY ("quote_currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "locales" (
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("code"),
  CONSTRAINT "chk_locales_code" CHECK ("code" ~ '^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$')
);

CREATE TABLE "countries" (
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "default_currency_code" TEXT NOT NULL,
  "default_locale" TEXT NOT NULL,
  "phone_code" TEXT,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("code"),
  CONSTRAINT "chk_countries_code" CHECK ("code" ~ '^[A-Z]{2}$'),
  CONSTRAINT "fk_countries_currency" FOREIGN KEY ("default_currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_countries_locale" FOREIGN KEY ("default_locale") REFERENCES "locales" ("code") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "banners" (
  "id" BIGSERIAL NOT NULL,
  "title" TEXT NOT NULL,
  "image_url" TEXT NOT NULL,
  "link_url" TEXT,
  "placement" TEXT NOT NULL DEFAULT 'home_hero',
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "starts_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "ends_at" TIMESTAMPTZ,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "country_code" TEXT,
  "locale_code" TEXT,
  PRIMARY KEY ("id"),
  CONSTRAINT "fk_banners_country" FOREIGN KEY ("country_code") REFERENCES "countries" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_banners_locale" FOREIGN KEY ("locale_code") REFERENCES "locales" ("code") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "country_regions" (
  "id" BIGSERIAL NOT NULL,
  "country_code" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "kind" TEXT NOT NULL DEFAULT 'state',
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_country_regions_code" UNIQUE ("country_code", "code"),
  CONSTRAINT "uq_country_regions_id_country" UNIQUE ("id", "country_code"),
  CONSTRAINT "chk_country_regions_kind" CHECK ("kind" IN ('state', 'province', 'region', 'county', 'district', 'emirate', 'other')),
  CONSTRAINT "fk_country_regions_country" FOREIGN KEY ("country_code") REFERENCES "countries" ("code") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "document_types" (
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "applies_to" TEXT NOT NULL,
  "is_required" BOOLEAN NOT NULL DEFAULT false,
  "has_expiry" BOOLEAN NOT NULL DEFAULT false,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "country_code" TEXT,
  PRIMARY KEY ("code"),
  CONSTRAINT "fk_document_types_country" FOREIGN KEY ("country_code") REFERENCES "countries" ("code") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "notification_templates" (
  "id" BIGSERIAL NOT NULL,
  "code" TEXT NOT NULL,
  "channel" TEXT NOT NULL,
  "locale" TEXT NOT NULL DEFAULT 'en',
  "subject" TEXT,
  "body" TEXT NOT NULL,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_notification_templates_code_channel_locale" UNIQUE ("code", "channel", "locale"),
  CONSTRAINT "fk_notification_templates_locale" FOREIGN KEY ("locale") REFERENCES "locales" ("code") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "outbox_events" (
  "id" BIGSERIAL NOT NULL,
  "event_type" TEXT NOT NULL,
  "aggregate_type" TEXT NOT NULL,
  "aggregate_id" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "last_error" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "published_at" TIMESTAMPTZ,
  PRIMARY KEY ("id"),
  CONSTRAINT "chk_outbox_status" CHECK (status IN ('pending','published','failed'))
);

CREATE TABLE "payment_providers" (
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "supports_refunds" BOOLEAN NOT NULL DEFAULT true,
  "supports_partial_refunds" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("code")
);

CREATE TABLE "payment_provider_countries" (
  "provider_code" TEXT NOT NULL,
  "country_code" TEXT NOT NULL,
  "currency_code" TEXT NOT NULL,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "min_amount" NUMERIC(20,4),
  "max_amount" NUMERIC(20,4),
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("provider_code", "country_code", "currency_code"),
  CONSTRAINT "chk_payment_provider_countries_amounts" CHECK ((min_amount IS NULL OR min_amount >= 0) AND (max_amount IS NULL OR max_amount >= 0) AND (min_amount IS NULL OR max_amount IS NULL OR min_amount <= max_amount)),
  CONSTRAINT "fk_payment_provider_countries_country" FOREIGN KEY ("country_code") REFERENCES "countries" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_payment_provider_countries_currency" FOREIGN KEY ("currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_payment_provider_countries_provider" FOREIGN KEY ("provider_code") REFERENCES "payment_providers" ("code") ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE "permissions" (
  "id" BIGSERIAL NOT NULL,
  "code" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_permissions_code" UNIQUE ("code")
);

CREATE TABLE "roles" (
  "id" BIGSERIAL NOT NULL,
  "scope" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "is_system" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_roles_scope_code" UNIQUE ("scope", "code")
);

CREATE TABLE "role_permissions" (
  "role_id" BIGINT NOT NULL,
  "permission_id" BIGINT NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("role_id", "permission_id"),
  CONSTRAINT "fk_role_permissions_permission_id" FOREIGN KEY ("permission_id") REFERENCES "permissions" ("id") ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "fk_role_permissions_role_id" FOREIGN KEY ("role_id") REFERENCES "roles" ("id") ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE "shipping_zones" (
  "id" BIGSERIAL NOT NULL,
  "name" TEXT NOT NULL,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "country_code" TEXT,
  PRIMARY KEY ("id"),
  CONSTRAINT "fk_shipping_zones_country" FOREIGN KEY ("country_code") REFERENCES "countries" ("code") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "shipping_zone_areas" (
  "zone_id" BIGINT NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "id" BIGSERIAL,
  "country_code" TEXT NOT NULL,
  "region" TEXT,
  PRIMARY KEY ("id"),
  CONSTRAINT "fk_shipping_zone_areas_country" FOREIGN KEY ("country_code") REFERENCES "countries" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_shipping_zone_areas_zone_id" FOREIGN KEY ("zone_id") REFERENCES "shipping_zones" ("id") ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE "tax_categories" (
  "id" BIGSERIAL NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_tax_categories_code" UNIQUE ("code")
);

CREATE TABLE "tax_jurisdictions" (
  "id" BIGSERIAL NOT NULL,
  "country_code" TEXT NOT NULL,
  "region_id" BIGINT,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_tax_jurisdictions_code" UNIQUE ("country_code", "code"),
  CONSTRAINT "uq_tax_jurisdictions_id_country" UNIQUE ("id", "country_code"),
  CONSTRAINT "fk_tax_jurisdictions_country" FOREIGN KEY ("country_code") REFERENCES "countries" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tax_jurisdictions_region" FOREIGN KEY ("region_id", "country_code") REFERENCES "country_regions" ("id", "country_code") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "tax_rates" (
  "id" BIGSERIAL NOT NULL,
  "tax_category_id" BIGINT NOT NULL,
  "country_code" TEXT NOT NULL,
  "rate" NUMERIC(7,6) NOT NULL,
  "valid_from" DATE NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "jurisdiction_id" BIGINT NOT NULL,
  "tax_type" TEXT NOT NULL DEFAULT 'VAT',
  "is_inclusive" BOOLEAN NOT NULL DEFAULT false,
  "reverse_charge" BOOLEAN NOT NULL DEFAULT false,
  "valid_to" DATE,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  PRIMARY KEY ("id"),
  CONSTRAINT "chk_tax_rate" CHECK (rate >= 0 AND rate <= 1),
  CONSTRAINT "chk_tax_rates_type" CHECK ("tax_type" IN ('VAT', 'GST', 'SALES_TAX', 'WITHHOLDING', 'CUSTOMS', 'OTHER')),
  CONSTRAINT "chk_tax_rates_validity" CHECK ("valid_to" IS NULL OR "valid_to" > "valid_from"),
  CONSTRAINT "fk_tax_rates_country" FOREIGN KEY ("country_code") REFERENCES "countries" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tax_rates_jurisdiction" FOREIGN KEY ("jurisdiction_id", "country_code") REFERENCES "tax_jurisdictions" ("id", "country_code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tax_rates_tax_category_id" FOREIGN KEY ("tax_category_id") REFERENCES "tax_categories" ("id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "translations" (
  "id" BIGSERIAL NOT NULL,
  "entity_type" TEXT NOT NULL,
  "entity_id" BIGINT NOT NULL,
  "locale" TEXT NOT NULL,
  "field" TEXT NOT NULL,
  "value" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_translations_entity_locale_field" UNIQUE ("entity_type", "entity_id", "locale", "field"),
  CONSTRAINT "fk_translations_locale" FOREIGN KEY ("locale") REFERENCES "locales" ("code") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "units" (
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "allows_fraction" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("code")
);

CREATE TABLE "users" (
  "id" BIGSERIAL NOT NULL,
  "email" TEXT,
  "phone" TEXT,
  "email_verified_at" TIMESTAMPTZ,
  "phone_verified_at" TIMESTAMPTZ,
  "password_hash" TEXT,
  "full_name" TEXT NOT NULL,
  "avatar_url" TEXT,
  "locale" TEXT NOT NULL DEFAULT 'en',
  "mfa_enabled" BOOLEAN NOT NULL DEFAULT false,
  "mfa_secret" TEXT,
  "referral_code" TEXT,
  "referred_by_user_id" BIGINT,
  "marketing_opt_in" BOOLEAN NOT NULL DEFAULT false,
  "terms_accepted_at" TIMESTAMPTZ,
  "last_login_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "failed_login_attempts" INTEGER NOT NULL DEFAULT 0,
  "locked_until" TIMESTAMPTZ,
  "password_changed_at" TIMESTAMPTZ,
  "country_code" TEXT,
  "phone_country_code" TEXT,
  "timezone" TEXT,
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_users_phone" UNIQUE ("phone"),
  CONSTRAINT "uq_users_referral_code" UNIQUE ("referral_code"),
  CONSTRAINT "fk_users_country" FOREIGN KEY ("country_code") REFERENCES "countries" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_users_locale" FOREIGN KEY ("locale") REFERENCES "locales" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_users_phone_country" FOREIGN KEY ("phone_country_code") REFERENCES "countries" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_users_referred_by_user_id" FOREIGN KEY ("referred_by_user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE SET NULL
);

CREATE TABLE "companies" (
  "id" BIGSERIAL NOT NULL,
  "legal_name" TEXT NOT NULL,
  "trading_name" TEXT,
  "tax_id" TEXT,
  "vat_number" TEXT,
  "trade_license_number" TEXT,
  "email" TEXT,
  "phone" TEXT,
  "is_tax_exempt" BOOLEAN NOT NULL DEFAULT false,
  "verification_status" TEXT NOT NULL DEFAULT 'pending',
  "rejection_reason" TEXT,
  "verified_by_user_id" BIGINT,
  "verified_at" TIMESTAMPTZ,
  "created_by_user_id" BIGINT NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "country_code" TEXT NOT NULL,
  "default_currency_code" TEXT NOT NULL,
  "default_locale" TEXT,
  "timezone" TEXT,
  "tax_exempt_reference" TEXT,
  "tax_exempt_until" DATE,
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_companies_id_created_by_user_id" UNIQUE ("id", "created_by_user_id"),
  CONSTRAINT "chk_company_verification_status" CHECK (verification_status IN ('pending','verified','rejected')),
  CONSTRAINT "fk_companies_country" FOREIGN KEY ("country_code") REFERENCES "countries" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_companies_created_by_user_id" FOREIGN KEY ("created_by_user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_companies_default_currency" FOREIGN KEY ("default_currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_companies_default_locale" FOREIGN KEY ("default_locale") REFERENCES "locales" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_companies_verified_by_user_id" FOREIGN KEY ("verified_by_user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE SET NULL
);

CREATE TABLE "addresses" (
  "id" BIGSERIAL NOT NULL,
  "user_id" BIGINT,
  "company_id" BIGINT,
  "label" TEXT,
  "contact_name" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "line1" TEXT NOT NULL,
  "line2" TEXT,
  "area" TEXT,
  "city" TEXT NOT NULL,
  "postal_code" TEXT,
  "country_code" TEXT NOT NULL,
  "is_default" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "region" TEXT,
  PRIMARY KEY ("id"),
  CONSTRAINT "chk_address_owner" CHECK (num_nonnulls(user_id, company_id) = 1),
  CONSTRAINT "fk_addresses_company_id" FOREIGN KEY ("company_id") REFERENCES "companies" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_addresses_country" FOREIGN KEY ("country_code") REFERENCES "countries" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_addresses_user_id" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE "mfa_backup_codes" (
  "id" BIGSERIAL NOT NULL,
  "user_id" BIGINT NOT NULL,
  "code_hash" TEXT NOT NULL,
  "used_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "fk_mfa_backup_codes_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE "notification_preferences" (
  "user_id" BIGINT NOT NULL,
  "category" TEXT NOT NULL,
  "channel" TEXT NOT NULL,
  "is_enabled" BOOLEAN NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("user_id", "category", "channel"),
  CONSTRAINT "fk_notification_preferences_user_id" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE "notifications" (
  "id" BIGSERIAL NOT NULL,
  "user_id" BIGINT NOT NULL,
  "channel" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "title" TEXT,
  "body" TEXT NOT NULL,
  "data" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "error" TEXT,
  "sent_at" TIMESTAMPTZ,
  "read_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "chk_notification_status" CHECK (status IN ('pending','sent','failed','read')),
  CONSTRAINT "fk_notifications_user_id" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE "orders" (
  "id" BIGSERIAL NOT NULL,
  "order_number" TEXT NOT NULL DEFAULT ('ORD-' || lpad(nextval('order_number_seq')::text, 8, '0')),
  "buyer_user_id" BIGINT NOT NULL,
  "company_id" BIGINT,
  "channel" TEXT,
  "payment_method" TEXT NOT NULL,
  "currency_code" TEXT NOT NULL,
  "subtotal" NUMERIC(20,4) NOT NULL,
  "discount_total" NUMERIC(20,4) NOT NULL DEFAULT 0,
  "shipping_total" NUMERIC(20,4) NOT NULL DEFAULT 0,
  "tax_total" NUMERIC(20,4) NOT NULL DEFAULT 0,
  "grand_total" NUMERIC(20,4) NOT NULL,
  "idempotency_key" TEXT NOT NULL,
  "customer_note" TEXT,
  "placed_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "payment_due_at" TIMESTAMPTZ,
  "confirmed_at" TIMESTAMPTZ,
  "completed_at" TIMESTAMPTZ,
  "cancelled_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "status" TEXT NOT NULL DEFAULT 'pending',
  "base_currency_code" TEXT NOT NULL,
  "exchange_rate" NUMERIC(20,10) NOT NULL,
  "base_grand_total" NUMERIC(20,4) NOT NULL,
  "prices_include_tax" BOOLEAN NOT NULL DEFAULT false,
  "tax_breakdown" JSONB NOT NULL DEFAULT '[]'::jsonb,
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_orders_id_currency_code" UNIQUE ("id", "currency_code"),
  CONSTRAINT "uq_orders_idempotency_key" UNIQUE ("idempotency_key"),
  CONSTRAINT "uq_orders_order_number" UNIQUE ("order_number"),
  CONSTRAINT "chk_order_channel" CHECK (channel IS NULL OR channel IN ('b2c','b2b')),
  CONSTRAINT "chk_orders_base_fx" CHECK (("base_currency_code" IS NULL AND "exchange_rate" IS NULL AND "base_grand_total" IS NULL) OR ("base_currency_code" IS NOT NULL AND "exchange_rate" > 0 AND "base_grand_total" IS NOT NULL)),
  CONSTRAINT "chk_orders_status" CHECK (status IN ('pending','confirmed','processing','completed','cancelled','refunded','partially_refunded')),
  CONSTRAINT "chk_orders_totals" CHECK (subtotal >= 0 AND discount_total >= 0 AND shipping_total >= 0 AND tax_total >= 0 AND grand_total >= 0),
  CONSTRAINT "fk_orders_base_currency" FOREIGN KEY ("base_currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_orders_buyer_user_id" FOREIGN KEY ("buyer_user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_orders_currency_code" FOREIGN KEY ("currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tenant_orders_company_id_buyer_user_id" FOREIGN KEY ("company_id", "buyer_user_id") REFERENCES "companies" ("id", "created_by_user_id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "loyalty_transactions" (
  "id" BIGSERIAL NOT NULL,
  "user_id" BIGINT NOT NULL,
  "type" TEXT NOT NULL,
  "points" INTEGER NOT NULL,
  "order_id" BIGINT,
  "description" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "chk_loyalty_points" CHECK (points <> 0),
  CONSTRAINT "fk_loyalty_transactions_order_id" FOREIGN KEY ("order_id") REFERENCES "orders" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_loyalty_transactions_user_id" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "order_addresses" (
  "id" BIGSERIAL NOT NULL,
  "order_id" BIGINT NOT NULL,
  "type" TEXT NOT NULL,
  "contact_name" TEXT NOT NULL,
  "company_name" TEXT,
  "phone" TEXT NOT NULL,
  "line1" TEXT NOT NULL,
  "line2" TEXT,
  "area" TEXT,
  "city" TEXT NOT NULL,
  "postal_code" TEXT,
  "country_code" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "region" TEXT,
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_order_addresses_order_id_type" UNIQUE ("order_id", "type"),
  CONSTRAINT "fk_order_addresses_country" FOREIGN KEY ("country_code") REFERENCES "countries" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_order_addresses_order_id" FOREIGN KEY ("order_id") REFERENCES "orders" ("id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "otp_challenges" (
  "id" BIGSERIAL NOT NULL,
  "user_id" BIGINT,
  "identifier" TEXT NOT NULL,
  "code_hash" TEXT NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "expires_at" TIMESTAMPTZ NOT NULL,
  "consumed_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "channel" TEXT NOT NULL DEFAULT 'email',
  "purpose" TEXT NOT NULL DEFAULT 'login',
  "max_attempts" INTEGER NOT NULL DEFAULT 5,
  "ip_address" INET,
  PRIMARY KEY ("id"),
  CONSTRAINT "fk_otp_challenges_user_id" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE "platform_settings" (
  "key" TEXT NOT NULL,
  "value" JSONB NOT NULL,
  "description" TEXT,
  "updated_by_user_id" BIGINT,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("key"),
  CONSTRAINT "fk_platform_settings_updated_by_user_id" FOREIGN KEY ("updated_by_user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE SET NULL
);

CREATE TABLE "platform_staff" (
  "user_id" BIGINT NOT NULL,
  "role_id" BIGINT NOT NULL,
  "role_scope" TEXT NOT NULL DEFAULT 'platform',
  "status" TEXT NOT NULL DEFAULT 'active',
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("user_id"),
  CONSTRAINT "chk_platform_staff_status" CHECK (status IN ('active','inactive','suspended')),
  CONSTRAINT "fk_platform_staff_role_id" FOREIGN KEY ("role_id") REFERENCES "roles" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_platform_staff_user_id" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "rfqs" (
  "id" BIGSERIAL NOT NULL,
  "company_id" BIGINT NOT NULL,
  "created_by_user_id" BIGINT NOT NULL,
  "rfq_number" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "notes" TEXT,
  "needed_by" DATE,
  "closes_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "currency_code" TEXT NOT NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_rfqs_id_currency" UNIQUE ("id", "currency_code"),
  CONSTRAINT "uq_rfqs_rfq_number" UNIQUE ("rfq_number"),
  CONSTRAINT "fk_rfqs_company_id" FOREIGN KEY ("company_id") REFERENCES "companies" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_rfqs_currency" FOREIGN KEY ("currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tenant_rfqs_company_id_created_by_user_id" FOREIGN KEY ("company_id", "created_by_user_id") REFERENCES "companies" ("id", "created_by_user_id") ON UPDATE CASCADE ON DELETE RESTRICT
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
  "postal_code" TEXT,
  "country_code" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "region" TEXT,
  PRIMARY KEY ("rfq_id"),
  CONSTRAINT "fk_rfq_addresses_country" FOREIGN KEY ("country_code") REFERENCES "countries" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_rfq_addresses_rfq_id" FOREIGN KEY ("rfq_id") REFERENCES "rfqs" ("id") ON UPDATE CASCADE ON DELETE CASCADE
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
  "postal_code" TEXT,
  "country_code" TEXT NOT NULL,
  "store_name" TEXT NOT NULL,
  "store_slug" TEXT NOT NULL,
  "logo_url" TEXT,
  "banner_url" TEXT,
  "description" TEXT,
  "b2b_min_order_value" NUMERIC(20,4) NOT NULL DEFAULT 0,
  "payout_hold" BOOLEAN NOT NULL DEFAULT false,
  "terms_accepted_at" TIMESTAMPTZ,
  "approved_at" TIMESTAMPTZ,
  "created_by_user_id" BIGINT NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "region" TEXT,
  "default_currency_code" TEXT NOT NULL,
  "default_locale" TEXT,
  "timezone" TEXT,
  "b2b_min_order_currency_code" TEXT NOT NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_sellers_created_by_user_id" UNIQUE ("created_by_user_id"),
  CONSTRAINT "uq_sellers_store_slug" UNIQUE ("store_slug"),
  CONSTRAINT "fk_sellers_b2b_min_currency" FOREIGN KEY ("b2b_min_order_currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_sellers_country" FOREIGN KEY ("country_code") REFERENCES "countries" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_sellers_created_by_user_id" FOREIGN KEY ("created_by_user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_sellers_default_currency" FOREIGN KEY ("default_currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_sellers_default_locale" FOREIGN KEY ("default_locale") REFERENCES "locales" ("code") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "audit_logs" (
  "id" BIGSERIAL NOT NULL,
  "actor_user_id" BIGINT,
  "action" TEXT NOT NULL,
  "entity_type" TEXT NOT NULL,
  "entity_id" TEXT NOT NULL,
  "seller_id" BIGINT,
  "company_id" BIGINT,
  "old_values" JSONB,
  "new_values" JSONB,
  "ip_address" INET,
  "user_agent" TEXT,
  "request_id" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "fk_audit_logs_actor_user_id" FOREIGN KEY ("actor_user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT "fk_audit_logs_company_id" FOREIGN KEY ("company_id") REFERENCES "companies" ("id") ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT "fk_audit_logs_seller_id" FOREIGN KEY ("seller_id") REFERENCES "sellers" ("id") ON UPDATE CASCADE ON DELETE SET NULL
);

CREATE TABLE "commission_rules" (
  "id" BIGSERIAL NOT NULL,
  "seller_id" BIGINT,
  "category_id" BIGINT,
  "rate" NUMERIC(7,6) NOT NULL,
  "starts_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "ends_at" TIMESTAMPTZ,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_by_user_id" BIGINT NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "country_code" TEXT,
  PRIMARY KEY ("id"),
  CONSTRAINT "fk_commission_rules_category_id" FOREIGN KEY ("category_id") REFERENCES "categories" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_commission_rules_country" FOREIGN KEY ("country_code") REFERENCES "countries" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_commission_rules_created_by_user_id" FOREIGN KEY ("created_by_user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_commission_rules_seller_id" FOREIGN KEY ("seller_id") REFERENCES "sellers" ("id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "credit_accounts" (
  "id" BIGSERIAL NOT NULL,
  "seller_id" BIGINT NOT NULL,
  "company_id" BIGINT NOT NULL,
  "credit_limit" NUMERIC(20,4) NOT NULL,
  "used_amount" NUMERIC(20,4) NOT NULL DEFAULT 0,
  "payment_terms_days" INTEGER NOT NULL DEFAULT 30,
  "currency_code" TEXT NOT NULL,
  "approved_by_user_id" BIGINT,
  "approved_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_credit_accounts_id_seller_id" UNIQUE ("id", "seller_id"),
  CONSTRAINT "uq_credit_accounts_seller_id_company_id" UNIQUE ("seller_id", "company_id"),
  CONSTRAINT "chk_credit_limits" CHECK (credit_limit >= 0 AND used_amount >= 0 AND used_amount <= credit_limit),
  CONSTRAINT "fk_credit_accounts_approved_by_user_id" FOREIGN KEY ("approved_by_user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT "fk_credit_accounts_company_id" FOREIGN KEY ("company_id") REFERENCES "companies" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_credit_accounts_currency_code" FOREIGN KEY ("currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_credit_accounts_seller_id" FOREIGN KEY ("seller_id") REFERENCES "sellers" ("id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "document_sequences" (
  "seller_id" BIGINT NOT NULL,
  "document_type" TEXT NOT NULL,
  "prefix" TEXT NOT NULL,
  "padding" INTEGER NOT NULL DEFAULT 6,
  "next_number" BIGINT NOT NULL DEFAULT 1,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("seller_id", "document_type"),
  CONSTRAINT "fk_document_sequences_seller_id" FOREIGN KEY ("seller_id") REFERENCES "sellers" ("id") ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE "invitations" (
  "id" BIGSERIAL NOT NULL,
  "seller_id" BIGINT NOT NULL,
  "role_id" BIGINT NOT NULL,
  "role_scope" TEXT NOT NULL DEFAULT 'seller',
  "email" TEXT,
  "phone" TEXT,
  "token_hash" TEXT NOT NULL,
  "invited_by_user_id" BIGINT,
  "accepted_by_user_id" BIGINT,
  "accepted_at" TIMESTAMPTZ,
  "revoked_at" TIMESTAMPTZ,
  "expires_at" TIMESTAMPTZ NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_invitations_token_hash" UNIQUE ("token_hash"),
  CONSTRAINT "fk_invitations_accepted_by_user_id" FOREIGN KEY ("accepted_by_user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT "fk_invitations_invited_by_user_id" FOREIGN KEY ("invited_by_user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT "fk_invitations_role_id" FOREIGN KEY ("role_id") REFERENCES "roles" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_invitations_seller_id" FOREIGN KEY ("seller_id") REFERENCES "sellers" ("id") ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE "price_lists" (
  "id" BIGSERIAL NOT NULL,
  "seller_id" BIGINT NOT NULL,
  "name" TEXT NOT NULL,
  "priority" INTEGER NOT NULL DEFAULT 0,
  "starts_at" TIMESTAMPTZ,
  "ends_at" TIMESTAMPTZ,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "currency_code" TEXT NOT NULL,
  "country_code" TEXT,
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_price_lists_id_currency" UNIQUE ("id", "currency_code"),
  CONSTRAINT "uq_price_lists_id_seller_id" UNIQUE ("id", "seller_id"),
  CONSTRAINT "uq_price_lists_seller_id_name" UNIQUE ("seller_id", "name"),
  CONSTRAINT "fk_price_lists_country" FOREIGN KEY ("country_code") REFERENCES "countries" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_price_lists_currency" FOREIGN KEY ("currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_price_lists_seller_id" FOREIGN KEY ("seller_id") REFERENCES "sellers" ("id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "price_list_companies" (
  "price_list_id" BIGINT NOT NULL,
  "company_id" BIGINT NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("price_list_id", "company_id"),
  CONSTRAINT "fk_price_list_companies_company_id" FOREIGN KEY ("company_id") REFERENCES "companies" ("id") ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "fk_price_list_companies_price_list_id" FOREIGN KEY ("price_list_id") REFERENCES "price_lists" ("id") ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE "products" (
  "id" BIGSERIAL NOT NULL,
  "category_id" BIGINT NOT NULL,
  "brand_id" BIGINT,
  "tax_category_id" BIGINT NOT NULL,
  "name" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "description" TEXT,
  "submitted_by_seller_id" BIGINT,
  "reviewed_by_user_id" BIGINT,
  "reviewed_at" TIMESTAMPTZ,
  "review_note" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_products_slug" UNIQUE ("slug"),
  CONSTRAINT "fk_products_brand_id" FOREIGN KEY ("brand_id") REFERENCES "brands" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_products_category_id" FOREIGN KEY ("category_id") REFERENCES "categories" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_products_reviewed_by_user_id" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT "fk_products_submitted_by_seller_id" FOREIGN KEY ("submitted_by_seller_id") REFERENCES "sellers" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_products_tax_category_id" FOREIGN KEY ("tax_category_id") REFERENCES "tax_categories" ("id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "documents" (
  "id" BIGSERIAL NOT NULL,
  "document_type_code" TEXT NOT NULL,
  "user_id" BIGINT,
  "seller_id" BIGINT,
  "company_id" BIGINT,
  "product_id" BIGINT,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "reference_number" TEXT,
  "file_name" TEXT NOT NULL,
  "storage_key" TEXT NOT NULL,
  "mime_type" TEXT NOT NULL,
  "size_bytes" BIGINT NOT NULL,
  "checksum_sha256" TEXT NOT NULL,
  "issued_on" DATE,
  "expires_on" DATE,
  "reviewed_by_user_id" BIGINT,
  "reviewed_at" TIMESTAMPTZ,
  "review_note" TEXT,
  "replaces_document_id" BIGINT,
  "uploaded_by_user_id" BIGINT NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_documents_storage_key" UNIQUE ("storage_key"),
  CONSTRAINT "chk_document_owner" CHECK (num_nonnulls(user_id, seller_id, company_id, product_id) = 1),
  CONSTRAINT "chk_documents_status" CHECK ("status" IN ('pending', 'approved', 'rejected')),
  CONSTRAINT "fk_documents_company_id" FOREIGN KEY ("company_id") REFERENCES "companies" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_documents_document_type_code" FOREIGN KEY ("document_type_code") REFERENCES "document_types" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_documents_product_id" FOREIGN KEY ("product_id") REFERENCES "products" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_documents_replaces_document_id" FOREIGN KEY ("replaces_document_id") REFERENCES "documents" ("id") ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT "fk_documents_reviewed_by_user_id" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT "fk_documents_seller_id" FOREIGN KEY ("seller_id") REFERENCES "sellers" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_documents_uploaded_by_user_id" FOREIGN KEY ("uploaded_by_user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_documents_user_id" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "listings" (
  "id" BIGSERIAL NOT NULL,
  "seller_id" BIGINT NOT NULL,
  "product_id" BIGINT NOT NULL,
  "sells_b2c" BOOLEAN NOT NULL DEFAULT true,
  "sells_b2b" BOOLEAN NOT NULL DEFAULT false,
  "visibility" TEXT NOT NULL DEFAULT 'public',
  "seller_note" TEXT,
  "origin_country" TEXT,
  "warranty_months" INTEGER,
  "dispatch_days" INTEGER NOT NULL DEFAULT 1,
  "reviewed_by_user_id" BIGINT,
  "reviewed_at" TIMESTAMPTZ,
  "review_note" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_listings_id_seller_id" UNIQUE ("id", "seller_id"),
  CONSTRAINT "uq_listings_seller_id_product_id" UNIQUE ("seller_id", "product_id"),
  CONSTRAINT "fk_listings_origin_country" FOREIGN KEY ("origin_country") REFERENCES "countries" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_listings_product_id" FOREIGN KEY ("product_id") REFERENCES "products" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_listings_reviewed_by_user_id" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT "fk_listings_seller_id" FOREIGN KEY ("seller_id") REFERENCES "sellers" ("id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "product_questions" (
  "id" BIGSERIAL NOT NULL,
  "listing_id" BIGINT NOT NULL,
  "user_id" BIGINT NOT NULL,
  "question" TEXT NOT NULL,
  "answer" TEXT,
  "answered_by_user_id" BIGINT,
  "answered_at" TIMESTAMPTZ,
  "status" TEXT NOT NULL DEFAULT 'published',
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "fk_product_questions_answered_by_user_id" FOREIGN KEY ("answered_by_user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_product_questions_listing_id" FOREIGN KEY ("listing_id") REFERENCES "listings" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_product_questions_user_id" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "product_variants" (
  "id" BIGSERIAL NOT NULL,
  "product_id" BIGINT NOT NULL,
  "name" TEXT NOT NULL,
  "barcode" TEXT,
  "weight_grams" INTEGER,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "hs_code" TEXT,
  "country_of_origin_code" TEXT,
  "customs_value" NUMERIC(20,4),
  "customs_currency_code" TEXT,
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_product_variants_barcode" UNIQUE ("barcode"),
  CONSTRAINT "uq_product_variants_id_product_id" UNIQUE ("id", "product_id"),
  CONSTRAINT "uq_product_variants_product_id_name" UNIQUE ("product_id", "name"),
  CONSTRAINT "chk_product_variants_customs_value" CHECK ("customs_value" IS NULL OR "customs_value" >= 0),
  CONSTRAINT "fk_product_variants_customs_currency" FOREIGN KEY ("customs_currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_product_variants_origin" FOREIGN KEY ("country_of_origin_code") REFERENCES "countries" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_product_variants_product_id" FOREIGN KEY ("product_id") REFERENCES "products" ("id") ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE "listing_variants" (
  "id" BIGSERIAL NOT NULL,
  "listing_id" BIGINT NOT NULL,
  "seller_id" BIGINT NOT NULL,
  "product_id" BIGINT NOT NULL,
  "product_variant_id" BIGINT NOT NULL,
  "sku" TEXT NOT NULL,
  "unit_code" TEXT NOT NULL DEFAULT 'pcs',
  "retail_price" NUMERIC(20,4),
  "wholesale_price" NUMERIC(20,4),
  "compare_at_price" NUMERIC(20,4),
  "min_order_qty" NUMERIC(14,3) NOT NULL DEFAULT 1,
  "max_order_qty" NUMERIC(14,3),
  "order_increment" NUMERIC(14,3) NOT NULL DEFAULT 1,
  "track_inventory" BOOLEAN NOT NULL DEFAULT true,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "currency_code" TEXT NOT NULL,
  "tax_inclusive" BOOLEAN NOT NULL DEFAULT false,
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_listing_variants_id_currency" UNIQUE ("id", "currency_code"),
  CONSTRAINT "uq_listing_variants_id_seller_id" UNIQUE ("id", "seller_id"),
  CONSTRAINT "uq_listing_variants_listing_id_product_variant_id" UNIQUE ("listing_id", "product_variant_id"),
  CONSTRAINT "uq_listing_variants_seller_id_sku" UNIQUE ("seller_id", "sku"),
  CONSTRAINT "chk_listing_variant_prices" CHECK (retail_price IS NULL OR retail_price >= 0),
  CONSTRAINT "chk_listing_variant_qty" CHECK (min_order_qty > 0 AND order_increment > 0 AND (max_order_qty IS NULL OR max_order_qty >= min_order_qty)),
  CONSTRAINT "fk_listing_variants_currency" FOREIGN KEY ("currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_listing_variants_listing_id" FOREIGN KEY ("listing_id") REFERENCES "listings" ("id") ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "fk_listing_variants_product_variant_id" FOREIGN KEY ("product_variant_id") REFERENCES "product_variants" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_listing_variants_unit_code" FOREIGN KEY ("unit_code") REFERENCES "units" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tenant_listing_variants_listing_id_seller_id" FOREIGN KEY ("listing_id", "seller_id") REFERENCES "listings" ("id", "seller_id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tenant_listing_variants_product_variant_id_product_id" FOREIGN KEY ("product_variant_id", "product_id") REFERENCES "product_variants" ("id", "product_id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "price_list_items" (
  "id" BIGSERIAL NOT NULL,
  "price_list_id" BIGINT NOT NULL,
  "seller_id" BIGINT NOT NULL,
  "listing_variant_id" BIGINT NOT NULL,
  "min_qty" NUMERIC(14,3) NOT NULL DEFAULT 1,
  "unit_price" NUMERIC(20,4) NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "currency_code" TEXT NOT NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_price_list_items_price_list_id_listing_variant_id_min_qty" UNIQUE ("price_list_id", "listing_variant_id", "min_qty"),
  CONSTRAINT "chk_price_list_item" CHECK (min_qty > 0 AND unit_price >= 0),
  CONSTRAINT "fk_price_list_items_currency" FOREIGN KEY ("currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_price_list_items_list_currency" FOREIGN KEY ("price_list_id", "currency_code") REFERENCES "price_lists" ("id", "currency_code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_price_list_items_listing_variant_id" FOREIGN KEY ("listing_variant_id") REFERENCES "listing_variants" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_price_list_items_price_list_id" FOREIGN KEY ("price_list_id") REFERENCES "price_lists" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tenant_price_list_items_listing_variant_id_seller_id" FOREIGN KEY ("listing_variant_id", "seller_id") REFERENCES "listing_variants" ("id", "seller_id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tenant_price_list_items_price_list_id_seller_id" FOREIGN KEY ("price_list_id", "seller_id") REFERENCES "price_lists" ("id", "seller_id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "price_tiers" (
  "id" BIGSERIAL NOT NULL,
  "listing_variant_id" BIGINT NOT NULL,
  "min_qty" NUMERIC(14,3) NOT NULL,
  "unit_price" NUMERIC(20,4) NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "currency_code" TEXT NOT NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_price_tiers_listing_variant_id_min_qty" UNIQUE ("listing_variant_id", "min_qty"),
  CONSTRAINT "chk_price_tier" CHECK (min_qty > 0 AND unit_price >= 0),
  CONSTRAINT "fk_price_tiers_currency" FOREIGN KEY ("currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_price_tiers_listing_variant_id" FOREIGN KEY ("listing_variant_id") REFERENCES "listing_variants" ("id") ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "fk_price_tiers_variant_currency" FOREIGN KEY ("listing_variant_id", "currency_code") REFERENCES "listing_variants" ("id", "currency_code") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "product_alerts" (
  "id" BIGSERIAL NOT NULL,
  "user_id" BIGINT NOT NULL,
  "listing_variant_id" BIGINT NOT NULL,
  "type" TEXT NOT NULL,
  "target_price" NUMERIC(20,4),
  "notified_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_product_alerts_user_id_listing_variant_id_type" UNIQUE ("user_id", "listing_variant_id", "type"),
  CONSTRAINT "chk_alert_price" CHECK (target_price IS NULL OR target_price >= 0),
  CONSTRAINT "fk_product_alerts_listing_variant_id" FOREIGN KEY ("listing_variant_id") REFERENCES "listing_variants" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_product_alerts_user_id" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "product_attribute_values" (
  "id" BIGSERIAL NOT NULL,
  "product_id" BIGINT NOT NULL,
  "variant_id" BIGINT,
  "attribute_id" BIGINT NOT NULL,
  "option_id" BIGINT,
  "value_text" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "chk_pav_value" CHECK (num_nonnulls(option_id, value_text) = 1),
  CONSTRAINT "fk_product_attribute_values_attribute_id" FOREIGN KEY ("attribute_id") REFERENCES "attributes" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_product_attribute_values_option_id" FOREIGN KEY ("option_id") REFERENCES "attribute_options" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_product_attribute_values_product_id" FOREIGN KEY ("product_id") REFERENCES "products" ("id") ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "fk_product_attribute_values_variant_id" FOREIGN KEY ("variant_id") REFERENCES "product_variants" ("id") ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "fk_tenant_product_attribute_values_option_id_attribute_id" FOREIGN KEY ("option_id", "attribute_id") REFERENCES "attribute_options" ("id", "attribute_id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tenant_product_attribute_values_variant_id_product_id" FOREIGN KEY ("variant_id", "product_id") REFERENCES "product_variants" ("id", "product_id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "product_media" (
  "id" BIGSERIAL NOT NULL,
  "product_id" BIGINT NOT NULL,
  "variant_id" BIGINT,
  "media_type" TEXT NOT NULL DEFAULT 'image',
  "url" TEXT NOT NULL,
  "alt_text" TEXT,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "fk_product_media_product_id" FOREIGN KEY ("product_id") REFERENCES "products" ("id") ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "fk_product_media_variant_id" FOREIGN KEY ("variant_id") REFERENCES "product_variants" ("id") ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE "promotions" (
  "id" BIGSERIAL NOT NULL,
  "seller_id" BIGINT,
  "name" TEXT NOT NULL,
  "code" TEXT,
  "type" TEXT NOT NULL,
  "value" NUMERIC(14,4) NOT NULL DEFAULT 0,
  "channel" TEXT NOT NULL DEFAULT 'all',
  "min_order_amount" NUMERIC(20,4) NOT NULL DEFAULT 0,
  "max_discount_amount" NUMERIC(20,4),
  "usage_limit" INTEGER,
  "usage_limit_per_user" INTEGER,
  "is_stackable" BOOLEAN NOT NULL DEFAULT false,
  "starts_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "ends_at" TIMESTAMPTZ,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_by_user_id" BIGINT NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "currency_code" TEXT,
  "country_code" TEXT,
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_promotions_code" UNIQUE ("code"),
  CONSTRAINT "chk_promotion_type" CHECK (type IN ('percent','fixed','free_shipping')),
  CONSTRAINT "chk_promotion_values" CHECK (value >= 0 AND min_order_amount >= 0),
  CONSTRAINT "chk_promotions_currency" CHECK ("currency_code" IS NOT NULL OR ("type" = 'percent' AND "min_order_amount" = 0 AND "max_discount_amount" IS NULL)),
  CONSTRAINT "fk_promotions_country" FOREIGN KEY ("country_code") REFERENCES "countries" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_promotions_created_by_user_id" FOREIGN KEY ("created_by_user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_promotions_currency" FOREIGN KEY ("currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_promotions_seller_id" FOREIGN KEY ("seller_id") REFERENCES "sellers" ("id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "carts" (
  "id" BIGSERIAL NOT NULL,
  "user_id" BIGINT NOT NULL,
  "company_id" BIGINT,
  "promotion_id" BIGINT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "currency_code" TEXT NOT NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_carts_id_currency" UNIQUE ("id", "currency_code"),
  CONSTRAINT "fk_carts_currency" FOREIGN KEY ("currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_carts_promotion_id" FOREIGN KEY ("promotion_id") REFERENCES "promotions" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_carts_user_id" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tenant_carts_company_id_user_id" FOREIGN KEY ("company_id", "user_id") REFERENCES "companies" ("id", "created_by_user_id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "cart_items" (
  "id" BIGSERIAL NOT NULL,
  "cart_id" BIGINT NOT NULL,
  "listing_variant_id" BIGINT NOT NULL,
  "quantity" NUMERIC(14,3) NOT NULL,
  "unit_price_when_added" NUMERIC(20,4),
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "currency_code" TEXT NOT NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_cart_items_cart_id_listing_variant_id" UNIQUE ("cart_id", "listing_variant_id"),
  CONSTRAINT "fk_cart_items_cart_currency" FOREIGN KEY ("cart_id", "currency_code") REFERENCES "carts" ("id", "currency_code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_cart_items_cart_id" FOREIGN KEY ("cart_id") REFERENCES "carts" ("id") ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "fk_cart_items_currency" FOREIGN KEY ("currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_cart_items_listing_variant_id" FOREIGN KEY ("listing_variant_id") REFERENCES "listing_variants" ("id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "promotion_targets" (
  "id" BIGSERIAL NOT NULL,
  "promotion_id" BIGINT NOT NULL,
  "category_id" BIGINT,
  "product_id" BIGINT,
  "listing_id" BIGINT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "fk_promotion_targets_category_id" FOREIGN KEY ("category_id") REFERENCES "categories" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_promotion_targets_listing_id" FOREIGN KEY ("listing_id") REFERENCES "listings" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_promotion_targets_product_id" FOREIGN KEY ("product_id") REFERENCES "products" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_promotion_targets_promotion_id" FOREIGN KEY ("promotion_id") REFERENCES "promotions" ("id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "rfq_items" (
  "id" BIGSERIAL NOT NULL,
  "rfq_id" BIGINT NOT NULL,
  "product_variant_id" BIGINT,
  "description" TEXT,
  "quantity" NUMERIC(14,3) NOT NULL,
  "unit_code" TEXT NOT NULL DEFAULT 'pcs',
  "target_unit_price" NUMERIC(20,4),
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "currency_code" TEXT NOT NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_rfq_items_rfq_id_product_variant_id" UNIQUE ("rfq_id", "product_variant_id"),
  CONSTRAINT "fk_rfq_items_currency" FOREIGN KEY ("currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_rfq_items_product_variant_id" FOREIGN KEY ("product_variant_id") REFERENCES "product_variants" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_rfq_items_rfq_currency" FOREIGN KEY ("rfq_id", "currency_code") REFERENCES "rfqs" ("id", "currency_code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_rfq_items_rfq_id" FOREIGN KEY ("rfq_id") REFERENCES "rfqs" ("id") ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "fk_rfq_items_unit_code" FOREIGN KEY ("unit_code") REFERENCES "units" ("code") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "rfq_sellers" (
  "rfq_id" BIGINT NOT NULL,
  "seller_id" BIGINT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'invited',
  "invited_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("rfq_id", "seller_id"),
  CONSTRAINT "chk_rfq_seller_status" CHECK (status IN ('invited','quoted','declined','expired')),
  CONSTRAINT "fk_rfq_sellers_rfq_id" FOREIGN KEY ("rfq_id") REFERENCES "rfqs" ("id") ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "fk_rfq_sellers_seller_id" FOREIGN KEY ("seller_id") REFERENCES "sellers" ("id") ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE "quotations" (
  "id" BIGSERIAL NOT NULL,
  "rfq_id" BIGINT NOT NULL,
  "seller_id" BIGINT NOT NULL,
  "quote_number" TEXT NOT NULL,
  "revision_no" INTEGER NOT NULL DEFAULT 1,
  "currency_code" TEXT NOT NULL,
  "subtotal" NUMERIC(20,4) NOT NULL DEFAULT 0,
  "shipping_total" NUMERIC(20,4) NOT NULL DEFAULT 0,
  "tax_total" NUMERIC(20,4) NOT NULL DEFAULT 0,
  "total" NUMERIC(20,4) NOT NULL DEFAULT 0,
  "valid_until" TIMESTAMPTZ NOT NULL,
  "lead_time_days" INTEGER,
  "payment_terms_days" INTEGER NOT NULL DEFAULT 0,
  "notes" TEXT,
  "created_by_user_id" BIGINT NOT NULL,
  "submitted_at" TIMESTAMPTZ,
  "decided_by_user_id" BIGINT,
  "decided_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "base_currency_code" TEXT NOT NULL,
  "exchange_rate" NUMERIC(20,10) NOT NULL,
  "base_total" NUMERIC(20,4) NOT NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_quotations_id_currency" UNIQUE ("id", "currency_code"),
  CONSTRAINT "uq_quotations_id_seller_id" UNIQUE ("id", "seller_id"),
  CONSTRAINT "uq_quotations_quote_number" UNIQUE ("quote_number"),
  CONSTRAINT "uq_quotations_rfq_id_seller_id_revision_no" UNIQUE ("rfq_id", "seller_id", "revision_no"),
  CONSTRAINT "chk_quotations_base_fx" CHECK (("base_currency_code" IS NULL AND "exchange_rate" IS NULL AND "base_total" IS NULL) OR ("base_currency_code" IS NOT NULL AND "exchange_rate" > 0 AND "base_total" IS NOT NULL)),
  CONSTRAINT "fk_quotations_base_currency" FOREIGN KEY ("base_currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_quotations_created_by_user_id" FOREIGN KEY ("created_by_user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_quotations_currency_code" FOREIGN KEY ("currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_quotations_decided_by_user_id" FOREIGN KEY ("decided_by_user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT "fk_tenant_quotations_rfq_id_seller_id" FOREIGN KEY ("rfq_id", "seller_id") REFERENCES "rfq_sellers" ("rfq_id", "seller_id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "purchase_orders" (
  "id" BIGSERIAL NOT NULL,
  "company_id" BIGINT NOT NULL,
  "created_by_user_id" BIGINT NOT NULL,
  "seller_id" BIGINT NOT NULL,
  "quotation_id" BIGINT,
  "po_number" TEXT NOT NULL,
  "payment_terms_days" INTEGER NOT NULL DEFAULT 0,
  "currency_code" TEXT NOT NULL,
  "subtotal" NUMERIC(20,4) NOT NULL DEFAULT 0,
  "shipping_total" NUMERIC(20,4) NOT NULL DEFAULT 0,
  "tax_total" NUMERIC(20,4) NOT NULL DEFAULT 0,
  "total" NUMERIC(20,4) NOT NULL DEFAULT 0,
  "notes" TEXT,
  "attachment_key" TEXT,
  "acknowledged_by_user_id" BIGINT,
  "acknowledged_at" TIMESTAMPTZ,
  "decline_reason" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "base_currency_code" TEXT NOT NULL,
  "exchange_rate" NUMERIC(20,10) NOT NULL,
  "base_total" NUMERIC(20,4) NOT NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_purchase_orders_id_company_id" UNIQUE ("id", "company_id"),
  CONSTRAINT "uq_purchase_orders_id_currency" UNIQUE ("id", "currency_code"),
  CONSTRAINT "uq_purchase_orders_id_seller_id" UNIQUE ("id", "seller_id"),
  CONSTRAINT "uq_purchase_orders_po_number" UNIQUE ("po_number"),
  CONSTRAINT "chk_purchase_order_totals" CHECK (subtotal >= 0 AND shipping_total >= 0 AND tax_total >= 0 AND total >= 0),
  CONSTRAINT "chk_purchase_orders_base_fx" CHECK (("base_currency_code" IS NULL AND "exchange_rate" IS NULL AND "base_total" IS NULL) OR ("base_currency_code" IS NOT NULL AND "exchange_rate" > 0 AND "base_total" IS NOT NULL)),
  CONSTRAINT "fk_purchase_orders_acknowledged_by_user_id" FOREIGN KEY ("acknowledged_by_user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_purchase_orders_base_currency" FOREIGN KEY ("base_currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_purchase_orders_company_id" FOREIGN KEY ("company_id") REFERENCES "companies" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_purchase_orders_currency_code" FOREIGN KEY ("currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_purchase_orders_quotation_id" FOREIGN KEY ("quotation_id") REFERENCES "quotations" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_purchase_orders_seller_id" FOREIGN KEY ("seller_id") REFERENCES "sellers" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tenant_purchase_orders_company_id_created_by_user_id" FOREIGN KEY ("company_id", "created_by_user_id") REFERENCES "companies" ("id", "created_by_user_id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tenant_purchase_orders_quotation_id_seller_id" FOREIGN KEY ("quotation_id", "seller_id") REFERENCES "quotations" ("id", "seller_id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "purchase_order_addresses" (
  "id" BIGSERIAL NOT NULL,
  "purchase_order_id" BIGINT NOT NULL,
  "type" TEXT NOT NULL,
  "contact_name" TEXT NOT NULL,
  "company_name" TEXT,
  "phone" TEXT NOT NULL,
  "line1" TEXT NOT NULL,
  "line2" TEXT,
  "area" TEXT,
  "city" TEXT NOT NULL,
  "postal_code" TEXT,
  "country_code" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "region" TEXT,
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_purchase_order_addresses_purchase_order_id_type" UNIQUE ("purchase_order_id", "type"),
  CONSTRAINT "fk_purchase_order_addresses_country" FOREIGN KEY ("country_code") REFERENCES "countries" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_purchase_order_addresses_purchase_order_id" FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders" ("id") ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE "purchase_order_items" (
  "id" BIGSERIAL NOT NULL,
  "purchase_order_id" BIGINT NOT NULL,
  "seller_id" BIGINT NOT NULL,
  "listing_variant_id" BIGINT NOT NULL,
  "product_name" TEXT NOT NULL,
  "variant_name" TEXT NOT NULL,
  "sku" TEXT NOT NULL,
  "unit_code" TEXT NOT NULL DEFAULT 'pcs',
  "quantity" NUMERIC(14,3) NOT NULL,
  "unit_price" NUMERIC(20,4) NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "currency_code" TEXT NOT NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_purchase_order_items_purchase_order_id_listing_variant_id" UNIQUE ("purchase_order_id", "listing_variant_id"),
  CONSTRAINT "fk_purchase_order_items_currency" FOREIGN KEY ("currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_purchase_order_items_listing_variant_id" FOREIGN KEY ("listing_variant_id") REFERENCES "listing_variants" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_purchase_order_items_po_currency" FOREIGN KEY ("purchase_order_id", "currency_code") REFERENCES "purchase_orders" ("id", "currency_code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_purchase_order_items_purchase_order_id" FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders" ("id") ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "fk_purchase_order_items_unit_code" FOREIGN KEY ("unit_code") REFERENCES "units" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tenant_purchase_order_items_purchase_order_id_seller_id" FOREIGN KEY ("purchase_order_id", "seller_id") REFERENCES "purchase_orders" ("id", "seller_id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "quotation_items" (
  "id" BIGSERIAL NOT NULL,
  "quotation_id" BIGINT NOT NULL,
  "seller_id" BIGINT NOT NULL,
  "rfq_item_id" BIGINT,
  "listing_variant_id" BIGINT NOT NULL,
  "product_name" TEXT NOT NULL,
  "variant_name" TEXT NOT NULL,
  "sku" TEXT NOT NULL,
  "unit_code" TEXT NOT NULL DEFAULT 'pcs',
  "quantity" NUMERIC(14,3) NOT NULL,
  "unit_price" NUMERIC(20,4) NOT NULL,
  "note" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "currency_code" TEXT NOT NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_quotation_items_quotation_id_listing_variant_id" UNIQUE ("quotation_id", "listing_variant_id"),
  CONSTRAINT "fk_quotation_items_currency" FOREIGN KEY ("currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_quotation_items_listing_variant_id" FOREIGN KEY ("listing_variant_id") REFERENCES "listing_variants" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_quotation_items_quotation_id" FOREIGN KEY ("quotation_id") REFERENCES "quotations" ("id") ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "fk_quotation_items_quote_currency" FOREIGN KEY ("quotation_id", "currency_code") REFERENCES "quotations" ("id", "currency_code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_quotation_items_rfq_item_id" FOREIGN KEY ("rfq_item_id") REFERENCES "rfq_items" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_quotation_items_unit_code" FOREIGN KEY ("unit_code") REFERENCES "units" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tenant_quotation_items_quotation_id_seller_id" FOREIGN KEY ("quotation_id", "seller_id") REFERENCES "quotations" ("id", "seller_id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "seller_members" (
  "id" BIGSERIAL NOT NULL,
  "seller_id" BIGINT NOT NULL,
  "user_id" BIGINT NOT NULL,
  "role_id" BIGINT NOT NULL,
  "role_scope" TEXT NOT NULL DEFAULT 'seller',
  "status" TEXT NOT NULL DEFAULT 'active',
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_seller_members_seller_id_user_id" UNIQUE ("seller_id", "user_id"),
  CONSTRAINT "uq_seller_members_user_id" UNIQUE ("user_id"),
  CONSTRAINT "chk_seller_member_status" CHECK (status IN ('active','inactive','suspended')),
  CONSTRAINT "fk_seller_members_role_id" FOREIGN KEY ("role_id") REFERENCES "roles" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_seller_members_seller_id" FOREIGN KEY ("seller_id") REFERENCES "sellers" ("id") ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "fk_seller_members_user_id" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE "seller_payout_methods" (
  "id" BIGSERIAL NOT NULL,
  "seller_id" BIGINT NOT NULL,
  "type" TEXT NOT NULL,
  "provider_name" TEXT NOT NULL,
  "account_holder_name" TEXT NOT NULL,
  "account_number_encrypted" TEXT NOT NULL,
  "account_last4" TEXT NOT NULL,
  "branch_name" TEXT,
  "is_default" BOOLEAN NOT NULL DEFAULT false,
  "verified_by_user_id" BIGINT,
  "verified_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "bank_name" TEXT,
  "iban" TEXT,
  "swift_bic" TEXT,
  "bank_country_code" TEXT,
  "account_currency_code" TEXT NOT NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_payout_methods_id_currency" UNIQUE ("id", "account_currency_code"),
  CONSTRAINT "uq_seller_payout_methods_id_seller_id" UNIQUE ("id", "seller_id"),
  CONSTRAINT "fk_payout_methods_account_currency" FOREIGN KEY ("account_currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_payout_methods_bank_country" FOREIGN KEY ("bank_country_code") REFERENCES "countries" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_seller_payout_methods_seller_id" FOREIGN KEY ("seller_id") REFERENCES "sellers" ("id") ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "fk_seller_payout_methods_verified_by_user_id" FOREIGN KEY ("verified_by_user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE SET NULL
);

CREATE TABLE "payouts" (
  "id" BIGSERIAL NOT NULL,
  "seller_id" BIGINT NOT NULL,
  "payout_method_id" BIGINT NOT NULL,
  "amount" NUMERIC(20,4) NOT NULL,
  "currency_code" TEXT NOT NULL,
  "requested_by_user_id" BIGINT,
  "approved_by_user_id" BIGINT,
  "approved_at" TIMESTAMPTZ,
  "provider_reference" TEXT,
  "attempt_count" INTEGER NOT NULL DEFAULT 0,
  "failure_reason" TEXT,
  "idempotency_key" TEXT NOT NULL,
  "paid_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "status" TEXT NOT NULL DEFAULT 'pending',
  "base_currency_code" TEXT NOT NULL,
  "exchange_rate" NUMERIC(20,10) NOT NULL,
  "base_amount" NUMERIC(20,4) NOT NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_payouts_id_seller_id" UNIQUE ("id", "seller_id"),
  CONSTRAINT "uq_payouts_idempotency_key" UNIQUE ("idempotency_key"),
  CONSTRAINT "chk_payouts_amount" CHECK (amount > 0),
  CONSTRAINT "chk_payouts_base_fx" CHECK (("base_currency_code" IS NULL AND "exchange_rate" IS NULL AND "base_amount" IS NULL) OR ("base_currency_code" IS NOT NULL AND "exchange_rate" > 0 AND "base_amount" IS NOT NULL)),
  CONSTRAINT "chk_payouts_status" CHECK (status IN ('pending','approved','processing','paid','failed','cancelled')),
  CONSTRAINT "fk_payouts_approved_by_user_id" FOREIGN KEY ("approved_by_user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT "fk_payouts_base_currency" FOREIGN KEY ("base_currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_payouts_currency_code" FOREIGN KEY ("currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_payouts_method_currency" FOREIGN KEY ("payout_method_id", "currency_code") REFERENCES "seller_payout_methods" ("id", "account_currency_code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_payouts_payout_method_id" FOREIGN KEY ("payout_method_id") REFERENCES "seller_payout_methods" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_payouts_requested_by_user_id" FOREIGN KEY ("requested_by_user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT "fk_payouts_seller_id" FOREIGN KEY ("seller_id") REFERENCES "sellers" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tenant_payouts_payout_method_id_seller_id" FOREIGN KEY ("payout_method_id", "seller_id") REFERENCES "seller_payout_methods" ("id", "seller_id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "seller_policies" (
  "id" BIGSERIAL NOT NULL,
  "seller_id" BIGINT NOT NULL,
  "type" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "content" TEXT NOT NULL,
  "return_window_days" INTEGER,
  "effective_from" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "created_by_user_id" BIGINT NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_seller_policies_id_seller_id" UNIQUE ("id", "seller_id"),
  CONSTRAINT "uq_seller_policies_seller_id_type_version" UNIQUE ("seller_id", "type", "version"),
  CONSTRAINT "chk_return_window" CHECK (return_window_days IS NULL OR return_window_days >= 0),
  CONSTRAINT "fk_seller_policies_created_by_user_id" FOREIGN KEY ("created_by_user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_seller_policies_seller_id" FOREIGN KEY ("seller_id") REFERENCES "sellers" ("id") ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE "seller_verifications" (
  "id" BIGSERIAL NOT NULL,
  "seller_id" BIGINT NOT NULL,
  "profile_snapshot" JSONB NOT NULL,
  "submitted_by_user_id" BIGINT NOT NULL,
  "submitted_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "reviewed_by_user_id" BIGINT,
  "reviewed_at" TIMESTAMPTZ,
  "review_note" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "status" TEXT NOT NULL DEFAULT 'pending',
  PRIMARY KEY ("id"),
  CONSTRAINT "chk_verification_status" CHECK (status IN ('pending','approved','rejected')),
  CONSTRAINT "fk_seller_verifications_reviewed_by_user_id" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT "fk_seller_verifications_seller_id" FOREIGN KEY ("seller_id") REFERENCES "sellers" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_seller_verifications_submitted_by_user_id" FOREIGN KEY ("submitted_by_user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "shipping_methods" (
  "id" BIGSERIAL NOT NULL,
  "seller_id" BIGINT,
  "carrier_id" BIGINT,
  "name" TEXT NOT NULL,
  "type" TEXT NOT NULL DEFAULT 'courier',
  "supports_cod" BOOLEAN NOT NULL DEFAULT true,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "fk_shipping_methods_carrier_id" FOREIGN KEY ("carrier_id") REFERENCES "carriers" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_shipping_methods_seller_id" FOREIGN KEY ("seller_id") REFERENCES "sellers" ("id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "shipping_method_countries" (
  "shipping_method_id" BIGINT NOT NULL,
  "country_code" TEXT NOT NULL,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("shipping_method_id", "country_code"),
  CONSTRAINT "fk_shipping_method_countries_country" FOREIGN KEY ("country_code") REFERENCES "countries" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_shipping_method_countries_method" FOREIGN KEY ("shipping_method_id") REFERENCES "shipping_methods" ("id") ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE "shipping_rates" (
  "id" BIGSERIAL NOT NULL,
  "shipping_method_id" BIGINT NOT NULL,
  "zone_id" BIGINT NOT NULL,
  "base_fee" NUMERIC(20,4) NOT NULL,
  "fee_per_kg" NUMERIC(20,4) NOT NULL DEFAULT 0,
  "free_shipping_min_amount" NUMERIC(20,4),
  "min_days" INTEGER NOT NULL DEFAULT 1,
  "max_days" INTEGER NOT NULL DEFAULT 3,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "currency_code" TEXT NOT NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_shipping_rates_shipping_method_id_zone_id" UNIQUE ("shipping_method_id", "zone_id"),
  CONSTRAINT "chk_shipping_rate" CHECK (base_fee >= 0 AND fee_per_kg >= 0 AND min_days >= 0 AND max_days >= min_days),
  CONSTRAINT "fk_shipping_rates_currency" FOREIGN KEY ("currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_shipping_rates_shipping_method_id" FOREIGN KEY ("shipping_method_id") REFERENCES "shipping_methods" ("id") ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "fk_shipping_rates_zone_id" FOREIGN KEY ("zone_id") REFERENCES "shipping_zones" ("id") ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE "suppliers" (
  "id" BIGSERIAL NOT NULL,
  "seller_id" BIGINT NOT NULL,
  "name" TEXT NOT NULL,
  "contact_name" TEXT,
  "email" TEXT,
  "phone" TEXT,
  "address" TEXT,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "country_code" TEXT NOT NULL,
  "region" TEXT,
  "tax_id" TEXT,
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_suppliers_id_seller_id" UNIQUE ("id", "seller_id"),
  CONSTRAINT "uq_suppliers_seller_id_name" UNIQUE ("seller_id", "name"),
  CONSTRAINT "fk_suppliers_country" FOREIGN KEY ("country_code") REFERENCES "countries" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_suppliers_seller_id" FOREIGN KEY ("seller_id") REFERENCES "sellers" ("id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "tax_registrations" (
  "id" BIGSERIAL NOT NULL,
  "company_id" BIGINT,
  "seller_id" BIGINT,
  "country_code" TEXT NOT NULL,
  "tax_type" TEXT NOT NULL DEFAULT 'VAT',
  "tax_id" TEXT NOT NULL,
  "is_primary" BOOLEAN NOT NULL DEFAULT false,
  "verified_at" TIMESTAMPTZ,
  "expires_on" DATE,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "chk_tax_registrations_owner" CHECK (num_nonnulls("company_id", "seller_id") = 1),
  CONSTRAINT "fk_tax_registrations_company" FOREIGN KEY ("company_id") REFERENCES "companies" ("id") ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "fk_tax_registrations_country" FOREIGN KEY ("country_code") REFERENCES "countries" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tax_registrations_seller" FOREIGN KEY ("seller_id") REFERENCES "sellers" ("id") ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE "user_roles" (
  "user_id" BIGINT NOT NULL,
  "role_id" BIGINT NOT NULL,
  "assigned_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("user_id", "role_id"),
  CONSTRAINT "fk_user_roles_role_id" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "fk_user_roles_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE "user_sessions" (
  "id" BIGSERIAL NOT NULL,
  "user_id" BIGINT NOT NULL,
  "refresh_token_hash" TEXT NOT NULL,
  "ip_address" INET,
  "user_agent" TEXT,
  "last_used_at" TIMESTAMPTZ,
  "expires_at" TIMESTAMPTZ NOT NULL,
  "revoked_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "token_family" TEXT NOT NULL DEFAULT md5(random()::text || clock_timestamp()::text),
  "replaced_by_session_id" BIGINT,
  "revoked_reason" TEXT,
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_user_sessions_refresh_token_hash" UNIQUE ("refresh_token_hash"),
  CONSTRAINT "fk_user_sessions_replaced_by" FOREIGN KEY ("replaced_by_session_id") REFERENCES "user_sessions"("id") ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT "fk_user_sessions_user_id" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE "warehouses" (
  "id" BIGSERIAL NOT NULL,
  "seller_id" BIGINT NOT NULL,
  "name" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "phone" TEXT,
  "line1" TEXT NOT NULL,
  "line2" TEXT,
  "city" TEXT NOT NULL,
  "postal_code" TEXT,
  "country_code" TEXT NOT NULL,
  "is_default" BOOLEAN NOT NULL DEFAULT false,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "region" TEXT,
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_warehouses_code" UNIQUE ("code"),
  CONSTRAINT "uq_warehouses_id_seller_id" UNIQUE ("id", "seller_id"),
  CONSTRAINT "uq_warehouses_seller_id_name" UNIQUE ("seller_id", "name"),
  CONSTRAINT "fk_warehouses_country" FOREIGN KEY ("country_code") REFERENCES "countries" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_warehouses_seller_id" FOREIGN KEY ("seller_id") REFERENCES "sellers" ("id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "inventory_levels" (
  "id" BIGSERIAL NOT NULL,
  "seller_id" BIGINT NOT NULL,
  "warehouse_id" BIGINT NOT NULL,
  "listing_variant_id" BIGINT NOT NULL,
  "on_hand" NUMERIC(14,3) NOT NULL DEFAULT 0,
  "reserved" NUMERIC(14,3) NOT NULL DEFAULT 0,
  "available" NUMERIC(14,3),
  "reorder_point" NUMERIC(14,3),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_inventory_levels_warehouse_id_listing_variant_id" UNIQUE ("warehouse_id", "listing_variant_id"),
  CONSTRAINT "chk_inventory_qty" CHECK (on_hand >= 0 AND reserved >= 0 AND reserved <= on_hand),
  CONSTRAINT "fk_inventory_levels_listing_variant_id" FOREIGN KEY ("listing_variant_id") REFERENCES "listing_variants" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_inventory_levels_warehouse_id" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tenant_inventory_levels_listing_variant_id_seller_id" FOREIGN KEY ("listing_variant_id", "seller_id") REFERENCES "listing_variants" ("id", "seller_id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tenant_inventory_levels_warehouse_id_seller_id" FOREIGN KEY ("warehouse_id", "seller_id") REFERENCES "warehouses" ("id", "seller_id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "seller_orders" (
  "id" BIGSERIAL NOT NULL,
  "order_id" BIGINT NOT NULL,
  "seller_id" BIGINT NOT NULL,
  "seller_order_number" TEXT NOT NULL,
  "warehouse_id" BIGINT,
  "purchase_order_id" BIGINT,
  "external_po_number" TEXT,
  "shipping_method_id" BIGINT,
  "shipping_method_name" TEXT,
  "return_policy_id" BIGINT,
  "payment_terms_days" INTEGER NOT NULL DEFAULT 0,
  "subtotal" NUMERIC(20,4) NOT NULL,
  "discount_total" NUMERIC(20,4) NOT NULL DEFAULT 0,
  "shipping_total" NUMERIC(20,4) NOT NULL DEFAULT 0,
  "tax_total" NUMERIC(20,4) NOT NULL DEFAULT 0,
  "total" NUMERIC(20,4) NOT NULL,
  "commission_total" NUMERIC(20,4) NOT NULL DEFAULT 0,
  "seller_note" TEXT,
  "accepted_at" TIMESTAMPTZ,
  "delivered_at" TIMESTAMPTZ,
  "closed_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "status" TEXT NOT NULL DEFAULT 'pending',
  "currency_code" TEXT NOT NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_seller_orders_id_currency_code" UNIQUE ("id", "currency_code"),
  CONSTRAINT "uq_seller_orders_id_order_id" UNIQUE ("id", "order_id"),
  CONSTRAINT "uq_seller_orders_id_seller_id" UNIQUE ("id", "seller_id"),
  CONSTRAINT "uq_seller_orders_order_id_seller_id" UNIQUE ("order_id", "seller_id"),
  CONSTRAINT "uq_seller_orders_seller_order_number" UNIQUE ("seller_order_number"),
  CONSTRAINT "chk_seller_orders_status" CHECK (status IN ('pending','accepted','processing','shipped','delivered','cancelled','returned','closed')),
  CONSTRAINT "chk_seller_orders_totals" CHECK (subtotal >= 0 AND discount_total >= 0 AND shipping_total >= 0 AND tax_total >= 0 AND total >= 0),
  CONSTRAINT "fk_seller_orders_currency_code" FOREIGN KEY ("currency_code") REFERENCES "currencies"("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_seller_orders_order_id" FOREIGN KEY ("order_id") REFERENCES "orders" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_seller_orders_purchase_order_id" FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_seller_orders_return_policy_id" FOREIGN KEY ("return_policy_id") REFERENCES "seller_policies" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_seller_orders_seller_id" FOREIGN KEY ("seller_id") REFERENCES "sellers" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_seller_orders_shipping_method_id" FOREIGN KEY ("shipping_method_id") REFERENCES "shipping_methods" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_seller_orders_warehouse_id" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tenant_seller_orders_order_id_currency_code" FOREIGN KEY ("order_id", "currency_code") REFERENCES "orders" ("id", "currency_code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tenant_seller_orders_purchase_order_id_seller_id" FOREIGN KEY ("purchase_order_id", "seller_id") REFERENCES "purchase_orders" ("id", "seller_id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tenant_seller_orders_return_policy_id_seller_id" FOREIGN KEY ("return_policy_id", "seller_id") REFERENCES "seller_policies" ("id", "seller_id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tenant_seller_orders_warehouse_id_seller_id" FOREIGN KEY ("warehouse_id", "seller_id") REFERENCES "warehouses" ("id", "seller_id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "invoices" (
  "id" BIGSERIAL NOT NULL,
  "type" TEXT NOT NULL DEFAULT 'invoice',
  "seller_id" BIGINT NOT NULL,
  "seller_order_id" BIGINT NOT NULL,
  "original_invoice_id" BIGINT,
  "invoice_number" TEXT,
  "status" TEXT NOT NULL DEFAULT 'draft',
  "issuer_snapshot" JSONB NOT NULL,
  "recipient_snapshot" JSONB NOT NULL,
  "buyer_po_number" TEXT,
  "currency_code" TEXT NOT NULL,
  "subtotal" NUMERIC(20,4) NOT NULL,
  "discount_total" NUMERIC(20,4) NOT NULL DEFAULT 0,
  "shipping_total" NUMERIC(20,4) NOT NULL DEFAULT 0,
  "tax_total" NUMERIC(20,4) NOT NULL DEFAULT 0,
  "total" NUMERIC(20,4) NOT NULL,
  "reason" TEXT,
  "issued_at" TIMESTAMPTZ,
  "due_on" DATE,
  "pdf_key" TEXT,
  "pdf_checksum_sha256" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "base_currency_code" TEXT NOT NULL,
  "exchange_rate" NUMERIC(20,10) NOT NULL,
  "base_total" NUMERIC(20,4) NOT NULL,
  "buyer_tax_id" TEXT,
  "seller_tax_id" TEXT,
  "reverse_charge" BOOLEAN NOT NULL DEFAULT false,
  "tax_breakdown" JSONB NOT NULL DEFAULT '[]'::jsonb,
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_invoices_id_currency" UNIQUE ("id", "currency_code"),
  CONSTRAINT "uq_invoices_invoice_number" UNIQUE ("invoice_number"),
  CONSTRAINT "chk_invoice_totals" CHECK ((type = 'credit_note') OR (subtotal >= 0 AND discount_total >= 0 AND shipping_total >= 0 AND tax_total >= 0 AND total >= 0)),
  CONSTRAINT "chk_invoice_type" CHECK (type IN ('invoice','credit_note','debit_note','proforma')),
  CONSTRAINT "chk_invoices_base_fx" CHECK (("base_currency_code" IS NULL AND "exchange_rate" IS NULL AND "base_total" IS NULL) OR ("base_currency_code" IS NOT NULL AND "exchange_rate" > 0 AND "base_total" IS NOT NULL)),
  CONSTRAINT "fk_invoices_base_currency" FOREIGN KEY ("base_currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_invoices_currency_code" FOREIGN KEY ("currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_invoices_original_invoice_id" FOREIGN KEY ("original_invoice_id") REFERENCES "invoices" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_invoices_seller_id" FOREIGN KEY ("seller_id") REFERENCES "sellers" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_invoices_seller_order_id" FOREIGN KEY ("seller_order_id") REFERENCES "seller_orders" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tenant_invoices_seller_order_id_currency_code" FOREIGN KEY ("seller_order_id", "currency_code") REFERENCES "seller_orders" ("id", "currency_code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tenant_invoices_seller_order_id_seller_id" FOREIGN KEY ("seller_order_id", "seller_id") REFERENCES "seller_orders" ("id", "seller_id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "order_items" (
  "id" BIGSERIAL NOT NULL,
  "seller_order_id" BIGINT NOT NULL,
  "seller_id" BIGINT NOT NULL,
  "listing_variant_id" BIGINT NOT NULL,
  "product_name" TEXT NOT NULL,
  "variant_name" TEXT NOT NULL,
  "sku" TEXT NOT NULL,
  "unit_code" TEXT NOT NULL,
  "quantity" NUMERIC(14,3) NOT NULL,
  "unit_price" NUMERIC(20,4) NOT NULL,
  "discount_amount" NUMERIC(20,4) NOT NULL DEFAULT 0,
  "tax_rate" NUMERIC(7,6) NOT NULL DEFAULT 0,
  "tax_amount" NUMERIC(20,4) NOT NULL DEFAULT 0,
  "line_total" NUMERIC(20,4) NOT NULL,
  "commission_rate" NUMERIC(7,6) NOT NULL DEFAULT 0,
  "commission_amount" NUMERIC(20,4) NOT NULL DEFAULT 0,
  "pricing_trace" JSONB,
  "return_window_days" INTEGER NOT NULL DEFAULT 0,
  "cancelled_qty" NUMERIC(14,3) NOT NULL DEFAULT 0,
  "shipped_qty" NUMERIC(14,3) NOT NULL DEFAULT 0,
  "returned_qty" NUMERIC(14,3) NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "tax_jurisdiction_id" BIGINT,
  "tax_type" TEXT,
  "tax_inclusive" BOOLEAN NOT NULL DEFAULT false,
  "currency_code" TEXT NOT NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_order_items_seller_order_id_listing_variant_id" UNIQUE ("seller_order_id", "listing_variant_id"),
  CONSTRAINT "chk_order_items_qty" CHECK (quantity > 0 AND unit_price >= 0 AND discount_amount >= 0 AND tax_amount >= 0 AND line_total >= 0),
  CONSTRAINT "fk_order_items_currency" FOREIGN KEY ("currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_order_items_listing_variant_id" FOREIGN KEY ("listing_variant_id") REFERENCES "listing_variants" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_order_items_seller_order_currency" FOREIGN KEY ("seller_order_id", "currency_code") REFERENCES "seller_orders" ("id", "currency_code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_order_items_seller_order_id" FOREIGN KEY ("seller_order_id") REFERENCES "seller_orders" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_order_items_tax_jurisdiction" FOREIGN KEY ("tax_jurisdiction_id") REFERENCES "tax_jurisdictions" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_order_items_unit_code" FOREIGN KEY ("unit_code") REFERENCES "units" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_order_items_variant_currency" FOREIGN KEY ("listing_variant_id", "currency_code") REFERENCES "listing_variants" ("id", "currency_code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tenant_order_items_listing_variant_id_seller_id" FOREIGN KEY ("listing_variant_id", "seller_id") REFERENCES "listing_variants" ("id", "seller_id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tenant_order_items_seller_order_id_seller_id" FOREIGN KEY ("seller_order_id", "seller_id") REFERENCES "seller_orders" ("id", "seller_id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "cancellation_requests" (
  "id" BIGSERIAL NOT NULL,
  "order_item_id" BIGINT NOT NULL,
  "quantity" NUMERIC(14,3) NOT NULL,
  "requested_by" TEXT NOT NULL,
  "requested_by_user_id" BIGINT,
  "reason" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'requested',
  "decided_by_user_id" BIGINT,
  "decided_at" TIMESTAMPTZ,
  "decision_note" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "chk_cancellation_status" CHECK (status IN ('requested','approved','rejected','cancelled')),
  CONSTRAINT "fk_cancellation_requests_decided_by_user_id" FOREIGN KEY ("decided_by_user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT "fk_cancellation_requests_order_item_id" FOREIGN KEY ("order_item_id") REFERENCES "order_items" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_cancellation_requests_requested_by_user_id" FOREIGN KEY ("requested_by_user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE SET NULL
);

CREATE TABLE "invoice_lines" (
  "id" BIGSERIAL NOT NULL,
  "invoice_id" BIGINT NOT NULL,
  "order_item_id" BIGINT,
  "description" TEXT NOT NULL,
  "quantity" NUMERIC(14,3) NOT NULL,
  "unit_price" NUMERIC(20,4) NOT NULL,
  "discount_amount" NUMERIC(20,4) NOT NULL DEFAULT 0,
  "tax_rate" NUMERIC(7,6) NOT NULL DEFAULT 0,
  "tax_amount" NUMERIC(20,4) NOT NULL DEFAULT 0,
  "line_total" NUMERIC(20,4) NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "tax_jurisdiction_id" BIGINT,
  "tax_type" TEXT,
  "tax_inclusive" BOOLEAN NOT NULL DEFAULT false,
  "currency_code" TEXT NOT NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_invoice_lines_invoice_id_order_item_id" UNIQUE ("invoice_id", "order_item_id"),
  CONSTRAINT "fk_invoice_lines_currency" FOREIGN KEY ("currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_invoice_lines_invoice_currency" FOREIGN KEY ("invoice_id", "currency_code") REFERENCES "invoices" ("id", "currency_code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_invoice_lines_invoice_id" FOREIGN KEY ("invoice_id") REFERENCES "invoices" ("id") ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "fk_invoice_lines_order_item_id" FOREIGN KEY ("order_item_id") REFERENCES "order_items" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_invoice_lines_tax_jurisdiction" FOREIGN KEY ("tax_jurisdiction_id") REFERENCES "tax_jurisdictions" ("id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "order_promotions" (
  "id" BIGSERIAL NOT NULL,
  "order_id" BIGINT NOT NULL,
  "seller_order_id" BIGINT,
  "promotion_id" BIGINT NOT NULL,
  "discount_amount" NUMERIC(20,4) NOT NULL,
  "funded_by" TEXT NOT NULL,
  "reversed_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_order_promotions_order_id_promotion_id" UNIQUE ("order_id", "promotion_id"),
  CONSTRAINT "fk_order_promotions_order_id" FOREIGN KEY ("order_id") REFERENCES "orders" ("id") ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "fk_order_promotions_promotion_id" FOREIGN KEY ("promotion_id") REFERENCES "promotions" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_order_promotions_seller_order_id" FOREIGN KEY ("seller_order_id") REFERENCES "seller_orders" ("id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "order_status_events" (
  "id" BIGSERIAL NOT NULL,
  "order_id" BIGINT NOT NULL,
  "seller_order_id" BIGINT,
  "from_status" TEXT,
  "to_status" TEXT NOT NULL,
  "reason" TEXT,
  "actor_user_id" BIGINT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "fk_order_status_events_actor_user_id" FOREIGN KEY ("actor_user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT "fk_order_status_events_order_id" FOREIGN KEY ("order_id") REFERENCES "orders" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_order_status_events_seller_order_id" FOREIGN KEY ("seller_order_id") REFERENCES "seller_orders" ("id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "payments" (
  "id" BIGSERIAL NOT NULL,
  "order_id" BIGINT NOT NULL,
  "seller_order_id" BIGINT,
  "payer_user_id" BIGINT NOT NULL,
  "method" TEXT NOT NULL,
  "gateway" TEXT,
  "gateway_reference" TEXT,
  "amount" NUMERIC(20,4) NOT NULL,
  "refunded_amount" NUMERIC(20,4) NOT NULL DEFAULT 0,
  "currency_code" TEXT NOT NULL,
  "idempotency_key" TEXT NOT NULL,
  "failure_reason" TEXT,
  "gateway_payload" JSONB,
  "captured_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "status" TEXT NOT NULL DEFAULT 'pending',
  "attempt_no" INTEGER NOT NULL DEFAULT 1,
  "base_currency_code" TEXT NOT NULL,
  "exchange_rate" NUMERIC(20,10) NOT NULL,
  "base_amount" NUMERIC(20,4) NOT NULL,
  "provider_code" TEXT,
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_payments_gateway_reference" UNIQUE ("gateway_reference"),
  CONSTRAINT "uq_payments_id_currency_code" UNIQUE ("id", "currency_code"),
  CONSTRAINT "uq_payments_id_order_id" UNIQUE ("id", "order_id"),
  CONSTRAINT "uq_payments_idempotency_key" UNIQUE ("idempotency_key"),
  CONSTRAINT "uq_payments_order_id_attempt_no" UNIQUE ("order_id", "attempt_no"),
  CONSTRAINT "chk_payments_amount" CHECK (amount > 0 AND refunded_amount >= 0 AND refunded_amount <= amount),
  CONSTRAINT "chk_payments_base_fx" CHECK (("base_currency_code" IS NULL AND "exchange_rate" IS NULL AND "base_amount" IS NULL) OR ("base_currency_code" IS NOT NULL AND "exchange_rate" > 0 AND "base_amount" IS NOT NULL)),
  CONSTRAINT "chk_payments_status" CHECK (status IN ('pending','authorized','captured','failed','cancelled','refunded','partially_refunded')),
  CONSTRAINT "fk_payments_base_currency" FOREIGN KEY ("base_currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_payments_currency_code" FOREIGN KEY ("currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_payments_order_id" FOREIGN KEY ("order_id") REFERENCES "orders" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_payments_payer_user_id" FOREIGN KEY ("payer_user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_payments_provider" FOREIGN KEY ("provider_code") REFERENCES "payment_providers" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_payments_seller_order_id" FOREIGN KEY ("seller_order_id") REFERENCES "seller_orders" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tenant_payments_order_id_currency_code" FOREIGN KEY ("order_id", "currency_code") REFERENCES "orders" ("id", "currency_code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tenant_payments_seller_order_id_order_id" FOREIGN KEY ("seller_order_id", "order_id") REFERENCES "seller_orders" ("id", "order_id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "receivables" (
  "id" BIGSERIAL NOT NULL,
  "credit_account_id" BIGINT NOT NULL,
  "seller_id" BIGINT NOT NULL,
  "seller_order_id" BIGINT NOT NULL,
  "amount" NUMERIC(20,4) NOT NULL,
  "amount_paid" NUMERIC(20,4) NOT NULL DEFAULT 0,
  "due_on" DATE NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "currency_code" TEXT NOT NULL,
  "base_currency_code" TEXT NOT NULL,
  "exchange_rate" NUMERIC(20,10) NOT NULL,
  "base_amount" NUMERIC(20,4) NOT NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_receivables_seller_order_id" UNIQUE ("seller_order_id"),
  CONSTRAINT "chk_receivable_amounts" CHECK (amount > 0 AND amount_paid >= 0 AND amount_paid <= amount),
  CONSTRAINT "chk_receivables_base_fx" CHECK (("base_currency_code" IS NULL AND "exchange_rate" IS NULL AND "base_amount" IS NULL) OR ("base_currency_code" IS NOT NULL AND "exchange_rate" > 0 AND "base_amount" IS NOT NULL)),
  CONSTRAINT "fk_receivables_base_currency" FOREIGN KEY ("base_currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_receivables_credit_account_id" FOREIGN KEY ("credit_account_id") REFERENCES "credit_accounts" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_receivables_currency" FOREIGN KEY ("currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_receivables_seller_order_id" FOREIGN KEY ("seller_order_id") REFERENCES "seller_orders" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tenant_receivables_credit_account_id_seller_id" FOREIGN KEY ("credit_account_id", "seller_id") REFERENCES "credit_accounts" ("id", "seller_id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tenant_receivables_seller_order_id_seller_id" FOREIGN KEY ("seller_order_id", "seller_id") REFERENCES "seller_orders" ("id", "seller_id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "reviews" (
  "id" BIGSERIAL NOT NULL,
  "order_item_id" BIGINT NOT NULL,
  "user_id" BIGINT NOT NULL,
  "product_id" BIGINT NOT NULL,
  "seller_id" BIGINT NOT NULL,
  "rating" INTEGER NOT NULL,
  "seller_rating" INTEGER,
  "title" TEXT,
  "body" TEXT,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "seller_reply" TEXT,
  "seller_replied_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_reviews_order_item_id" UNIQUE ("order_item_id"),
  CONSTRAINT "chk_review_rating" CHECK (rating BETWEEN 1 AND 5 AND (seller_rating IS NULL OR seller_rating BETWEEN 1 AND 5)),
  CONSTRAINT "fk_reviews_order_item_id" FOREIGN KEY ("order_item_id") REFERENCES "order_items" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_reviews_product_id" FOREIGN KEY ("product_id") REFERENCES "products" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_reviews_seller_id" FOREIGN KEY ("seller_id") REFERENCES "sellers" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_reviews_user_id" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "shipments" (
  "id" BIGSERIAL NOT NULL,
  "seller_order_id" BIGINT NOT NULL,
  "carrier_id" BIGINT,
  "tracking_number" TEXT,
  "is_replacement" BOOLEAN NOT NULL DEFAULT false,
  "package_count" INTEGER NOT NULL DEFAULT 1,
  "weight_grams" INTEGER,
  "cod_amount" NUMERIC(20,4) NOT NULL DEFAULT 0,
  "cod_collected_at" TIMESTAMPTZ,
  "cod_remitted_at" TIMESTAMPTZ,
  "shipped_at" TIMESTAMPTZ,
  "delivered_at" TIMESTAMPTZ,
  "received_by_name" TEXT,
  "proof_of_delivery_key" TEXT,
  "failure_reason" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "status" TEXT NOT NULL DEFAULT 'pending',
  "destination_country_code" TEXT,
  "incoterm" TEXT,
  "customs_declaration_key" TEXT,
  "currency_code" TEXT NOT NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_shipments_tracking_number" UNIQUE ("tracking_number"),
  CONSTRAINT "chk_shipment_status" CHECK (status IN ('pending','shipped','in_transit','delivered','failed','returned')),
  CONSTRAINT "chk_shipments_incoterm" CHECK ("incoterm" IS NULL OR "incoterm" IN ('EXW', 'FCA', 'FAS', 'FOB', 'CFR', 'CIF', 'CPT', 'CIP', 'DAP', 'DPU', 'DDP')),
  CONSTRAINT "fk_shipments_carrier_id" FOREIGN KEY ("carrier_id") REFERENCES "carriers" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_shipments_currency" FOREIGN KEY ("currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_shipments_destination_country" FOREIGN KEY ("destination_country_code") REFERENCES "countries" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_shipments_seller_order_currency" FOREIGN KEY ("seller_order_id", "currency_code") REFERENCES "seller_orders" ("id", "currency_code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_shipments_seller_order_id" FOREIGN KEY ("seller_order_id") REFERENCES "seller_orders" ("id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "return_requests" (
  "id" BIGSERIAL NOT NULL,
  "seller_order_id" BIGINT NOT NULL,
  "rma_number" TEXT,
  "requested_by_user_id" BIGINT NOT NULL,
  "type" TEXT NOT NULL,
  "reason_detail" TEXT,
  "decided_by_user_id" BIGINT,
  "decided_at" TIMESTAMPTZ,
  "decision_note" TEXT,
  "return_carrier_id" BIGINT,
  "return_tracking_number" TEXT,
  "received_at" TIMESTAMPTZ,
  "replacement_shipment_id" BIGINT,
  "resolved_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "status" TEXT NOT NULL DEFAULT 'requested',
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_return_requests_rma_number" UNIQUE ("rma_number"),
  CONSTRAINT "chk_return_status" CHECK (status IN ('requested','approved','rejected','received','completed','cancelled')),
  CONSTRAINT "fk_return_requests_decided_by_user_id" FOREIGN KEY ("decided_by_user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT "fk_return_requests_replacement_shipment_id" FOREIGN KEY ("replacement_shipment_id") REFERENCES "shipments" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_return_requests_requested_by_user_id" FOREIGN KEY ("requested_by_user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_return_requests_return_carrier_id" FOREIGN KEY ("return_carrier_id") REFERENCES "carriers" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_return_requests_seller_order_id" FOREIGN KEY ("seller_order_id") REFERENCES "seller_orders" ("id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "refunds" (
  "id" BIGSERIAL NOT NULL,
  "order_id" BIGINT NOT NULL,
  "payment_id" BIGINT NOT NULL,
  "seller_order_id" BIGINT NOT NULL,
  "return_request_id" BIGINT,
  "cancellation_request_id" BIGINT,
  "amount" NUMERIC(20,4) NOT NULL,
  "currency_code" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "gateway_reference" TEXT,
  "idempotency_key" TEXT NOT NULL,
  "requested_by_user_id" BIGINT,
  "approved_by_user_id" BIGINT,
  "failure_reason" TEXT,
  "processed_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "status" TEXT NOT NULL DEFAULT 'requested',
  "base_currency_code" TEXT NOT NULL,
  "exchange_rate" NUMERIC(20,10) NOT NULL,
  "base_amount" NUMERIC(20,4) NOT NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_refunds_idempotency_key" UNIQUE ("idempotency_key"),
  CONSTRAINT "chk_refunds_amount" CHECK (amount > 0),
  CONSTRAINT "chk_refunds_base_fx" CHECK (("base_currency_code" IS NULL AND "exchange_rate" IS NULL AND "base_amount" IS NULL) OR ("base_currency_code" IS NOT NULL AND "exchange_rate" > 0 AND "base_amount" IS NOT NULL)),
  CONSTRAINT "chk_refunds_status" CHECK (status IN ('requested','approved','rejected','processed','failed')),
  CONSTRAINT "fk_refunds_approved_by_user_id" FOREIGN KEY ("approved_by_user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT "fk_refunds_base_currency" FOREIGN KEY ("base_currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_refunds_cancellation_request_id" FOREIGN KEY ("cancellation_request_id") REFERENCES "cancellation_requests" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_refunds_currency_code" FOREIGN KEY ("currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_refunds_payment_id" FOREIGN KEY ("payment_id") REFERENCES "payments" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_refunds_requested_by_user_id" FOREIGN KEY ("requested_by_user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT "fk_refunds_return_request_id" FOREIGN KEY ("return_request_id") REFERENCES "return_requests" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_refunds_seller_order_id" FOREIGN KEY ("seller_order_id") REFERENCES "seller_orders" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tenant_refunds_payment_id_currency_code" FOREIGN KEY ("payment_id", "currency_code") REFERENCES "payments" ("id", "currency_code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tenant_refunds_payment_id_order_id" FOREIGN KEY ("payment_id", "order_id") REFERENCES "payments" ("id", "order_id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tenant_refunds_seller_order_id_order_id" FOREIGN KEY ("seller_order_id", "order_id") REFERENCES "seller_orders" ("id", "order_id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "return_items" (
  "id" BIGSERIAL NOT NULL,
  "return_request_id" BIGINT NOT NULL,
  "seller_order_id" BIGINT NOT NULL,
  "order_item_id" BIGINT NOT NULL,
  "quantity" NUMERIC(14,3) NOT NULL,
  "accepted_qty" NUMERIC(14,3),
  "rejected_qty" NUMERIC(14,3),
  "disposition" TEXT,
  "inspection_note" TEXT,
  "inspected_by_user_id" BIGINT,
  "inspected_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_return_items_return_request_id_order_item_id" UNIQUE ("return_request_id", "order_item_id"),
  CONSTRAINT "chk_return_qty" CHECK (quantity > 0 AND (accepted_qty IS NULL OR accepted_qty >= 0) AND (rejected_qty IS NULL OR rejected_qty >= 0) AND (COALESCE(accepted_qty,0) + COALESCE(rejected_qty,0) <= quantity)),
  CONSTRAINT "fk_return_items_inspected_by_user_id" FOREIGN KEY ("inspected_by_user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT "fk_return_items_order_item_id" FOREIGN KEY ("order_item_id") REFERENCES "order_items" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_return_items_return_request_id" FOREIGN KEY ("return_request_id") REFERENCES "return_requests" ("id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "seller_ledger_entries" (
  "id" BIGSERIAL NOT NULL,
  "seller_id" BIGINT NOT NULL,
  "amount" NUMERIC(20,4) NOT NULL,
  "currency_code" TEXT NOT NULL,
  "seller_order_id" BIGINT,
  "refund_id" BIGINT,
  "payout_id" BIGINT,
  "description" TEXT,
  "available_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "created_by_user_id" BIGINT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "base_currency_code" TEXT NOT NULL,
  "exchange_rate" NUMERIC(20,10) NOT NULL,
  "base_amount" NUMERIC(20,4) NOT NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "chk_ledger_base_fx" CHECK (("base_currency_code" IS NULL AND "exchange_rate" IS NULL AND "base_amount" IS NULL) OR ("base_currency_code" IS NOT NULL AND "exchange_rate" > 0 AND "base_amount" IS NOT NULL)),
  CONSTRAINT "fk_seller_ledger_base_currency" FOREIGN KEY ("base_currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_seller_ledger_entries_created_by_user_id" FOREIGN KEY ("created_by_user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_seller_ledger_entries_currency_code" FOREIGN KEY ("currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_seller_ledger_entries_payout_id" FOREIGN KEY ("payout_id") REFERENCES "payouts" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_seller_ledger_entries_refund_id" FOREIGN KEY ("refund_id") REFERENCES "refunds" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_seller_ledger_entries_seller_id" FOREIGN KEY ("seller_id") REFERENCES "sellers" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_seller_ledger_entries_seller_order_id" FOREIGN KEY ("seller_order_id") REFERENCES "seller_orders" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tenant_seller_ledger_entries_payout_id_seller_id" FOREIGN KEY ("payout_id", "seller_id") REFERENCES "payouts" ("id", "seller_id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tenant_seller_ledger_entries_seller_order_id_seller_id" FOREIGN KEY ("seller_order_id", "seller_id") REFERENCES "seller_orders" ("id", "seller_id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "shipment_events" (
  "id" BIGSERIAL NOT NULL,
  "shipment_id" BIGINT NOT NULL,
  "status" TEXT NOT NULL,
  "description" TEXT,
  "location" TEXT,
  "occurred_at" TIMESTAMPTZ NOT NULL,
  "raw_payload" JSONB,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "fk_shipment_events_shipment_id" FOREIGN KEY ("shipment_id") REFERENCES "shipments" ("id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "shipment_items" (
  "id" BIGSERIAL NOT NULL,
  "shipment_id" BIGINT NOT NULL,
  "seller_order_id" BIGINT NOT NULL,
  "order_item_id" BIGINT NOT NULL,
  "quantity" NUMERIC(14,3) NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_shipment_items_shipment_id_order_item_id" UNIQUE ("shipment_id", "order_item_id"),
  CONSTRAINT "fk_shipment_items_order_item_id" FOREIGN KEY ("order_item_id") REFERENCES "order_items" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_shipment_items_shipment_id" FOREIGN KEY ("shipment_id") REFERENCES "shipments" ("id") ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE "supplier_purchase_orders" (
  "id" BIGSERIAL NOT NULL,
  "seller_id" BIGINT NOT NULL,
  "supplier_id" BIGINT NOT NULL,
  "warehouse_id" BIGINT NOT NULL,
  "po_number" TEXT NOT NULL,
  "currency_code" TEXT NOT NULL,
  "total" NUMERIC(20,4) NOT NULL DEFAULT 0,
  "expected_on" DATE,
  "supplier_invoice_number" TEXT,
  "notes" TEXT,
  "created_by_user_id" BIGINT NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "base_currency_code" TEXT NOT NULL,
  "exchange_rate" NUMERIC(20,10) NOT NULL,
  "base_total" NUMERIC(20,4) NOT NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_supplier_purchase_orders_id_currency" UNIQUE ("id", "currency_code"),
  CONSTRAINT "uq_supplier_purchase_orders_id_seller_id" UNIQUE ("id", "seller_id"),
  CONSTRAINT "uq_supplier_purchase_orders_po_number" UNIQUE ("po_number"),
  CONSTRAINT "chk_supplier_purchase_orders_base_fx" CHECK (("base_currency_code" IS NULL AND "exchange_rate" IS NULL AND "base_total" IS NULL) OR ("base_currency_code" IS NOT NULL AND "exchange_rate" > 0 AND "base_total" IS NOT NULL)),
  CONSTRAINT "fk_supplier_purchase_orders_base_currency" FOREIGN KEY ("base_currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_supplier_purchase_orders_created_by_user_id" FOREIGN KEY ("created_by_user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_supplier_purchase_orders_currency_code" FOREIGN KEY ("currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_supplier_purchase_orders_seller_id" FOREIGN KEY ("seller_id") REFERENCES "sellers" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_supplier_purchase_orders_supplier_id" FOREIGN KEY ("supplier_id") REFERENCES "suppliers" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_supplier_purchase_orders_warehouse_id" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tenant_supplier_purchase_orders_supplier_id_seller_id" FOREIGN KEY ("supplier_id", "seller_id") REFERENCES "suppliers" ("id", "seller_id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tenant_supplier_purchase_orders_warehouse_id_seller_id" FOREIGN KEY ("warehouse_id", "seller_id") REFERENCES "warehouses" ("id", "seller_id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "goods_receipts" (
  "id" BIGSERIAL NOT NULL,
  "seller_id" BIGINT NOT NULL,
  "supplier_purchase_order_id" BIGINT NOT NULL,
  "grn_number" TEXT NOT NULL,
  "received_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "received_by_user_id" BIGINT NOT NULL,
  "notes" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_goods_receipts_grn_number" UNIQUE ("grn_number"),
  CONSTRAINT "fk_goods_receipts_received_by_user_id" FOREIGN KEY ("received_by_user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_goods_receipts_supplier_purchase_order_id" FOREIGN KEY ("supplier_purchase_order_id") REFERENCES "supplier_purchase_orders" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tenant_goods_receipts_supplier_purchase_order_i_y043yr" FOREIGN KEY ("supplier_purchase_order_id", "seller_id") REFERENCES "supplier_purchase_orders" ("id", "seller_id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "supplier_purchase_order_items" (
  "id" BIGSERIAL NOT NULL,
  "supplier_purchase_order_id" BIGINT NOT NULL,
  "seller_id" BIGINT NOT NULL,
  "listing_variant_id" BIGINT NOT NULL,
  "quantity" NUMERIC(14,3) NOT NULL,
  "unit_cost" NUMERIC(20,4) NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "currency_code" TEXT NOT NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_supplier_purchase_order_items_supplier_purchase_ik4k6y" UNIQUE ("supplier_purchase_order_id", "listing_variant_id"),
  CONSTRAINT "fk_supplier_purchase_order_items_currency" FOREIGN KEY ("currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_supplier_purchase_order_items_listing_variant_id" FOREIGN KEY ("listing_variant_id") REFERENCES "listing_variants" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_supplier_purchase_order_items_po_currency" FOREIGN KEY ("supplier_purchase_order_id", "currency_code") REFERENCES "supplier_purchase_orders" ("id", "currency_code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_supplier_purchase_order_items_supplier_purchase_order_id" FOREIGN KEY ("supplier_purchase_order_id") REFERENCES "supplier_purchase_orders" ("id") ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "fk_tenant_supplier_purchase_order_items_listing_va_117wj7m" FOREIGN KEY ("listing_variant_id", "seller_id") REFERENCES "listing_variants" ("id", "seller_id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tenant_supplier_purchase_order_items_supplier_p_hnsk09" FOREIGN KEY ("supplier_purchase_order_id", "seller_id") REFERENCES "supplier_purchase_orders" ("id", "seller_id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "goods_receipt_items" (
  "id" BIGSERIAL NOT NULL,
  "goods_receipt_id" BIGINT NOT NULL,
  "supplier_purchase_order_id" BIGINT NOT NULL,
  "supplier_purchase_order_item_id" BIGINT NOT NULL,
  "received_qty" NUMERIC(14,3) NOT NULL,
  "accepted_qty" NUMERIC(14,3) NOT NULL,
  "rejected_qty" NUMERIC(14,3) NOT NULL DEFAULT 0,
  "note" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_goods_receipt_items_goods_receipt_id_supplier_p_85xqmh" UNIQUE ("goods_receipt_id", "supplier_purchase_order_item_id"),
  CONSTRAINT "chk_receipt_qty" CHECK (received_qty = accepted_qty + rejected_qty),
  CONSTRAINT "fk_goods_receipt_items_goods_receipt_id" FOREIGN KEY ("goods_receipt_id") REFERENCES "goods_receipts" ("id") ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "fk_goods_receipt_items_supplier_purchase_order_item_id" FOREIGN KEY ("supplier_purchase_order_item_id") REFERENCES "supplier_purchase_order_items" ("id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "stock_movements" (
  "id" BIGSERIAL NOT NULL,
  "seller_id" BIGINT NOT NULL,
  "warehouse_id" BIGINT NOT NULL,
  "listing_variant_id" BIGINT NOT NULL,
  "on_hand_delta" NUMERIC(14,3) NOT NULL DEFAULT 0,
  "reserved_delta" NUMERIC(14,3) NOT NULL DEFAULT 0,
  "order_item_id" BIGINT,
  "goods_receipt_item_id" BIGINT,
  "reason" TEXT,
  "created_by_user_id" BIGINT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "fk_stock_movements_created_by_user_id" FOREIGN KEY ("created_by_user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_stock_movements_goods_receipt_item_id" FOREIGN KEY ("goods_receipt_item_id") REFERENCES "goods_receipt_items" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_stock_movements_listing_variant_id" FOREIGN KEY ("listing_variant_id") REFERENCES "listing_variants" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_stock_movements_order_item_id" FOREIGN KEY ("order_item_id") REFERENCES "order_items" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_stock_movements_warehouse_id" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses" ("id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "tickets" (
  "id" BIGSERIAL NOT NULL,
  "ticket_number" TEXT NOT NULL DEFAULT ('TKT-' || lpad(nextval('ticket_number_seq')::text, 8, '0')),
  "type" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "opened_by_user_id" BIGINT NOT NULL,
  "company_id" BIGINT,
  "seller_id" BIGINT,
  "order_id" BIGINT,
  "seller_order_id" BIGINT,
  "return_request_id" BIGINT,
  "quotation_id" BIGINT,
  "listing_id" BIGINT,
  "status" TEXT NOT NULL DEFAULT 'open',
  "priority" TEXT NOT NULL DEFAULT 'normal',
  "assigned_to_user_id" BIGINT,
  "resolution" TEXT,
  "resolved_by_user_id" BIGINT,
  "resolved_at" TIMESTAMPTZ,
  "sla_due_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_tickets_ticket_number" UNIQUE ("ticket_number"),
  CONSTRAINT "chk_ticket_priority" CHECK (priority IN ('low','normal','high','urgent')),
  CONSTRAINT "chk_ticket_status" CHECK (status IN ('open','pending','resolved','closed')),
  CONSTRAINT "fk_tickets_assigned_to_user_id" FOREIGN KEY ("assigned_to_user_id") REFERENCES "platform_staff" ("user_id") ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT "fk_tickets_company_id" FOREIGN KEY ("company_id") REFERENCES "companies" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tickets_listing_id" FOREIGN KEY ("listing_id") REFERENCES "listings" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tickets_opened_by_user_id" FOREIGN KEY ("opened_by_user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tickets_order_id" FOREIGN KEY ("order_id") REFERENCES "orders" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tickets_quotation_id" FOREIGN KEY ("quotation_id") REFERENCES "quotations" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tickets_resolved_by_user_id" FOREIGN KEY ("resolved_by_user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT "fk_tickets_return_request_id" FOREIGN KEY ("return_request_id") REFERENCES "return_requests" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tickets_seller_id" FOREIGN KEY ("seller_id") REFERENCES "sellers" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_tickets_seller_order_id" FOREIGN KEY ("seller_order_id") REFERENCES "seller_orders" ("id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "ticket_messages" (
  "id" BIGSERIAL NOT NULL,
  "ticket_id" BIGINT NOT NULL,
  "sender_user_id" BIGINT NOT NULL,
  "body" TEXT NOT NULL,
  "is_internal" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "fk_ticket_messages_sender_user_id" FOREIGN KEY ("sender_user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_ticket_messages_ticket_id" FOREIGN KEY ("ticket_id") REFERENCES "tickets" ("id") ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE TABLE "wallet_transactions" (
  "id" BIGSERIAL NOT NULL,
  "user_id" BIGINT NOT NULL,
  "type" TEXT NOT NULL,
  "amount" NUMERIC(20,4) NOT NULL,
  "currency_code" TEXT NOT NULL,
  "refund_id" BIGINT,
  "payment_id" BIGINT,
  "description" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "base_currency_code" TEXT NOT NULL,
  "exchange_rate" NUMERIC(20,10) NOT NULL,
  "base_amount" NUMERIC(20,4) NOT NULL,
  PRIMARY KEY ("id"),
  CONSTRAINT "chk_wallet_amount" CHECK (amount > 0),
  CONSTRAINT "chk_wallet_base_fx" CHECK (("base_currency_code" IS NULL AND "exchange_rate" IS NULL AND "base_amount" IS NULL) OR ("base_currency_code" IS NOT NULL AND "exchange_rate" > 0 AND "base_amount" IS NOT NULL)),
  CONSTRAINT "fk_wallet_base_currency" FOREIGN KEY ("base_currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_wallet_transactions_currency_code" FOREIGN KEY ("currency_code") REFERENCES "currencies" ("code") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_wallet_transactions_payment_id" FOREIGN KEY ("payment_id") REFERENCES "payments" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_wallet_transactions_refund_id" FOREIGN KEY ("refund_id") REFERENCES "refunds" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT "fk_wallet_transactions_user_id" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE RESTRICT
);

CREATE TABLE "webhook_events" (
  "id" BIGSERIAL NOT NULL,
  "provider" TEXT NOT NULL,
  "external_event_id" TEXT NOT NULL,
  "event_type" TEXT,
  "payload" JSONB NOT NULL,
  "signature_valid" BOOLEAN NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'received',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "last_error" TEXT,
  "received_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "processed_at" TIMESTAMPTZ,
  PRIMARY KEY ("id"),
  CONSTRAINT "uq_webhook_events_provider_external_event_id" UNIQUE ("provider", "external_event_id"),
  CONSTRAINT "chk_webhook_status" CHECK (status IN ('received','processed','failed'))
);

CREATE TABLE "wishlist_items" (
  "user_id" BIGINT NOT NULL,
  "product_id" BIGINT NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("user_id", "product_id"),
  CONSTRAINT "fk_wishlist_items_product_id" FOREIGN KEY ("product_id") REFERENCES "products" ("id") ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "fk_wishlist_items_user_id" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE UNIQUE INDEX "uq_partial_addresses_user_id" ON "addresses" ("user_id") WHERE is_default AND user_id IS NOT NULL;
CREATE UNIQUE INDEX "uq_partial_addresses_company_id" ON "addresses" ("company_id") WHERE is_default AND company_id IS NOT NULL;
CREATE UNIQUE INDEX "uq_partial_seller_payout_methods_seller_id" ON "seller_payout_methods" ("seller_id") WHERE is_default;
CREATE UNIQUE INDEX "uq_partial_carts_user_id" ON "carts" ("user_id") WHERE company_id IS NULL;
CREATE UNIQUE INDEX "uq_partial_carts_user_id_company_id" ON "carts" ("user_id", "company_id") WHERE company_id IS NOT NULL;
CREATE UNIQUE INDEX "uq_partial_promotion_targets_promotion_id_category_id" ON "promotion_targets" ("promotion_id", "category_id") WHERE category_id IS NOT NULL;
CREATE UNIQUE INDEX "uq_partial_promotion_targets_promotion_id_product_id" ON "promotion_targets" ("promotion_id", "product_id") WHERE product_id IS NOT NULL;
CREATE UNIQUE INDEX "uq_partial_promotion_targets_promotion_id_listing_id" ON "promotion_targets" ("promotion_id", "listing_id") WHERE listing_id IS NOT NULL;
CREATE UNIQUE INDEX "uq_partial_invoices_seller_order_id" ON "invoices" ("seller_order_id") WHERE type = 'invoice';
CREATE UNIQUE INDEX "uq_partial_product_attribute_values_product_id_attribute_id" ON "product_attribute_values" ("product_id", "attribute_id") WHERE variant_id IS NULL;
CREATE UNIQUE INDEX "uq_partial_product_attribute_values_product_id_var_gwd80t" ON "product_attribute_values" ("product_id", "variant_id", "attribute_id") WHERE variant_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS "idx_tax_rates_tax_category_id" ON "tax_rates" ("tax_category_id");
CREATE INDEX IF NOT EXISTS "idx_users_referred_by_user_id" ON "users" ("referred_by_user_id");
CREATE INDEX IF NOT EXISTS "idx_otp_challenges_user_id" ON "otp_challenges" ("user_id");
CREATE INDEX IF NOT EXISTS "idx_user_sessions_user_id" ON "user_sessions" ("user_id");
CREATE INDEX IF NOT EXISTS "idx_role_permissions_role_id" ON "role_permissions" ("role_id");
CREATE INDEX IF NOT EXISTS "idx_role_permissions_permission_id" ON "role_permissions" ("permission_id");
CREATE INDEX IF NOT EXISTS "idx_platform_staff_user_id" ON "platform_staff" ("user_id");
CREATE INDEX IF NOT EXISTS "idx_platform_staff_role_id" ON "platform_staff" ("role_id");
CREATE INDEX IF NOT EXISTS "idx_companies_verified_by_user_id" ON "companies" ("verified_by_user_id");
CREATE INDEX IF NOT EXISTS "idx_companies_verification_status" ON "companies" ("verification_status");
CREATE INDEX IF NOT EXISTS "idx_addresses_user_id" ON "addresses" ("user_id");
CREATE INDEX IF NOT EXISTS "idx_addresses_company_id" ON "addresses" ("company_id");
CREATE INDEX IF NOT EXISTS "idx_sellers_created_by_user_id" ON "sellers" ("created_by_user_id");
CREATE INDEX IF NOT EXISTS "idx_seller_members_seller_id" ON "seller_members" ("seller_id");
CREATE INDEX IF NOT EXISTS "idx_seller_members_user_id" ON "seller_members" ("user_id");
CREATE INDEX IF NOT EXISTS "idx_seller_members_role_id" ON "seller_members" ("role_id");
CREATE INDEX IF NOT EXISTS "idx_seller_verifications_seller_id" ON "seller_verifications" ("seller_id");
CREATE INDEX IF NOT EXISTS "idx_seller_verifications_submitted_by_user_id" ON "seller_verifications" ("submitted_by_user_id");
CREATE INDEX IF NOT EXISTS "idx_seller_verifications_reviewed_by_user_id" ON "seller_verifications" ("reviewed_by_user_id");
CREATE INDEX IF NOT EXISTS "idx_seller_payout_methods_seller_id" ON "seller_payout_methods" ("seller_id");
CREATE INDEX IF NOT EXISTS "idx_seller_payout_methods_verified_by_user_id" ON "seller_payout_methods" ("verified_by_user_id");
CREATE INDEX IF NOT EXISTS "idx_seller_policies_seller_id" ON "seller_policies" ("seller_id");
CREATE INDEX IF NOT EXISTS "idx_seller_policies_created_by_user_id" ON "seller_policies" ("created_by_user_id");
CREATE INDEX IF NOT EXISTS "idx_invitations_seller_id" ON "invitations" ("seller_id");
CREATE INDEX IF NOT EXISTS "idx_invitations_invited_by_user_id" ON "invitations" ("invited_by_user_id");
CREATE INDEX IF NOT EXISTS "idx_invitations_accepted_by_user_id" ON "invitations" ("accepted_by_user_id");
CREATE INDEX IF NOT EXISTS "idx_invitations_role_id" ON "invitations" ("role_id");
CREATE INDEX IF NOT EXISTS "idx_categories_parent_id" ON "categories" ("parent_id");
CREATE INDEX IF NOT EXISTS "idx_attribute_options_attribute_id" ON "attribute_options" ("attribute_id");
CREATE INDEX IF NOT EXISTS "idx_category_attributes_category_id" ON "category_attributes" ("category_id");
CREATE INDEX IF NOT EXISTS "idx_category_attributes_attribute_id" ON "category_attributes" ("attribute_id");
CREATE INDEX IF NOT EXISTS "idx_products_category_id" ON "products" ("category_id");
CREATE INDEX IF NOT EXISTS "idx_products_brand_id" ON "products" ("brand_id");
CREATE INDEX IF NOT EXISTS "idx_products_tax_category_id" ON "products" ("tax_category_id");
CREATE INDEX IF NOT EXISTS "idx_products_submitted_by_seller_id" ON "products" ("submitted_by_seller_id");
CREATE INDEX IF NOT EXISTS "idx_products_reviewed_by_user_id" ON "products" ("reviewed_by_user_id");
CREATE INDEX IF NOT EXISTS "idx_product_variants_product_id" ON "product_variants" ("product_id");
CREATE INDEX IF NOT EXISTS "idx_product_attribute_values_product_id" ON "product_attribute_values" ("product_id");
CREATE INDEX IF NOT EXISTS "idx_product_attribute_values_attribute_id" ON "product_attribute_values" ("attribute_id");
CREATE INDEX IF NOT EXISTS "idx_product_attribute_values_variant_id" ON "product_attribute_values" ("variant_id");
CREATE INDEX IF NOT EXISTS "idx_product_attribute_values_option_id" ON "product_attribute_values" ("option_id");
CREATE INDEX IF NOT EXISTS "idx_product_media_product_id" ON "product_media" ("product_id");
CREATE INDEX IF NOT EXISTS "idx_product_media_variant_id" ON "product_media" ("variant_id");
CREATE INDEX IF NOT EXISTS "idx_listings_seller_id" ON "listings" ("seller_id");
CREATE INDEX IF NOT EXISTS "idx_listings_product_id" ON "listings" ("product_id");
CREATE INDEX IF NOT EXISTS "idx_listings_reviewed_by_user_id" ON "listings" ("reviewed_by_user_id");
CREATE INDEX IF NOT EXISTS "idx_listing_variants_unit_code" ON "listing_variants" ("unit_code");
CREATE INDEX IF NOT EXISTS "idx_listing_variants_listing_id" ON "listing_variants" ("listing_id");
CREATE INDEX IF NOT EXISTS "idx_listing_variants_product_variant_id" ON "listing_variants" ("product_variant_id");
CREATE INDEX IF NOT EXISTS "idx_price_tiers_listing_variant_id" ON "price_tiers" ("listing_variant_id");
CREATE INDEX IF NOT EXISTS "idx_price_lists_seller_id" ON "price_lists" ("seller_id");
CREATE INDEX IF NOT EXISTS "idx_price_list_companies_price_list_id" ON "price_list_companies" ("price_list_id");
CREATE INDEX IF NOT EXISTS "idx_price_list_companies_company_id" ON "price_list_companies" ("company_id");
CREATE INDEX IF NOT EXISTS "idx_price_list_items_price_list_id" ON "price_list_items" ("price_list_id");
CREATE INDEX IF NOT EXISTS "idx_price_list_items_listing_variant_id" ON "price_list_items" ("listing_variant_id");
CREATE INDEX IF NOT EXISTS "idx_warehouses_seller_id" ON "warehouses" ("seller_id");
CREATE INDEX IF NOT EXISTS "idx_inventory_levels_warehouse_id" ON "inventory_levels" ("warehouse_id");
CREATE INDEX IF NOT EXISTS "idx_inventory_levels_listing_variant_id" ON "inventory_levels" ("listing_variant_id");
CREATE INDEX IF NOT EXISTS "idx_suppliers_seller_id" ON "suppliers" ("seller_id");
CREATE INDEX IF NOT EXISTS "idx_supplier_purchase_orders_seller_id" ON "supplier_purchase_orders" ("seller_id");
CREATE INDEX IF NOT EXISTS "idx_supplier_purchase_orders_currency_code" ON "supplier_purchase_orders" ("currency_code");
CREATE INDEX IF NOT EXISTS "idx_supplier_purchase_orders_created_by_user_id" ON "supplier_purchase_orders" ("created_by_user_id");
CREATE INDEX IF NOT EXISTS "idx_supplier_purchase_orders_supplier_id" ON "supplier_purchase_orders" ("supplier_id");
CREATE INDEX IF NOT EXISTS "idx_supplier_purchase_orders_warehouse_id" ON "supplier_purchase_orders" ("warehouse_id");
CREATE INDEX IF NOT EXISTS "idx_supplier_purchase_order_items_supplier_purchase_order_id" ON "supplier_purchase_order_items" ("supplier_purchase_order_id");
CREATE INDEX IF NOT EXISTS "idx_supplier_purchase_order_items_listing_variant_id" ON "supplier_purchase_order_items" ("listing_variant_id");
CREATE INDEX IF NOT EXISTS "idx_goods_receipts_received_by_user_id" ON "goods_receipts" ("received_by_user_id");
CREATE INDEX IF NOT EXISTS "idx_goods_receipts_supplier_purchase_order_id" ON "goods_receipts" ("supplier_purchase_order_id");
CREATE INDEX IF NOT EXISTS "idx_goods_receipt_items_goods_receipt_id" ON "goods_receipt_items" ("goods_receipt_id");
CREATE INDEX IF NOT EXISTS "idx_goods_receipt_items_supplier_purchase_order_item_id" ON "goods_receipt_items" ("supplier_purchase_order_item_id");
CREATE INDEX IF NOT EXISTS "idx_promotions_seller_id" ON "promotions" ("seller_id");
CREATE INDEX IF NOT EXISTS "idx_promotions_created_by_user_id" ON "promotions" ("created_by_user_id");
CREATE INDEX IF NOT EXISTS "idx_promotion_targets_promotion_id" ON "promotion_targets" ("promotion_id");
CREATE INDEX IF NOT EXISTS "idx_promotion_targets_category_id" ON "promotion_targets" ("category_id");
CREATE INDEX IF NOT EXISTS "idx_promotion_targets_product_id" ON "promotion_targets" ("product_id");
CREATE INDEX IF NOT EXISTS "idx_promotion_targets_listing_id" ON "promotion_targets" ("listing_id");
CREATE INDEX IF NOT EXISTS "idx_shipping_zone_areas_zone_id" ON "shipping_zone_areas" ("zone_id");
CREATE INDEX IF NOT EXISTS "idx_shipping_methods_seller_id" ON "shipping_methods" ("seller_id");
CREATE INDEX IF NOT EXISTS "idx_shipping_methods_carrier_id" ON "shipping_methods" ("carrier_id");
CREATE INDEX IF NOT EXISTS "idx_shipping_rates_shipping_method_id" ON "shipping_rates" ("shipping_method_id");
CREATE INDEX IF NOT EXISTS "idx_shipping_rates_zone_id" ON "shipping_rates" ("zone_id");
CREATE INDEX IF NOT EXISTS "idx_carts_user_id" ON "carts" ("user_id");
CREATE INDEX IF NOT EXISTS "idx_carts_promotion_id" ON "carts" ("promotion_id");
CREATE INDEX IF NOT EXISTS "idx_cart_items_cart_id" ON "cart_items" ("cart_id");
CREATE INDEX IF NOT EXISTS "idx_cart_items_listing_variant_id" ON "cart_items" ("listing_variant_id");
CREATE INDEX IF NOT EXISTS "idx_rfqs_company_id" ON "rfqs" ("company_id");
CREATE INDEX IF NOT EXISTS "idx_rfq_addresses_rfq_id" ON "rfq_addresses" ("rfq_id");
CREATE INDEX IF NOT EXISTS "idx_rfq_items_rfq_id" ON "rfq_items" ("rfq_id");
CREATE INDEX IF NOT EXISTS "idx_rfq_items_product_variant_id" ON "rfq_items" ("product_variant_id");
CREATE INDEX IF NOT EXISTS "idx_rfq_items_unit_code" ON "rfq_items" ("unit_code");
CREATE INDEX IF NOT EXISTS "idx_rfq_sellers_rfq_id" ON "rfq_sellers" ("rfq_id");
CREATE INDEX IF NOT EXISTS "idx_rfq_sellers_seller_id" ON "rfq_sellers" ("seller_id");
CREATE INDEX IF NOT EXISTS "idx_quotations_currency_code" ON "quotations" ("currency_code");
CREATE INDEX IF NOT EXISTS "idx_quotations_created_by_user_id" ON "quotations" ("created_by_user_id");
CREATE INDEX IF NOT EXISTS "idx_quotations_decided_by_user_id" ON "quotations" ("decided_by_user_id");
CREATE INDEX IF NOT EXISTS "idx_quotation_items_rfq_item_id" ON "quotation_items" ("rfq_item_id");
CREATE INDEX IF NOT EXISTS "idx_quotation_items_unit_code" ON "quotation_items" ("unit_code");
CREATE INDEX IF NOT EXISTS "idx_quotation_items_quotation_id" ON "quotation_items" ("quotation_id");
CREATE INDEX IF NOT EXISTS "idx_quotation_items_listing_variant_id" ON "quotation_items" ("listing_variant_id");
CREATE INDEX IF NOT EXISTS "idx_purchase_orders_company_id" ON "purchase_orders" ("company_id");
CREATE INDEX IF NOT EXISTS "idx_purchase_orders_seller_id" ON "purchase_orders" ("seller_id");
CREATE INDEX IF NOT EXISTS "idx_purchase_orders_currency_code" ON "purchase_orders" ("currency_code");
CREATE INDEX IF NOT EXISTS "idx_purchase_orders_acknowledged_by_user_id" ON "purchase_orders" ("acknowledged_by_user_id");
CREATE INDEX IF NOT EXISTS "idx_purchase_orders_quotation_id" ON "purchase_orders" ("quotation_id");
CREATE INDEX IF NOT EXISTS "idx_purchase_order_addresses_purchase_order_id" ON "purchase_order_addresses" ("purchase_order_id");
CREATE INDEX IF NOT EXISTS "idx_purchase_order_items_unit_code" ON "purchase_order_items" ("unit_code");
CREATE INDEX IF NOT EXISTS "idx_purchase_order_items_purchase_order_id" ON "purchase_order_items" ("purchase_order_id");
CREATE INDEX IF NOT EXISTS "idx_purchase_order_items_listing_variant_id" ON "purchase_order_items" ("listing_variant_id");
CREATE INDEX IF NOT EXISTS "idx_orders_buyer_user_id" ON "orders" ("buyer_user_id");
CREATE INDEX IF NOT EXISTS "idx_orders_currency_code" ON "orders" ("currency_code");
CREATE INDEX IF NOT EXISTS "idx_order_addresses_order_id" ON "order_addresses" ("order_id");
CREATE INDEX IF NOT EXISTS "idx_seller_orders_order_id" ON "seller_orders" ("order_id");
CREATE INDEX IF NOT EXISTS "idx_seller_orders_seller_id" ON "seller_orders" ("seller_id");
CREATE INDEX IF NOT EXISTS "idx_seller_orders_shipping_method_id" ON "seller_orders" ("shipping_method_id");
CREATE INDEX IF NOT EXISTS "idx_seller_orders_warehouse_id" ON "seller_orders" ("warehouse_id");
CREATE INDEX IF NOT EXISTS "idx_seller_orders_purchase_order_id" ON "seller_orders" ("purchase_order_id");
CREATE INDEX IF NOT EXISTS "idx_seller_orders_return_policy_id" ON "seller_orders" ("return_policy_id");
CREATE INDEX IF NOT EXISTS "idx_order_items_unit_code" ON "order_items" ("unit_code");
CREATE INDEX IF NOT EXISTS "idx_order_items_seller_order_id" ON "order_items" ("seller_order_id");
CREATE INDEX IF NOT EXISTS "idx_order_items_listing_variant_id" ON "order_items" ("listing_variant_id");
CREATE INDEX IF NOT EXISTS "idx_order_promotions_order_id" ON "order_promotions" ("order_id");
CREATE INDEX IF NOT EXISTS "idx_order_promotions_promotion_id" ON "order_promotions" ("promotion_id");
CREATE INDEX IF NOT EXISTS "idx_order_promotions_seller_order_id" ON "order_promotions" ("seller_order_id");
CREATE INDEX IF NOT EXISTS "idx_order_status_events_order_id" ON "order_status_events" ("order_id");
CREATE INDEX IF NOT EXISTS "idx_order_status_events_actor_user_id" ON "order_status_events" ("actor_user_id");
CREATE INDEX IF NOT EXISTS "idx_order_status_events_seller_order_id" ON "order_status_events" ("seller_order_id");
CREATE INDEX IF NOT EXISTS "idx_cancellation_requests_order_item_id" ON "cancellation_requests" ("order_item_id");
CREATE INDEX IF NOT EXISTS "idx_cancellation_requests_requested_by_user_id" ON "cancellation_requests" ("requested_by_user_id");
CREATE INDEX IF NOT EXISTS "idx_cancellation_requests_decided_by_user_id" ON "cancellation_requests" ("decided_by_user_id");
CREATE INDEX IF NOT EXISTS "idx_stock_movements_order_item_id" ON "stock_movements" ("order_item_id");
CREATE INDEX IF NOT EXISTS "idx_stock_movements_goods_receipt_item_id" ON "stock_movements" ("goods_receipt_item_id");
CREATE INDEX IF NOT EXISTS "idx_stock_movements_created_by_user_id" ON "stock_movements" ("created_by_user_id");
CREATE INDEX IF NOT EXISTS "idx_stock_movements_warehouse_id" ON "stock_movements" ("warehouse_id");
CREATE INDEX IF NOT EXISTS "idx_stock_movements_listing_variant_id" ON "stock_movements" ("listing_variant_id");
CREATE INDEX IF NOT EXISTS "idx_payments_order_id" ON "payments" ("order_id");
CREATE INDEX IF NOT EXISTS "idx_payments_payer_user_id" ON "payments" ("payer_user_id");
CREATE INDEX IF NOT EXISTS "idx_payments_currency_code" ON "payments" ("currency_code");
CREATE INDEX IF NOT EXISTS "idx_payments_seller_order_id" ON "payments" ("seller_order_id");
CREATE INDEX IF NOT EXISTS "idx_shipments_seller_order_id" ON "shipments" ("seller_order_id");
CREATE INDEX IF NOT EXISTS "idx_shipments_carrier_id" ON "shipments" ("carrier_id");
CREATE INDEX IF NOT EXISTS "idx_shipment_items_shipment_id" ON "shipment_items" ("shipment_id");
CREATE INDEX IF NOT EXISTS "idx_shipment_items_order_item_id" ON "shipment_items" ("order_item_id");
CREATE INDEX IF NOT EXISTS "idx_shipment_events_shipment_id" ON "shipment_events" ("shipment_id");
CREATE INDEX IF NOT EXISTS "idx_return_requests_seller_order_id" ON "return_requests" ("seller_order_id");
CREATE INDEX IF NOT EXISTS "idx_return_requests_requested_by_user_id" ON "return_requests" ("requested_by_user_id");
CREATE INDEX IF NOT EXISTS "idx_return_requests_decided_by_user_id" ON "return_requests" ("decided_by_user_id");
CREATE INDEX IF NOT EXISTS "idx_return_requests_return_carrier_id" ON "return_requests" ("return_carrier_id");
CREATE INDEX IF NOT EXISTS "idx_return_requests_replacement_shipment_id" ON "return_requests" ("replacement_shipment_id");
CREATE INDEX IF NOT EXISTS "idx_return_items_inspected_by_user_id" ON "return_items" ("inspected_by_user_id");
CREATE INDEX IF NOT EXISTS "idx_return_items_return_request_id" ON "return_items" ("return_request_id");
CREATE INDEX IF NOT EXISTS "idx_return_items_order_item_id" ON "return_items" ("order_item_id");
CREATE INDEX IF NOT EXISTS "idx_refunds_cancellation_request_id" ON "refunds" ("cancellation_request_id");
CREATE INDEX IF NOT EXISTS "idx_refunds_currency_code" ON "refunds" ("currency_code");
CREATE INDEX IF NOT EXISTS "idx_refunds_requested_by_user_id" ON "refunds" ("requested_by_user_id");
CREATE INDEX IF NOT EXISTS "idx_refunds_approved_by_user_id" ON "refunds" ("approved_by_user_id");
CREATE INDEX IF NOT EXISTS "idx_refunds_payment_id" ON "refunds" ("payment_id");
CREATE INDEX IF NOT EXISTS "idx_refunds_seller_order_id" ON "refunds" ("seller_order_id");
CREATE INDEX IF NOT EXISTS "idx_refunds_return_request_id" ON "refunds" ("return_request_id");
CREATE INDEX IF NOT EXISTS "idx_commission_rules_seller_id" ON "commission_rules" ("seller_id");
CREATE INDEX IF NOT EXISTS "idx_commission_rules_category_id" ON "commission_rules" ("category_id");
CREATE INDEX IF NOT EXISTS "idx_commission_rules_created_by_user_id" ON "commission_rules" ("created_by_user_id");
CREATE INDEX IF NOT EXISTS "idx_payouts_seller_id" ON "payouts" ("seller_id");
CREATE INDEX IF NOT EXISTS "idx_payouts_currency_code" ON "payouts" ("currency_code");
CREATE INDEX IF NOT EXISTS "idx_payouts_requested_by_user_id" ON "payouts" ("requested_by_user_id");
CREATE INDEX IF NOT EXISTS "idx_payouts_approved_by_user_id" ON "payouts" ("approved_by_user_id");
CREATE INDEX IF NOT EXISTS "idx_payouts_payout_method_id" ON "payouts" ("payout_method_id");
CREATE INDEX IF NOT EXISTS "idx_seller_ledger_entries_seller_id" ON "seller_ledger_entries" ("seller_id");
CREATE INDEX IF NOT EXISTS "idx_seller_ledger_entries_currency_code" ON "seller_ledger_entries" ("currency_code");
CREATE INDEX IF NOT EXISTS "idx_seller_ledger_entries_refund_id" ON "seller_ledger_entries" ("refund_id");
CREATE INDEX IF NOT EXISTS "idx_seller_ledger_entries_created_by_user_id" ON "seller_ledger_entries" ("created_by_user_id");
CREATE INDEX IF NOT EXISTS "idx_seller_ledger_entries_seller_order_id" ON "seller_ledger_entries" ("seller_order_id");
CREATE INDEX IF NOT EXISTS "idx_seller_ledger_entries_payout_id" ON "seller_ledger_entries" ("payout_id");
CREATE INDEX IF NOT EXISTS "idx_credit_accounts_seller_id" ON "credit_accounts" ("seller_id");
CREATE INDEX IF NOT EXISTS "idx_credit_accounts_company_id" ON "credit_accounts" ("company_id");
CREATE INDEX IF NOT EXISTS "idx_credit_accounts_currency_code" ON "credit_accounts" ("currency_code");
CREATE INDEX IF NOT EXISTS "idx_credit_accounts_approved_by_user_id" ON "credit_accounts" ("approved_by_user_id");
CREATE INDEX IF NOT EXISTS "idx_receivables_credit_account_id" ON "receivables" ("credit_account_id");
CREATE INDEX IF NOT EXISTS "idx_receivables_seller_order_id" ON "receivables" ("seller_order_id");
CREATE INDEX IF NOT EXISTS "idx_wallet_transactions_user_id" ON "wallet_transactions" ("user_id");
CREATE INDEX IF NOT EXISTS "idx_wallet_transactions_currency_code" ON "wallet_transactions" ("currency_code");
CREATE INDEX IF NOT EXISTS "idx_wallet_transactions_refund_id" ON "wallet_transactions" ("refund_id");
CREATE INDEX IF NOT EXISTS "idx_wallet_transactions_payment_id" ON "wallet_transactions" ("payment_id");
CREATE INDEX IF NOT EXISTS "idx_loyalty_transactions_user_id" ON "loyalty_transactions" ("user_id");
CREATE INDEX IF NOT EXISTS "idx_loyalty_transactions_order_id" ON "loyalty_transactions" ("order_id");
CREATE INDEX IF NOT EXISTS "idx_documents_document_type_code" ON "documents" ("document_type_code");
CREATE INDEX IF NOT EXISTS "idx_documents_status" ON "documents" ("status");
CREATE INDEX IF NOT EXISTS "idx_documents_user_id" ON "documents" ("user_id");
CREATE INDEX IF NOT EXISTS "idx_documents_seller_id" ON "documents" ("seller_id");
CREATE INDEX IF NOT EXISTS "idx_documents_company_id" ON "documents" ("company_id");
CREATE INDEX IF NOT EXISTS "idx_documents_product_id" ON "documents" ("product_id");
CREATE INDEX IF NOT EXISTS "idx_documents_reviewed_by_user_id" ON "documents" ("reviewed_by_user_id");
CREATE INDEX IF NOT EXISTS "idx_documents_replaces_document_id" ON "documents" ("replaces_document_id");
CREATE INDEX IF NOT EXISTS "idx_documents_uploaded_by_user_id" ON "documents" ("uploaded_by_user_id");
CREATE INDEX IF NOT EXISTS "idx_document_sequences_seller_id" ON "document_sequences" ("seller_id");
CREATE INDEX IF NOT EXISTS "idx_invoices_seller_id" ON "invoices" ("seller_id");
CREATE INDEX IF NOT EXISTS "idx_invoices_currency_code" ON "invoices" ("currency_code");
CREATE INDEX IF NOT EXISTS "idx_invoices_seller_order_id" ON "invoices" ("seller_order_id");
CREATE INDEX IF NOT EXISTS "idx_invoices_original_invoice_id" ON "invoices" ("original_invoice_id");
CREATE INDEX IF NOT EXISTS "idx_invoice_lines_invoice_id" ON "invoice_lines" ("invoice_id");
CREATE INDEX IF NOT EXISTS "idx_invoice_lines_order_item_id" ON "invoice_lines" ("order_item_id");
CREATE INDEX IF NOT EXISTS "idx_reviews_order_item_id" ON "reviews" ("order_item_id");
CREATE INDEX IF NOT EXISTS "idx_reviews_user_id" ON "reviews" ("user_id");
CREATE INDEX IF NOT EXISTS "idx_reviews_product_id" ON "reviews" ("product_id");
CREATE INDEX IF NOT EXISTS "idx_reviews_seller_id" ON "reviews" ("seller_id");
CREATE INDEX IF NOT EXISTS "idx_product_questions_listing_id" ON "product_questions" ("listing_id");
CREATE INDEX IF NOT EXISTS "idx_product_questions_user_id" ON "product_questions" ("user_id");
CREATE INDEX IF NOT EXISTS "idx_product_questions_answered_by_user_id" ON "product_questions" ("answered_by_user_id");
CREATE INDEX IF NOT EXISTS "idx_wishlist_items_user_id" ON "wishlist_items" ("user_id");
CREATE INDEX IF NOT EXISTS "idx_wishlist_items_product_id" ON "wishlist_items" ("product_id");
CREATE INDEX IF NOT EXISTS "idx_product_alerts_user_id" ON "product_alerts" ("user_id");
CREATE INDEX IF NOT EXISTS "idx_product_alerts_listing_variant_id" ON "product_alerts" ("listing_variant_id");
CREATE INDEX IF NOT EXISTS "idx_tickets_opened_by_user_id" ON "tickets" ("opened_by_user_id");
CREATE INDEX IF NOT EXISTS "idx_tickets_company_id" ON "tickets" ("company_id");
CREATE INDEX IF NOT EXISTS "idx_tickets_seller_id" ON "tickets" ("seller_id");
CREATE INDEX IF NOT EXISTS "idx_tickets_order_id" ON "tickets" ("order_id");
CREATE INDEX IF NOT EXISTS "idx_tickets_seller_order_id" ON "tickets" ("seller_order_id");
CREATE INDEX IF NOT EXISTS "idx_tickets_return_request_id" ON "tickets" ("return_request_id");
CREATE INDEX IF NOT EXISTS "idx_tickets_quotation_id" ON "tickets" ("quotation_id");
CREATE INDEX IF NOT EXISTS "idx_tickets_listing_id" ON "tickets" ("listing_id");
CREATE INDEX IF NOT EXISTS "idx_tickets_assigned_to_user_id" ON "tickets" ("assigned_to_user_id");
CREATE INDEX IF NOT EXISTS "idx_tickets_resolved_by_user_id" ON "tickets" ("resolved_by_user_id");
CREATE INDEX IF NOT EXISTS "idx_ticket_messages_ticket_id" ON "ticket_messages" ("ticket_id");
CREATE INDEX IF NOT EXISTS "idx_ticket_messages_sender_user_id" ON "ticket_messages" ("sender_user_id");
CREATE INDEX IF NOT EXISTS "idx_notifications_user_id" ON "notifications" ("user_id");
CREATE INDEX IF NOT EXISTS "idx_notification_preferences_user_id" ON "notification_preferences" ("user_id");
CREATE INDEX IF NOT EXISTS "idx_platform_settings_updated_by_user_id" ON "platform_settings" ("updated_by_user_id");
CREATE INDEX IF NOT EXISTS "idx_audit_logs_actor_user_id" ON "audit_logs" ("actor_user_id");
CREATE INDEX IF NOT EXISTS "idx_audit_logs_seller_id" ON "audit_logs" ("seller_id");
CREATE INDEX IF NOT EXISTS "idx_audit_logs_company_id" ON "audit_logs" ("company_id");
CREATE INDEX IF NOT EXISTS "idx_listing_variants_listing_id_seller_id" ON "listing_variants" ("listing_id", "seller_id");
CREATE INDEX IF NOT EXISTS "idx_listing_variants_product_variant_id_product_id" ON "listing_variants" ("product_variant_id", "product_id");
CREATE INDEX IF NOT EXISTS "idx_seller_orders_purchase_order_id_seller_id" ON "seller_orders" ("purchase_order_id", "seller_id");
CREATE INDEX IF NOT EXISTS "idx_seller_orders_warehouse_id_seller_id" ON "seller_orders" ("warehouse_id", "seller_id");
CREATE INDEX IF NOT EXISTS "idx_seller_orders_return_policy_id_seller_id" ON "seller_orders" ("return_policy_id", "seller_id");
CREATE INDEX IF NOT EXISTS "idx_purchase_orders_quotation_id_seller_id" ON "purchase_orders" ("quotation_id", "seller_id");
CREATE INDEX IF NOT EXISTS "idx_purchase_order_items_purchase_order_id_seller_id" ON "purchase_order_items" ("purchase_order_id", "seller_id");
CREATE INDEX IF NOT EXISTS "idx_quotation_items_quotation_id_seller_id" ON "quotation_items" ("quotation_id", "seller_id");
CREATE INDEX IF NOT EXISTS "idx_order_items_seller_order_id_seller_id" ON "order_items" ("seller_order_id", "seller_id");
CREATE INDEX IF NOT EXISTS "idx_order_items_listing_variant_id_seller_id" ON "order_items" ("listing_variant_id", "seller_id");
CREATE INDEX IF NOT EXISTS "idx_payouts_payout_method_id_seller_id" ON "payouts" ("payout_method_id", "seller_id");
CREATE INDEX IF NOT EXISTS "idx_invoices_seller_order_id_seller_id" ON "invoices" ("seller_order_id", "seller_id");
CREATE INDEX IF NOT EXISTS "idx_receivables_credit_account_id_seller_id" ON "receivables" ("credit_account_id", "seller_id");
CREATE INDEX IF NOT EXISTS "idx_receivables_seller_order_id_seller_id" ON "receivables" ("seller_order_id", "seller_id");
CREATE INDEX IF NOT EXISTS "idx_seller_ledger_entries_seller_order_id_seller_id" ON "seller_ledger_entries" ("seller_order_id", "seller_id");
CREATE INDEX IF NOT EXISTS "idx_seller_ledger_entries_payout_id_seller_id" ON "seller_ledger_entries" ("payout_id", "seller_id");
CREATE INDEX IF NOT EXISTS "idx_inventory_levels_warehouse_id_seller_id" ON "inventory_levels" ("warehouse_id", "seller_id");
CREATE INDEX IF NOT EXISTS "idx_inventory_levels_listing_variant_id_seller_id" ON "inventory_levels" ("listing_variant_id", "seller_id");
CREATE INDEX IF NOT EXISTS "idx_price_list_items_price_list_id_seller_id" ON "price_list_items" ("price_list_id", "seller_id");
CREATE INDEX IF NOT EXISTS "idx_price_list_items_listing_variant_id_seller_id" ON "price_list_items" ("listing_variant_id", "seller_id");
CREATE INDEX IF NOT EXISTS "idx_supplier_purchase_orders_supplier_id_seller_id" ON "supplier_purchase_orders" ("supplier_id", "seller_id");
CREATE INDEX IF NOT EXISTS "idx_supplier_purchase_orders_warehouse_id_seller_id" ON "supplier_purchase_orders" ("warehouse_id", "seller_id");
CREATE INDEX IF NOT EXISTS "idx_supplier_purchase_order_items_supplier_purchas_69pemo" ON "supplier_purchase_order_items" ("supplier_purchase_order_id", "seller_id");
CREATE INDEX IF NOT EXISTS "idx_supplier_purchase_order_items_listing_variant__19de8g9" ON "supplier_purchase_order_items" ("listing_variant_id", "seller_id");
CREATE INDEX IF NOT EXISTS "idx_goods_receipts_supplier_purchase_order_id_seller_id" ON "goods_receipts" ("supplier_purchase_order_id", "seller_id");
CREATE INDEX IF NOT EXISTS "idx_payments_seller_order_id_order_id" ON "payments" ("seller_order_id", "order_id");
CREATE INDEX IF NOT EXISTS "idx_refunds_payment_id_order_id" ON "refunds" ("payment_id", "order_id");
CREATE INDEX IF NOT EXISTS "idx_refunds_seller_order_id_order_id" ON "refunds" ("seller_order_id", "order_id");
CREATE INDEX IF NOT EXISTS "idx_quotations_rfq_id_seller_id" ON "quotations" ("rfq_id", "seller_id");
CREATE INDEX IF NOT EXISTS "idx_seller_orders_order_id_currency_code" ON "seller_orders" ("order_id", "currency_code");
CREATE INDEX IF NOT EXISTS "idx_payments_order_id_currency_code" ON "payments" ("order_id", "currency_code");
CREATE INDEX IF NOT EXISTS "idx_invoices_seller_order_id_currency_code" ON "invoices" ("seller_order_id", "currency_code");
CREATE INDEX IF NOT EXISTS "idx_refunds_payment_id_currency_code" ON "refunds" ("payment_id", "currency_code");
CREATE INDEX IF NOT EXISTS "idx_product_attribute_values_variant_id_product_id" ON "product_attribute_values" ("variant_id", "product_id");
CREATE INDEX IF NOT EXISTS "idx_product_attribute_values_option_id_attribute_id" ON "product_attribute_values" ("option_id", "attribute_id");
CREATE INDEX IF NOT EXISTS "idx_purchase_orders_company_id_created_by_user_id" ON "purchase_orders" ("company_id", "created_by_user_id");
CREATE INDEX IF NOT EXISTS "idx_rfqs_company_id_created_by_user_id" ON "rfqs" ("company_id", "created_by_user_id");
CREATE INDEX IF NOT EXISTS "idx_orders_company_id_buyer_user_id" ON "orders" ("company_id", "buyer_user_id");
CREATE INDEX IF NOT EXISTS "idx_carts_company_id_user_id" ON "carts" ("company_id", "user_id");
CREATE INDEX IF NOT EXISTS "idx_query_users_email" ON "users" ("email");
CREATE INDEX IF NOT EXISTS "idx_query_users_phone" ON "users" ("phone");
CREATE INDEX IF NOT EXISTS "idx_query_user_sessions_user_id_token_family" ON "user_sessions" ("user_id", "token_family");
CREATE INDEX IF NOT EXISTS "idx_query_otp_challenges_identifier_channel_purpos_27yrvf" ON "otp_challenges" ("identifier", "channel", "purpose", "created_at");
CREATE INDEX IF NOT EXISTS "idx_query_mfa_backup_codes_user_id" ON "mfa_backup_codes" ("user_id");
CREATE INDEX IF NOT EXISTS "idx_query_user_roles_role_id" ON "user_roles" ("role_id");
CREATE INDEX IF NOT EXISTS "idx_query_user_sessions_replaced_by_session_id" ON "user_sessions" ("replaced_by_session_id");
CREATE INDEX IF NOT EXISTS "idx_query_otp_challenges_user_id" ON "otp_challenges" ("user_id");
CREATE INDEX IF NOT EXISTS "idx_query_orders_buyer_user_id_placed_at" ON "orders" ("buyer_user_id", "placed_at");
CREATE INDEX IF NOT EXISTS "idx_query_orders_status_placed_at" ON "orders" ("status", "placed_at");
CREATE INDEX IF NOT EXISTS "idx_query_seller_orders_seller_id_status" ON "seller_orders" ("seller_id", "status");
CREATE INDEX IF NOT EXISTS "idx_query_payments_order_id_status" ON "payments" ("order_id", "status");
CREATE INDEX IF NOT EXISTS "idx_query_shipments_seller_order_id_status" ON "shipments" ("seller_order_id", "status");
CREATE INDEX IF NOT EXISTS "idx_query_return_requests_seller_order_id_status" ON "return_requests" ("seller_order_id", "status");
CREATE INDEX IF NOT EXISTS "idx_query_refunds_order_id_status" ON "refunds" ("order_id", "status");
CREATE INDEX IF NOT EXISTS "idx_query_payouts_seller_id_status" ON "payouts" ("seller_id", "status");
CREATE INDEX IF NOT EXISTS "idx_query_notifications_user_id_read_at" ON "notifications" ("user_id", "read_at");
CREATE INDEX IF NOT EXISTS "idx_query_notifications_status_created_at" ON "notifications" ("status", "created_at");
CREATE INDEX IF NOT EXISTS "idx_query_outbox_events_status_created_at" ON "outbox_events" ("status", "created_at");
CREATE INDEX IF NOT EXISTS "idx_query_webhook_events_status_received_at" ON "webhook_events" ("status", "received_at");
CREATE INDEX IF NOT EXISTS "idx_query_audit_logs_actor_user_id_created_at" ON "audit_logs" ("actor_user_id", "created_at");
CREATE INDEX IF NOT EXISTS "idx_query_audit_logs_action_created_at" ON "audit_logs" ("action", "created_at");
CREATE INDEX IF NOT EXISTS "idx_query_audit_logs_entity_type_entity_id" ON "audit_logs" ("entity_type", "entity_id");
CREATE INDEX IF NOT EXISTS "idx_query_products_category_id_brand_id" ON "products" ("category_id", "brand_id");
CREATE INDEX IF NOT EXISTS "idx_query_listings_seller_id_product_id" ON "listings" ("seller_id", "product_id");
CREATE INDEX IF NOT EXISTS "idx_query_listing_variants_listing_id_is_active" ON "listing_variants" ("listing_id", "is_active");
CREATE INDEX IF NOT EXISTS "idx_query_inventory_levels_listing_variant_id_warehouse_id" ON "inventory_levels" ("listing_variant_id", "warehouse_id");
CREATE INDEX IF NOT EXISTS "idx_query_tickets_status_sla_due_at" ON "tickets" ("status", "sla_due_at");
CREATE INDEX IF NOT EXISTS "idx_query_tickets_assigned_to_user_id_status" ON "tickets" ("assigned_to_user_id", "status");
CREATE UNIQUE INDEX IF NOT EXISTS "uq_users_email_lower" ON "users" (lower("email")) WHERE "email" IS NOT NULL;
CREATE INDEX IF NOT EXISTS "idx_seller_orders_currency_code" ON "seller_orders" ("currency_code");
CREATE UNIQUE INDEX "uq_currencies_single_base" ON "currencies" ("is_base") WHERE "is_base";
CREATE UNIQUE INDEX "uq_sellers_country_tax_id" ON "sellers" ("country_code", "tax_id") WHERE "tax_id" IS NOT NULL;
CREATE UNIQUE INDEX "uq_companies_country_tax_id" ON "companies" ("country_code", "tax_id") WHERE "tax_id" IS NOT NULL;
CREATE UNIQUE INDEX "uq_tax_rates_jurisdiction_type_date" ON "tax_rates" ("tax_category_id", "jurisdiction_id", "tax_type", "valid_from");
CREATE UNIQUE INDEX "uq_shipping_zones_country_name" ON "shipping_zones" (COALESCE("country_code", ''), "name");
CREATE UNIQUE INDEX "uq_shipping_zone_areas_country_area" ON "shipping_zone_areas" ("country_code", COALESCE("region", ''));
CREATE INDEX "idx_countries_default_currency" ON "countries" ("default_currency_code");
CREATE INDEX "idx_country_regions_country" ON "country_regions" ("country_code");
CREATE INDEX "idx_exchange_rates_pair_time" ON "exchange_rates" ("base_currency_code", "quote_currency_code", "effective_at" DESC);
CREATE INDEX "idx_translations_entity" ON "translations" ("entity_type", "entity_id", "locale");
CREATE INDEX "idx_tax_jurisdictions_country" ON "tax_jurisdictions" ("country_code");
CREATE INDEX "idx_tax_jurisdictions_region" ON "tax_jurisdictions" ("region_id");
CREATE UNIQUE INDEX "uq_tax_registrations_owner" ON "tax_registrations" (COALESCE("company_id", 0), COALESCE("seller_id", 0), "country_code", "tax_type");
CREATE INDEX "idx_tax_registrations_company" ON "tax_registrations" ("company_id");
CREATE INDEX "idx_tax_registrations_seller" ON "tax_registrations" ("seller_id");
CREATE UNIQUE INDEX "uq_tax_registrations_value" ON "tax_registrations" ("country_code", "tax_type", "tax_id");
CREATE INDEX "idx_payment_provider_countries_country" ON "payment_provider_countries" ("country_code", "currency_code");
CREATE INDEX "idx_shipping_method_countries_country" ON "shipping_method_countries" ("country_code");
CREATE INDEX "idx_listing_variants_currency" ON "listing_variants" ("currency_code");
CREATE INDEX "idx_price_tiers_currency" ON "price_tiers" ("currency_code");
CREATE INDEX "idx_price_lists_currency" ON "price_lists" ("currency_code");
CREATE INDEX "idx_price_list_items_currency" ON "price_list_items" ("currency_code");
CREATE INDEX "idx_promotions_currency" ON "promotions" ("currency_code");
CREATE INDEX "idx_promotions_country" ON "promotions" ("country_code");
CREATE INDEX "idx_carts_currency" ON "carts" ("currency_code");
CREATE INDEX "idx_shipping_rates_currency" ON "shipping_rates" ("currency_code");
CREATE INDEX "idx_orders_base_currency" ON "orders" ("base_currency_code");
CREATE INDEX "idx_payments_base_currency" ON "payments" ("base_currency_code");
CREATE INDEX "idx_refunds_base_currency" ON "refunds" ("base_currency_code");
CREATE INDEX "idx_payouts_base_currency" ON "payouts" ("base_currency_code");
CREATE INDEX "idx_seller_ledger_base_currency" ON "seller_ledger_entries" ("base_currency_code");
CREATE INDEX "idx_receivables_currency" ON "receivables" ("currency_code");
CREATE INDEX "idx_invoices_base_currency" ON "invoices" ("base_currency_code");
CREATE INDEX "idx_shipments_destination_country" ON "shipments" ("destination_country_code");
CREATE INDEX "idx_product_variants_origin" ON "product_variants" ("country_of_origin_code");
CREATE INDEX "idx_cart_items_currency" ON "cart_items" ("currency_code");
CREATE INDEX "idx_order_items_currency" ON "order_items" ("currency_code");
CREATE INDEX "idx_shipments_currency" ON "shipments" ("currency_code");
CREATE INDEX "idx_invoice_lines_currency" ON "invoice_lines" ("currency_code");
CREATE INDEX "idx_rfqs_currency" ON "rfqs" ("currency_code");
CREATE UNIQUE INDEX "uq_suppliers_country_tax_id" ON "suppliers" ("seller_id", "country_code", "tax_id") WHERE "tax_id" IS NOT NULL;
CREATE INDEX "idx_suppliers_country" ON "suppliers" ("country_code");
CREATE INDEX "idx_quotations_base_currency" ON "quotations" ("base_currency_code");
CREATE INDEX "idx_purchase_orders_base_currency" ON "purchase_orders" ("base_currency_code");
CREATE INDEX "idx_supplier_purchase_orders_base_currency" ON "supplier_purchase_orders" ("base_currency_code");
CREATE INDEX "idx_rfq_items_currency" ON "rfq_items" ("currency_code");
CREATE INDEX "idx_quotation_items_currency" ON "quotation_items" ("currency_code");
CREATE INDEX "idx_purchase_order_items_currency" ON "purchase_order_items" ("currency_code");
CREATE INDEX "idx_supplier_purchase_order_items_currency" ON "supplier_purchase_order_items" ("currency_code");
CREATE INDEX "idx_commission_rules_country" ON "commission_rules" ("country_code");
CREATE INDEX "idx_document_types_country" ON "document_types" ("country_code");

CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE OR REPLACE FUNCTION enforce_currency_scale() RETURNS trigger AS $$
DECLARE
  i integer := 0;
  amt numeric;
  cur text;
  mu integer;
  doc jsonb;
BEGIN
  doc := to_jsonb(NEW);
  WHILE i < TG_NARGS LOOP
    amt := (doc ->> TG_ARGV[i])::numeric;
    cur := doc ->> TG_ARGV[i + 1];
    IF amt IS NOT NULL AND cur IS NOT NULL THEN
      SELECT minor_unit INTO mu FROM currencies WHERE code = cur;
      IF mu IS NULL THEN
        RAISE EXCEPTION 'Unknown currency code %', cur;
      END IF;
      IF round(amt, mu) <> amt THEN
        RAISE EXCEPTION 'Amount % has too many decimal places for currency % (minor unit %)', amt, cur, mu;
      END IF;
    END IF;
    i := i + 2;
  END LOOP;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE OR REPLACE FUNCTION enforce_fixed_promotion_value() RETURNS trigger AS $$
DECLARE
  mu integer;
BEGIN
  IF NEW.type = 'fixed' AND NEW.currency_code IS NOT NULL THEN
    SELECT minor_unit INTO mu FROM currencies WHERE code = NEW.currency_code;
    IF mu IS NULL THEN
      RAISE EXCEPTION 'Unknown currency code %', NEW.currency_code;
    END IF;
    IF round(NEW.value, mu) <> NEW.value THEN
      RAISE EXCEPTION 'Promotion value % has too many decimal places for currency % (minor unit %)', NEW.value, NEW.currency_code, mu;
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "trg_updated_tax_categories_at" BEFORE UPDATE ON "tax_categories" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_users_at" BEFORE UPDATE ON "users" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_roles_at" BEFORE UPDATE ON "roles" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_platform_staff_at" BEFORE UPDATE ON "platform_staff" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_companies_at" BEFORE UPDATE ON "companies" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_addresses_at" BEFORE UPDATE ON "addresses" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_sellers_at" BEFORE UPDATE ON "sellers" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_seller_members_at" BEFORE UPDATE ON "seller_members" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_seller_verifications_at" BEFORE UPDATE ON "seller_verifications" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_seller_payout_methods_at" BEFORE UPDATE ON "seller_payout_methods" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_invitations_at" BEFORE UPDATE ON "invitations" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_categories_at" BEFORE UPDATE ON "categories" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_brands_at" BEFORE UPDATE ON "brands" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_attributes_at" BEFORE UPDATE ON "attributes" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_products_at" BEFORE UPDATE ON "products" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_product_variants_at" BEFORE UPDATE ON "product_variants" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_listings_at" BEFORE UPDATE ON "listings" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_listing_variants_at" BEFORE UPDATE ON "listing_variants" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_price_lists_at" BEFORE UPDATE ON "price_lists" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_warehouses_at" BEFORE UPDATE ON "warehouses" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_inventory_levels_at" BEFORE UPDATE ON "inventory_levels" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_suppliers_at" BEFORE UPDATE ON "suppliers" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_supplier_purchase_orders_at" BEFORE UPDATE ON "supplier_purchase_orders" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_promotions_at" BEFORE UPDATE ON "promotions" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_banners_at" BEFORE UPDATE ON "banners" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_carriers_at" BEFORE UPDATE ON "carriers" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_shipping_zones_at" BEFORE UPDATE ON "shipping_zones" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_shipping_methods_at" BEFORE UPDATE ON "shipping_methods" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_carts_at" BEFORE UPDATE ON "carts" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_cart_items_at" BEFORE UPDATE ON "cart_items" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_rfqs_at" BEFORE UPDATE ON "rfqs" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_quotations_at" BEFORE UPDATE ON "quotations" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_purchase_orders_at" BEFORE UPDATE ON "purchase_orders" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_orders_at" BEFORE UPDATE ON "orders" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_seller_orders_at" BEFORE UPDATE ON "seller_orders" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_order_items_at" BEFORE UPDATE ON "order_items" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_cancellation_requests_at" BEFORE UPDATE ON "cancellation_requests" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_payments_at" BEFORE UPDATE ON "payments" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_shipments_at" BEFORE UPDATE ON "shipments" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_return_requests_at" BEFORE UPDATE ON "return_requests" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_refunds_at" BEFORE UPDATE ON "refunds" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_commission_rules_at" BEFORE UPDATE ON "commission_rules" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_payouts_at" BEFORE UPDATE ON "payouts" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_credit_accounts_at" BEFORE UPDATE ON "credit_accounts" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_receivables_at" BEFORE UPDATE ON "receivables" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_documents_at" BEFORE UPDATE ON "documents" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_document_sequences_at" BEFORE UPDATE ON "document_sequences" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_invoices_at" BEFORE UPDATE ON "invoices" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_reviews_at" BEFORE UPDATE ON "reviews" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_product_questions_at" BEFORE UPDATE ON "product_questions" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_tickets_at" BEFORE UPDATE ON "tickets" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_notification_templates_at" BEFORE UPDATE ON "notification_templates" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_platform_settings_at" BEFORE UPDATE ON "platform_settings" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_countries_at" BEFORE UPDATE ON "countries" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_country_regions_at" BEFORE UPDATE ON "country_regions" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_translations_at" BEFORE UPDATE ON "translations" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_tax_jurisdictions_at" BEFORE UPDATE ON "tax_jurisdictions" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_tax_registrations_at" BEFORE UPDATE ON "tax_registrations" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_updated_payment_providers_at" BEFORE UPDATE ON "payment_providers" FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER "trg_fx_listing_variants" BEFORE INSERT OR UPDATE ON "listing_variants" FOR EACH ROW EXECUTE FUNCTION enforce_currency_scale('retail_price','currency_code','wholesale_price','currency_code','compare_at_price','currency_code');
CREATE TRIGGER "trg_fx_price_tiers" BEFORE INSERT OR UPDATE ON "price_tiers" FOR EACH ROW EXECUTE FUNCTION enforce_currency_scale('unit_price','currency_code');
CREATE TRIGGER "trg_fx_price_list_items" BEFORE INSERT OR UPDATE ON "price_list_items" FOR EACH ROW EXECUTE FUNCTION enforce_currency_scale('unit_price','currency_code');
CREATE TRIGGER "trg_fx_cart_items" BEFORE INSERT OR UPDATE ON "cart_items" FOR EACH ROW EXECUTE FUNCTION enforce_currency_scale('unit_price_when_added','currency_code');
CREATE TRIGGER "trg_fx_orders" BEFORE INSERT OR UPDATE ON "orders" FOR EACH ROW EXECUTE FUNCTION enforce_currency_scale('subtotal','currency_code','discount_total','currency_code','shipping_total','currency_code','tax_total','currency_code','grand_total','currency_code','base_grand_total','base_currency_code');
CREATE TRIGGER "trg_fx_order_items" BEFORE INSERT OR UPDATE ON "order_items" FOR EACH ROW EXECUTE FUNCTION enforce_currency_scale('unit_price','currency_code','discount_amount','currency_code','tax_amount','currency_code','line_total','currency_code','commission_amount','currency_code');
CREATE TRIGGER "trg_fx_seller_orders" BEFORE INSERT OR UPDATE ON "seller_orders" FOR EACH ROW EXECUTE FUNCTION enforce_currency_scale('subtotal','currency_code','discount_total','currency_code','shipping_total','currency_code','tax_total','currency_code','total','currency_code','commission_total','currency_code');
CREATE TRIGGER "trg_fx_quotations" BEFORE INSERT OR UPDATE ON "quotations" FOR EACH ROW EXECUTE FUNCTION enforce_currency_scale('subtotal','currency_code','shipping_total','currency_code','tax_total','currency_code','total','currency_code');
CREATE TRIGGER "trg_fx_purchase_orders" BEFORE INSERT OR UPDATE ON "purchase_orders" FOR EACH ROW EXECUTE FUNCTION enforce_currency_scale('subtotal','currency_code','shipping_total','currency_code','tax_total','currency_code','total','currency_code');
CREATE TRIGGER "trg_fx_supplier_purchase_orders" BEFORE INSERT OR UPDATE ON "supplier_purchase_orders" FOR EACH ROW EXECUTE FUNCTION enforce_currency_scale('total','currency_code');
CREATE TRIGGER "trg_fx_payments" BEFORE INSERT OR UPDATE ON "payments" FOR EACH ROW EXECUTE FUNCTION enforce_currency_scale('amount','currency_code','refunded_amount','currency_code','base_amount','base_currency_code');
CREATE TRIGGER "trg_fx_refunds" BEFORE INSERT OR UPDATE ON "refunds" FOR EACH ROW EXECUTE FUNCTION enforce_currency_scale('amount','currency_code','base_amount','base_currency_code');
CREATE TRIGGER "trg_fx_payouts" BEFORE INSERT OR UPDATE ON "payouts" FOR EACH ROW EXECUTE FUNCTION enforce_currency_scale('amount','currency_code','base_amount','base_currency_code');
CREATE TRIGGER "trg_fx_seller_ledger" BEFORE INSERT OR UPDATE ON "seller_ledger_entries" FOR EACH ROW EXECUTE FUNCTION enforce_currency_scale('amount','currency_code','base_amount','base_currency_code');
CREATE TRIGGER "trg_fx_wallet" BEFORE INSERT OR UPDATE ON "wallet_transactions" FOR EACH ROW EXECUTE FUNCTION enforce_currency_scale('amount','currency_code','base_amount','base_currency_code');
CREATE TRIGGER "trg_fx_credit_accounts" BEFORE INSERT OR UPDATE ON "credit_accounts" FOR EACH ROW EXECUTE FUNCTION enforce_currency_scale('credit_limit','currency_code','used_amount','currency_code');
CREATE TRIGGER "trg_fx_receivables" BEFORE INSERT OR UPDATE ON "receivables" FOR EACH ROW EXECUTE FUNCTION enforce_currency_scale('amount','currency_code','amount_paid','currency_code','base_amount','base_currency_code');
CREATE TRIGGER "trg_fx_invoices" BEFORE INSERT OR UPDATE ON "invoices" FOR EACH ROW EXECUTE FUNCTION enforce_currency_scale('subtotal','currency_code','discount_total','currency_code','shipping_total','currency_code','tax_total','currency_code','total','currency_code','base_total','base_currency_code');
CREATE TRIGGER "trg_fx_invoice_lines" BEFORE INSERT OR UPDATE ON "invoice_lines" FOR EACH ROW EXECUTE FUNCTION enforce_currency_scale('unit_price','currency_code','discount_amount','currency_code','tax_amount','currency_code','line_total','currency_code');
CREATE TRIGGER "trg_fx_shipping_rates" BEFORE INSERT OR UPDATE ON "shipping_rates" FOR EACH ROW EXECUTE FUNCTION enforce_currency_scale('base_fee','currency_code','fee_per_kg','currency_code','free_shipping_min_amount','currency_code');
CREATE TRIGGER "trg_fx_shipments" BEFORE INSERT OR UPDATE ON "shipments" FOR EACH ROW EXECUTE FUNCTION enforce_currency_scale('cod_amount','currency_code');
CREATE TRIGGER "trg_fx_rfq_items" BEFORE INSERT OR UPDATE ON "rfq_items" FOR EACH ROW EXECUTE FUNCTION enforce_currency_scale('target_unit_price','currency_code');
CREATE TRIGGER "trg_fx_quotation_items" BEFORE INSERT OR UPDATE ON "quotation_items" FOR EACH ROW EXECUTE FUNCTION enforce_currency_scale('unit_price','currency_code');
CREATE TRIGGER "trg_fx_purchase_order_items" BEFORE INSERT OR UPDATE ON "purchase_order_items" FOR EACH ROW EXECUTE FUNCTION enforce_currency_scale('unit_price','currency_code');
CREATE TRIGGER "trg_fx_supplier_purchase_order_items" BEFORE INSERT OR UPDATE ON "supplier_purchase_order_items" FOR EACH ROW EXECUTE FUNCTION enforce_currency_scale('unit_cost','currency_code');
CREATE TRIGGER "trg_fx_quotations_base" BEFORE INSERT OR UPDATE ON "quotations" FOR EACH ROW EXECUTE FUNCTION enforce_currency_scale('base_total','base_currency_code');
CREATE TRIGGER "trg_fx_purchase_orders_base" BEFORE INSERT OR UPDATE ON "purchase_orders" FOR EACH ROW EXECUTE FUNCTION enforce_currency_scale('base_total','base_currency_code');
CREATE TRIGGER "trg_fx_supplier_purchase_orders_base" BEFORE INSERT OR UPDATE ON "supplier_purchase_orders" FOR EACH ROW EXECUTE FUNCTION enforce_currency_scale('base_total','base_currency_code');
CREATE TRIGGER "trg_fx_promotion_thresholds" BEFORE INSERT OR UPDATE ON "promotions" FOR EACH ROW EXECUTE FUNCTION enforce_currency_scale('min_order_amount','currency_code','max_discount_amount','currency_code');
CREATE TRIGGER "trg_fx_promotion_value" BEFORE INSERT OR UPDATE ON "promotions" FOR EACH ROW EXECUTE FUNCTION enforce_fixed_promotion_value();
CREATE TRIGGER "trg_fx_product_variants" BEFORE INSERT OR UPDATE ON "product_variants" FOR EACH ROW EXECUTE FUNCTION enforce_currency_scale('customs_value','customs_currency_code');

COMMIT;
