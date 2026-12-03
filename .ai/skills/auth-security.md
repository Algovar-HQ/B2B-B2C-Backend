# Skill: Auth, JWT & Rotating Refresh Token Security

## Purpose
Implement stateless JWT access tokens paired with stateful PostgreSQL-backed rotating refresh tokens and reuse detection.

## Pattern
1. **Access Token**: Short-lived JWT (`JWT_ACCESS_EXPIRES_IN`, e.g. `15m`) signed with `JWT_ACCESS_SECRET` containing `{ sub, email, roles, permissions, sessionId, type: 'access' }`.
2. **Refresh Token**: Signed JWT (`JWT_REFRESH_EXPIRES_IN`, e.g. `7d`) signed with `JWT_REFRESH_SECRET` containing `{ sub, sessionId, familyId, jti, type: 'refresh' }`.
3. **Storage**: Hash the raw refresh token (`SHA-256`) before storing in `user_sessions.refresh_token_hash`.
4. **Rotation**:
   - On `/auth/refresh`, verify signature, look up session by `sessionId` (or `refresh_token_hash`).
   - If session is missing, expired, or `user` is inactive -> `401 Unauthorized`.
   - **Reuse Detection**: If `session.revokedAt !== null` (already rotated/revoked) OR incoming token hash does not match active `session.refreshTokenHash`, immediately revoke **all active sessions** sharing `tokenFamily` (or all sessions for that user if family missing) inside a transaction, log a security warning with NestJS `Logger`, and return `401 Unauthorized`.
   - Otherwise, in one `$transaction`: mark current session `revokedAt = now`, `revokedReason = 'ROTATED'`, create new session in the same `tokenFamily`, link `replacedBySessionId`, and return fresh token pair.
5. **Authorization**: Implement `JwtAuthGuard`, `@Public()`, `@Roles(...)`, `@Permissions(...)`, and `PermissionsGuard` / `RolesGuard`.
