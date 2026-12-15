-- CreateTable
CREATE TABLE "tax_registrations" (
    "id" BIGSERIAL NOT NULL,
    "company_id" BIGINT,
    "seller_id" BIGINT,
    "country_code" TEXT NOT NULL,
    "tax_type" TEXT NOT NULL DEFAULT 'VAT',
    "tax_id" TEXT NOT NULL,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "rejection_reason" TEXT,
    "verified_at" TIMESTAMPTZ(6),
    "verified_by_user_id" BIGINT,
    "expires_on" DATE,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "tax_registrations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "tax_registrations_company_id_idx" ON "tax_registrations"("company_id");

-- CreateIndex
CREATE INDEX "tax_registrations_seller_id_idx" ON "tax_registrations"("seller_id");

-- CreateIndex
CREATE INDEX "tax_registrations_status_idx" ON "tax_registrations"("status");

-- CreateIndex
CREATE UNIQUE INDEX "tax_registrations_country_code_tax_type_tax_id_key" ON "tax_registrations"("country_code", "tax_type", "tax_id");

-- AddForeignKey
ALTER TABLE "tax_registrations" ADD CONSTRAINT "tax_registrations_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tax_registrations" ADD CONSTRAINT "tax_registrations_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "sellers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tax_registrations" ADD CONSTRAINT "tax_registrations_country_code_fkey" FOREIGN KEY ("country_code") REFERENCES "countries"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tax_registrations" ADD CONSTRAINT "tax_registrations_verified_by_user_id_fkey" FOREIGN KEY ("verified_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CheckConstraint & Null-Safe Owner Unique Index
ALTER TABLE "tax_registrations" ADD CONSTRAINT "chk_tax_registrations_owner" CHECK (num_nonnulls("company_id", "seller_id") = 1);
CREATE UNIQUE INDEX "uq_tax_registrations_owner" ON "tax_registrations" (COALESCE("company_id", 0), COALESCE("seller_id", 0), "country_code", "tax_type");
