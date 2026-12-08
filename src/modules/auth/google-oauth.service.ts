import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { createHash, createPublicKey, type JsonWebKey, verify } from 'node:crypto';
import { AppConfigService } from '../../common/config/app-config.service';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';

export interface VerifiedGoogleProfile {
  providerUserId: string;
  email: string;
  emailVerified: boolean;
  fullName: string;
  avatarUrl: string | null;
}

interface GoogleJwk extends JsonWebKey {
  kid?: string;
  alg?: string;
  use?: string;
}

interface GoogleJwksResponse {
  keys?: GoogleJwk[];
}

interface GoogleTokenResponse {
  id_token?: string;
  access_token?: string;
  error?: string;
  error_description?: string;
}

interface GoogleIdTokenHeader {
  alg?: string;
  kid?: string;
  typ?: string;
}

interface GoogleIdTokenPayload {
  iss?: string;
  aud?: string | string[];
  sub?: string;
  email?: string;
  email_verified?: boolean | string;
  name?: string;
  given_name?: string;
  family_name?: string;
  picture?: string;
  nonce?: string;
  exp?: number;
  nbf?: number;
  iat?: number;
}

const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const GOOGLE_JWKS_ENDPOINT = 'https://www.googleapis.com/oauth2/v3/certs';
const GOOGLE_VALID_ISSUERS = new Set(['https://accounts.google.com', 'accounts.google.com']);
const DEFAULT_JWKS_TTL_MS = 3_600_000;
const JWKS_MIN_REFRESH_INTERVAL_MS = 30_000;
const CLOCK_SKEW_SECONDS = 30;
const HTTP_TIMEOUT_MS = 10_000;

@Injectable()
export class GoogleOAuthService {
  private readonly logger = new Logger(GoogleOAuthService.name);
  private jwksCache: {
    keysByKid: Map<string, GoogleJwk>;
    expiresAtMs: number;
    fetchedAtMs: number;
  } | null = null;

  constructor(private readonly config: AppConfigService) {}

  isAuthorizationCodeFlowConfigured(): boolean {
    return Boolean(
      this.config.googleClientId && this.config.googleClientSecret && this.config.googleCallbackUrl,
    );
  }

  isIdTokenVerificationConfigured(): boolean {
    return this.config.googleAllowedClientIds.length > 0;
  }

  getRequiredCallbackUrl(): string {
    if (
      !this.config.googleClientId ||
      !this.config.googleClientSecret ||
      !this.config.googleCallbackUrl
    ) {
      throw new AppException({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        code: ErrorCode.SERVICE_UNAVAILABLE,
        message: 'Google OAuth authorization code flow is not configured',
      });
    }
    return this.config.googleCallbackUrl;
  }

  getFrontendCallbackUrl(): string {
    return `${this.config.frontendUrl}${this.config.googleFrontendCallbackPath}`;
  }

  isAllowedRedirectUri(redirectUri: string): boolean {
    const allowed = new Set<string>(['postmessage', ...this.config.googleAllowedRedirectUris]);
    if (this.config.googleCallbackUrl) {
      allowed.add(this.config.googleCallbackUrl);
    }
    allowed.add(this.getFrontendCallbackUrl());
    return allowed.has(redirectUri);
  }

  buildAuthorizationUrl(params: {
    state: string;
    nonce: string;
    codeVerifier: string;
    redirectUri: string;
  }): string {
    if (!this.config.googleClientId) {
      throw new AppException({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        code: ErrorCode.SERVICE_UNAVAILABLE,
        message: 'Google OAuth is not configured',
      });
    }

    const codeChallenge = createHash('sha256').update(params.codeVerifier).digest('base64url');
    const url = new URL(GOOGLE_AUTH_ENDPOINT);
    url.searchParams.set('client_id', this.config.googleClientId);
    url.searchParams.set('redirect_uri', params.redirectUri);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', 'openid email profile');
    url.searchParams.set('state', params.state);
    url.searchParams.set('nonce', params.nonce);
    url.searchParams.set('code_challenge', codeChallenge);
    url.searchParams.set('code_challenge_method', 'S256');
    url.searchParams.set('prompt', 'select_account');
    return url.toString();
  }

  async exchangeCodeForProfile(params: {
    code: string;
    redirectUri: string;
    codeVerifier?: string;
    expectedNonce?: string;
  }): Promise<VerifiedGoogleProfile> {
    const clientId = this.config.googleClientId;
    const clientSecret = this.config.googleClientSecret;

    if (!clientId || !clientSecret) {
      throw new AppException({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        code: ErrorCode.SERVICE_UNAVAILABLE,
        message: 'Google OAuth code exchange is not configured',
      });
    }

    const body = new URLSearchParams({
      code: params.code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: params.redirectUri,
      grant_type: 'authorization_code',
    });

    if (params.codeVerifier) {
      body.set('code_verifier', params.codeVerifier);
    }

    let response: Response;
    try {
      response = await fetch(GOOGLE_TOKEN_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: body.toString(),
        signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
      });
    } catch (error) {
      this.logger.warn(`Google OAuth token exchange request failed: ${(error as Error).message}`);
      throw new AppException({
        statusCode: HttpStatus.BAD_GATEWAY,
        code: ErrorCode.INTERNAL_SERVER_ERROR,
        message: 'Unable to reach Google OAuth authentication service',
      });
    }

    let tokenData: GoogleTokenResponse;
    try {
      tokenData = (await response.json()) as GoogleTokenResponse;
    } catch {
      tokenData = {};
    }

    if (!response.ok || !tokenData.id_token) {
      this.logger.warn(
        `Google OAuth token exchange rejected (${response.status}: ${tokenData.error ?? 'missing_id_token'})`,
      );
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'Google authorization code is invalid or expired',
      });
    }

    return this.verifyIdToken(tokenData.id_token, params.expectedNonce);
  }

  async verifyIdToken(idToken: string, expectedNonce?: string): Promise<VerifiedGoogleProfile> {
    const allowedClientIds = this.config.googleAllowedClientIds;
    if (allowedClientIds.length === 0) {
      throw new AppException({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        code: ErrorCode.SERVICE_UNAVAILABLE,
        message: 'Google OAuth client ID is not configured',
      });
    }

    const parts = idToken.split('.');
    if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'Invalid Google ID token format',
      });
    }

    const [headerB64, payloadB64, signatureB64] = parts;
    const header = this.decodeJsonPart<GoogleIdTokenHeader>(headerB64, 'header');
    const payload = this.decodeJsonPart<GoogleIdTokenPayload>(payloadB64, 'payload');

    if ((header.alg !== 'RS256' && header.alg !== 'ES256') || !header.kid) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'Unsupported Google ID token signature header',
      });
    }

    const jwk = await this.getGoogleJwk(header.kid);
    const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, 'utf8');
    const signature = Buffer.from(signatureB64, 'base64url');

    let signatureValid: boolean;
    try {
      const publicKey = createPublicKey({ key: jwk, format: 'jwk' });
      signatureValid = verify(
        'sha256',
        signingInput,
        header.alg === 'ES256' ? { key: publicKey, dsaEncoding: 'ieee-p1363' } : publicKey,
        signature,
      );
    } catch {
      signatureValid = false;
    }

    if (!signatureValid) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'Invalid Google ID token signature',
      });
    }

    const nowSec = Math.floor(Date.now() / 1000);

    if (!payload.iss || !GOOGLE_VALID_ISSUERS.has(payload.iss)) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'Invalid Google ID token issuer',
      });
    }

    const audiences = Array.isArray(payload.aud)
      ? payload.aud
      : typeof payload.aud === 'string'
        ? [payload.aud]
        : [];
    const audMatches = audiences.some((aud) => allowedClientIds.includes(aud));
    if (!audMatches) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'Google ID token audience does not match this application',
      });
    }

    if (typeof payload.exp !== 'number' || nowSec >= payload.exp + CLOCK_SKEW_SECONDS) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.TOKEN_EXPIRED,
        message: 'Google ID token has expired',
      });
    }

    if (typeof payload.nbf === 'number' && payload.nbf > nowSec + CLOCK_SKEW_SECONDS) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'Google ID token is not yet valid',
      });
    }

    if (expectedNonce && payload.nonce !== expectedNonce) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'Google ID token nonce mismatch',
      });
    }

    if (!payload.sub || typeof payload.sub !== 'string') {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'Google ID token is missing subject identifier',
      });
    }

    const emailVerified = payload.email_verified === true;
    const normalizedEmail =
      typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';

    if (!normalizedEmail || !emailVerified) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'Google account must have a verified email address',
      });
    }

    const fallbackName = normalizedEmail.split('@')[0] || 'Google User';
    const rawName =
      typeof payload.name === 'string' && payload.name.trim().length >= 2
        ? payload.name.trim()
        : [payload.given_name, payload.family_name]
            .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
            .join(' ')
            .trim();

    const fullName = (rawName.length >= 2 ? rawName : fallbackName).slice(0, 120);
    const avatarUrl =
      typeof payload.picture === 'string' && payload.picture.trim().startsWith('https://')
        ? payload.picture.trim()
        : null;

    return {
      providerUserId: payload.sub,
      email: normalizedEmail,
      emailVerified: true,
      fullName,
      avatarUrl,
    };
  }

  private decodeJsonPart<T>(segment: string, label: string): T {
    try {
      const json = Buffer.from(segment, 'base64url').toString('utf8');
      const parsed: unknown = JSON.parse(json);
      if (!parsed || typeof parsed !== 'object') {
        throw new Error('Not an object');
      }
      return parsed as T;
    } catch {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: `Malformed Google ID token ${label}`,
      });
    }
  }

  private async getGoogleJwk(kid: string): Promise<GoogleJwk> {
    const nowMs = Date.now();
    const cached = this.jwksCache;

    if (cached && cached.expiresAtMs > nowMs) {
      const hit = cached.keysByKid.get(kid);
      if (hit) {
        return hit;
      }
      if (nowMs - cached.fetchedAtMs < JWKS_MIN_REFRESH_INTERVAL_MS) {
        throw new AppException({
          statusCode: HttpStatus.UNAUTHORIZED,
          code: ErrorCode.UNAUTHORIZED,
          message: 'Unknown Google signing key identifier',
        });
      }
    }

    const refreshed = await this.fetchGoogleJwks();
    const matched = refreshed.keysByKid.get(kid);
    if (!matched) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'Unknown Google signing key identifier',
      });
    }
    return matched;
  }

  private async fetchGoogleJwks(): Promise<{
    keysByKid: Map<string, GoogleJwk>;
    expiresAtMs: number;
    fetchedAtMs: number;
  }> {
    let response: Response;
    try {
      response = await fetch(GOOGLE_JWKS_ENDPOINT, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
      });
    } catch (error) {
      this.logger.warn(`Failed to fetch Google JWKS: ${(error as Error).message}`);
      throw new AppException({
        statusCode: HttpStatus.BAD_GATEWAY,
        code: ErrorCode.INTERNAL_SERVER_ERROR,
        message: 'Unable to fetch Google signing certificates',
      });
    }

    if (!response.ok) {
      this.logger.warn(`Google JWKS endpoint returned status ${response.status}`);
      throw new AppException({
        statusCode: HttpStatus.BAD_GATEWAY,
        code: ErrorCode.INTERNAL_SERVER_ERROR,
        message: 'Unable to fetch Google signing certificates',
      });
    }

    const payload = (await response.json()) as GoogleJwksResponse;
    const keysByKid = new Map<string, GoogleJwk>();
    for (const key of payload.keys ?? []) {
      if (key.kid) {
        keysByKid.set(key.kid, key);
      }
    }

    if (keysByKid.size === 0) {
      throw new AppException({
        statusCode: HttpStatus.BAD_GATEWAY,
        code: ErrorCode.INTERNAL_SERVER_ERROR,
        message: 'Google signing certificates response was empty',
      });
    }

    const cacheControl = response.headers.get('cache-control') ?? '';
    const maxAgeMatch = /max-age=(\d+)/i.exec(cacheControl);
    const maxAgeMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : DEFAULT_JWKS_TTL_MS;
    const nowMs = Date.now();

    const nextCache = {
      keysByKid,
      fetchedAtMs: nowMs,
      expiresAtMs: nowMs + Math.max(60_000, maxAgeMs),
    };
    this.jwksCache = nextCache;
    return nextCache;
  }
}
