# B2B & B2C Marketplace — Master Feature & Milestone Tracker

> **Master Overview:** [`spec/implementation-plan.md`](./implementation-plan.md)
> **Part Plans (Use These When Working on a Specific Portal):**
> - **Part 1 — User & Wholesale Buyer (B2C & B2B):** [`spec/buyer-plan.md`](./buyer-plan.md)
> - **Part 2 — Seller & Wholesaler Portal:** [`spec/seller-plan.md`](./seller-plan.md)
> - **Part 3 — Admin & Platform Operations Site:** [`spec/admin-plan.md`](./admin-plan.md)
> **SQL Reference:** [`Imported_from_SQL.sql`](../Imported_from_SQL.sql) (112 SQL tables)
> **Executable Schema:** [`prisma/schema.prisma`](../prisma/schema.prisma) (23 Prisma models)
> **Last Synced With Codebase:** `2026-12-13` (Branch: `feat/shakil`)

---

## Status Legend

| Symbol | Meaning |
| --- | --- |
| `[x]` | **Completed** — Prisma schema, service/controller, Zod DTOs, Swagger, and tests verified |
| `[~]` | **Partial / Needs Alignment** — Implemented in codebase, requires `M0` sync with international `Imported_from_SQL.sql` (or partial scope) |
| `[ ]` | **Not Started** — Queued in dependency order |
| `[-]` | **Blocked** — Waiting on prerequisite or external decision |

---

## Overall Progress Summary

| Part | Dedicated Plan File | Total Features | Completed `[x]` | Partial `[~]` | Pending `[ ]` |
| --- | --- | :---: | :---: | :---: | :---: |
| **Part 1 — Shared Platform Foundation** | [`implementation-plan.md`](./implementation-plan.md) | 12 | 6 | 0 | 6 |
| **Part 2 — User & Wholesale Buyer (B2C & B2B)** | [`buyer-plan.md`](./buyer-plan.md) | 28 | 2 | 1 | 25 |
| **Part 3 — Seller & Wholesaler Portal** | [`seller-plan.md`](./seller-plan.md) | 22 | 2 | 2 | 18 |
| **Part 4 — Admin & Platform Operations** | [`admin-plan.md`](./admin-plan.md) | 25 | 9 | 1 | 15 |
| **Total** | — | **87** | **19** | **4** | **64** |

### Milestone Execution Progress (`M0` → `M15`)

| Milestone | Scope Summary | Status | Blocking Prerequisites |
| --- | --- | :---: | --- |
| `M0` | Existing Auth, Users, Staff, Companies, Sellers, Documents + International Alignment, Admin Profile/RBAC/Audit APIs | `[~]` | — |
| `M1` | International Reference Data, FX Rates, Units, Tax Engine, Translations & Platform Settings | `[ ]` | `M0` |
| `M2` | User/Company Addresses, Country Tax Registrations & Notification Center | `[ ]` | `M0`, `M1` |
| `M3` | Catalog Taxonomy (Categories, Brands, Attributes) & Master Product Catalog | `[ ]` | `M0`, `M1` |
| `M4A` | Seller Warehouses & Suppliers Master Setup | `[ ]` | `M0`, `M1` |
| `M5` | Seller Storefront Listings, Variants, MOQ, Tier Pricing & B2B Price Lists | `[ ]` | `M0`, `M1`, `M3`, `M4A` |
| `M4B` | Inventory Levels, Supplier POs, Goods Receipts (GRNs) & Stock Movements | `[ ]` | `M4A`, `M5` |
| `M6` | Carriers, Shipping Zones, Methods, Country Coverage & Shipping Rates | `[ ]` | `M0`, `M1` |
| `M7` | Promotions, Coupons, Targeting & Storefront Banners | `[ ]` | `M1`, `M3`, `M5` |
| `M8` | Buyer Engagement (Wishlist, Alerts, Q&A, Reviews Schema) | `[ ]` | `M0`, `M3`, `M5` |
| `M9` | Shopping Cart & Unified B2C/B2B Checkout (`orders`, `seller_orders`, `order_items`) | `[ ]` | `M1`, `M2`, `M4B`, `M5`, `M6`, `M7` |
| `M10` | Payment Providers, Payments, Webhooks, Wallet & Loyalty | `[ ]` | `M1`, `M9` |
| `M11` | B2B Procurement Flow (RFQs -> Quotations -> Purchase Orders -> Orders) | `[ ]` | `M0`, `M1`, `M3`, `M5`, `M9` |
| `M12` | B2B Credit Accounts & Receivables | `[ ]` | `M0`, `M1`, `M9`, `M11` |
| `M13` | Shipments, Tracking Events, Cancellations, Returns (RMA) & Refunds | `[ ]` | `M4B`, `M6`, `M9`, `M10` |
| `M14` | Commission Rules, Document Sequences, Invoices, Seller Ledger & Payouts | `[ ]` | `M0`, `M1`, `M9`, `M13` |
| `M15` | Support Tickets, Disputes, Transactional Outbox Dispatcher & Admin Dashboard KPIs | `[ ]` | `M0`, `M9`, `M11`, `M13` |

---

## Part 1 — Shared Platform Foundation & Cross-Cutting Infrastructure

| Status | ID | Milestone | Feature | Depends On | SQL Tables | Code Module / Notes |
| :---: | --- | :---: | --- | --- | --- | --- |
| `[x]` | `SH-01` | `M0` | App Bootstrap, Zod Config, Error Filter, Request ID, Swagger, Health Probes | — | — | `src/common/`, `src/database/`, `src/modules/health/` |
| `[x]` | `SH-02` | `M0` | Auth Core: Register/OTP, Login/Lockout, JWT Refresh Rotation + Reuse Detection, TOTP MFA, Google OAuth 2.0 + PKCE | `SH-01` | `users`, `user_identities`, `user_sessions`, `otp_challenges`, `mfa_backup_codes` | `src/modules/auth/` |
| `[x]` | `SH-03` | `M0` | RBAC System: Scope-aware Roles, Permissions & Global Guards (`JwtAuthGuard`, `RolesGuard`, `PermissionsGuard`) | `SH-02` | `roles`, `permissions`, `role_permissions`, `user_roles` | `src/modules/auth/guards/` |
| `[x]` | `SH-04` | `M0` | Global Audit Logging Service (`AuditLogService`) | `SH-02` | `audit_logs` | `src/modules/audit/` |
| `[x]` | `SH-05` | `M0` | Notification Transports (SMTP Email & SMS Adapters) | `SH-01` | — | `src/modules/notifications/` |
| `[x]` | `SH-06` | `M0` | Private Document Storage, Checksum Verification & KYC/KYB Engine | `SH-02`, `SH-03` | `document_types`, `documents` | `src/modules/documents/` (expand `product_id` in `M3`) |
| `[ ]` | `SH-07` | `M1` | Public Reference Read Endpoints (Locales, Currencies, Countries, Regions, Units) | `M0` | `locales`, `currencies`, `countries`, `country_regions`, `units` | New `reference` module (`src/modules/reference/`) |
| `[ ]` | `SH-08` | `M1` | FX Lookup & Currency Minor-Unit Rounding Service (`0..4` decimals + DB trigger alignment) | `SH-07` | `currencies`, `exchange_rates` | Part of `reference` / `fx` service |
| `[ ]` | `SH-09` | `M1` | Multi-Jurisdiction Tax Calculation Service (VAT/GST/Sales Tax, Inclusive, Reverse Charge) | `SH-07` | `tax_categories`, `tax_jurisdictions`, `tax_rates` | New `tax` module (`src/modules/tax/`) |
| `[ ]` | `SH-10` | `M1` | Multi-Locale Content Translation Service | `SH-07` | `translations`, `locales` | New `translations` module/helper |
| `[ ]` | `SH-11` | `M2` | DB-Backed Notification Templates, User Preferences & In-App Inbox | `SH-05`, `SH-07` | `notification_templates`, `notification_preferences`, `notifications` | Extend `src/modules/notifications/` |
| `[ ]` | `SH-12` | `M15` | Transactional Outbox Pattern & Reliable Async Event Worker | `SH-01`, `SH-11` | `outbox_events` | New `outbox` module |

---

## Part 2 — User & Wholesale Buyer (B2C & B2B Buyer Portal)

| Status | ID | Milestone | Feature | Depends On | SQL Tables | Code Module / Notes |
| :---: | --- | :---: | --- | --- | --- | --- |
| `[x]` | `BY-01` | `M0` | Buyer Account Auth, OTP Verification, Password Management, MFA, Google OAuth, Sessions | `SH-02`, `SH-03` | `users`, `user_sessions`, `user_identities`, `otp_challenges`, `mfa_backup_codes` | `src/modules/auth/` |
| `[x]` | `BY-02` | `M0` | Buyer Self Profile (`/users/me`), Avatar Upload/Stream/Delete & Self-Deactivation | `BY-01` | `users` | `src/modules/users/` |
| `[ ]` | `BY-02B` | `M1` | Public Reference & FX Quote Read for Storefront Currency/Locale/Country Switching | `BY-02`, `AD-05`, `AD-06` | `locales`, `currencies`, `countries`, `country_regions`, `exchange_rates`, `units` | `reference` module |
| `[~]` | `BY-03` | `M0` | B2B Company Onboarding & Profile (`/companies`) + KYB Docs | `BY-01`, `SH-06`, `SH-07` | `companies`, `documents` | `src/modules/companies/` — align `@default("BD")` / `@default("BDT")` & country-scoped `tax_id` with SQL |
| `[ ]` | `BY-04` | `M2` | User & Company Address Book CRUD (with `region`, single default per user/company) | `BY-02`, `BY-03`, `SH-07` | `addresses` | New `addresses` module |
| `[ ]` | `BY-05` | `M2` | B2B Company Tax Registrations CRUD (Country-scoped VAT/GST/TIN) | `BY-03`, `SH-07` | `tax_registrations` | Extend `companies` / `tax` |
| `[ ]` | `BY-06` | `M2` | Buyer Notification Preferences & In-App Notification Feed (List, Unread Count, Mark Read) | `BY-01`, `SH-11` | `notification_preferences`, `notifications` | `src/modules/notifications/` |
| `[ ]` | `BY-07` | `M3` | Public Catalog Taxonomy Browse (Category Tree, Brands, Filterable Attributes) | `AD-09`, `AD-10` | `categories`, `brands`, `attributes`, `attribute_options`, `category_attributes` | New `catalog` module |
| `[ ]` | `BY-08` | `M7` | Public Localized & Country-Targeted Storefront Banners | `SH-07`, `SH-10`, `AD-15` | `banners` | New `merchandising` / `banners` module |
| `[ ]` | `BY-09` | `M5` | Public Product & Seller Listing Search, Filtering, Variants & Tier Pricing View | `BY-07`, `SL-08`, `SL-09` | `products`, `product_variants`, `product_media`, `listings`, `listing_variants`, `price_tiers` | `catalog` + `listings` modules |
| `[ ]` | `BY-10` | `M5` | B2B Company Contract Price Resolution (Assigned `price_lists` + `price_tiers`) | `BY-03`, `BY-09`, `SL-10` | `price_lists`, `price_list_companies`, `price_list_items` | `pricing` service inside `listings` |
| `[ ]` | `BY-11` | `M6` | Shipping Options & Delivery Fee Estimator by Destination Country/Region | `BY-04`, `BY-09`, `AD-13`, `SL-12` | `shipping_zones`, `shipping_zone_areas`, `shipping_methods`, `shipping_method_countries`, `shipping_rates` | New `shipping` module |
| `[ ]` | `BY-12` | `M8` | Buyer Wishlist (Add, Remove, Paginated List) | `BY-01`, `BY-09` | `wishlist_items` | New `engagement` / `wishlist` module |
| `[ ]` | `BY-13` | `M8` | Back-in-Stock & Target Price Alerts | `BY-01`, `BY-09` | `product_alerts` | `engagement` module |
| `[ ]` | `BY-14` | `M8` | Product Q&A (Post Question & View Answered Q&A on Listing) | `BY-01`, `BY-09` | `product_questions` | `engagement` module |
| `[ ]` | `BY-15` | `M9` | B2C & B2B Shopping Cart CRUD + Coupon/Promotion Preview | `BY-02`, `BY-03`, `BY-09`, `BY-10`, `AD-14`, `SL-13` | `carts`, `cart_items`, `promotions`, `promotion_targets` | New `carts` module |
| `[ ]` | `BY-16` | `M9` | Unified Checkout Preview & Order Placement (B2C & B2B, Idempotent, Multi-Seller Split) | `BY-04`, `BY-11`, `BY-15`, `SH-08`, `SH-09`, `SL-11` | `orders`, `order_addresses`, `seller_orders`, `order_items`, `order_promotions`, `order_status_events`, `inventory_levels`, `stock_movements` | New `orders` module |
| `[ ]` | `BY-17` | `M10` | Order Payment Initiation, Payment Attempts, Wallet & Loyalty Points Redemption | `BY-16`, `AD-16` | `payments`, `payment_providers`, `payment_provider_countries`, `wallet_transactions`, `loyalty_transactions` | New `payments` + `wallet` modules |
| `[ ]` | `BY-18` | `M13` | Buyer Order List, Detail, Shipment Tracking & Delivery Events | `BY-16`, `SL-15` | `orders`, `seller_orders`, `shipments`, `shipment_items`, `shipment_events` | `orders` + `fulfillment` modules |
| `[ ]` | `BY-19` | `M13` | Order Item Cancellation Requests | `BY-16` | `cancellation_requests` | `orders` / `fulfillment` module |
| `[ ]` | `BY-20` | `M13` | Return / RMA Request Submission, Return Tracking & Refund Status | `BY-18`, `SL-04` | `return_requests`, `return_items`, `refunds` | New `returns` / `refunds` module |
| `[ ]` | `BY-21` | `M8` / `M13` | Verified Buyer Product & Seller Reviews (After Delivery) | `BY-18` | `reviews` | `engagement` / `reviews` module |
| `[ ]` | `BY-22` | `M11` | B2B RFQ Creation, Delivery Address & Seller Invitations | `BY-03`, `BY-04`, `BY-09` | `rfqs`, `rfq_addresses`, `rfq_items`, `rfq_sellers` | New `b2b-procurement` / `rfqs` module |
| `[ ]` | `BY-23` | `M11` | B2B Quotation Comparison & Quote Acceptance / Rejection | `BY-22`, `SL-17` | `quotations`, `quotation_items` | `rfqs` / `quotations` module |
| `[ ]` | `BY-24` | `M11` | B2B Purchase Order Creation (from Quote or Direct) & Conversion to Order | `BY-23`, `BY-16` | `purchase_orders`, `purchase_order_addresses`, `purchase_order_items` | `purchase-orders` module |
| `[ ]` | `BY-25` | `M12` | B2B Company Credit Accounts & Receivables Statement View | `BY-03`, `SL-19` | `credit_accounts`, `receivables` | New `credit` module |
| `[ ]` | `BY-26` | `M14` | Buyer Invoice & Credit Note View / PDF Download | `BY-16`, `SL-20` | `invoices`, `invoice_lines` | New `billing` / `invoices` module |
| `[ ]` | `BY-27` | `M15` | Buyer Support & Dispute Tickets (Open, Reply, Track SLA) | `BY-01`, `BY-16` | `tickets`, `ticket_messages` | New `support` / `tickets` module |

---

## Part 3 — Seller & Wholesaler Portal

| Status | ID | Milestone | Feature | Depends On | SQL Tables | Code Module / Notes |
| :---: | --- | :---: | --- | --- | --- | --- |
| `[~]` | `SL-01` | `M0` | Seller Onboarding, Profile Management & KYC Verification Submissions | `SH-02`, `SH-06`, `SH-07` | `sellers`, `seller_verifications`, `documents` | `src/modules/sellers/` — align `@default("BD")` / `@default("BDT")` & country-scoped `tax_id` with SQL |
| `[x]` | `SL-02` | `M0` | Seller Team Invitations, Staff Onboarding & Role Management | `SL-01`, `SH-03` | `seller_members`, `invitations` | `src/modules/sellers/` |
| `[~]` | `SL-03` | `M0` | Seller Payout Methods (Encrypted Account, IBAN, SWIFT/BIC, Currency) | `SL-01`, `SH-07` | `seller_payout_methods` | `src/modules/sellers/` — align `accountCurrencyCode @default("BDT")` with SQL |
| `[x]` | `SL-04` | `M0` | Versioned Seller Store Policies (Return Window, Terms, Shipping) | `SL-01` | `seller_policies` | `src/modules/sellers/` |
| `[ ]` | `SL-05` | `M2` | Seller Country Tax Registrations CRUD (VAT/GST/TIN) | `SL-01`, `SH-07` | `tax_registrations` | Extend `sellers` / `tax` |
| `[ ]` | `SL-06` | `M4A` | Seller Warehouses & Suppliers Master Management | `SL-01`, `SH-07` | `warehouses`, `suppliers` | New `inventory` / `warehouses` module |
| `[ ]` | `SL-07` | `M3` | Seller New Master Product & Variant Submission (with Media, Attributes & Product Docs) | `SL-01`, `AD-09`, `AD-10` | `products`, `product_variants`, `product_attribute_values`, `product_media`, `documents` | `catalog` module (seller submission endpoints) |
| `[ ]` | `SL-08` | `M5` | Seller Store Listings & Listing Variants (`sells_b2c`, `sells_b2b`, SKU, MOQ, Increments, Currency) | `SL-01`, `SL-07`, `SH-07` | `listings`, `listing_variants` | New `listings` module |
| `[ ]` | `SL-09` | `M5` | Seller Wholesale Quantity Price Tiers | `SL-08` | `price_tiers` | `listings` / `pricing` module |
| `[ ]` | `SL-10` | `M5` | Seller B2B Contract Price Lists & Company Assignments | `SL-08`, `BY-03` | `price_lists`, `price_list_companies`, `price_list_items` | `listings` / `pricing` module |
| `[ ]` | `SL-11` | `M4B` | Inventory Levels, Stock Adjustments & Inbound Procurement (Supplier PO -> GRN -> Stock Movement) | `SL-06`, `SL-08` | `inventory_levels`, `supplier_purchase_orders`, `supplier_purchase_order_items`, `goods_receipts`, `goods_receipt_items`, `stock_movements` | `inventory` + `procurement` module |
| `[ ]` | `SL-12` | `M6` | Seller Shipping Methods, Country Coverage & Zone Shipping Rates | `SL-01`, `AD-13` | `shipping_methods`, `shipping_method_countries`, `shipping_rates` | `shipping` module |
| `[ ]` | `SL-13` | `M7` | Seller Store Promotions, Discount Coupons & Product/Category Targeting | `SL-08`, `SH-07` | `promotions`, `promotion_targets` | New `promotions` module |
| `[ ]` | `SL-14` | `M8` | Seller Product Q&A Answers & Review Replies | `SL-08`, `BY-14`, `BY-21` | `product_questions`, `reviews` | `engagement` module |
| `[ ]` | `SL-15` | `M9` / `M13` | Incoming Seller Orders: Accept, Process, Create Shipments (with Customs/Incoterm) & Tracking Events | `SL-11`, `SL-12`, `BY-16` | `seller_orders`, `order_items`, `order_status_events`, `shipments`, `shipment_items`, `shipment_events` | `orders` + `fulfillment` modules |
| `[ ]` | `SL-16` | `M13` | Seller Cancellation Decisions, RMA Receiving, Item Inspection & Refund Triggering | `SL-15`, `BY-19`, `BY-20` | `cancellation_requests`, `return_requests`, `return_items`, `refunds` | `returns` / `refunds` module |
| `[ ]` | `SL-17` | `M11` | Seller B2B RFQ Inbox, Quotation Creation & Multi-Revision Submission | `SL-08`, `BY-22` | `rfq_sellers`, `quotations`, `quotation_items` | `rfqs` / `quotations` module |
| `[ ]` | `SL-18` | `M11` | Seller B2B Purchase Order Acknowledgement / Decline & Order Fulfillment Link | `SL-17`, `BY-24` | `purchase_orders`, `seller_orders` | `purchase-orders` module |
| `[ ]` | `SL-19` | `M12` | Seller B2B Credit Line Approval & Receivables Payment Tracking | `SL-01`, `BY-03`, `SL-18` | `credit_accounts`, `receivables` | `credit` module |
| `[ ]` | `SL-20` | `M14` | Seller Document Sequences, Tax Invoices & Credit/Debit Notes Issuance | `SL-15`, `SL-16`, `SH-09` | `document_sequences`, `invoices`, `invoice_lines` | `invoices` module |
| `[ ]` | `SL-21` | `M14` | Seller Financial Ledger Statement & Payout Requests | `SL-03`, `SL-15`, `SL-16`, `AD-18` | `seller_ledger_entries`, `payouts` | New `payouts` / `ledger` module |
| `[ ]` | `SL-22` | `M15` | Seller Support & Dispute Ticket Responses | `SL-01`, `BY-27` | `tickets`, `ticket_messages` | `tickets` module |

---

## Part 4 — Admin & Platform Operations Site

| Status | ID | Milestone | Feature | Depends On | SQL Tables | Code Module / Notes |
| :---: | --- | :---: | --- | --- | --- | --- |
| `[x]` | `AD-00` | `M0` | Admin Auth, Self-Profile Update (`/admin/profile`), Avatar, Password & Staff MFA Security (`[Default Admin Feature]`) | `SH-01`, `SH-02`, `SH-03` | `users`, `platform_staff`, `user_sessions`, `mfa_backup_codes` | `src/modules/admin/` (`AdminProfileController`, `PlatformStaffGuard`, `@RequireStaffMfa()`) |
| `[x]` | `AD-01` | `M0` | Platform Staff Invitations, Onboarding, Staff List, Role & Status Management | `AD-00` | `platform_staff`, `invitations`, `roles` | `src/modules/platform-staff/` |
| `[x]` | `AD-01B` | `M0` | Admin RBAC Roles & Permissions Matrix CRUD (`[Default Admin Feature]`) | `AD-01` | `roles`, `permissions`, `role_permissions` | `src/modules/admin/` (`AdminRolesController`, `AdminRolesService`) |
| `[x]` | `AD-02` | `M0` | Admin User Management (Search/Filter, Status Toggle, Role Assignment, Unlock, MFA Reset) | `AD-01`, `SH-02` | `users`, `user_roles`, `user_sessions` | `src/modules/users/` |
| `[x]` | `AD-03` | `M0` | Company KYB Verification, Seller KYC Verification & Document Approval Queue | `AD-01`, `SH-06`, `BY-03`, `SL-01` | `companies`, `sellers`, `seller_verifications`, `documents` | `src/modules/admin/` (`AdminVerificationsController`) + `companies/`, `sellers/`, `documents/` |
| `[x]` | `AD-04` | `M0` | Admin Audit Log Explorer & Filtering API (`[Default Admin Feature]`) | `AD-01`, `SH-04` | `audit_logs` | `src/modules/audit/` (`AuditLogsController`, `AuditLogService`) |
| `[x]` | `AD-05` | `M1` | Admin Reference Data CRUD (Locales, Currencies, Countries, Country Regions, Units, Document Types) | `AD-01` | `locales`, `currencies`, `countries`, `country_regions`, `units`, `document_types` | `src/modules/admin/` (`AdminLocalesController`, `AdminReferenceController`) |
| `[x]` | `AD-06` | `M1` | Admin Exchange Rates Management & Base Currency Controls | `AD-05` | `exchange_rates`, `currencies` | `src/modules/admin/` (`AdminFxTaxController`, `AdminFxTaxService`) |
| `[x]` | `AD-07` | `M1` | Admin Tax Categories, Tax Jurisdictions & Tax Rates Management | `AD-05` | `tax_categories`, `tax_jurisdictions`, `tax_rates` | `src/modules/admin/` (`AdminFxTaxController`, `AdminFxTaxService`) |
| `[x]` | `AD-08A` | `M1` | Admin Platform Settings & System Configuration CRUD (`[Default Admin Feature]`) | `AD-01`, `AD-04` | `platform_settings`, `audit_logs` | `src/modules/admin/` (`AdminSettingsController`, `AdminSettingsService`) |
| `[x]` | `AD-08B` | `M1` / `M2` | Admin Entity Translations & Notification Templates CRUD | `AD-05` | `translations`, `notification_templates` | `src/modules/admin/` (`AdminCommunicationsController`, `AdminCommunicationsService`) |
| `[x]` | `AD-09` | `M3` | Admin Category Tree & Category-Attribute Schema Management | `AD-07` | `categories`, `category_attributes` | `src/modules/admin/` (`AdminTaxonomyController`, `AdminTaxonomyService`) |
| `[x]` | `AD-10` | `M3` | Admin Brands, Attributes & Attribute Options Management | `AD-05` | `brands`, `attributes`, `attribute_options` | `src/modules/admin/` (`AdminTaxonomyController`, `AdminTaxonomyService`) |
| `[x]` | `AD-11` | `M3` | Admin Master Product Catalog CRUD & Seller Product Approval Queue | `AD-09`, `AD-10`, `SL-07` | `products`, `product_variants`, `product_attribute_values`, `product_media`, `documents` | `src/modules/admin/` (`AdminCatalogController`, `AdminCatalogService`) |
| `[x]` | `AD-12A` | `M2` | Admin Country Tax Registrations Verification Queue | `AD-05`, `BY-05`, `SL-05` | `tax_registrations` | `src/modules/admin/` (`AdminVerificationsController`, `AdminVerificationsService`) |
| `[x]` | `AD-12B` | `M5` / `M8` | Admin Moderation: Seller Listings, Product Q&A & Reviews | `AD-11`, `SL-08`, `BY-14`, `BY-21` | `listings`, `product_questions`, `reviews` | `src/modules/admin/` (`AdminCatalogController`, `AdminCatalogService`) |
| `[x]` | `AD-13` | `M6` | Admin Carriers, Shipping Zones, Zone Areas & Platform Shipping Methods/Rates | `AD-05` | `carriers`, `shipping_zones`, `shipping_zone_areas`, `shipping_methods`, `shipping_method_countries`, `shipping_rates` | `src/modules/admin/` (`AdminShippingController`, `AdminShippingService`) |
| `[ ]` | `AD-14` | `M7` | Admin Platform-Wide Promotions & Coupon Management | `AD-05`, `AD-11` | `promotions`, `promotion_targets` | `promotions` module |
| `[ ]` | `AD-15` | `M7` | Admin Storefront Banners CRUD (Country/Locale Targeted & Scheduled) | `AD-05` | `banners` | `merchandising` / `banners` module |
| `[ ]` | `AD-16` | `M10` | Admin Payment Providers, Country/Currency Coverage & Webhook Event Monitor | `AD-05`, `BY-17` | `payment_providers`, `payment_provider_countries`, `payments`, `webhook_events` | `payments` module |
| `[ ]` | `AD-17` | `M10` / `M13` | Admin Order Oversight, Manual Return/Refund Escalation & Wallet/Loyalty Adjustments | `AD-16`, `BY-16`, `SL-16` | `orders`, `seller_orders`, `return_requests`, `refunds`, `wallet_transactions`, `loyalty_transactions` | `orders/`, `returns/`, `wallet/` |
| `[ ]` | `AD-18` | `M14` | Admin Commission Rules, Seller Payout Hold/Approvals & Ledger Reconciliation | `AD-09`, `SL-01`, `SL-21` | `commission_rules`, `payouts`, `seller_ledger_entries`, `invoices` | `commissions/` + `payouts/` |
| `[ ]` | `AD-19` | `M15` | Admin Support Ticket Queue, Staff Assignment, Internal Notes & SLA Dashboard | `AD-01`, `BY-27` | `tickets`, `ticket_messages` | `tickets` module |
| `[ ]` | `AD-20` | `M15` | Admin Outbox Event Monitor & Retry Controls | `AD-01`, `SH-12` | `outbox_events` | `outbox` module |
| `[ ]` | `AD-21` | `M15` | Admin Dashboard KPIs, Pending Queues & GMV Reporting (`[Default Admin Feature]`) | `AD-03`..`AD-20` | Aggregated read queries over core tables | New `admin-dashboard` / `reports` module |
