# B2B & B2C International Marketplace — Implementation Plan

> **Source of Truth (Domain & Data Model):** [`Imported_from_SQL.sql`](../Imported_from_SQL.sql) (112 PostgreSQL tables, 364 foreign keys, 2 sequences, currency minor-unit enforcement triggers)
> **Executable Schema & Codebase:** [`prisma/schema.prisma`](../prisma/schema.prisma) (23 Prisma models across 9 NestJS modules)
> **Dedicated Part Plans:**
> - **Part 1 — User & Wholesale Buyer (B2C & B2B):** [`spec/buyer-plan.md`](./buyer-plan.md)
> - **Part 2 — Seller & Wholesaler Portal:** [`spec/seller-plan.md`](./seller-plan.md)
> - **Part 3 — Admin & Platform Operations Site:** [`spec/admin-plan.md`](./admin-plan.md)
> **Master Status Tracker:** [`spec/feature-tracker.md`](./feature-tracker.md)

---

## 1. Executive Summary & Current Baseline

This backend is a **NestJS Modular Monolith** (`src/modules/*`) backed by **PostgreSQL + Prisma ORM 7 (`@prisma/adapter-pg`)**, **Zod**, **Redis**, and **built-in NestJS `Logger`**, strictly using **`snake_case`** for all HTTP payloads and database table/column names.

### Already Implemented Modules (Starter + Onboarding Foundation)

| Module | Path | Implemented Scope |
| --- | --- | --- |
| `health` | `src/modules/health/` | Liveness (`/health`, `/health/live`) and PostgreSQL readiness (`/health/ready`) |
| `audit` | `src/modules/audit/` | Global `AuditLogService` writing structured audit events to `audit_logs` |
| `notifications` | `src/modules/notifications/` | `EmailService` (SMTP) and `SmsService` transport adapters for OTP & invitations |
| `auth` | `src/modules/auth/` | Registration + OTP verification, login + lockout, refresh token rotation + reuse detection, TOTP MFA + backup codes, password reset/change, email change, Google OAuth 2.0 + PKCE (`user_identities`), session listing/revocation |
| `users` | `src/modules/users/` | Self profile (`/users/me`), avatar upload/stream/delete, self-deactivation, admin user listing, status toggle, role assignment, account unlock, MFA reset |
| `platform-staff` | `src/modules/platform-staff/` | Super-admin invitations, onboarding, staff listing, role/status updates, removal |
| `companies` | `src/modules/companies/` | B2B company creation (with optional KYB multipart upload), owner view/update, admin verification |
| `sellers` | `src/modules/sellers/` | Seller store creation (with optional KYC multipart upload), profile update, KYC resubmission & admin approval, team invitations/members, encrypted payout methods (with IBAN/SWIFT/currency), versioned seller policies |
| `documents` | `src/modules/documents/` | `document_types` listing, private multipart upload + SHA-256 checksum, metadata query, authorized file streaming download, admin document review |

### Prisma-vs-SQL Alignment Gaps to Resolve Early (`M0`)

Before expanding beyond onboarding, align the existing `prisma/schema.prisma` with the internationalized `Imported_from_SQL.sql`:
1. **Remove hardcoded `'BD'` / `'BDT'` defaults** in `Company`, `Seller`, and `SellerPayoutMethod` (currently `@default("BD")` / `@default("BDT")` in Prisma, whereas `Imported_from_SQL.sql` requires explicit country/currency codes).
2. **Company tax ID & ownership uniqueness:** SQL replaces global `uq_companies_created_by_user_id` / global `tax_id` uniqueness with `UNIQUE (id, created_by_user_id)` and country-scoped `uq_companies_country_tax_id (country_code, tax_id)` (note: confirm whether 1-company-per-user remains a business rule or multi-company is allowed).
3. **Case-insensitive user email uniqueness:** Ensure `uq_users_email_lower` partial unique index (`WHERE email IS NOT NULL`) is preserved in SQL migrations.
4. **PostgreSQL triggers, sequences & partial unique indexes:** Prisma cannot natively declare `CHECK` constraints, partial unique indexes (`WHERE ...`), `order_number_seq`, `ticket_number_seq`, `set_updated_at()`, or `enforce_currency_scale()`. Every Prisma migration touching these tables must include raw SQL blocks in `migration.sql`.
5. **Preserve `user_identities`:** `UserIdentity` is already in Prisma for Google OAuth; retain it alongside the 112 SQL tables.

---

## 2. Global Dependency Architecture (Build Sequence)

Because marketplace modules are tightly interconnected (e.g., **Product Creation** requires **Tax Categories**, **Categories**, **Brands**, **Attributes**, and **Attribute Options**; **Listings** require approved **Products** + verified **Sellers** + **Currencies** + **Units**; **Checkout** requires **Carts**, **Addresses**, **Inventory**, **Shipping Rates**, **Tax Rates**, and **Promotions**), development MUST follow this topological **Milestone Sequence (`M0` → `M15`)**:

```text
M0: Existing Auth, Users, Staff, Companies, Sellers, Documents (Audit & International Alignment)
 │
 ▼
M1: Reference Core (Locales, Currencies, Countries, Regions, FX Rates, Units, Tax Engine, Settings)
 │
 ├──► M2: Addresses, Tax Registrations & In-App Notification Center
 │
 ├──► M3: Global Taxonomy & Master Product Catalog (Categories, Brands, Attributes, Products, Variants, Media)
 │     │
 │     ├──► M4: Warehouses, Suppliers, Supplier POs, GRNs & Inventory Ledger
 │     │
 │     └──► M5: Seller Storefront Listings, Variants, MOQs, Tier Pricing & B2B Price Lists
 │           │
 │           ├──► M6: Carriers, Shipping Zones, Methods, Country Coverage & Rates
 │           │
 │           ├──► M7: Promotions, Coupons & Storefront Banners
 │           │
 │           └──► M8: Buyer Engagement (Wishlist, Price/Stock Alerts, Q&A, Reviews)
 │                 │
 │                 ▼
 │                M9: Cart & Unified B2C/B2B Checkout -> Orders & Seller Orders
 │                 │
 │                 ├──► M10: Payment Providers, Payments, Webhooks, Wallet & Loyalty
 │                 │
 │                 └──► M13: Fulfillment (Shipments, Tracking), Cancellations, Returns & Refunds
 │                       │
 │                       └──► M14: Commission Rules, Document Sequences, Invoices, Seller Ledger & Payouts
 │
 ├──► M11: B2B Procurement (RFQs -> Invited Sellers -> Quotations -> Purchase Orders -> Orders)
 │     │
 │     └──► M12: B2B Credit Accounts & Receivables
 │
 └──► M15: Support Tickets, Dispute Resolution & Outbox Event Worker
```

---

## 3. Master Milestone Plan (Step-by-Step Execution Order)

### Milestone `M0` — Foundation Audit & International Schema Sync
- **Depends On:** None (current codebase)
- **Actor Parts:** Shared / Buyer / Seller / Admin
- **Scope:**
  - Verify & align `Company`, `Seller`, `SellerPayoutMethod` defaults (`BD`/`BDT` removal vs explicit country/currency).
  - Add `country_regions` awareness to onboarding validation where needed.
  - Expose admin `audit-logs` read/filter API (`GET /api/v1/admin/audit-logs`).
  - Standardize pagination, sorting, and `BigInt` ID serialization helpers across `src/common/`.

### Milestone `M1` — International Reference Data, FX, Tax Engine & Platform Settings
- **Depends On:** `M0`
- **Actor Parts:** Shared + Admin (write) + Buyer/Seller (read)
- **Tables:** `locales`, `currencies`, `countries`, `country_regions`, `exchange_rates`, `units`, `tax_categories`, `tax_jurisdictions`, `tax_rates`, `translations`, `platform_settings`
- **Why First:** Every price, product tax category, address, shipping zone, and financial FX snapshot requires valid FK targets in these tables.
- **Scope:**
  - Admin CRUD & public read APIs for locales, currencies (with `minor_unit` & single `is_base` rule), countries, and country regions (`state`/`province`/`emirate`/etc.).
  - Exchange rate management (`exchange_rates`) + `FxConversionService` (latest effective rate lookup + minor-unit rounding helper matching DB triggers).
  - Units (`pcs`, `kg`, `box`, `carton`, etc.) CRUD.
  - Tax engine: `tax_categories`, `tax_jurisdictions` (country + optional region), `tax_rates` (VAT/GST/Sales Tax/Withholding/Customs, `is_inclusive`, `reverse_charge`, validity window) + `TaxCalculatorService`.
  - Generic multi-locale `translations` service & admin/seller translation endpoints.
  - `platform_settings` key/value configuration service & admin API.

### Milestone `M2` — Addresses, Tax Registrations & In-App Notification Center
- **Depends On:** `M0`, `M1` (`countries`, `country_regions`, `locales`)
- **Actor Parts:** Shared + Buyer + Seller + Admin
- **Tables:** `addresses`, `tax_registrations`, `notification_templates`, `notification_preferences`, `notifications`
- **Scope:**
  - User & Company address book (`addresses`) with `region`, optional `postal_code`, and single-default partial unique index enforcement (`uq_partial_addresses_user_id`, `uq_partial_addresses_company_id`).
  - Country-scoped `tax_registrations` for both Companies (B2B buyers) and Sellers, with admin verification.
  - DB-backed `notification_templates` (locale-aware), user `notification_preferences`, and in-app `notifications` inbox (list, unread count, mark read).

### Milestone `M3` — Catalog Taxonomy & Master Product Catalog
- **Depends On:** `M1` (`tax_categories`, `countries`, `currencies`, `translations`), `M0` (`documents`, `sellers`)
- **Actor Parts:** Admin (taxonomy + moderation) + Seller (submit master product) + Buyer (public browse)
- **Tables:** `categories`, `brands`, `attributes`, `attribute_options`, `category_attributes`, `products`, `product_variants`, `product_attribute_values`, `product_media`, `documents` (`product_id` FK)
- **Strict Internal Sub-Order:**
  1. `tax_categories` (already in `M1`)
  2. `categories` (hierarchical tree via `parent_id`, cycle prevention)
  3. `brands`
  4. `attributes` & `attribute_options`
  5. `category_attributes` (defines required, variant-axis, and filterable attributes per category)
  6. `products` (references `category_id`, optional `brand_id`, `tax_category_id`; admin direct-create or seller submission + admin review/approval)
  7. `product_variants` (references `product_id`, includes `barcode`, `weight_grams`, `hs_code`, `country_of_origin_code`, `customs_value`, `customs_currency_code`)
  8. `product_attribute_values` (product-level and variant-level attribute binding with XOR `option_id` / `value_text`)
  9. `product_media` (images/videos per product or variant) + product compliance `documents` (`product_id`)
- **Why Strict Order:** A seller cannot create a listing (`M5`) until an approved `product` and its `product_variants` exist, and a product cannot be created until its `category`, `tax_category`, `brand`, and `category_attributes` exist.

### Milestone `M4` — Warehouses, Suppliers, Procurement & Inventory Management
- **Depends On:** `M0` (`sellers`), `M1` (`countries`, `currencies`), `M3` (`products` / `product_variants` — Note: `inventory_levels`, `supplier_purchase_order_items`, and `stock_movements` reference `listing_variant_id`, so warehouse & supplier master setup comes before `M5`, while `inventory_levels` / `supplier_purchase_orders` / `stock_movements` wire up alongside `M5`!)
- **Actor Parts:** Seller
- **Tables:** `warehouses`, `suppliers` (Part 4A: Master setup before `M5`), then `inventory_levels`, `supplier_purchase_orders`, `supplier_purchase_order_items`, `goods_receipts`, `goods_receipt_items`, `stock_movements` (Part 4B: Immediately after `listing_variants` in `M5`)
- **Scope:**
  - Seller warehouses (`warehouses` with country/region, single default flag, tenant-safe `(id, seller_id)`).
  - Seller suppliers (`suppliers` with country-scoped `tax_id`).
  - Inventory levels per `(warehouse_id, listing_variant_id)` with `on_hand`, `reserved`, `available`, `reorder_point`.
  - Inbound procurement: Supplier PO -> Goods Receipt Note (GRN) -> atomic `stock_movements` & `inventory_levels` increment inside `$transaction`.
  - Reservation & release primitives (`InventoryReservationService`) used later by Cart/Checkout (`M9`) and Shipments/Returns (`M13`).

### Milestone `M5` — Seller Storefront Listings, Variants, Tier Pricing & B2B Price Lists
- **Depends On:** `M0` (verified `sellers`, `companies`), `M1` (`currencies`, `countries`, `units`), `M3` (`products`, `product_variants`), `M4A` (`warehouses`)
- **Actor Parts:** Seller (manage listings/prices) + Admin (listing moderation) + Buyer (public B2C/B2B catalog browse & effective price resolution)
- **Tables:** `listings`, `listing_variants`, `price_tiers`, `price_lists`, `price_list_companies`, `price_list_items`
- **Strict Internal Sub-Order:**
  1. `listings` (1 per `(seller_id, product_id)`, `sells_b2c`, `sells_b2b`, `visibility`, `origin_country`, `dispatch_days`, admin review)
  2. `listing_variants` (links `listing_id` + `product_variant_id` with tenant-safe composite FKs, `sku`, `unit_code`, `currency_code`, `retail_price`, `wholesale_price`, `compare_at_price`, `min_order_qty`, `max_order_qty`, `order_increment`, `tax_inclusive`)
  3. `price_tiers` (quantity-break wholesale pricing per `listing_variant_id` in matching `currency_code`)
  4. `price_lists`, `price_list_companies`, `price_list_items` (B2B contract pricing scoped to seller, currency, optional country, and specific companies)
  5. `PricingResolutionService` (computes effective unit price for B2C vs B2B company + quantity + currency + `pricing_trace`)
  6. Wire `M4B` (`inventory_levels`, `supplier_purchase_orders`, `goods_receipts`, `stock_movements`) onto `listing_variants`.

### Milestone `M6` — Shipping Carriers, Zones, Methods & Rate Engine
- **Depends On:** `M1` (`countries`, `currencies`), `M0` (`sellers`)
- **Actor Parts:** Admin (carriers, global zones/methods) + Seller (seller shipping methods/rates) + Buyer (shipping quote calculation)
- **Tables:** `carriers`, `shipping_zones`, `shipping_zone_areas`, `shipping_methods`, `shipping_method_countries`, `shipping_rates`
- **Scope:**
  - Carriers (`carriers` with tracking URL template).
  - Country/region-based shipping zones (`shipping_zones` + `shipping_zone_areas` keyed by `(country_code, region)`).
  - Shipping methods (platform or seller-scoped, `supports_cod`) + `shipping_method_countries` coverage.
  - Shipping rates (`base_fee`, `fee_per_kg`, `free_shipping_min_amount`, `currency_code`, `min_days`/`max_days`).
  - `ShippingQuoteService` to compute available methods, estimated delivery window, and cost for a destination country/region + cart weight/subtotal.

### Milestone `M7` — Promotions, Coupons & Storefront Banners
- **Depends On:** `M1` (`countries`, `currencies`, `locales`), `M3` (`categories`, `products`), `M5` (`listings`)
- **Actor Parts:** Admin (platform promos & banners) + Seller (store promos) + Buyer (promo validation & banner display)
- **Tables:** `promotions`, `promotion_targets`, `banners`
- **Scope:**
  - Promotions (`percent`, `fixed`, `free_shipping`; channel `all`/`b2c`/`b2b`; currency & country targeting; usage limits; stackability) + `enforce_fixed_promotion_value` minor-unit validation.
  - Promotion targeting (`promotion_targets` by category, product, or listing).
  - `PromotionEngineService` for cart/checkout discount evaluation.
  - Localized/country-targeted storefront `banners` (`placement`, `starts_at`/`ends_at`).

### Milestone `M8` — Buyer Engagement (Wishlist, Alerts, Product Q&A, Reviews)
- **Depends On:** `M0` (`users`, `sellers`), `M3` (`products`), `M5` (`listings`, `listing_variants`)
- **Actor Parts:** Buyer + Seller + Admin
- **Tables:** `wishlist_items`, `product_alerts`, `product_questions` (Immediate), `reviews` (Schema + Read now; Create gated on delivered `order_items` after `M9`/`M13`)
- **Scope:**
  - Wishlist add/remove/list (`wishlist_items`).
  - Back-in-stock & price-drop alerts (`product_alerts`).
  - Product Q&A (`product_questions`: buyer asks, seller answers, admin moderates).
  - Verified buyer reviews (`reviews`: 1 per `order_item_id`, product + seller rating, seller reply, admin moderation).

### Milestone `M9` — Cart & Unified B2C/B2B Checkout Engine
- **Depends On:** `M1` (`currencies`, `exchange_rates`, `tax_rates`), `M2` (`addresses`), `M4` (`inventory_levels`), `M5` (`listing_variants`, `PricingResolutionService`), `M6` (`ShippingQuoteService`), `M7` (`PromotionEngineService`), `M0` (`seller_policies`)
- **Actor Parts:** Buyer (cart & place order) + Seller (incoming `seller_orders` acceptance/processing) + Admin (order oversight)
- **Tables:** `carts`, `cart_items`, `orders`, `order_addresses`, `seller_orders`, `order_items`, `order_promotions`, `order_status_events`
- **Scope:**
  - Separate B2C cart (`company_id IS NULL`) and B2B company cart (`company_id IS NOT NULL`), currency-locked (`uq_carts_id_currency`).
  - Add/update/remove cart items with MOQ, increment, max-qty, and currency validation.
  - Checkout preview (pricing trace, tax breakdown, shipping quote per seller, promotion discount, FX snapshot).
  - Transactional `POST /checkout`: idempotency key check, `order_number_seq`, `orders` + `order_addresses` snapshot + split `seller_orders` per seller + `order_items` + `order_promotions` + `order_status_events` + inventory reservation (`stock_movements`) + `b2b_min_order_value` check for B2B orders.
  - Seller order state machine (`pending` -> `accepted` -> `processing` -> ...).

### Milestone `M10` — Payments, Payment Providers, Webhooks, Wallet & Loyalty
- **Depends On:** `M1` (`countries`, `currencies`, `exchange_rates`), `M9` (`orders`, `seller_orders`), `M0` (`users`)
- **Actor Parts:** Admin (providers) + Buyer (pay, wallet, loyalty) + System (webhooks)
- **Tables:** `payment_providers`, `payment_provider_countries`, `payments`, `webhook_events`, `wallet_transactions`, `loyalty_transactions`
- **Scope:**
  - Admin configuration of `payment_providers` & `payment_provider_countries` (country + currency + min/max amounts).
  - Payment initiation (`payments` with `attempt_no`, `idempotency_key`, FX snapshot, gateway adapter interface).
  - Idempotent webhook receiver (`webhook_events` with signature verification + retry/status tracking).
  - User wallet ledger (`wallet_transactions`: credit from refunds/top-up, debit on checkout) & loyalty points (`loyalty_transactions`: earn/redeem).

### Milestone `M11` — B2B Procurement Flow (RFQ → Quotations → Purchase Orders)
- **Depends On:** `M0` (`companies`, `sellers`), `M1` (`currencies`, `exchange_rates`, `units`), `M3` (`product_variants`), `M5` (`listing_variants`), `M9` (`orders` / `seller_orders`)
- **Actor Parts:** Wholesale Buyer (B2B Company) + Wholesaler/Seller + Admin
- **Tables:** `rfqs`, `rfq_addresses`, `rfq_items`, `rfq_sellers`, `quotations`, `quotation_items`, `purchase_orders`, `purchase_order_addresses`, `purchase_order_items`
- **Strict Internal Sub-Order:**
  1. `rfqs` + `rfq_addresses` + `rfq_items` + `rfq_sellers` (buyer creates RFQ in explicit currency and invites target sellers).
  2. `quotations` + `quotation_items` (invited seller submits/revises quotes with `revision_no`, `lead_time_days`, `payment_terms_days`, FX snapshot; buyer accepts/rejects).
  3. `purchase_orders` + `purchase_order_addresses` + `purchase_order_items` (buyer creates PO from accepted quotation or direct B2B catalog; seller acknowledges or declines).
  4. Conversion of acknowledged PO into `orders` + `seller_orders` (linking `seller_orders.purchase_order_id`).

### Milestone `M12` — B2B Credit Accounts & Receivables
- **Depends On:** `M0` (`companies`, `sellers`), `M1` (`currencies`, `exchange_rates`), `M11` (`purchase_orders`), `M9` (`seller_orders`)
- **Actor Parts:** Seller (approve credit limits & track receivables) + Wholesale Buyer (view credit utilization & pay receivables) + Admin (oversight)
- **Tables:** `credit_accounts`, `receivables`
- **Scope:**
  - Seller-to-Company credit line setup (`credit_limit`, `payment_terms_days`, `currency_code`, approval tracking).
  - Atomic credit hold/utilization on net-terms B2B orders creating `receivables` (1:1 per `seller_order_id` with `due_on` and FX snapshot).
  - Receivable repayment recording (`amount_paid` update + credit limit release).

### Milestone `M13` — Fulfillment, Shipments, Cancellations, Returns & Refunds
- **Depends On:** `M4` (`stock_movements`, `inventory_levels`), `M6` (`carriers`), `M9` (`orders`, `seller_orders`, `order_items`), `M10` (`payments`, `wallet_transactions`), `M0` (`seller_policies`)
- **Actor Parts:** Buyer + Seller + Admin
- **Tables:** `shipments`, `shipment_items`, `shipment_events`, `cancellation_requests`, `return_requests`, `return_items`, `refunds`
- **Scope:**
  - Seller creates `shipments` + `shipment_items` (partial/multi-package shipments, COD tracking, cross-border `destination_country_code`, `incoterm`, `customs_declaration_key`) and logs `shipment_events` + updates `order_items.shipped_qty` and deducts reserved inventory.
  - Item-level `cancellation_requests` (buyer/seller request -> seller/admin decision -> inventory release).
  - RMA `return_requests` + `return_items` (within `return_window_days`, carrier tracking, replacement shipment support, warehouse inspection `accepted_qty`/`rejected_qty` & disposition).
  - `refunds` tied to `payment_id`, `seller_order_id`, and `return_request_id`/`cancellation_request_id`, updating `payments.refunded_amount` and optionally crediting `wallet_transactions`.

### Milestone `M14` — Commission Rules, Invoicing, Seller Ledger & Payouts
- **Depends On:** `M0` (`sellers`, `seller_payout_methods`), `M1` (`currencies`, `exchange_rates`, `tax_jurisdictions`), `M9` (`seller_orders`, `order_items`), `M13` (`refunds`)
- **Actor Parts:** Admin (commission rules, payout approvals) + Seller (sequences, invoices, ledger view, payout requests) + Buyer (download invoices/credit notes)
- **Tables:** `commission_rules`, `document_sequences`, `invoices`, `invoice_lines`, `seller_ledger_entries`, `payouts`
- **Scope:**
  - `commission_rules` (seller/category/country scoped) applied during order creation/settlement.
  - Seller `document_sequences` for gap-free invoice numbering.
  - `invoices` & `invoice_lines` (`invoice`, `credit_note`, `debit_note`, `proforma`; immutable `issuer_snapshot` & `recipient_snapshot`, `buyer_tax_id`, `seller_tax_id`, `reverse_charge`, `tax_breakdown`, FX snapshot).
  - Immutable `seller_ledger_entries` (order earnings net of commission, refund deductions, payout debits, `available_at` hold window).
  - `payouts` workflow (seller requests payout to currency-matched `seller_payout_methods` -> admin approves -> payout execution & `seller_ledger_entries` debit; respects `sellers.payout_hold`).

### Milestone `M15` — Support Tickets, Disputes & Outbox Event Reliability
- **Depends On:** `M0` (`platform_staff`, `users`, `companies`, `sellers`), `M9` (`orders`, `seller_orders`), `M11` (`quotations`), `M13` (`return_requests`)
- **Actor Parts:** Buyer + Seller + Admin + Shared Infrastructure
- **Tables:** `tickets`, `ticket_messages`, `outbox_events`
- **Scope:**
  - Dispute & support `tickets` (`ticket_number_seq`, SLA due tracking, linked to order/seller_order/return/quotation/listing) + `ticket_messages` (including staff-only `is_internal` notes).
  - Transactional `outbox_events` publisher + background/worker dispatcher for reliable async email/SMS/webhook/search/alert fan-out.

---

## 4. Feature List Divided by Actor Part (with Prerequisites)

### Part 1: Shared Platform Foundation & Cross-Cutting Infrastructure

| Seq | Feature ID | Feature Name | Prerequisites | SQL Tables | Milestone |
| --- | --- | --- | --- | --- | --- |
| 1 | `SH-01` | Core App Bootstrap, Config, Error Envelope, Swagger, Health | None | — | `M0` (Done) |
| 2 | `SH-02` | Authentication, Sessions, JWT Rotation, OTP, MFA, Google OAuth | `SH-01`, `locales`, `countries` | `users`, `user_identities`, `user_sessions`, `otp_challenges`, `mfa_backup_codes` | `M0` (Done) |
| 3 | `SH-03` | RBAC Roles, Permissions & Guards | `SH-02` | `roles`, `permissions`, `role_permissions`, `user_roles` | `M0` (Done) |
| 4 | `SH-04` | Audit Logging Infrastructure | `SH-02` | `audit_logs` | `M0` (Done) |
| 5 | `SH-05` | Notification Transports (Email SMTP / SMS) | `SH-01` | — | `M0` (Done) |
| 6 | `SH-06` | Private Document Storage & KYC/KYB Engine | `SH-02`, `SH-03` | `document_types`, `documents` | `M0` (Done) |
| 7 | `SH-07` | International Reference Read APIs (Locales, Currencies, Countries, Regions, Units) | `M0` | `locales`, `currencies`, `countries`, `country_regions`, `units` | `M1` |
| 8 | `SH-08` | Exchange Rate Lookup & Currency Minor-Unit Rounding Service | `SH-07` | `currencies`, `exchange_rates` | `M1` |
| 9 | `SH-09` | Multi-Jurisdiction Tax Calculation Service | `SH-07` | `tax_categories`, `tax_jurisdictions`, `tax_rates` | `M1` |
| 10 | `SH-10` | Dynamic Multi-Locale Translation Service | `SH-07` | `translations`, `locales` | `M1` |
| 11 | `SH-11` | Template-Driven Notification Engine & In-App Inbox | `SH-05`, `SH-07` | `notification_templates`, `notification_preferences`, `notifications` | `M2` |
| 12 | `SH-12` | Transactional Outbox & Async Event Dispatcher | `SH-01`, `SH-11` | `outbox_events` | `M15` |

---

### Part 2: User & Wholesale Buyer (B2C & B2B Buyer Portal)

> Full step-by-step checklist and endpoint breakdown: [`spec/buyer-plan.md`](./buyer-plan.md)

| Seq | Feature ID | Feature Name | Prerequisites | SQL Tables | Milestone |
| --- | --- | --- | --- | --- | --- |
| 1 | `BY-01` | Buyer Registration, Login, OAuth, MFA & Session Management | `SH-02`, `SH-03` | `users`, `user_sessions`, `user_identities`, `otp_challenges` | `M0` (Done) |
| 2 | `BY-02` | Buyer Profile, Locale/Country/Timezone & Avatar Management | `BY-01`, `SH-07` | `users` | `M0` (Done) |
| 3 | `BY-02B` | Public Reference & FX Rate Read for Storefront Switching | `BY-02`, `AD-05`, `AD-06` | `locales`, `currencies`, `countries`, `country_regions`, `exchange_rates`, `units` | `M1` |
| 3 | `BY-03` | B2B Company Onboarding & KYB Document Upload | `BY-01`, `SH-06`, `SH-07` | `companies`, `documents` | `M0` (Done / Align `M0`) |
| 4 | `BY-04` | Buyer & Company Address Book (International `region` + Default Address) | `BY-02`, `BY-03`, `SH-07` | `addresses` | `M2` |
| 5 | `BY-05` | B2B Company Tax Registrations (VAT/GST/TIN per Country) | `BY-03`, `SH-07` | `tax_registrations` | `M2` |
| 6 | `BY-06` | Buyer Notification Preferences & In-App Notifications | `BY-01`, `SH-11` | `notification_preferences`, `notifications` | `M2` |
| 7 | `BY-07` | Storefront Taxonomy Browse (Categories, Brands, Filterable Attributes) | `AD-09`..`AD-11` | `categories`, `brands`, `attributes`, `attribute_options`, `category_attributes` | `M3` |
| 8 | `BY-08` | Public Storefront Banners & Localized Merchandising | `SH-07`, `SH-10`, `AD-15` | `banners` | `M7` |
| 9 | `BY-09` | Product & Seller Listing Search, Filtering & Localized Details | `BY-07`, `SL-08`, `SL-09` | `products`, `product_variants`, `product_media`, `listings`, `listing_variants`, `price_tiers` | `M5` |
| 10 | `BY-10` | B2B Contract Price List Resolution (Company-Specific Pricing View) | `BY-03`, `BY-09`, `SL-10` | `price_lists`, `price_list_companies`, `price_list_items` | `M5` |
| 11 | `BY-11` | Shipping Quote & Delivery ETA Estimator | `BY-04`, `BY-09`, `AD-13`, `SL-12` | `shipping_zones`, `shipping_zone_areas`, `shipping_methods`, `shipping_method_countries`, `shipping_rates` | `M6` |
| 12 | `BY-12` | Wishlist Management | `BY-01`, `BY-09` | `wishlist_items` | `M8` |
| 13 | `BY-13` | Back-in-Stock & Target Price Alerts | `BY-01`, `BY-09` | `product_alerts` | `M8` |
| 14 | `BY-14` | Product Questions (Ask Seller) | `BY-01`, `BY-09` | `product_questions` | `M8` |
| 15 | `BY-15` | B2C & B2B Shopping Cart + Coupon Validation | `BY-02`, `BY-03`, `BY-09`, `BY-10`, `AD-14`/`SL-13` | `carts`, `cart_items`, `promotions`, `promotion_targets` | `M9` |
| 16 | `BY-16` | Unified Checkout Preview & Order Placement (B2C & B2B) | `BY-04`, `BY-11`, `BY-15`, `SH-08`, `SH-09`, `SL-05` | `orders`, `order_addresses`, `seller_orders`, `order_items`, `order_promotions`, `order_status_events`, `inventory_levels`, `stock_movements` | `M9` |
| 17 | `BY-17` | Order Payment Initiation, Status & Wallet / Loyalty Redemption | `BY-16`, `AD-16` | `payments`, `payment_providers`, `payment_provider_countries`, `wallet_transactions`, `loyalty_transactions` | `M10` |
| 18 | `BY-18` | Buyer Order History, Tracking & Shipment Events | `BY-16`, `SL-15` | `orders`, `seller_orders`, `shipments`, `shipment_items`, `shipment_events` | `M13` |
| 19 | `BY-19` | Order Item Cancellation Requests | `BY-16` | `cancellation_requests` | `M13` |
| 20 | `BY-20` | Return / RMA Requests & Refund Tracking | `BY-18`, `SL-04` | `return_requests`, `return_items`, `refunds` | `M13` |
| 21 | `BY-21` | Verified Purchase Product & Seller Reviews | `BY-18` | `reviews` | `M8`/`M13` |
| 22 | `BY-22` | B2B RFQ Creation, Delivery Address & Seller Invitation | `BY-03`, `BY-04`, `BY-09` | `rfqs`, `rfq_addresses`, `rfq_items`, `rfq_sellers` | `M11` |
| 23 | `BY-23` | B2B Quotation Comparison & Acceptance / Rejection | `BY-22`, `SL-16` | `quotations`, `quotation_items` | `M11` |
| 24 | `BY-24` | B2B Purchase Order (PO) Creation & Order Conversion Tracking | `BY-23`, `BY-16` | `purchase_orders`, `purchase_order_addresses`, `purchase_order_items` | `M11` |
| 25 | `BY-25` | B2B Credit Utilization & Receivables Statement View | `BY-03`, `SL-18` | `credit_accounts`, `receivables` | `M12` |
| 26 | `BY-26` | Buyer Invoice & Credit Note Downloads | `BY-16`, `SL-19` | `invoices`, `invoice_lines` | `M14` |
| 27 | `BY-27` | Buyer Support & Order Dispute Tickets | `BY-01`, `BY-16` | `tickets`, `ticket_messages` | `M15` |

---

### Part 3: Seller & Wholesaler Portal

> Full step-by-step checklist and endpoint breakdown: [`spec/seller-plan.md`](./seller-plan.md)

| Seq | Feature ID | Feature Name | Prerequisites | SQL Tables | Milestone |
| --- | --- | --- | --- | --- | --- |
| 1 | `SL-01` | Seller Registration, Store Onboarding & KYC Submissions | `SH-02`, `SH-06`, `SH-07` | `sellers`, `seller_verifications`, `documents` | `M0` (Done) |
| 2 | `SL-02` | Seller Team Management (Owner/Manager/Staff Invitations & Roles) | `SL-01`, `SH-03` | `seller_members`, `invitations` | `M0` (Done) |
| 3 | `SL-03` | Seller International Payout Methods (IBAN, SWIFT/BIC, Currency) | `SL-01`, `SH-07` | `seller_payout_methods` | `M0` (Done) |
| 4 | `SL-04` | Versioned Seller Store Policies (Return Window, Shipping, Warranty) | `SL-01` | `seller_policies` | `M0` (Done) |
| 5 | `SL-05` | Seller Country Tax Registrations (VAT/GST/TIN) | `SL-01`, `SH-07` | `tax_registrations` | `M2` |
| 6 | `SL-06` | Seller Warehouses & Suppliers Master Setup | `SL-01`, `SH-07` | `warehouses`, `suppliers` | `M4` (Part 4A) |
| 7 | `SL-07` | Seller New Product & Variant Submission (to Master Catalog Queue) | `SL-01`, `AD-09`..`AD-11` | `products`, `product_variants`, `product_attribute_values`, `product_media`, `documents` | `M3` |
| 8 | `SL-08` | Seller Store Listings & Variants (`sells_b2c`/`sells_b2b`, SKU, MOQ, Currency) | `SL-01`, `SL-07` (or approved product), `SH-07` | `listings`, `listing_variants` | `M5` |
| 9 | `SL-09` | Seller Wholesale Quantity Price Tiers | `SL-08` | `price_tiers` | `M5` |
| 10 | `SL-10` | B2B Contract Price Lists & Target Company Assignments | `SL-08`, `BY-03` | `price_lists`, `price_list_companies`, `price_list_items` | `M5` |
| 11 | `SL-11` | Inventory Levels, Manual Adjustments & Inbound Procurement (Supplier PO -> GRN) | `SL-06`, `SL-08` | `inventory_levels`, `supplier_purchase_orders`, `supplier_purchase_order_items`, `goods_receipts`, `goods_receipt_items`, `stock_movements` | `M4` (Part 4B, post-`M5`) |
| 12 | `SL-12` | Seller Shipping Methods, Country Coverage & Shipping Rates | `SL-01`, `AD-13` | `shipping_methods`, `shipping_method_countries`, `shipping_rates` | `M6` |
| 13 | `SL-13` | Seller Store Promotions & Targeted Coupons | `SL-08`, `SH-07` | `promotions`, `promotion_targets` | `M7` |
| 14 | `SL-14` | Seller Q&A Replies & Review Responses | `SL-08`, `BY-14`, `BY-21` | `product_questions`, `reviews` | `M8` |
| 15 | `SL-15` | Incoming Seller Orders: Accept, Process, Shipments & Tracking Events | `SL-11`, `SL-12`, `BY-16` | `seller_orders`, `order_items`, `order_status_events`, `shipments`, `shipment_items`, `shipment_events` | `M9` / `M13` |
| 16 | `SL-16` | Seller Cancellation Decisions, RMA Inspection & Return Disposition | `SL-15`, `BY-19`, `BY-20` | `cancellation_requests`, `return_requests`, `return_items`, `refunds` | `M13` |
| 17 | `SL-17` | B2B RFQ Inbox, Competitive Quotations & Revisioning | `SL-08`, `BY-22` | `rfq_sellers`, `quotations`, `quotation_items` | `M11` |
| 18 | `SL-18` | B2B Purchase Order Acknowledgement & Conversion to Seller Order | `SL-17`, `BY-24` | `purchase_orders`, `seller_orders` | `M11` |
| 19 | `SL-19` | B2B Buyer Credit Accounts & Receivables Collection | `SL-01`, `BY-03`, `SL-18` | `credit_accounts`, `receivables` | `M12` |
| 20 | `SL-20` | Seller Document Sequences, Invoices & Credit Notes | `SL-15`, `SL-16`, `SH-09` | `document_sequences`, `invoices`, `invoice_lines` | `M14` |
| 21 | `SL-21` | Seller Financial Ledger & Payout Requests | `SL-03`, `SL-15`, `SL-16`, `AD-18` | `seller_ledger_entries`, `payouts` | `M14` |
| 22 | `SL-22` | Seller Support & Dispute Ticket Participation | `SL-01`, `BY-27` | `tickets`, `ticket_messages` | `M15` |

---

### Part 4: Admin & Platform Operations Site

> Full step-by-step checklist (including default Admin features such as Admin Self-Profile Update, Staff MFA Policy, RBAC Role/Permission Matrix, Platform Settings, Audit Explorer, and Dashboard KPIs): [`spec/admin-plan.md`](./admin-plan.md)

| Seq | Feature ID | Feature Name | Prerequisites | SQL Tables | Milestone |
| --- | --- | --- | --- | --- | --- |
| 0 | `AD-00` | Admin Auth, Self-Profile Update, Password & Staff MFA Security (`[Default Admin Feature]`) | `SH-01`, `SH-02`, `SH-03` | `users`, `platform_staff`, `user_sessions`, `mfa_backup_codes` | `M0` |
| 1 | `AD-01` | Platform Staff Invitations, Onboarding & Staff Lifecycle | `AD-00` | `platform_staff`, `invitations`, `roles` | `M0` (Done) |
| 2 | `AD-01B` | RBAC Roles & Permissions Matrix CRUD (`[Default Admin Feature]`) | `AD-01` | `roles`, `permissions`, `role_permissions` | `M0` |
| 3 | `AD-02` | User Account Administration (List, Status, Roles, Unlock, MFA Reset) | `AD-01`, `SH-02` | `users`, `user_roles`, `user_sessions` | `M0` (Done) |
| 4 | `AD-03` | Company KYB, Seller KYC & Document Review Queues | `AD-01`, `SH-06`, `BY-03`, `SL-01` | `companies`, `sellers`, `seller_verifications`, `documents` | `M0` (Partial) |
| 5 | `AD-04` | Audit Log Explorer & Compliance Reporting (`[Default Admin Feature]`) | `AD-01`, `SH-04` | `audit_logs` | `M0` |
| 6 | `AD-05` | International Reference Management (Locales, Currencies, Countries, Regions, Units, Document Types) | `AD-01` | `locales`, `currencies`, `countries`, `country_regions`, `units`, `document_types` | `M1` |
| 7 | `AD-06` | Exchange Rates Management & Base Currency Controls | `AD-05` | `exchange_rates`, `currencies` | `M1` |
| 8 | `AD-07` | Tax Categories, Jurisdictions & Jurisdiction Tax Rates Management | `AD-05` | `tax_categories`, `tax_jurisdictions`, `tax_rates` | `M1` |
| 9 | `AD-08A` | Platform Settings & System Configuration CRUD (`[Default Admin Feature]`) | `AD-01`, `AD-04` | `platform_settings`, `audit_logs` | `M1` |
| 10 | `AD-08B` | Entity Translations & Notification Templates CRUD | `AD-05` | `translations`, `notification_templates` | `M1` / `M2` |
| 11 | `AD-09` | Global Category Tree Management (Multi-Level + Attributes Link) | `AD-07` | `categories`, `category_attributes` | `M3` |
| 12 | `AD-10` | Global Brands, Attributes & Attribute Options Management | `AD-05` | `brands`, `attributes`, `attribute_options` | `M3` |
| 13 | `AD-11` | Master Product Catalog CRUD & Seller Product Approval Queue | `AD-09`, `AD-10`, `SL-07` | `products`, `product_variants`, `product_attribute_values`, `product_media`, `documents` | `M3` |
| 14 | `AD-12A` | Country Tax Registrations Verification Queue | `AD-05`, `BY-05`, `SL-05` | `tax_registrations` | `M2` |
| 15 | `AD-12B` | Listing Moderation & Product Q&A / Review Moderation | `AD-11`, `SL-08`, `BY-14`, `BY-21` | `listings`, `product_questions`, `reviews` | `M5` / `M8` |
| 16 | `AD-13` | Global Carriers, Shipping Zones, Platform Shipping Methods & Rates | `AD-05` | `carriers`, `shipping_zones`, `shipping_zone_areas`, `shipping_methods`, `shipping_method_countries`, `shipping_rates` | `M6` |
| 17 | `AD-14` | Platform-Wide Promotions & Coupon Oversight | `AD-05`, `AD-11` | `promotions`, `promotion_targets` | `M7` |
| 18 | `AD-15` | Storefront Banners Management (Country & Locale Targeted) | `AD-05` | `banners` | `M7` |
| 19 | `AD-16` | Payment Providers, Country/Currency Routing & Webhook Monitor | `AD-05`, `BY-17` | `payment_providers`, `payment_provider_countries`, `payments`, `webhook_events` | `M10` |
| 20 | `AD-17` | Order, Return, Refund & Wallet/Loyalty Admin Operations | `AD-16`, `BY-16`, `SL-16` | `orders`, `seller_orders`, `return_requests`, `refunds`, `wallet_transactions`, `loyalty_transactions` | `M10` / `M13` |
| 21 | `AD-18` | Commission Rules, Seller Payout Approvals & Financial Reconciliation | `AD-09`, `SL-01`, `SL-21` | `commission_rules`, `payouts`, `seller_ledger_entries`, `invoices` | `M14` |
| 22 | `AD-19` | Support Ticketing Queue, Staff Assignment, Internal Notes & SLA Tracking | `AD-01`, `BY-27` | `tickets`, `ticket_messages` | `M15` |
| 23 | `AD-20` | Outbox Event Monitoring & Manual Retry Controls | `AD-01`, `SH-12` | `outbox_events` | `M15` |
| 24 | `AD-21` | Admin Dashboard KPIs, Pending Queues & GMV Reporting (`[Default Admin Feature]`) | `AD-03`..`AD-20` | Aggregated read queries across core tables | `M15` |

---

## 5. Complete 112-Table Coverage Matrix

Every table in [`Imported_from_SQL.sql`](../Imported_from_SQL.sql) is accounted for below (plus `user_identities` already added in Prisma for OAuth):

| Milestone | Tables Covered | Count |
| --- | --- | --- |
| `M0` (Existing) | `users`, `user_sessions`, `otp_challenges`, `mfa_backup_codes`, `roles`, `permissions`, `role_permissions`, `user_roles`, `platform_staff`, `audit_logs`, `companies`, `invitations`, `sellers`, `seller_members`, `seller_verifications`, `seller_payout_methods`, `seller_policies`, `document_types`, `documents`, `locales`, `currencies`, `countries` *(+ `user_identities` in Prisma)* | 22 SQL (+1) |
| `M1` | `country_regions`, `exchange_rates`, `units`, `tax_categories`, `tax_jurisdictions`, `tax_rates`, `translations`, `platform_settings` | 8 |
| `M2` | `addresses`, `tax_registrations`, `notification_templates`, `notification_preferences`, `notifications` | 5 |
| `M3` | `categories`, `brands`, `attributes`, `attribute_options`, `category_attributes`, `products`, `product_variants`, `product_attribute_values`, `product_media` | 9 |
| `M4` | `warehouses`, `suppliers`, `inventory_levels`, `supplier_purchase_orders`, `supplier_purchase_order_items`, `goods_receipts`, `goods_receipt_items`, `stock_movements` | 8 |
| `M5` | `listings`, `listing_variants`, `price_tiers`, `price_lists`, `price_list_companies`, `price_list_items` | 6 |
| `M6` | `carriers`, `shipping_zones`, `shipping_zone_areas`, `shipping_methods`, `shipping_method_countries`, `shipping_rates` | 6 |
| `M7` | `promotions`, `promotion_targets`, `banners` | 3 |
| `M8` | `wishlist_items`, `product_alerts`, `product_questions`, `reviews` | 4 |
| `M9` | `carts`, `cart_items`, `orders`, `order_addresses`, `seller_orders`, `order_items`, `order_promotions`, `order_status_events` | 8 |
| `M10` | `payment_providers`, `payment_provider_countries`, `payments`, `webhook_events`, `wallet_transactions`, `loyalty_transactions` | 6 |
| `M11` | `rfqs`, `rfq_addresses`, `rfq_items`, `rfq_sellers`, `quotations`, `quotation_items`, `purchase_orders`, `purchase_order_addresses`, `purchase_order_items` | 9 |
| `M12` | `credit_accounts`, `receivables` | 2 |
| `M13` | `shipments`, `shipment_items`, `shipment_events`, `cancellation_requests`, `return_requests`, `return_items`, `refunds` | 7 |
| `M14` | `commission_rules`, `document_sequences`, `invoices`, `invoice_lines`, `seller_ledger_entries`, `payouts` | 6 |
| `M15` | `tickets`, `ticket_messages`, `outbox_events` | 3 |
| **Total** | **100% of `Imported_from_SQL.sql`** | **112 SQL tables** |

---

## 6. Milestone Execution Rules

Per [`AGENTS.md`](../AGENTS.md) and [`.ai/workflows/milestone-workflow.md`](../.ai/workflows/milestone-workflow.md):
1. Work **one milestone at a time** (`M0` → `M1` → ... → `M15`) — never implement a dependent feature before its prerequisites are complete.
2. Each milestone must update: `prisma/schema.prisma`, Prisma migration SQL (including raw SQL for triggers/checks/partial indexes/sequences), seed updates (if reference data), NestJS module (`dto/`, `service`, `controller`), unit tests, E2E tests, and Swagger docs (`snake_case`).
3. After completing any feature or milestone, immediately update [`spec/feature-tracker.md`](./feature-tracker.md) and run:
   - `npm run typecheck`
   - `npm run lint`
   - `npm test`
   - `npm run test:e2e`
   - `npm run build`
