# Part 3: Admin & Platform Operations Site — Implementation Plan

> **Scope:** Complete Admin / Backoffice API surface — including **Admin default essentials** (admin auth/sessions, **admin own profile view/update & avatar**, password/MFA security, RBAC role & permission management, **platform settings**, audit log explorer, and **admin dashboard KPIs**) plus all SQL-backed **reference data, FX, tax rules, catalog taxonomy & moderation, shipping, banners, promotions, payment routing, order/refund oversight, commissions, payout approvals, support SLA queues, and outbox/webhook monitoring**.
> **Master Overview:** [`spec/implementation-plan.md`](./implementation-plan.md)
> **Master Tracker:** [`spec/feature-tracker.md`](./feature-tracker.md)
> **SQL Reference:** [`Imported_from_SQL.sql`](../Imported_from_SQL.sql)

---

## How to Use This Plan

- Execute steps **top to bottom** (`Step 1` → `Step 17`). Admin configuration steps (`Step 4`..`Step 13`) serve as the **prerequisites** for Buyer (`spec/buyer-plan.md`) and Seller (`spec/seller-plan.md`) features (e.g., Admin must create `tax_categories`, `categories`, `brands`, and `attributes` before Sellers or Admins can create `products`).
- Items marked **[Default Admin Feature]** cover standard backoffice capabilities not represented as separate "admin tables" in `Imported_from_SQL.sql` (e.g., admin self-profile, RBAC UI APIs, dashboard aggregations) using the existing `users`, `platform_staff`, `roles`, `permissions`, `platform_settings`, and transactional tables.
- Mark checkboxes `[x]` as each feature passes `typecheck`, `lint`, unit tests, E2E tests, and `build`.

---

## Dependency Order Summary

```text
Step 1: Admin Auth, Own Profile Update, Password & MFA [Default Admin Feature]
  └──► Step 2: Platform Staff & RBAC Role/Permission Management
        └──► Step 3: User Account Moderation & Audit Log Explorer
              └──► Step 4: Platform Settings & System Configuration [Default Admin Feature]
                    └──► Step 5: International Reference Core (Locales, Currencies, Countries, Regions, Units, Doc Types)
                          ├──► Step 6: Exchange Rates (FX) & Multi-Jurisdiction Tax Engine
                          │     └──► Step 7: Translations & Notification Templates
                          ├──► Step 8: KYB, KYC, Document & Tax Registration Verification Queues
                          ├──► Step 9: Global Catalog Taxonomy (Categories, Brands, Attributes)
                          │     └──► Step 10: Master Product Catalog & Listing/Q&A/Review Moderation
                          ├──► Step 11: Carriers, Shipping Zones, Methods & Platform Rates
                          ├──► Step 12: Storefront Banners & Platform Promotions
                          ├──► Step 13: Payment Providers, Country Routing & Webhook Monitor
                          ├──► Step 14: Order, Return, Refund & Wallet/Loyalty Operations
                          ├──► Step 15: Commission Rules, Payout Approvals & Ledger Reconciliation
                          ├──► Step 16: Support Tickets, SLA Queue & Outbox Monitor
                          └──► Step 17: Admin Dashboard KPIs & Analytics Summaries [Default Admin Feature]
```

---

## Step-by-Step Feature Breakdown & Checklist

### Step 1 — Admin Auth, Self-Profile Update, Password & MFA (`M0` — `[Default Admin Feature]`)
- **Feature ID:** `AD-00`
- **Prerequisites:** Shared `SH-01`, `SH-02`, `SH-03`
- **SQL Tables:** `users`, `platform_staff`, `user_sessions`, `otp_challenges`, `mfa_backup_codes`, `audit_logs`
- **Note:** Basic login/profile/MFA endpoints exist on `/auth/*` and `/users/me`. Adding dedicated `/admin/me` profile/security guards ensures only active `platform_staff` can operate the Admin Portal.
- **Checklist:**
  - [x] Admin login, refresh rotation, logout, session list/revoke (`src/modules/auth/`)
  - [x] Self profile read/update & avatar upload/delete (`GET/PATCH /users/me`, `POST/DELETE /users/me/avatar`)
  - [x] Self password change & TOTP MFA setup/enable/disable (`src/modules/auth/`)
  - [x] **[Default Admin Feature]** Dedicated `/admin/profile` (or `/admin/me`) endpoints (`GET/PATCH /admin/profile` to update `full_name`, `phone`, `locale`, `country_code`, `timezone`, avatar) gated by active `platform_staff` status
  - [x] **[Default Admin Feature]** Optional admin security policy guard: require MFA enabled (`users.mfa_enabled = true`) and active `platform_staff.status = 'active'` for sensitive admin endpoints

---

### Step 2 — Platform Staff & RBAC Role/Permission Management (`M0`)
- **Feature IDs:** `AD-01`, `AD-01B`
- **Prerequisites:** Step 1 (`AD-00`)
- **SQL Tables:** `platform_staff`, `invitations`, `roles`, `permissions`, `role_permissions`
- **Checklist:**
  - [x] `AD-01` Invite, preview, onboard, revoke, list, update role/status, and remove platform staff (`src/modules/platform-staff/`)
  - [x] `AD-01B` **[Default Admin Feature]** List all permissions (`GET /admin/permissions`) and list/create/update/delete custom platform roles & assign permissions (`GET/POST/PATCH/DELETE /admin/roles`, `PUT /admin/roles/:id/permissions` — protecting `is_system = true` roles from deletion)

---

### Step 3 — User Account Administration & Audit Log Explorer (`M0`)
- **Feature IDs:** `AD-02`, `AD-04`
- **Prerequisites:** Step 1 (`AD-00`), Step 2 (`AD-01`), Shared `SH-04` (`audit_logs`)
- **SQL Tables:** `users`, `user_roles`, `user_sessions`, `audit_logs`
- **Checklist:**
  - [x] `AD-02` List/search users (`GET /users`), get user details (`GET /users/:id`), assign roles (`PATCH /users/:id/roles`), activate/deactivate (`PATCH /users/:id/status`), unlock (`POST /users/:id/unlock`), reset MFA (`POST /users/:id/mfa/reset`)
  - [x] `AD-04` **[Default Admin Feature]** Audit log explorer (`GET /admin/audit-logs` — paginated filter by `actor_user_id`, `action`, `entity_type`, `entity_id`, `seller_id`, `company_id`, `request_id`, date range) + detail view (`GET /admin/audit-logs/:id`)

---

### Step 4 — Platform Settings & System Configuration (`M1` — `[Default Admin Feature]`)
- **Feature ID:** `AD-08A`
- **Prerequisites:** Step 2 (`AD-01`), Step 3 (`AD-04`)
- **SQL Tables:** `platform_settings`, `audit_logs`
- **Checklist:**
  - [x] **[Default Admin Feature]** List all settings (`GET /admin/settings`), get setting by key (`GET /admin/settings/:key`), upsert typed settings (`PUT /admin/settings/:key`, bulk `PATCH /admin/settings`) with Zod validation per key group:
    - `site.general` (platform name, support email, support phone, logo/branding URLs)
    - `site.localization` (default base currency, default locale, supported countries policy)
    - `commerce.checkout` (order auto-cancel unpaid TTL, default B2B quote validity days, guest/B2C limits)
    - `finance.settlement` (default commission rate, payout hold days / `available_at` offset, minimum payout threshold)
    - `security.policy` (max failed login attempts, lockout duration, require MFA for staff)
    - `system.maintenance` (maintenance mode flag & message)
  - [x] Audit log every setting mutation with `old_values` and `new_values`

---

### Step 5 — International Reference Core (`M1`)
- **Feature ID:** `AD-05`
- **Prerequisites:** Step 2 (`AD-01`)
- **SQL Tables:** `locales`, `currencies`, `countries`, `country_regions`, `units`, `document_types`
- **Why Before Step 6..15:** All countries, currencies, regions, units, and KYC/KYB document requirements are enforced by foreign keys across the entire database.
- **Checklist:**
  - [x] Locales CRUD (`GET/POST/PATCH /admin/locales` — BCP-47 check, toggle `is_active`)
  - [x] Currencies CRUD (`GET/POST/PATCH /admin/currencies` — ISO 4217 3-letter check, `minor_unit` `0..4`, atomic single `is_base = true` switch)
  - [x] Countries CRUD (`GET/POST/PATCH /admin/countries` — ISO 3166-1 alpha-2, `default_currency_code`, `default_locale`, `phone_code`, `is_active`)
  - [x] Country Regions CRUD (`GET/POST/PATCH /admin/countries/:code/regions` — `state`, `province`, `region`, `county`, `district`, `emirate`, `other`)
  - [x] Units CRUD (`GET/POST/PATCH /admin/units` — `code`, `name`, `allows_fraction`)
  - [x] Document Types CRUD (`GET/POST/PATCH /admin/document-types` — `applies_to`, optional `country_code`, `is_required`, `has_expiry`, `is_active`)

---

### Step 6 — Exchange Rates (FX) & Multi-Jurisdiction Tax Engine (`M1`)
- **Feature IDs:** `AD-06`, `AD-07`
- **Prerequisites:** Step 5 (`AD-05`)
- **SQL Tables:** `exchange_rates`, `currencies`, `tax_categories`, `tax_jurisdictions`, `tax_rates`
- **Checklist:**
  - [ ] `AD-06` Exchange rates CRUD & history (`GET/POST /admin/exchange-rates` — `base_currency_code`, `quote_currency_code`, `rate > 0`, `effective_at`, `source`)
  - [ ] `AD-07` Tax categories CRUD (`GET/POST/PATCH /admin/tax-categories` — e.g. `standard`, `reduced`, `zero`, `exempt`)
  - [ ] `AD-07` Tax jurisdictions CRUD (`GET/POST/PATCH /admin/tax-jurisdictions` — `country_code`, optional `region_id` via composite FK `(region_id, country_code)`)
  - [ ] `AD-07` Tax rates CRUD (`GET/POST/PATCH /admin/tax-rates` — `tax_category_id`, `jurisdiction_id`, `tax_type` [`VAT`, `GST`, `SALES_TAX`, `WITHHOLDING`, `CUSTOMS`, `OTHER`], `rate`, `is_inclusive`, `reverse_charge`, `valid_from`, `valid_to`, `is_active`)

---

### Step 7 — Translations & Notification Templates Management (`M1`, `M2`)
- **Feature ID:** `AD-08B`
- **Prerequisites:** Step 5 (`AD-05` `locales`)
- **SQL Tables:** `translations`, `notification_templates`
- **Checklist:**
  - [ ] Entity translations CRUD (`GET/PUT/DELETE /admin/translations` — `entity_type`, `entity_id`, `locale`, `field`, `value`)
  - [ ] Notification templates CRUD (`GET/POST/PATCH /admin/notification-templates` — `code`, `channel`, `locale`, `subject`, `body`, `is_active`) + preview/test send endpoint

---

### Step 8 — KYB, KYC, Document & Tax Registration Verification Queues (`M0`, `M2`)
- **Feature IDs:** `AD-03`, `AD-12A`
- **Prerequisites:** Step 2 (`AD-01`), Step 5 (`AD-05`), Buyer `BY-03` & `BY-05`, Seller `SL-01` & `SL-05`
- **SQL Tables:** `companies`, `sellers`, `seller_verifications`, `documents`, `tax_registrations`
- **Checklist:**
  - [x] `AD-03` Approve/reject company KYB (`PATCH /companies/:id/verify`)
  - [x] `AD-03` Approve/reject seller KYC (`PATCH /sellers/:id/verify`, `GET /sellers/:id/verifications`)
  - [x] `AD-03` List & approve/reject uploaded documents (`GET /documents`, `PATCH /documents/:id/review`)
  - [ ] `AD-03` **[Default Admin Feature]** Unified Admin verification queue listing (`GET /admin/companies?verification_status=pending`, `GET /admin/sellers?verification_status=pending`) for backoffice tables
  - [ ] `AD-12A` Verify/reject company & seller country `tax_registrations` (`GET /admin/tax-registrations`, `PATCH /admin/tax-registrations/:id/verify`)

---

### Step 9 — Global Catalog Taxonomy (`M3`)
- **Feature IDs:** `AD-09`, `AD-10`
- **Prerequisites:** Step 5 (`AD-05`), Step 6 (`AD-07` `tax_categories`)
- **SQL Tables:** `categories`, `brands`, `attributes`, `attribute_options`, `category_attributes`
- **Strict Sub-Order:**
  1. `categories` -> 2. `brands` -> 3. `attributes` + `attribute_options` -> 4. `category_attributes`
- **Checklist:**
  - [ ] `AD-09` Categories CRUD + tree reorder (`GET/POST/PATCH/DELETE /admin/categories` — cycle check on `parent_id`, unique `slug`, `sort_order`, `is_active`)
  - [ ] `AD-10` Brands CRUD (`GET/POST/PATCH/DELETE /admin/brands` — unique `name` & `slug`, `logo_url`, `is_active`)
  - [ ] `AD-10` Attributes & attribute options CRUD (`GET/POST/PATCH /admin/attributes`, `POST/PATCH/DELETE /admin/attributes/:id/options`)
  - [ ] `AD-09` Category-attribute schema mapping (`PUT/GET /admin/categories/:id/attributes` — `is_required`, `is_variant_axis`, `is_filterable`, `sort_order`)

---

### Step 10 — Master Product Catalog & Marketplace Moderation (`M3`, `M5`, `M8`)
- **Feature IDs:** `AD-11`, `AD-12B`
- **Prerequisites:** Step 9 (`AD-09`, `AD-10`), Seller `SL-07`, `SL-08`, Buyer `BY-14`, `BY-21`
- **SQL Tables:** `products`, `product_variants`, `product_attribute_values`, `product_media`, `documents`, `listings`, `product_questions`, `reviews`
- **Checklist:**
  - [ ] `AD-11` Admin direct CRUD for master `products`, `product_variants` (customs `hs_code`, origin, customs value), `product_attribute_values`, `product_media` (`/admin/products`)
  - [ ] `AD-11` Seller-submitted product approval queue (`GET /admin/products?status=pending`, `PATCH /admin/products/:id/review` setting `reviewed_by_user_id`, `reviewed_at`, `review_note`)
  - [ ] `AD-12B` Seller listing moderation (`GET /admin/listings`, `PATCH /admin/listings/:id/review`)
  - [ ] `AD-12B` Product Q&A & Review moderation (`GET/PATCH /admin/questions/:id`, `GET/PATCH /admin/reviews/:id` status moderation)

---

### Step 11 — Global Carriers, Shipping Zones & Platform Shipping Rates (`M6`)
- **Feature ID:** `AD-13`
- **Prerequisites:** Step 5 (`AD-05` `countries`, `currencies`)
- **SQL Tables:** `carriers`, `shipping_zones`, `shipping_zone_areas`, `shipping_methods`, `shipping_method_countries`, `shipping_rates`
- **Checklist:**
  - [ ] Carriers CRUD (`GET/POST/PATCH /admin/carriers` — `code`, `name`, `tracking_url_template`, `is_active`)
  - [ ] Shipping zones & zone areas CRUD (`GET/POST/PATCH /admin/shipping-zones`, `PUT /admin/shipping-zones/:id/areas` keyed by `(country_code, region)`)
  - [ ] Platform-managed shipping methods (`seller_id IS NULL`), country coverage, and zone rates CRUD (`/admin/shipping-methods`, `/admin/shipping-rates`)

---

### Step 12 — Storefront Banners & Platform Promotions (`M7`)
- **Feature IDs:** `AD-14`, `AD-15`
- **Prerequisites:** Step 5 (`AD-05`), Step 10 (`AD-11`)
- **SQL Tables:** `banners`, `promotions`, `promotion_targets`
- **Checklist:**
  - [ ] `AD-15` Storefront banners CRUD (`GET/POST/PATCH/DELETE /admin/banners` — `placement`, `country_code`, `locale_code`, `starts_at`, `ends_at`, `sort_order`, `is_active`)
  - [ ] `AD-14` Platform-wide promotions (`seller_id IS NULL`) & coupon CRUD (`GET/POST/PATCH /admin/promotions` + `PUT /admin/promotions/:id/targets` — category/product/listing scope)

---

### Step 13 — Payment Providers, Country Routing & Webhook Monitor (`M10`)
- **Feature ID:** `AD-16`
- **Prerequisites:** Step 5 (`AD-05`), Buyer `BY-17`
- **SQL Tables:** `payment_providers`, `payment_provider_countries`, `payments`, `webhook_events`
- **Checklist:**
  - [ ] Payment providers CRUD (`GET/POST/PATCH /admin/payment-providers` — `supports_refunds`, `supports_partial_refunds`, `is_active`)
  - [ ] Payment provider country/currency routing CRUD (`PUT/GET /admin/payment-providers/:code/countries` — `country_code`, `currency_code`, `min_amount`, `max_amount`, `is_active`)
  - [ ] Payment transactions read/audit (`GET /admin/payments`, `GET /admin/payments/:id`)
  - [ ] Inbound `webhook_events` monitor & manual retry (`GET /admin/webhooks`, `POST /admin/webhooks/:id/retry`)

---

### Step 14 — Order, Return, Refund & Wallet/Loyalty Operations (`M10`, `M13`)
- **Feature ID:** `AD-17`
- **Prerequisites:** Step 13 (`AD-16`), Buyer `BY-16`, `BY-20`, Seller `SL-15`, `SL-16`
- **SQL Tables:** `orders`, `seller_orders`, `order_status_events`, `return_requests`, `refunds`, `wallet_transactions`, `loyalty_transactions`
- **Checklist:**
  - [ ] Global orders & seller orders search/detail (`GET /admin/orders`, `GET /admin/orders/:id`, `GET /admin/seller-orders`)
  - [ ] Escalated return/dispute intervention & manual refund approval/processing (`GET /admin/returns`, `GET/POST /admin/refunds/:id/approve`, `.../process`)
  - [ ] Admin wallet & loyalty manual adjustments (`POST /admin/users/:id/wallet-adjustments`, `POST /admin/users/:id/loyalty-adjustments` with mandatory reason & audit log)

---

### Step 15 — Commission Rules, Seller Payout Approvals & Financial Reconciliation (`M14`)
- **Feature ID:** `AD-18`
- **Prerequisites:** Step 8 (`AD-03`), Step 9 (`AD-09`), Seller `SL-21` (`payouts`, `seller_ledger_entries`, `invoices`)
- **SQL Tables:** `commission_rules`, `sellers`, `payouts`, `seller_ledger_entries`, `invoices`
- **Checklist:**
  - [ ] Commission rules CRUD (`GET/POST/PATCH /admin/commission-rules` — precedence by `seller_id`, `category_id`, `country_code`, validity window)
  - [ ] Seller payout hold control (`PATCH /admin/sellers/:id/payout-hold`)
  - [ ] Payout approval & settlement queue (`GET /admin/payouts`, `POST /admin/payouts/:id/approve`, `POST /admin/payouts/:id/mark-paid`, `POST /admin/payouts/:id/reject` with atomic `seller_ledger_entries` updates)
  - [ ] Seller ledger & tax invoice audit views (`GET /admin/sellers/:id/ledger`, `POST /admin/sellers/:id/ledger-adjustments`, `GET /admin/invoices`)

---

### Step 16 — Support Ticketing, SLA Management & Outbox Monitor (`M15`)
- **Feature IDs:** `AD-19`, `AD-20`
- **Prerequisites:** Step 2 (`AD-01`), Buyer `BY-27`, Shared `SH-12`
- **SQL Tables:** `tickets`, `ticket_messages`, `outbox_events`
- **Checklist:**
  - [ ] `AD-19` Support ticket queue (`GET /admin/tickets` filter by `status`, `priority`, `type`, `assigned_to_user_id`, SLA breached)
  - [ ] `AD-19` Assign ticket to `platform_staff` (`PATCH /admin/tickets/:id/assign`), post public or `is_internal = true` notes (`POST /admin/tickets/:id/messages`), resolve/close (`PATCH /admin/tickets/:id/resolve`)
  - [ ] `AD-20` Outbox event queue monitor (`GET /admin/outbox-events` filter `pending`/`failed`) & manual retry/requeue (`POST /admin/outbox-events/:id/retry`)

---

### Step 17 — Admin Dashboard KPIs & Reporting Summaries (`M15` — `[Default Admin Feature]`)
- **Feature ID:** `AD-21`
- **Prerequisites:** Steps 3, 8, 10, 14, 15, 16
- **SQL Tables:** Aggregated read queries over `users`, `companies`, `sellers`, `orders`, `seller_orders`, `payments`, `refunds`, `payouts`, `products`, `tickets`, `webhook_events`, `outbox_events`
- **Checklist:**
  - [ ] **[Default Admin Feature]** Operations & moderation queues summary (`GET /admin/dashboard/summary` — pending company KYB, pending seller KYC, pending documents, pending product approvals, pending payouts, open & SLA-breached tickets, failed webhooks/outbox)
  - [ ] **[Default Admin Feature]** Commerce & financial KPIs (`GET /admin/dashboard/revenue` — date-range GMV in `base_currency_code`, B2C vs B2B order volume, total commissions, total refunds, top sellers/categories)
