# Rule: Testing & Quality Assurance

- Write unit tests (`*.spec.ts` under `src/` or `test/unit/`) for services, pipes, guards, filters, and security primitives (password hashing, token rotation, reuse detection).
- Write integration tests for database/service boundaries and Supertest E2E tests (`test/*.e2e-spec.ts`) for HTTP contracts, validation errors, auth flows, RBAC guards, and health checks.
- Mock external boundaries only in unit tests; verify real HTTP pipeline (pipes, filters, guards, Swagger schema expectations) in Supertest E2E tests.
- Never report tests as passing unless they ran after the final edit with all assertions intact.
