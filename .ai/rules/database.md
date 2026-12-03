# Rule: Database & Prisma ORM 7

- Use **Prisma ORM 7** with `prisma.config.ts` and `@prisma/adapter-pg` backed by `pg.Pool` for local PostgreSQL.
- Never introduce Docker containers or `docker-compose.yml` files. Connect to the locally installed PostgreSQL instance configured via `DATABASE_URL`.
- **Treat `Imported_from_SQL.sql` strictly as a domain reference, not an exact or bug-free schema:**
  - Do not copy constraints, defaults, or foreign-key actions blindly from `Imported_from_SQL.sql`.
  - Always audit referenced tables for modeling flaws (such as broken single-column `UNIQUE` constraints that should be composite, unsafe `ON DELETE CASCADE` on audit/verifier/parent references that should be `SET NULL` or `RESTRICT`, unquoted SQL defaults, missing indexes, non-timezone `TIMESTAMP` columns, or missing lifecycle/security fields) and propose/implement cleaner production-grade PostgreSQL & Prisma designs.
- Keep PostgreSQL table and column names in snake_case (`@@map`, `@map`).
- Always serialize PostgreSQL `BIGINT` (`BigInt`) IDs safely to strings at API boundaries so `JSON.stringify` never fails.
- Never run destructive database commands (`prisma migrate reset`, `DROP DATABASE`, `TRUNCATE`) without explicit user approval.
- All multi-step state transitions (such as refresh-token rotation + session revocation, user registration + initial role assignment) must run inside `prisma.$transaction(...)`.
