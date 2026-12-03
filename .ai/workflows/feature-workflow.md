# Workflow: Feature Module Implementation

1. Define module boundary in `src/modules/<feature>/`.
2. Add `snake_case` Zod request/query/param schemas and matching `snake_case` Swagger DTO classes in `dto/` (never `camelCase` in API payloads).
3. Implement service methods using `PrismaService` or domain service dependencies; log key lifecycle events with built-in NestJS `Logger`.
4. Implement controller with `@ApiTags`, `@ApiOperation`, `@ApiResponse`, `@UseGuards(...)`, and `@ZodValidationPipe`.
5. Register module in `AppModule`.
6. Add unit tests and Supertest E2E tests, then run `typecheck`, `lint`, `test`, `test:e2e`, and `build`.
