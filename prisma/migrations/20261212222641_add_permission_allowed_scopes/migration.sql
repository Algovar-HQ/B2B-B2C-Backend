-- AlterTable
ALTER TABLE "permissions" ADD COLUMN     "allowed_scopes" TEXT[] DEFAULT ARRAY['platform']::TEXT[];
