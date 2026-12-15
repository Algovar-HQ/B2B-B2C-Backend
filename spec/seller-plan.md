# Part 2: Seller & Wholesaler Portal — Implementation Plan

> **Scope:** All merchant, brand, and wholesale supplier operations — store onboarding, KYC, team RBAC, payout accounts, policies, tax registrations, warehouses/suppliers/inventory, product submissions, storefront listings, B2B tiered/contract pricing, shipping overrides, promotions, order fulfillment, returns inspection, B2B RFQ quoting, buyer credit lines, invoicing, ledger, and payouts.
> **Master Overview:** [`spec/implementation-plan.md`](./implementation-plan.md)
> **Master Tracker:** [`spec/feature-tracker.md`](./feature-tracker.md)
> **SQL Reference:** [`Imported_from_SQL.sql`](../Imported_from_SQL.sql)

---

## How to Use This Plan

- Execute steps **top to bottom** (`Step 1` → `Step 13`). Every seller feature has strict upstream prerequisites (for example: **Warehouses & Master Products** must exist before **Listings**, and **Listings** must exist before **Inventory Levels, Price Lists, Promotions, and Orders**).
- External dependencies from **Admin (`spec/admin-plan.md`)** or **Buyer (`spec/buyer-plan.md`)** are explicitly marked so you know when to ensure those endpoints/tables are ready first.
- Mark checkboxes `[x]` as each feature passes `typecheck`, `lint`, unit tests, E2E tests, and `build`.

---

## Dependency Order Summary

```text
Step 1: Store Onboarding, KYC & Team Members [Done / Align M0]
  └──► Step 2: Payout Methods, Policies & Tax Registrations [Partial / Align M0]
        └──► Step 3: Warehouses & Suppliers Master Setup
              └──► Step 4: Master Product & Variant Submissions (needs Admin Taxonomy)
                    └──► Step 5: Storefront Listings, Variants & MOQs
                          ├──► Step 6: Wholesale Price Tiers & B2B Price Lists
                          ├──► Step 7: Inventory Levels, Supplier POs, GRNs & Stock Movements
                          ├──► Step 8: Seller Shipping Methods & Rates (needs Admin Zones/Carriers)
                          ├──► Step 9: Seller Store Promotions & Coupons
                          └──► Step 10: Product Q&A Answers & Review Replies
                                └──► Step 11: Incoming Seller Orders, Shipments & Returns
                                      ├──► Step 12: B2B RFQ Quotations, PO Ack & Credit Lines
                                      └──► Step 13: Document Sequences, Invoices, Ledger, Payouts & Tickets
```

---

## Step-by-Step Feature Breakdown & Checklist

### Step 1 — Store Onboarding, KYC & Team Access (`M0` — Existing + Alignment)
- **Feature IDs:** `SL-01`, `SL-02`
- **Prerequisites:** Shared `SH-02` (`auth`), `SH-03` (`rbac`), `SH-06` (`documents`), Admin `AD-05` (`countries`, `currencies`, `locales`)
- **SQL Tables:** `sellers`, `seller_members`, `seller_verifications`, `invitations`, `documents`
- **Checklist:**
  - [x] `SL-01` Create seller store (`POST /sellers` with optional KYC multipart docs: `trade_license`, `tax_certificate`, `owner_id`, `bank_proof`)
  - [x] `SL-01` Get own store (`GET /sellers/mine`), store detail (`GET /sellers/:id`), update store profile (`PATCH /sellers/:id`)
  - [x] `SL-01` Submit/resubmit KYC verification snapshot (`GET/POST /sellers/:id/verifications`)
  - [x] `SL-01` **M0 International Alignment:** Remove `@default("BD")` / `@default("BDT")` in Prisma `Seller`, enforce country-scoped `uq_sellers_country_tax_id (country_code, tax_id)` and explicit `b2b_min_order_currency_code` / `default_currency_code`
  - [x] `SL-02` Seller team invitations (`GET/POST/DELETE /sellers/:id/invitations`, public `preview` & single-step `onboard`)
  - [x] `SL-02` Seller team members list, role/status update, and removal (`GET/PATCH/DELETE /sellers/:id/members`)

---

### Step 2 — Seller Payout Methods, Store Policies & Tax Registrations (`M0` + `M2`)
- **Feature IDs:** `SL-03`, `SL-04`, `SL-05`
- **Prerequisites:** Step 1 (`SL-01`), Admin `AD-05` (`countries`, `currencies`)
- **SQL Tables:** `seller_payout_methods`, `seller_policies`, `tax_registrations`
- **Checklist:**
  - [x] `SL-03` List & add encrypted international payout methods (`GET/POST /sellers/:id/payout-methods` with `iban`, `swift_bic`, `bank_country_code`, `account_currency_code`, masked `account_last4`)
  - [x] `SL-03` **M0 International Alignment:** Remove `@default("BDT")` on `SellerPayoutMethod.accountCurrencyCode` in Prisma + add update/set-default/delete endpoints for payout methods
  - [x] `SL-04` Publish & list versioned store policies (`GET/POST /sellers/:id/policies`, including `return_window_days`)
  - [x] `SL-05` Seller country tax registrations CRUD (`GET/POST/PATCH/DELETE /sellers/:id/tax-registrations` for VAT/GST/TIN across jurisdictions)

---

### Step 3 — Warehouses & Suppliers Master Setup (`M4A`)
- **Feature ID:** `SL-06`
- **Prerequisites:** Step 1 (`SL-01`), Admin `AD-05` (`countries`, `country_regions`)
- **SQL Tables:** `warehouses`, `suppliers`
- **Why Before Listings & Inventory:** Seller orders and stock levels require an active `warehouse_id` belonging to the seller, and inbound procurement requires `suppliers`.
- **Checklist:**
  - [x] Seller warehouses CRUD (`GET/POST/PATCH /sellers/:id/warehouses`, set default warehouse; `region` instead of `district`, unique `code`, tenant-safe `(id, seller_id)`)
  - [x] Seller suppliers CRUD (`GET/POST/PATCH /sellers/:id/suppliers`, with `country_code`, `region`, and country-scoped `tax_id` unique per `(seller_id, country_code, tax_id)`)

---

### Step 4 — Master Product & Variant Submission (`M3`)
- **Feature ID:** `SL-07`
- **Prerequisites:** Step 1 (`SL-01` verified store), Admin `AD-07` (`tax_categories`), Admin `AD-09` & `AD-10` (`categories`, `category_attributes`, `brands`, `attributes`, `attribute_options`), Shared `SH-06` (`documents`)
- **SQL Tables:** `products`, `product_variants`, `product_attribute_values`, `product_media`, `documents`
- **Why Before Listings:** A seller can only create a storefront `listing` against an existing, approved master `product` and its `product_variants`.
- **Checklist:**
  - [x] Submit new master product proposal (`POST /sellers/:id/products` — validates `category_id`, required `category_attributes`, `brand_id`, `tax_category_id`, `product_variants`, `product_attribute_values`, `product_media`)
  - [x] Attach customs & origin metadata per variant (`hs_code`, `country_of_origin_code`, `customs_value`, `customs_currency_code`, `weight_grams`, `barcode`)
  - [x] Upload product compliance/certificate documents (`documents.product_id` via `DocumentsModule`)
  - [x] List & update pending/rejected seller-submitted products (`GET/PATCH /sellers/:id/products`) before Admin approval (`AD-11`)

---

### Step 5 — Storefront Listings, Variants & MOQ Rules (`M5`)
- **Feature ID:** `SL-08`
- **Prerequisites:** Step 1 (`SL-01`), Step 4 (approved `products` + `product_variants`), Admin `AD-05` (`currencies`, `units`, `countries`)
- **SQL Tables:** `listings`, `listing_variants`
- **Checklist:**
  - [x] Create/update seller listing for an approved product (`POST/GET/PATCH /sellers/:id/listings` — unique `(seller_id, product_id)`, `sells_b2c`, `sells_b2b`, `visibility`, `origin_country`, `warranty_months`, `dispatch_days`)
  - [x] Manage listing variants (`POST/GET/PATCH /sellers/:id/listings/:listingId/variants` — tenant-safe FKs to `listings` and `product_variants`, unique `(seller_id, sku)`, `unit_code`, `currency_code`, `retail_price`, `wholesale_price`, `compare_at_price`, `min_order_qty`, `max_order_qty`, `order_increment`, `tax_inclusive`, `track_inventory`)
  - [x] Enforce currency minor-unit scale on all variant prices

---

### Step 6 — Wholesale Quantity Price Tiers & B2B Price Lists (`M5`)
- **Feature IDs:** `SL-09`, `SL-10`
- **Prerequisites:** Step 5 (`SL-08` `listing_variants`), Buyer `BY-03` (`companies` for B2B price list assignment)
- **SQL Tables:** `price_tiers`, `price_lists`, `price_list_companies`, `price_list_items`
- **Checklist:**
  - [x] `SL-09` Replace/manage quantity-break price tiers per variant (`PUT/GET /sellers/:id/listing-variants/:variantId/price-tiers`, enforcing currency match with `listing_variants.currency_code` and ascending `min_qty`)
  - [x] `SL-10` B2B contract price lists CRUD (`GET/POST/PATCH /sellers/:id/price-lists` with `currency_code`, optional `country_code`, `priority`, `starts_at`/`ends_at`)
  - [x] `SL-10` Assign/unassign B2B companies (`POST/DELETE /sellers/:id/price-lists/:listId/companies`) and manage price list items (`PUT/GET /sellers/:id/price-lists/:listId/items`, enforcing `(price_list_id, currency_code)` & `(listing_variant_id, seller_id)` tenant safety)

---

### Step 7 — Inventory Levels, Stock Adjustments & Inbound Procurement (`M4B`)
- **Feature ID:** `SL-11`
- **Prerequisites:** Step 3 (`SL-06` `warehouses`, `suppliers`), Step 5 (`SL-08` `listing_variants`)
- **SQL Tables:** `inventory_levels`, `supplier_purchase_orders`, `supplier_purchase_order_items`, `goods_receipts`, `goods_receipt_items`, `stock_movements`
- **Checklist:**
  - [x] View inventory levels across warehouses (`GET /sellers/:id/inventory`, filter low-stock where `available <= reorder_point`, update `reorder_point`)
  - [x] Manual stock adjustments (`POST /sellers/:id/inventory/adjustments` inside `$transaction` creating `stock_movements` + updating `inventory_levels`)
  - [x] Supplier Purchase Orders (`POST/GET/PATCH /sellers/:id/supplier-purchase-orders` + items with currency & FX snapshot)
  - [x] Goods Receipt Notes (`POST/GET /sellers/:id/goods-receipts` — validates `received_qty = accepted_qty + rejected_qty`, atomically writes `stock_movements` & increments `on_hand` in `inventory_levels`)
  - [x] Stock movement audit ledger (`GET /sellers/:id/stock-movements`)

---

### Step 8 — Seller Shipping Methods, Country Coverage & Zone Rates (`M6`)
- **Feature ID:** `SL-12`
- **Prerequisites:** Step 1 (`SL-01`), Admin `AD-13` (`carriers`, `shipping_zones`, `shipping_zone_areas`)
- **SQL Tables:** `shipping_methods`, `shipping_method_countries`, `shipping_rates`
- **Checklist:**
  - [x] Seller shipping methods CRUD (`GET/POST/PATCH /sellers/:id/shipping-methods`, linked to `carrier_id`, `supports_cod`, `is_active`)
  - [x] Country coverage configuration (`PUT/GET /sellers/:id/shipping-methods/:methodId/countries`)
  - [x] Zone shipping rates CRUD (`PUT/GET /sellers/:id/shipping-methods/:methodId/rates` — `base_fee`, `fee_per_kg`, `free_shipping_min_amount`, `currency_code`, `min_days`, `max_days`)

---

### Step 9 — Seller Store Promotions & Coupons (`M7`)
- **Feature ID:** `SL-13`
- **Prerequisites:** Step 5 (`SL-08` `listings`), Admin `AD-05` (`currencies`, `countries`)
- **SQL Tables:** `promotions`, `promotion_targets`
- **Checklist:**
  - [x] Seller promotions CRUD (`GET/POST/PATCH /sellers/:id/promotions` — `percent`/`fixed`/`free_shipping`, `channel` `all`/`b2c`/`b2b`, `currency_code`, `country_code`, usage limits, active window)
  - [x] Promotion target scoping (`PUT/GET /sellers/:id/promotions/:promoId/targets` — restrict to seller's `listing_id`, `product_id`, or `category_id`)

---

### Step 10 — Seller Customer Engagement: Q&A & Reviews (`M8`)
- **Feature ID:** `SL-14`
- **Prerequisites:** Step 5 (`SL-08`), Buyer `BY-14` (`product_questions`), Buyer `BY-21` (`reviews`)
- **SQL Tables:** `product_questions`, `reviews`
- **Checklist:**
  - [ ] View & answer buyer product questions (`GET /sellers/:id/questions`, `POST /sellers/:id/questions/:questionId/answer`)
  - [ ] View & reply to verified buyer reviews (`GET /sellers/:id/reviews`, `POST /sellers/:id/reviews/:reviewId/reply`)

---

### Step 11 — Incoming Orders, Fulfillment, Shipments & Returns Handling (`M9`, `M13`)
- **Feature IDs:** `SL-15`, `SL-16`
- **Prerequisites:** Step 7 (`SL-11`), Step 8 (`SL-12`), Buyer `BY-16` (`orders` -> `seller_orders`), Buyer `BY-19` & `BY-20` (`cancellation_requests`, `return_requests`)
- **SQL Tables:** `seller_orders`, `order_items`, `order_status_events`, `shipments`, `shipment_items`, `shipment_events`, `cancellation_requests`, `return_requests`, `return_items`, `refunds`
- **Checklist:**
  - [ ] `SL-15` List & inspect incoming `seller_orders` (`GET /sellers/:id/orders`, `GET /sellers/:id/orders/:sellerOrderId`)
  - [ ] `SL-15` Order workflow transitions: accept, assign `warehouse_id`, mark processing (`POST .../accept`, `.../process`), logging `order_status_events`
  - [ ] `SL-15` Create shipments (`POST /sellers/:id/orders/:sellerOrderId/shipments` — partial/full `shipment_items`, `carrier_id`, `tracking_number`, `cod_amount`, `destination_country_code`, `incoterm`, `customs_declaration_key`, updates `order_items.shipped_qty` & deducts reserved stock)
  - [ ] `SL-15` Record shipment tracking events & delivery confirmation (`POST /sellers/:id/shipments/:shipmentId/events`, `PATCH .../deliver`)
  - [ ] `SL-16` Review & decide item cancellation requests (`GET /sellers/:id/cancellations`, `POST /sellers/:id/cancellations/:reqId/decide` -> release reserved inventory & trigger refund if paid)
  - [ ] `SL-16` Review RMA return requests, mark received, inspect `return_items` (`accepted_qty`/`rejected_qty`, `disposition`), create replacement shipment if needed, and initiate `refunds` (`GET/POST /sellers/:id/returns/...`)

---

### Step 12 — B2B Wholesale Sales: RFQ Quotations, PO Ack & Credit (`M11`, `M12`)
- **Feature IDs:** `SL-17`, `SL-18`, `SL-19`
- **Prerequisites:** Step 5 (`SL-08`), Buyer `BY-22` (`rfqs`), Buyer `BY-24` (`purchase_orders`)
- **SQL Tables:** `rfq_sellers`, `quotations`, `quotation_items`, `purchase_orders`, `seller_orders`, `credit_accounts`, `receivables`
- **Checklist:**
  - [ ] `SL-17` View invited RFQs (`GET /sellers/:id/rfqs`), decline invitation (`POST /sellers/:id/rfqs/:rfqId/decline`)
  - [ ] `SL-17` Submit & revise competitive quotations (`POST /sellers/:id/rfqs/:rfqId/quotations` — auto-increment `revision_no`, `valid_until`, `lead_time_days`, `payment_terms_days`, currency & FX snapshot, `quotation_items`)
  - [ ] `SL-18` List incoming B2B Purchase Orders (`GET /sellers/:id/purchase-orders`), acknowledge or decline PO (`POST .../acknowledge`, `POST .../decline`) — acknowledgement generates linked `orders` + `seller_orders`
  - [ ] `SL-19` Manage B2B buyer `credit_accounts` (`GET/POST/PATCH /sellers/:id/credit-accounts` — `credit_limit`, `payment_terms_days`, `currency_code`) and record/track `receivables` payments (`GET /sellers/:id/receivables`, `POST .../payments`)

---

### Step 13 — Invoicing, Financial Ledger, Payout Requests & Support (`M14`, `M15`)
- **Feature IDs:** `SL-20`, `SL-21`, `SL-22`
- **Prerequisites:** Step 2 (`SL-03` payout methods), Step 11 (`SL-15`, `SL-16`), Admin `AD-18` (`commission_rules`, payout approval)
- **SQL Tables:** `document_sequences`, `invoices`, `invoice_lines`, `seller_ledger_entries`, `payouts`, `tickets`, `ticket_messages`
- **Checklist:**
  - [ ] `SL-20` Configure seller document sequences (`GET/PUT /sellers/:id/document-sequences` for `invoice`, `credit_note`, `debit_note`, `proforma`)
  - [ ] `SL-20` Generate, issue & view tax invoices and credit/debit notes (`POST/GET /sellers/:id/invoices` with `issuer_snapshot`, `recipient_snapshot`, `seller_tax_id`, `buyer_tax_id`, `reverse_charge`, `tax_breakdown`, FX snapshot)
  - [ ] `SL-21` View seller financial ledger & available balance (`GET /sellers/:id/ledger` — gross sales, commissions, refunds, payouts, pending vs available based on `available_at`)
  - [ ] `SL-21` Request payout to verified payout method (`POST /sellers/:id/payouts` with `idempotency_key`, matching `account_currency_code`, blocked if `sellers.payout_hold = true`) & view payout history (`GET /sellers/:id/payouts`)
  - [ ] `SL-22` View & reply to buyer/platform support & dispute tickets (`GET /sellers/:id/tickets`, `POST /sellers/:id/tickets/:ticketId/messages`)
