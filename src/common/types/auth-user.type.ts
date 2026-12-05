export interface AuthenticatedUser {
  id: string;
  email: string | null;
  fullName: string;
  sessionId: string;
  roles: string[];
  permissions: string[];
}

export interface JwtAccessPayload {
  sub: string;
  email: string | null;
  sessionId: string;
  roles: string[];
  permissions: string[];
  type: 'access';
}

export interface JwtRefreshPayload {
  sub: string;
  sessionId: string;
  familyId: string;
  jti: string;
  type: 'refresh';
}

export interface JwtMfaChallengePayload {
  sub: string;
  jti: string;
  type: 'mfa_challenge';
}
