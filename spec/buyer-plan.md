# Part 1: User & Wholesale Buyer (B2C & B2B) — Implementation Plan

> **Scope:** All customer (B2C) and wholesale company buyer (B2B) capabilities — from account auth, profile, company KYB, and addresses to catalog discovery, cart, checkout, payments, tracking, returns, and B2B RFQ/Quotation/PO/Credit workflows.
> **Master Overview:** [`spec/implementation-plan.md`](./implementation-plan.md)
> **Master Tracker:** [`spec/feature-tracker.md`](./feature-tracker.md)
> **SQL Reference:** [`Imported_from_SQL.sql`](../Imported_from_SQL.sql)

---

## How to Use This Plan

- Execute steps **top to bottom** (`Step 1` → `Step 13`). Do not start a step before its **Prerequisites** are complete.
- Each step lists whether a prerequisite comes from **this plan**, **Shared Core**, **Seller (`spec/seller-plan.md`)**, or **Admin (`spec/admin-plan.md`)**.
- Mark checkboxes `[x]` as each sub-feature passes `typecheck`, `lint`, unit tests, E2E tests, and `build`.

---

## Dependency Order Summary

```text
Step 1: Auth, Profile & Security [Done]
  └──► Step 2: International Preferences & Reference Read
        └──► Step 3: B2B Company KYB & Tax Registrations
              └──► Step 4: User & Company Address Book
                    └──► Step 5: Notification Preferences & Inbox
                          └──► Step 6: Storefront Discovery (Taxonomy, Banners, Products/Listings)
                                └──► Step 7: B2B Contract Price Resolution
                                      └──► Step 8: Wishlist, Price/Stock Alerts & Product Q&A
                                            └──► Step 9: Shipping Estimator, Cart & Coupons
                                                  └──► Step 10: Checkout, Payments, Wallet & Loyalty
                                                        ├──► Step 11: Tracking, Cancellations, Returns, Reviews & Invoices
                                                        ├──► Step 12: B2B Procurement (RFQ -> Quote -> PO -> Credit)
                                                        └──► Step 13: Support & Dispute Tickets
```

---

## Step-by-Step Feature Breakdown & Checklist

### Step 1 — Account Auth, Self-Profile & Security (`M0` — Existing)
- **Feature IDs:** `BY-01`, `BY-02`
- **Prerequisites:** None (Starter baseline)
- **SQL Tables:** `users`, `user_identities`, `user_sessions`, `otp_challenges`, `mfa_backup_codes`, `roles`, `user_roles`
- **Checklist:**
  - [x] `BY-01` Registration (`customer` / `b2b_buyer`) + 6-digit email OTP verification & resend (`src/modules/auth/`)
  - [x] `BY-01` Password login + lockout protection, JWT access + rotating refresh token + reuse detection
  - [x] `BY-01` Passwordless OTP login (email/SMS), forgot/reset/change password, email change OTP flow
  - [x] `BY-01` TOTP MFA setup/enable/disable/verify + backup codes
  - [x] `BY-01` Google OAuth 2.0 + PKCE (`oauth/google`, `oauth/exchange`, link/unlink providers)
  - [x] `BY-01` Active session listing & individual/global revocation (`GET/DELETE /auth/sessions`, `logout`, `logout-all`)
  - [x] `BY-02` Self profile (`GET/PATCH /users/me`), avatar upload/stream/delete, self-deactivation (`DELETE /users/me`)

---

### Step 2 — International Preferences & Public Reference Read (`M1`)
- **Feature ID:** `BY-02B` (consumes `SH-07`, `SH-08`)
- **Prerequisites:** Step 1 (`BY-02`), Admin `AD-05` & `AD-06` (reference seed/tables)
- **SQL Tables:** `locales`, `currencies`, `countries`, `country_regions`, `exchange_rates`, `units`
- **Checklist:**
  - [ ] Public read APIs: active `locales`, `currencies` (with `symbol`, `minor_unit`, `is_base`), `countries`, `country_regions` (states/provinces/emirates by country), and `units`
  - [ ] Public FX quote read endpoint (latest `exchange_rates` for currency display switching)
  - [ ] Validate `users.country_code`, `users.phone_country_code`, `users.locale`, and `users.timezone` against active reference tables on profile update

---

### Step 3 — B2B Company Onboarding, Alignment & Tax Registrations (`M0` + `M2`)
- **Feature IDs:** `BY-03`, `BY-05`
- **Prerequisites:** Step 1 (`BY-01`), Step 2 (`BY-02B`), Shared `SH-06` (`documents`)
- **SQL Tables:** `companies`, `documents`, `tax_registrations`
- **Checklist:**
  - [x] `BY-03` Create B2B company (`POST /companies`, optional KYB multipart upload: `trade_license`, `tax_certificate`, `vat_certificate`, `tax_exemption_certificate`)
  - [x] `BY-03` View & update own company (`GET /companies/me`, `GET/PATCH /companies/:id`)
  - [ ] `BY-03` **M0 International Alignment:** Remove `@default("BD")` / `@default("BDT")` in Prisma `Company`, enforce country-scoped `uq_companies_country_tax_id (country_code, tax_id)`, and confirm single vs multi-company ownership rule (`created_by_user_id`)
  - [ ] `BY-05` Company tax registrations CRUD (`POST/GET/PATCH/DELETE /companies/:id/tax-registrations`) with country-scoped uniqueness (`country_code`, `tax_type`, `tax_id`) and verification status tracking

---

### Step 4 — User & Company Address Book (`M2`)
- **Feature ID:** `BY-04`
- **Prerequisites:** Step 2 (`countries`, `country_regions`), Step 3 (`companies` for B2B addresses)
- **SQL Tables:** `addresses`
- **Checklist:**
  - [ ] Personal B2C address book CRUD (`GET/POST/PATCH/DELETE /users/me/addresses`, `PATCH .../default`)
  - [ ] Company B2B shipping/billing address book CRUD (`GET/POST/PATCH/DELETE /companies/:id/addresses`, `PATCH .../default`)
  - [ ] Enforce `chk_address_owner` (`user_id` XOR `company_id`), international `region` field (no `district`), and single-default partial unique indexes (`uq_partial_addresses_user_id`, `uq_partial_addresses_company_id`)

---

### Step 5 — Buyer Notification Preferences & In-App Inbox (`M2`)
- **Feature ID:** `BY-06`
- **Prerequisites:** Step 1 (`BY-01`), Shared `SH-11` (`notification_templates`, `notifications`)
- **SQL Tables:** `notification_preferences`, `notifications`
- **Checklist:**
  - [ ] `GET/PUT /users/me/notification-preferences` (per category + channel: `email`, `sms`, `in_app`, `push`)
  - [ ] `GET /notifications` (paginated inbox, unread filter, unread count)
  - [ ] `PATCH /notifications/:id/read` and `POST /notifications/read-all`

---

### Step 6 — Storefront Discovery: Taxonomy, Banners & Products/Listings (`M3`, `M5`, `M7`)
- **Feature IDs:** `BY-07`, `BY-08`, `BY-09`
- **Prerequisites:**
  - Admin `AD-09`, `AD-10`, `AD-11` (`categories`, `brands`, `attributes`, `products`, `product_variants`)
  - Admin `AD-15` (`banners`)
  - Seller `SL-08`, `SL-09` (`listings`, `listing_variants`, `price_tiers`)
  - Shared `SH-10` (`translations`)
- **SQL Tables:** `categories`, `brands`, `attributes`, `attribute_options`, `category_attributes`, `banners`, `products`, `product_variants`, `product_media`, `product_attribute_values`, `listings`, `listing_variants`, `price_tiers`, `translations`
- **Checklist:**
  - [ ] `BY-07` Public category tree (`GET /catalog/categories`, `GET /catalog/categories/:slug/attributes`), brands (`GET /catalog/brands`), and filterable attributes
  - [ ] `BY-08` Public active banners filtered by `country_code`, `locale_code`, `placement`, and schedule (`GET /banners`)
  - [ ] `BY-09` Public catalog search & filtering (`GET /listings` — filter by category, brand, attributes, `channel=b2c|b2b`, price range, country/origin, in-stock, pagination, locale translation overlay)
  - [ ] `BY-09` Product & seller listing detail (`GET /listings/:id` — variants, SKU, MOQ, order increment, retail & wholesale tier pricing, media, attributes, seller store summary & policies)

---

### Step 7 — B2B Company Contract Price Resolution (`M5`)
- **Feature ID:** `BY-10`
- **Prerequisites:** Step 3 (`BY-03` verified company), Step 6 (`BY-09`), Seller `SL-10` (`price_lists`, `price_list_companies`, `price_list_items`)
- **SQL Tables:** `price_lists`, `price_list_companies`, `price_list_items`
- **Checklist:**
  - [ ] Authenticated B2B effective price preview endpoint (`POST /pricing/resolve` or inline on `GET /listings/:id` when `company_id` is active)
  - [ ] Resolve priority: active company-assigned `price_list_items` (matching `currency_code`, optional `country_code`, `min_qty`) -> fallback to `price_tiers` -> fallback to `listing_variants.wholesale_price` / `retail_price`
  - [ ] Return transparent `pricing_trace` (price list ID, tier, currency, unit price)

---

### Step 8 — Buyer Engagement: Wishlist, Alerts & Product Q&A (`M8`)
- **Feature IDs:** `BY-12`, `BY-13`, `BY-14`
- **Prerequisites:** Step 1 (`BY-01`), Step 6 (`BY-09`)
- **SQL Tables:** `wishlist_items`, `product_alerts`, `product_questions`
- **Checklist:**
  - [ ] `BY-12` Wishlist CRUD (`GET /wishlist`, `POST /wishlist`, `DELETE /wishlist/:productId`)
  - [ ] `BY-13` Product alerts (`GET/POST/DELETE /product-alerts` for `back_in_stock` and `price_drop` with `target_price`)
  - [ ] `BY-14` Product Q&A (`GET /listings/:id/questions`, `POST /listings/:id/questions`)

---

### Step 9 — Shipping Estimator, Shopping Cart & Coupons (`M6`, `M9`)
- **Feature IDs:** `BY-11`, `BY-15`
- **Prerequisites:** Step 4 (`BY-04` addresses), Step 6 (`BY-09`), Step 7 (`BY-10`), Admin `AD-13` (`carriers`, `shipping_zones`, `shipping_rates`), Seller `SL-12` (`shipping_methods`), Admin/Seller `AD-14`/`SL-13` (`promotions`)
- **SQL Tables:** `shipping_zones`, `shipping_zone_areas`, `shipping_methods`, `shipping_method_countries`, `shipping_rates`, `carts`, `cart_items`, `promotions`, `promotion_targets`
- **Checklist:**
  - [ ] `BY-11` Shipping quote endpoint (`POST /shipping/quote` — takes destination `country_code`, `region`, items/weight/subtotal -> returns eligible methods, fees in currency, free-shipping threshold, min/max days)
  - [ ] `BY-15` B2C cart (`company_id IS NULL`) & B2B cart (`company_id IS NOT NULL`) auto-create/get (`GET /cart`), enforcing `uq_partial_carts_user_id` and `uq_partial_carts_user_id_company_id`
  - [ ] `BY-15` Add/update/remove cart items (`POST/PATCH/DELETE /cart/items`) validating `currency_code` match with cart, `min_order_qty`, `max_order_qty`, `order_increment`, and available inventory
  - [ ] `BY-15` Apply/remove coupon code (`POST/DELETE /cart/promotion`) validating active window, country, currency, channel (`b2c`/`b2b`), min order amount, usage limits, and target scope

---

### Step 10 — Unified Checkout, Payments, Wallet & Loyalty (`M9`, `M10`)
- **Feature IDs:** `BY-16`, `BY-17`
- **Prerequisites:** Step 4 (`BY-04`), Step 9 (`BY-11`, `BY-15`), Shared `SH-08` (FX), `SH-09` (Tax), Seller `SL-11` (`inventory_levels`)
- **SQL Tables:** `orders`, `order_addresses`, `seller_orders`, `order_items`, `order_promotions`, `order_status_events`, `inventory_levels`, `stock_movements`, `payment_providers`, `payment_provider_countries`, `payments`, `wallet_transactions`, `loyalty_transactions`
- **Checklist:**
  - [ ] `BY-16` Checkout preview (`POST /checkout/preview`) computing per-seller subtotal, discounts, shipping, jurisdiction tax breakdown (`tax_inclusive` vs exclusive, `reverse_charge`), FX snapshot (`base_currency_code`, `exchange_rate`), and B2B `b2b_min_order_value` validation
  - [ ] `BY-16` Idempotent checkout (`POST /checkout` with `idempotency_key`): transactional `orders` + `order_addresses` + split `seller_orders` + `order_items` (`pricing_trace`, `commission_rate`) + `order_promotions` + `order_status_events` + `stock_movements` inventory reservation
  - [ ] `BY-17` Available payment methods endpoint (`GET /payment-methods?country_code=...&currency_code=...&amount=...`)
  - [ ] `BY-17` Initiate order payment (`POST /orders/:id/payments` with `idempotency_key`, `attempt_no`), get payment status (`GET /orders/:id/payments`)
  - [ ] `BY-17` Wallet balance & ledger history (`GET /wallet`, `GET /wallet/transactions`) and loyalty points balance/history/redemption (`GET /loyalty/transactions`)

---

### Step 11 — Post-Purchase: Tracking, Cancellations, Returns, Reviews & Invoices (`M13`, `M14`)
- **Feature IDs:** `BY-18`, `BY-19`, `BY-20`, `BY-21`, `BY-26`
- **Prerequisites:** Step 10 (`BY-16`, `BY-17`), Seller `SL-15` (`shipments`), Seller `SL-16` (`refunds`), Seller `SL-20` (`invoices`)
- **SQL Tables:** `orders`, `seller_orders`, `shipments`, `shipment_items`, `shipment_events`, `cancellation_requests`, `return_requests`, `return_items`, `refunds`, `reviews`, `invoices`, `invoice_lines`
- **Checklist:**
  - [ ] `BY-18` Buyer order list (`GET /orders`), order detail (`GET /orders/:id` with seller orders & items), and shipment tracking (`GET /orders/:id/shipments`, `shipment_events` + carrier tracking URL)
  - [ ] `BY-19` Item cancellation request (`POST /orders/:orderId/items/:itemId/cancellations`, `GET /cancellations`)
  - [ ] `BY-20` Return / RMA request (`POST /seller-orders/:id/returns`, upload/attach return tracking `PATCH /returns/:id/tracking`, view `GET /returns` & refund status)
  - [ ] `BY-21` Verified buyer review (`POST /order-items/:id/review` after delivery, `GET /listings/:id/reviews` — 1 review per `order_item_id`)
  - [ ] `BY-26` View & download invoices / credit notes (`GET /orders/:id/invoices`, `GET /invoices/:id`, `GET /invoices/:id/download`)

---

### Step 12 — B2B Wholesale Procurement: RFQ → Quotations → PO → Credit (`M11`, `M12`)
- **Feature IDs:** `BY-22`, `BY-23`, `BY-24`, `BY-25`
- **Prerequisites:** Step 3 (`BY-03` verified company), Step 4 (`BY-04`), Step 6 (`BY-09`), Step 10 (`BY-16`), Seller `SL-17`..`SL-19`
- **SQL Tables:** `rfqs`, `rfq_addresses`, `rfq_items`, `rfq_sellers`, `quotations`, `quotation_items`, `purchase_orders`, `purchase_order_addresses`, `purchase_order_items`, `credit_accounts`, `receivables`
- **Checklist:**
  - [ ] `BY-22` Create & manage B2B RFQs (`POST/GET /b2b/rfqs`, `rfq_addresses`, `rfq_items` in explicit currency) and invite target sellers (`POST /b2b/rfqs/:id/sellers`)
  - [ ] `BY-23` View received seller quotations & revisions (`GET /b2b/rfqs/:id/quotations`), accept or reject quote (`POST /b2b/quotations/:id/accept`, `.../reject`)
  - [ ] `BY-24` Create B2B Purchase Order from accepted quotation or direct catalog (`POST/GET /b2b/purchase-orders`, `purchase_order_addresses`, `purchase_order_items`), and track linked `orders`/`seller_orders` once seller acknowledges
  - [ ] `BY-25` View company credit lines per seller (`GET /b2b/credit-accounts`) and open/overdue `receivables` (`GET /b2b/receivables`)

---

### Step 13 — Buyer Support & Order Dispute Tickets (`M15`)
- **Feature ID:** `BY-27`
- **Prerequisites:** Step 1 (`BY-01`), Step 10 (`BY-16`)
- **SQL Tables:** `tickets`, `ticket_messages`
- **Checklist:**
  - [ ] Open support/dispute ticket (`POST /tickets` linked optionally to `order_id`, `seller_order_id`, `return_request_id`, `quotation_id`, `listing_id`, `company_id`)
  - [ ] List own tickets & detail (`GET /tickets`, `GET /tickets/:id`, excludes `is_internal` staff notes)
  - [ ] Post reply messages (`POST /tickets/:id/messages`) and reopen/close confirmation
