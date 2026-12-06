-- CreateTable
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
    "country_code" TEXT NOT NULL DEFAULT 'BD',
    "store_name" TEXT NOT NULL,
    "store_slug" TEXT NOT NULL,
    "logo_url" TEXT,
    "banner_url" TEXT,
    "description" TEXT,
    "b2b_min_order_value" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "payout_hold" BOOLEAN NOT NULL DEFAULT false,
    "verification_status" TEXT NOT NULL DEFAULT 'pending',
    "rejection_reason" TEXT,
    "terms_accepted_at" TIMESTAMP(3),
    "approved_at" TIMESTAMP(3),
    "created_by_user_id" BIGINT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sellers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seller_members" (
    "id" BIGSERIAL NOT NULL,
    "seller_id" BIGINT NOT NULL,
    "user_id" BIGINT NOT NULL,
    "role_id" BIGINT NOT NULL,
    "role_scope" TEXT NOT NULL DEFAULT 'seller',
    "status" TEXT NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "seller_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seller_verifications" (
    "id" BIGSERIAL NOT NULL,
    "seller_id" BIGINT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "profile_snapshot" JSONB NOT NULL,
    "submitted_by_user_id" BIGINT NOT NULL,
    "submitted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewed_by_user_id" BIGINT,
    "reviewed_at" TIMESTAMP(3),
    "review_note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "seller_verifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seller_payout_methods" (
    "id" BIGSERIAL NOT NULL,
    "seller_id" BIGINT NOT NULL,
    "type" TEXT NOT NULL,
    "provider_name" TEXT NOT NULL,
    "account_holder_name" TEXT NOT NULL,
    "account_number_encrypted" TEXT NOT NULL,
    "account_last4" TEXT NOT NULL,
    "branch_name" TEXT,
    "routing_number" TEXT,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "verified_by_user_id" BIGINT,
    "verified_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "seller_payout_methods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seller_policies" (
    "id" BIGSERIAL NOT NULL,
    "seller_id" BIGINT NOT NULL,
    "type" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "content" TEXT NOT NULL,
    "return_window_days" INTEGER,
    "effective_from" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by_user_id" BIGINT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "seller_policies_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "sellers_store_slug_key" ON "sellers"("store_slug");

-- CreateIndex
CREATE UNIQUE INDEX "sellers_created_by_user_id_key" ON "sellers"("created_by_user_id");

-- CreateIndex
CREATE INDEX "sellers_verification_status_idx" ON "sellers"("verification_status");

-- CreateIndex
CREATE UNIQUE INDEX "seller_members_user_id_key" ON "seller_members"("user_id");

-- CreateIndex
CREATE INDEX "seller_members_seller_id_idx" ON "seller_members"("seller_id");

-- CreateIndex
CREATE INDEX "seller_members_role_id_idx" ON "seller_members"("role_id");

-- CreateIndex
CREATE UNIQUE INDEX "seller_members_seller_id_user_id_key" ON "seller_members"("seller_id", "user_id");

-- CreateIndex
CREATE INDEX "seller_verifications_seller_id_idx" ON "seller_verifications"("seller_id");

-- CreateIndex
CREATE INDEX "seller_verifications_submitted_by_user_id_idx" ON "seller_verifications"("submitted_by_user_id");

-- CreateIndex
CREATE INDEX "seller_verifications_reviewed_by_user_id_idx" ON "seller_verifications"("reviewed_by_user_id");

-- CreateIndex
CREATE INDEX "seller_payout_methods_seller_id_idx" ON "seller_payout_methods"("seller_id");

-- CreateIndex
CREATE INDEX "seller_payout_methods_verified_by_user_id_idx" ON "seller_payout_methods"("verified_by_user_id");

-- CreateIndex
CREATE INDEX "seller_policies_seller_id_idx" ON "seller_policies"("seller_id");

-- CreateIndex
CREATE INDEX "seller_policies_created_by_user_id_idx" ON "seller_policies"("created_by_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "seller_policies_seller_id_type_version_key" ON "seller_policies"("seller_id", "type", "version");

-- CreateIndex
CREATE INDEX "invitations_seller_id_idx" ON "invitations"("seller_id");

-- AddForeignKey
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "sellers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sellers" ADD CONSTRAINT "sellers_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_members" ADD CONSTRAINT "seller_members_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "sellers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_members" ADD CONSTRAINT "seller_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_members" ADD CONSTRAINT "seller_members_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_verifications" ADD CONSTRAINT "seller_verifications_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "sellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_verifications" ADD CONSTRAINT "seller_verifications_submitted_by_user_id_fkey" FOREIGN KEY ("submitted_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_verifications" ADD CONSTRAINT "seller_verifications_reviewed_by_user_id_fkey" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_payout_methods" ADD CONSTRAINT "seller_payout_methods_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "sellers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_payout_methods" ADD CONSTRAINT "seller_payout_methods_verified_by_user_id_fkey" FOREIGN KEY ("verified_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_policies" ADD CONSTRAINT "seller_policies_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "sellers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_policies" ADD CONSTRAINT "seller_policies_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
