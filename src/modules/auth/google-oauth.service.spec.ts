import { jest } from '@jest/globals';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { type AppConfigService } from '../../common/config/app-config.service';
import { GoogleOAuthService } from './google-oauth.service';

function createGoogleConfigMock(overrides: Partial<AppConfigService> = {}): AppConfigService {
  return {
    frontendUrl: 'http://localhost:3000',
    googleClientId: 'google-web-client-123.apps.googleusercontent.com',
    googleClientSecret: 'google-client-secret-xyz',
    googleCallbackUrl: 'http://localhost:5000/api/v1/auth/oauth/google/callback',
    googleAllowedClientIds: [
      'google-web-client-123.apps.googleusercontent.com',
      'google-mobile-client-456.apps.googleusercontent.com',
    ],
    googleFrontendCallbackPath: '/auth/oauth/callback',
    googleAllowedRedirectUris: ['http://localhost:3000/custom-oauth'],
    ...overrides,
  } as unknown as AppConfigService;
}

function signTestJwt(
  privateKey: ReturnType<typeof generateKeyPairSync>['privateKey'],
  header: Record<string, unknown>,
  payload: Record<string, unknown>,
): string {
  const headerB64 = Buffer.from(JSON.stringify(header), 'utf8').toString('base64url');
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, 'utf8');
  const signature = sign('sha256', signingInput, privateKey).toString('base64url');
  return `${headerB64}.${payloadB64}.${signature}`;
}

describe('GoogleOAuthService', () => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const publicJwk = {
    ...(publicKey.export({ format: 'jwk' }) as Record<string, unknown>),
    kid: 'test-key-1',
    alg: 'RS256',
    use: 'sig',
  };

  let originalFetch: typeof globalThis.fetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('builds a PKCE S256 Google authorization URL with state and nonce', () => {
    const service = new GoogleOAuthService(createGoogleConfigMock());
    const urlStr = service.buildAuthorizationUrl({
      state: 'state-token-123',
      nonce: 'nonce-token-456',
      codeVerifier: 'verifier-secret-789',
      redirectUri: 'http://localhost:5000/api/v1/auth/oauth/google/callback',
    });

    const parsed = new URL(urlStr);
    const expectedChallenge = createHash('sha256')
      .update('verifier-secret-789')
      .digest('base64url');

    expect(parsed.origin + parsed.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(parsed.searchParams.get('client_id')).toBe(
      'google-web-client-123.apps.googleusercontent.com',
    );
    expect(parsed.searchParams.get('response_type')).toBe('code');
    expect(parsed.searchParams.get('scope')).toBe('openid email profile');
    expect(parsed.searchParams.get('state')).toBe('state-token-123');
    expect(parsed.searchParams.get('nonce')).toBe('nonce-token-456');
    expect(parsed.searchParams.get('code_challenge')).toBe(expectedChallenge);
    expect(parsed.searchParams.get('code_challenge_method')).toBe('S256');
  });

  it('validates allowed redirect URIs strictly', () => {
    const service = new GoogleOAuthService(createGoogleConfigMock());

    expect(service.isAllowedRedirectUri('postmessage')).toBe(true);
    expect(
      service.isAllowedRedirectUri('http://localhost:5000/api/v1/auth/oauth/google/callback'),
    ).toBe(true);
    expect(service.isAllowedRedirectUri('http://localhost:3000/auth/oauth/callback')).toBe(true);
    expect(service.isAllowedRedirectUri('http://localhost:3000/custom-oauth')).toBe(true);
    expect(service.isAllowedRedirectUri('https://evil.example.com/steal')).toBe(false);
  });

  it('verifies valid Google RS256 ID token against Google JWKS', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const token = signTestJwt(
      privateKey,
      { alg: 'RS256', kid: 'test-key-1', typ: 'JWT' },
      {
        iss: 'https://accounts.google.com',
        aud: 'google-mobile-client-456.apps.googleusercontent.com',
        sub: 'google-sub-999',
        email: '  Buyer@Gmail.com ',
        email_verified: true,
        name: 'Tariq Hasan',
        picture: 'https://lh3.googleusercontent.com/avatar.png',
        nonce: 'expected-nonce',
        iat: nowSec - 10,
        exp: nowSec + 300,
      },
    );

    globalThis.fetch = jest.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ keys: [publicJwk] }), {
          status: 200,
          headers: { 'content-type': 'application/json', 'cache-control': 'max-age=3600' },
        }),
      ),
    );

    const service = new GoogleOAuthService(createGoogleConfigMock());
    const profile = await service.verifyIdToken(token, 'expected-nonce');

    expect(profile).toEqual({
      providerUserId: 'google-sub-999',
      email: 'buyer@gmail.com',
      emailVerified: true,
      fullName: 'Tariq Hasan',
      avatarUrl: 'https://lh3.googleusercontent.com/avatar.png',
    });
  });

  it('rejects ID tokens with unverified email, wrong audience, expired exp, or nonce mismatch', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    globalThis.fetch = jest.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ keys: [publicJwk] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      ),
    );

    const service = new GoogleOAuthService(createGoogleConfigMock());

    const unverifiedEmailToken = signTestJwt(
      privateKey,
      { alg: 'RS256', kid: 'test-key-1' },
      {
        iss: 'https://accounts.google.com',
        aud: 'google-web-client-123.apps.googleusercontent.com',
        sub: 'sub-1',
        email: 'unverified@gmail.com',
        email_verified: false,
        exp: nowSec + 300,
      },
    );
    await expect(service.verifyIdToken(unverifiedEmailToken)).rejects.toThrow(
      'Google account must have a verified email address',
    );

    const wrongAudToken = signTestJwt(
      privateKey,
      { alg: 'RS256', kid: 'test-key-1' },
      {
        iss: 'https://accounts.google.com',
        aud: 'other-app.apps.googleusercontent.com',
        sub: 'sub-1',
        email: 'user@gmail.com',
        email_verified: true,
        exp: nowSec + 300,
      },
    );
    await expect(service.verifyIdToken(wrongAudToken)).rejects.toThrow(
      'Google ID token audience does not match this application',
    );

    const expiredToken = signTestJwt(
      privateKey,
      { alg: 'RS256', kid: 'test-key-1' },
      {
        iss: 'https://accounts.google.com',
        aud: 'google-web-client-123.apps.googleusercontent.com',
        sub: 'sub-1',
        email: 'user@gmail.com',
        email_verified: true,
        exp: nowSec - 120,
      },
    );
    await expect(service.verifyIdToken(expiredToken)).rejects.toThrow(
      'Google ID token has expired',
    );

    const wrongNonceToken = signTestJwt(
      privateKey,
      { alg: 'RS256', kid: 'test-key-1' },
      {
        iss: 'https://accounts.google.com',
        aud: 'google-web-client-123.apps.googleusercontent.com',
        sub: 'sub-1',
        email: 'user@gmail.com',
        email_verified: true,
        nonce: 'other-nonce',
        exp: nowSec + 300,
      },
    );
    await expect(service.verifyIdToken(wrongNonceToken, 'expected-nonce')).rejects.toThrow(
      'Google ID token nonce mismatch',
    );
  });

  it('exchanges authorization code + PKCE verifier and verifies returned ID token', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const idToken = signTestJwt(
      privateKey,
      { alg: 'RS256', kid: 'test-key-1' },
      {
        iss: 'accounts.google.com',
        aud: 'google-web-client-123.apps.googleusercontent.com',
        sub: 'google-code-sub-1',
        email: 'codeuser@gmail.com',
        email_verified: true,
        name: 'Code User',
        nonce: 'state-nonce-1',
        exp: nowSec + 300,
      },
    );

    globalThis.fetch = jest.fn((input: unknown) => {
      const url = typeof input === 'string' ? input : (input as { url: string }).url;
      if (url === 'https://oauth2.googleapis.com/token') {
        return Promise.resolve(
          new Response(JSON.stringify({ id_token: idToken, access_token: 'ya29.test' }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ keys: [publicJwk] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      );
    });

    const service = new GoogleOAuthService(createGoogleConfigMock());
    const profile = await service.exchangeCodeForProfile({
      code: 'auth-code-123',
      redirectUri: 'http://localhost:5000/api/v1/auth/oauth/google/callback',
      codeVerifier: 'verifier-secret',
      expectedNonce: 'state-nonce-1',
    });

    expect(profile.providerUserId).toBe('google-code-sub-1');
    expect(profile.email).toBe('codeuser@gmail.com');
  });
});
