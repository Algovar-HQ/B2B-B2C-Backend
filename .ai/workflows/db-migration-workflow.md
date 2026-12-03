# Workflow: Database Schema & Migration

1. Inspect `prisma/schema.prisma` and use `Imported_from_SQL.sql` **only as a domain reference** before editing models.
2. Audit any referenced tables in `Imported_from_SQL.sql` for schema flaws (broken `UNIQUE` constraints, unsafe `ON DELETE CASCADE` rules, unquoted defaults, missing indexes, or missing security/lifecycle fields) and suggest/apply improved PostgreSQL & Prisma modeling rather than copying mistakes verbatim.
3. Edit `prisma/schema.prisma` keeping table and column mappings (`@@map`, `@map`) aligned with PostgreSQL snake_case conventions.
4. Run `npm run prisma:validate` and `npm run prisma:generate`.
5. Create and apply migration against local PostgreSQL (`npm run prisma:migrate:dev -- --name <migration_name>`). Never run `prisma migrate reset` or destructive commands without explicit user approval.
6. Verify database health via `GET /api/v1/health/ready` and `npm run test:int`.
