-- AlterTable
ALTER TABLE "invitations" ALTER COLUMN "seller_id" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "invitations_role_scope_idx" ON "invitations"("role_scope");
