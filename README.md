# B2B & B2C Backend Starter

Production-oriented **Modular Monolith** backend starter built with **NestJS 12**, **TypeScript**, **PostgreSQL**, **Prisma ORM 7** (`@prisma/adapter-pg`), **Zod**, **JWT + rotating refresh tokens with reuse detection**, **built-in NestJS `Logger`**, **Swagger**, **Jest + Supertest**, and **npm**.

---

## Architecture Overview

```text
src/
├── main.ts                        # App bootstrap, global prefix, CORS, shutdown hooks, Swagger
├── app.module.ts                  # Root module, global filters/interceptors/guards, request ID middleware
├── common/
│   ├── config/                    # Zod-validated environment schema & AppConfigService
│   ├── decorators/                # @Public(), @CurrentUser(), @Roles(), @Permissions()
│   ├── errors/                    # ErrorCode enum, AppException, AllExceptionsFilter, ApiErrorResponseDto
│   ├── interceptors/              # RequestLoggingInterceptor (built-in NestJS Logger)
│   ├── middleware/                # RequestIdMiddleware (x-request-id propagation)
│   ├── swagger/                   # OpenAPI / Swagger UI setup
│   ├── types/                     # AuthenticatedUser, JwtAccessPayload, JwtRefreshPayload
│   └── validation/                # Custom ZodValidationPipe
├── database/
│   ├── database.module.ts         # @Global() DatabaseModule
│   └── prisma.service.ts          # PrismaClient + @prisma/adapter-pg (pg.Pool) + health checker
└── modules/
    ├── auth/                      # Register, login, refresh rotation + reuse detection, logout, sessions, RBAC guards
    ├── users/                     # Profile management (/users/me), admin user listing & role assignment
    └── health/                    # Liveness (/health, /health/live) & readiness (/health/ready)
```

---

## Mandatory Constraints

- **Package manager:** `npm` exclusively (`package-lock.json`).
- **Logging:** Built-in NestJS `Logger` exclusively (no Pino or Winston).
- **Database:** Locally installed PostgreSQL (no Docker / `docker-compose`).
- **Validation:** `Zod` exclusively for environment config and DTO validation.
- **API Payload Convention:** `snake_case` exclusively for all API request bodies, query parameters, Swagger schemas, and JSON responses.
- **ORM:** Prisma ORM 7 (`prisma.config.ts` + `@prisma/adapter-pg`).

---

## Prerequisites

- **Node.js** `>= 22`
- **npm** `>= 10`
- **PostgreSQL** (locally installed and running on port `5432`, or configured via `DATABASE_URL`)

---

## Local Setup

1. **Install dependencies:**

   ```bash
   npm install
   ```

2. **Configure environment variables:**

   ```bash
   cp .env.example .env
   ```

   Update `.env` with your local PostgreSQL `DATABASE_URL` and strong 32+ character `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` values (the two secrets must differ).

3. **Validate schema, generate Prisma client, run migrations, and seed roles/permissions:**

   ```bash
   npm run prisma:validate
   npm run prisma:generate
   npm run prisma:migrate:dev -- --name init_auth_rbac
   npm run prisma:seed
   ```

4. **Start the server:**

   ```bash
   npm run start:dev
   ```

   - API base URL: `http://localhost:3000/api/v1`
   - Swagger UI: `http://localhost:3000/docs`
   - OpenAPI JSON: `http://localhost:3000/docs-json`

---

## Environment Variables (`Zod` Validated)

Defined in [`src/common/config/env.schema.ts`](./src/common/config/env.schema.ts):

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `NODE_ENV` | No | `development` | `development` \| `test` \| `production` |
| `APP_NAME` | No | `B2B-B2C Backend API` | Service display name |
| `APP_VERSION` | No | `0.1.0` | Service version |
| `PORT` | No | `3000` | HTTP port (`1`–`65535`) |
| `API_PREFIX` | No | `api/v1` | Global route prefix |
| `CORS_ORIGINS` | No | `http://localhost:3000` | Comma-separated allowed origins |
| `SWAGGER_ENABLED` | No | `true` (dev/test), `false` (prod) | Toggle Swagger UI |
| `SWAGGER_PATH` | No | `docs` | Swagger UI path |
| `DATABASE_URL` | **Yes** | — | PostgreSQL connection URL (`postgresql://...`) |
| `JWT_ACCESS_SECRET` | **Yes** | — | Access token signing secret (min 32 chars) |
| `JWT_ACCESS_EXPIRES_IN` | No | `15m` | Access token TTL (`s`, `m`, `h`, `d`, `w`) |
| `JWT_REFRESH_SECRET` | **Yes** | — | Refresh token signing secret (min 32 chars, must differ from access secret) |
| `JWT_REFRESH_EXPIRES_IN` | No | `7d` | Refresh token TTL |
| `JWT_ISSUER` | No | `b2b-b2c-backend` | JWT `iss` claim |
| `JWT_AUDIENCE` | No | `b2b-b2c-clients` | JWT `aud` claim |

---

## Authentication, Token Rotation & RBAC

- **Fail-closed security:** `JwtAuthGuard`, `RolesGuard`, and `PermissionsGuard` are registered globally in `AppModule`. Routes must opt in to public access with `@Public()`.
- **Password hashing:** Argon2id (`argon2`).
- **Refresh-token rotation & reuse detection (`user_sessions`):**
  - Refresh tokens are hashed with `SHA-256` before persistence (`refresh_token_hash`).
  - Each login/registration creates a session with a unique `token_family`.
  - Calling `POST /api/v1/auth/refresh` atomically claims the active session (`revoked_reason = 'ROTATED'`), creates a replacement session in the same `token_family`, links `replaced_by_session_id`, and returns a fresh token pair.
  - Replaying an already-rotated or revoked refresh token immediately revokes all active sessions in that `token_family` (`revoked_reason = 'TOKEN_REUSE_DETECTED'`) and returns `401 Unauthorized` (`TOKEN_REUSE_DETECTED`).

---

## API Endpoints

### Health (`@Public()`)
- `GET /api/v1/health` — Liveness probe
- `GET /api/v1/health/live` — Process liveness probe
- `GET /api/v1/health/ready` — Readiness probe (verifies PostgreSQL via `SELECT 1`; returns `503` if unavailable)

### Auth
- `POST /api/v1/auth/register` (`@Public()`) — Register `customer` or `b2b_buyer`
- `POST /api/v1/auth/login` (`@Public()`) — Authenticate with email + password
- `POST /api/v1/auth/refresh` (`@Public()`) — Rotate refresh token
- `POST /api/v1/auth/logout` — Revoke current session or provided refresh token
- `POST /api/v1/auth/logout-all` — Revoke all active sessions for the current user
- `GET /api/v1/auth/sessions` — List active sessions for the current user

### Users & RBAC
- `GET /api/v1/users/me` — Get current user profile
- `PATCH /api/v1/users/me` — Update current user profile
- `GET /api/v1/users` (`@Roles('super_admin', 'platform_admin')`, `@Permissions('users:read')`) — Paginated user list
- `GET /api/v1/users/:id` (`@Roles('super_admin', 'platform_admin')`, `@Permissions('users:read')`) — User details
- `PATCH /api/v1/users/:id/roles` (`@Roles('super_admin', 'platform_admin')`, `@Permissions('users:write')`) — Replace user roles

---

## Structured Error Contract

All exceptions pass through [`AllExceptionsFilter`](./src/common/errors/all-exceptions.filter.ts):

```json
{
  "success": false,
  "status_code": 400,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": [
      {
        "field": "email",
        "message": "Invalid email address",
        "code": "invalid_format"
      }
    ]
  },
  "timestamp": "2026-12-03T18:00:00.000Z",
  "path": "/api/v1/auth/register",
  "request_id": "550e8400-e29b-410d-a716-446655440000"
}
```

---

## Scripts & Verification

```bash
npm run format:check   # Check Prettier formatting
npm run lint           # Run ESLint (--max-warnings 0)
npm run typecheck      # Run tsc --noEmit
npm test               # Run Jest unit tests
npm run test:e2e       # Run Supertest E2E tests
npm run test:int       # Run PostgreSQL integration tests (requires configured .env / DATABASE_URL)
npm run build          # Compile production build to dist/
```

---

## AI Governance & Multi-Agent Workflow

- Project rules & roles: [`AGENTS.md`](./AGENTS.md)
- Rules: [`.ai/rules/`](./.ai/rules/)
- Skills: [`.ai/skills/`](./.ai/skills/)
- Workflows: [`.ai/workflows/`](./.ai/workflows/)
