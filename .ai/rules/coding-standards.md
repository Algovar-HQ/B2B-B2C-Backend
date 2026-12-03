# Rule: Coding Standards & Testing

- Use strict TypeScript (`strict: true`, `noImplicitAny: true`, `strictNullChecks: true`).
- Use built-in NestJS `Logger` (`new Logger(ClassName.name)`) for all application logging. Never install or use Pino or Winston.
- Use `npm` exclusively for all scripts and dependency management.
- **API Payload Convention:** Always use **`snake_case`** (never `camelCase`) for all HTTP API JSON request bodies, query parameters, Swagger DTO properties, and JSON responses (including pagination metadata and structured error envelopes).
- Every controller endpoint must have:
  - Explicit Zod validation for `Body`, `Query`, or `Params` where input is accepted
  - Swagger decorators (`@ApiTags`, `@ApiOperation`, `@ApiResponse`, `@ApiBearerAuth` when protected)
  - Structured error responses conforming to `ApiErrorResponse`
- Every milestone must be verified by running:
  - `npm run typecheck`
  - `npm run lint`
  - `npm test` (unit/integration)
  - `npm run test:e2e` (Supertest E2E where applicable)
  - `npm run build`
