-- Enforce at most one default locale at the PostgreSQL level
CREATE UNIQUE INDEX IF NOT EXISTS "uq_locales_single_default" ON "locales" ("is_default") WHERE "is_default" = true;
