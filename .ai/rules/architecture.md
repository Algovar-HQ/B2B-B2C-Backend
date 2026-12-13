# Rule: Architecture (Modular Monolith)

- Organize the codebase by domain modules in `src/modules/<domain>/`:
  - `<domain>.module.ts`
  - `<domain>.controller.ts`
  - `<domain>.service.ts`
  - `dto/` (Zod schemas and Swagger-documented DTOs)
  - `guards/` / `decorators/` / `strategies/` (where applicable)
- Keep cross-cutting infrastructure in `src/common/`:
  - `config/` — Zod-validated environment schema and `AppConfigService`
  - `errors/` — Standard error codes, `AppException`, and global `AllExceptionsFilter`
  - `validation/` — `ZodValidationPipe` and `createZodDto` helpers
  - `swagger/` — OpenAPI setup and reusable response schemas
  - `types/` — Shared request/auth context types
- Keep database access isolated in `src/database/` (`DatabaseModule`, `PrismaService`).
- Modules must never import another module's internal repositories/helpers directly; communicate through exported NestJS providers.
- Prefix HTTP routes with `/api/v1` globally (excluding Swagger docs at `/docs` if configured separately, or clearly documented).
- **Server-Side Pagination:** Every paginated table/list endpoint must implement server-side pagination (`page`, `page_size` / `limit`, optional `search` / filters) using Prisma `count` + `skip` + `take` and returning `{ items, total, page, page_size }` (or `{ items, meta }`). Never implement client-side pagination or array slicing for paginated tables.
