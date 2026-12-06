-- CreateTable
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
    "verified_at" TIMESTAMP(3),
    "created_by_user_id" BIGINT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "companies_pkey" PRIMARY KEY ("id")
);

-- Preserve existing organizations into companies (at most 1 per created_by_user_id)
INSERT INTO "companies" (
    "id",
    "legal_name",
    "trading_name",
    "tax_id",
    "vat_number",
    "trade_license_number",
    "email",
    "phone",
    "is_tax_exempt",
    "verification_status",
    "rejection_reason",
    "verified_by_user_id",
    "verified_at",
    "created_by_user_id",
    "created_at",
    "updated_at"
)
SELECT DISTINCT ON ("created_by_user_id")
    "id",
    "legal_name",
    "trading_name",
    "tax_id",
    "vat_number",
    "trade_license_number",
    "email",
    "phone",
    "is_tax_exempt",
    "verification_status",
    "rejection_reason",
    "verified_by_user_id",
    "verified_at",
    "created_by_user_id",
    "created_at",
    "updated_at"
FROM "organizations"
ORDER BY "created_by_user_id", "id" ASC;

SELECT setval(
    pg_get_serial_sequence('companies', 'id'),
    COALESCE((SELECT MAX("id") FROM "companies"), 1),
    EXISTS (SELECT 1 FROM "companies")
);

-- DropForeignKey
ALTER TABLE "invitations" DROP CONSTRAINT "invitations_branch_id_fkey";

-- DropForeignKey
ALTER TABLE "invitations" DROP CONSTRAINT "invitations_organization_id_fkey";

-- DropForeignKey
ALTER TABLE "organization_branches" DROP CONSTRAINT "organization_branches_organization_id_fkey";

-- DropForeignKey
ALTER TABLE "organization_members" DROP CONSTRAINT "organization_members_branch_id_fkey";

-- DropForeignKey
ALTER TABLE "organization_members" DROP CONSTRAINT "organization_members_organization_id_fkey";

-- DropForeignKey
ALTER TABLE "organization_members" DROP CONSTRAINT "organization_members_role_id_fkey";

-- DropForeignKey
ALTER TABLE "organization_members" DROP CONSTRAINT "organization_members_user_id_fkey";

-- DropForeignKey
ALTER TABLE "organizations" DROP CONSTRAINT "organizations_created_by_user_id_fkey";

-- DropForeignKey
ALTER TABLE "organizations" DROP CONSTRAINT "organizations_verified_by_user_id_fkey";

-- DropIndex
DROP INDEX "invitations_organization_id_idx";

-- AlterTable
ALTER TABLE "audit_logs" ADD COLUMN "company_id" BIGINT;

UPDATE "audit_logs"
SET "company_id" = "organization_id"
WHERE "organization_id" IS NOT NULL;

ALTER TABLE "audit_logs" DROP COLUMN "organization_id";

-- Remove non-seller invitations before making seller_id NOT NULL
DELETE FROM "invitations" WHERE "seller_id" IS NULL;

-- AlterTable
ALTER TABLE "invitations" DROP COLUMN "branch_id",
DROP COLUMN "organization_id",
DROP COLUMN "spending_limit",
ALTER COLUMN "seller_id" SET NOT NULL,
ALTER COLUMN "role_scope" SET DEFAULT 'seller';

-- DropTable
DROP TABLE "organization_branches";

-- DropTable
DROP TABLE "organization_members";

-- DropTable
DROP TABLE "organizations";

-- CreateIndex
CREATE UNIQUE INDEX "companies_created_by_user_id_key" ON "companies"("created_by_user_id");

-- CreateIndex
CREATE INDEX "companies_verification_status_idx" ON "companies"("verification_status");

-- AddForeignKey
ALTER TABLE "companies" ADD CONSTRAINT "companies_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "companies" ADD CONSTRAINT "companies_verified_by_user_id_fkey" FOREIGN KEY ("verified_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
