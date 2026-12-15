-- CreateTable
CREATE TABLE "country_regions" (
    "id" BIGSERIAL NOT NULL,
    "country_code" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'state',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "country_regions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "units" (
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "allows_fraction" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "units_pkey" PRIMARY KEY ("code")
);

-- CreateIndex
CREATE INDEX "country_regions_country_code_idx" ON "country_regions"("country_code");

-- CreateIndex
CREATE UNIQUE INDEX "country_regions_country_code_code_key" ON "country_regions"("country_code", "code");

-- CreateIndex
CREATE UNIQUE INDEX "country_regions_id_country_code_key" ON "country_regions"("id", "country_code");

-- AddForeignKey
ALTER TABLE "country_regions" ADD CONSTRAINT "country_regions_country_code_fkey" FOREIGN KEY ("country_code") REFERENCES "countries"("code") ON DELETE RESTRICT ON UPDATE CASCADE;
