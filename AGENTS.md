# AGENTS.md — B2B & B2C NestJS Backend Starter

This repository houses a production-oriented **Modular Monolith** backend built with **NestJS**, **TypeScript**, **PostgreSQL** (local installation, no Docker), **Prisma ORM 7** (`@prisma/adapter-pg`), **Zod**, **JWT + rotating refresh tokens**, **Swagger**, **built-in NestJS `Logger`**, **Jest + Supertest**, and **npm**.

## Mandatory Stack & Constraints

- **Package Manager:** `npm` exclusively (`package-lock.json`). Never introduce `pnpm`, `Yarn`, or Bun.
- **Logging:** Built-in NestJS `Logger` (`@nestjs/common`) exclusively. Never introduce `Pino`, `Winston`, or external log transports.
- **Infrastructure:** Locally installed PostgreSQL. Never introduce `Docker` or `docker-compose`.
- **Validation:** `Zod` exclusively for environment config and request DTO validation. Do not mix `class-validator` / `class-transformer` unless required internally by a framework decorator.
- **ORM:** Prisma ORM 7 with `prisma.config.ts` and `@prisma/adapter-pg` + `pg`.
- **API Naming Convention:** **Always use `snake_case`** for all HTTP API JSON request bodies, query parameters, and JSON response fields (including error envelopes and Swagger schemas). Never use `camelCase` in API payloads.
- **Architecture:** Modular Monolith under `src/modules/*` with shared cross-cutting primitives under `src/common/*` and database access under `src/database/*`.

## Multi-Agent Responsibilities

| Role | Scope |
| --- | --- |
| **Orchestrator** | Architecture, milestone planning, cross-module integration, risk & QA sign-off |
| **Database Agent** | `prisma/`, `prisma.config.ts`, `@prisma/adapter-pg`, `DatabaseModule`, migrations, PostgreSQL connectivity |
| **Backend Agent** | `src/modules/*`, `src/common/*`, Swagger docs, Zod validation, structured API error responses |
| **Security Agent** | JWT access/refresh tokens, Argon2/bcrypt password hashing, refresh-token rotation & reuse detection, RBAC guards, environment & secret validation |
| **QA Agent** | Jest unit, integration, and Supertest E2E tests, type-checking (`npm run typecheck`), linting (`npm run lint`), build verification (`npm run build`) |

## Governance Files

- Rules: [`.ai/rules/`](./.ai/rules/)
- Skills: [`.ai/skills/`](./.ai/skills/)
- Workflows: [`.ai/workflows/`](./.ai/workflows/)

## Milestone Discipline

Work **milestone by milestone**. Never implement all business features in one operation.

Before each milestone:
1. Inspect the repository.
2. Identify affected files.
3. Read applicable instructions in `AGENTS.md`, `.ai/rules/`, `.ai/skills/`, and `.ai/workflows/`.
4. Create an implementation plan.
5. Identify security and database risks.

After each milestone:
1. Run relevant tests (`npm test`, `npm run test:e2e`).
2. Run type checking (`npm run typecheck`).
3. Run linting (`npm run lint`).
4. Review the changes.
5. Report actual observed results. Never invent test results or perform destructive database operations without approval.
