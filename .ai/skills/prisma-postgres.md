# Skill: Prisma 7 + PostgreSQL Adapter

## Purpose
Configure and operate Prisma ORM 7 against local PostgreSQL using `@prisma/adapter-pg`.

## Pattern
1. `prisma.config.ts` loads `.env` via `dotenv/config` (or `process.env`) and sets `schema: 'prisma/schema.prisma'` and `datasource.url`.
2. `prisma/schema.prisma` uses `provider = "prisma-client"` (or `"prisma-client-js"` with custom output) and `datasource db { provider = "postgresql" }` without `url` in `schema.prisma` (Prisma 7 convention).
3. `PrismaService` instantiates `new Pool({ connectionString })` from `pg`, wraps it in `new PrismaPg(pool)`, passes `{ adapter }` to `super({ adapter })`, verifies connection on `onModuleInit()`, and calls `$disconnect()` + `pool.end()` on `onModuleDestroy()`.
4. Keep `BigInt` fields serialized to `string` in service/DTO responses.
