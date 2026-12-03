# Skill: Testing & QA Verification

## Purpose
Ensure unit, integration, and E2E tests verify business logic, validation, security invariants, and HTTP contracts.

## Layers
1. **Unit Tests (`src/**/*.spec.ts`)**:
   - Config/env Zod schema validation (missing secrets, invalid URLs, defaults)
   - `ZodValidationPipe` error formatting
   - `AllExceptionsFilter` structured error envelopes & production error redaction
   - Auth service token rotation, reuse detection, password hashing
   - RBAC `RolesGuard` & `PermissionsGuard`
2. **Integration Tests (`test/integration/**/*.int-spec.ts`)**:
   - `PrismaService` connectivity, transactions, and session rotation against PostgreSQL
3. **E2E Tests (`test/e2e/**/*.e2e-spec.ts`)**:
   - Full NestJS HTTP pipeline with Supertest (`AppModule`)
   - `/api/v1/health`, `/api/v1/health/ready`, `/api/v1/auth/*`, `/api/v1/users/*`, `/docs-json`
