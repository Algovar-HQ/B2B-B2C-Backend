# Rule: Security & Authentication

- Validate all required environment variables and secrets on boot via Zod (`src/common/config/env.schema.ts`). Fail fast if secrets are missing or too short in production.
- Never commit `.env` files, private keys, or database credentials. Only commit `.env.example` with safe placeholders.
- Password hashing must use a strong memory-hard or salted KDF (e.g., `argon2` or `bcryptjs` with cost >= 12); never store plaintext passwords or unsalted hashes.
- Refresh tokens must be:
  - Cryptographically random or signed JWTs with a unique `jti`
  - Stored as a cryptographic hash (e.g., SHA-256 or HMAC-SHA256) in `user_sessions.refresh_token_hash` — never stored in plaintext
  - Rotated on every `/auth/refresh` request inside a database transaction
  - Protected with **reuse detection**: if a revoked/already-rotated refresh token is presented again, revoke the entire token family for that user session immediately and reject with `401 Unauthorized`.
- Never return `passwordHash`, `mfaSecret`, or `refreshTokenHash` in any API response or log entry.
- Never log authorization headers, passwords, OTPs, or tokens with NestJS `Logger`.
- In production (`NODE_ENV=production`), global exception responses must not leak stack traces, SQL errors, or internal host details.
