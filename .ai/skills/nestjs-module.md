# Skill: NestJS Modular Monolith & Zod Validation

## Purpose
Standardize how NestJS modules, controllers, Zod DTOs, Swagger docs, and structured error responses are built.

## Pattern
1. **Always use `snake_case`** (never `camelCase`) for all API request JSON keys, query parameter names, Swagger DTO properties, and JSON response keys.
2. Define a Zod schema in `dto/<action>.dto.ts` with `snake_case` keys and define matching Swagger `@ApiProperty` DTO classes so Swagger displays full `snake_case` request/response schemas without `class-validator`.
3. Apply `ZodValidationPipe` per-parameter or globally to transform Zod validation failures into structured `400 Bad Request` (`VALIDATION_ERROR`) responses with field-level `details`.
4. Throw domain errors using `AppException` or standard NestJS `HttpException`; let `AllExceptionsFilter` format every error consistently:
   ```json
   {
     "success": false,
     "status_code": 400,
     "error": {
       "code": "VALIDATION_ERROR",
       "message": "Request validation failed",
       "details": [{ "field": "email", "message": "Invalid email" }]
     },
     "timestamp": "2026-12-03T18:00:00.000Z",
     "path": "/api/v1/auth/login",
     "request_id": "..."
   }
   ```
5. Use built-in `Logger` from `@nestjs/common`.
