-- AlterTable
ALTER TABLE "countries" ALTER COLUMN "updated_at" DROP DEFAULT;

-- AlterTable
ALTER TABLE "locales" ALTER COLUMN "updated_at" DROP DEFAULT;

-- CreateTable
CREATE TABLE "document_types" (
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "applies_to" TEXT NOT NULL,
    "country_code" TEXT,
    "is_required" BOOLEAN NOT NULL DEFAULT false,
    "has_expiry" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "document_types_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "documents" (
    "id" BIGSERIAL NOT NULL,
    "document_type_code" TEXT NOT NULL,
    "user_id" BIGINT,
    "seller_id" BIGINT,
    "company_id" BIGINT,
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
    "reviewed_at" TIMESTAMP(3),
    "review_note" TEXT,
    "replaces_document_id" BIGINT,
    "uploaded_by_user_id" BIGINT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "documents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "document_types_country_code_idx" ON "document_types"("country_code");

-- CreateIndex
CREATE INDEX "document_types_applies_to_is_active_idx" ON "document_types"("applies_to", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "documents_storage_key_key" ON "documents"("storage_key");

-- CreateIndex
CREATE INDEX "documents_document_type_code_idx" ON "documents"("document_type_code");

-- CreateIndex
CREATE INDEX "documents_status_idx" ON "documents"("status");

-- CreateIndex
CREATE INDEX "documents_user_id_idx" ON "documents"("user_id");

-- CreateIndex
CREATE INDEX "documents_seller_id_idx" ON "documents"("seller_id");

-- CreateIndex
CREATE INDEX "documents_company_id_idx" ON "documents"("company_id");

-- CreateIndex
CREATE INDEX "documents_reviewed_by_user_id_idx" ON "documents"("reviewed_by_user_id");

-- CreateIndex
CREATE INDEX "documents_replaces_document_id_idx" ON "documents"("replaces_document_id");

-- CreateIndex
CREATE INDEX "documents_uploaded_by_user_id_idx" ON "documents"("uploaded_by_user_id");

-- AddForeignKey
ALTER TABLE "document_types" ADD CONSTRAINT "document_types_country_code_fkey" FOREIGN KEY ("country_code") REFERENCES "countries"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_document_type_code_fkey" FOREIGN KEY ("document_type_code") REFERENCES "document_types"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "sellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_reviewed_by_user_id_fkey" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_replaces_document_id_fkey" FOREIGN KEY ("replaces_document_id") REFERENCES "documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_uploaded_by_user_id_fkey" FOREIGN KEY ("uploaded_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CheckConstraints
ALTER TABLE "document_types" ADD CONSTRAINT "chk_document_types_applies_to" CHECK ("applies_to" IN ('user', 'seller', 'company', 'product'));
ALTER TABLE "documents" ADD CONSTRAINT "chk_document_owner" CHECK (num_nonnulls("user_id", "seller_id", "company_id") = 1);
ALTER TABLE "documents" ADD CONSTRAINT "chk_documents_status" CHECK ("status" IN ('pending', 'approved', 'rejected'));
ALTER TABLE "documents" ADD CONSTRAINT "chk_documents_size_bytes" CHECK ("size_bytes" > 0);
ALTER TABLE "documents" ADD CONSTRAINT "chk_documents_dates" CHECK ("expires_on" IS NULL OR "issued_on" IS NULL OR "expires_on" >= "issued_on");
