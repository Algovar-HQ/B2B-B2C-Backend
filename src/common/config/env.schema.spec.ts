import { validateEnv } from './env.schema';

describe('validateEnv', () => {
  const validBase = {
    NODE_ENV: 'test',
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/b2b_b2c_test',
    JWT_ACCESS_SECRET: 'a'.repeat(32),
    JWT_REFRESH_SECRET: 'b'.repeat(32),
  };

  it('parses valid configuration with sensible defaults', () => {
    const parsed = validateEnv(validBase);

    expect(parsed.NODE_ENV).toBe('test');
    expect(parsed.PORT).toBe(3000);
    expect(parsed.API_PREFIX).toBe('api/v1');
    expect(parsed.CORS_ORIGINS).toEqual(['http://localhost:3000']);
    expect(parsed.FRONTEND_URL).toBe('http://localhost:3000');
    expect(parsed.SELLER_INVITE_PATH).toBe('/sellers/invitations/onboard');
    expect(parsed.PLATFORM_INVITE_PATH).toBe('/platform/invitations/onboard');
    expect(parsed.SWAGGER_ENABLED).toBe(true);
    expect(parsed.JWT_ACCESS_EXPIRES_IN).toBe('15m');
    expect(parsed.JWT_REFRESH_EXPIRES_IN).toBe('7d');
    expect(parsed.REDIS_URL).toBe('redis://localhost:6379');
    expect(parsed.COOKIE_REFRESH_NAME).toBe('refresh_token');
    expect(parsed.COOKIE_SAME_SITE).toBe('lax');
    expect(parsed.COOKIE_PATH).toBe('/api/v1/auth');
    expect(parsed.EMAIL_PROVIDER).toBe('smtp');
  });

  it('validates resend and brevo email provider configuration', () => {
    expect(() =>
      validateEnv({
        ...validBase,
        EMAIL_PROVIDER: 'resend',
      }),
    ).toThrow(/RESEND_API_KEY/);

    expect(() =>
      validateEnv({
        ...validBase,
        EMAIL_PROVIDER: 'brevo',
      }),
    ).toThrow(/BREVO_API_KEY/);

    const resendParsed = validateEnv({
      ...validBase,
      EMAIL_PROVIDER: 'resend',
      RESEND_API_KEY: 're_test_123',
      EMAIL_FROM: 'onboarding@resend.dev',
    });
    expect(resendParsed.EMAIL_PROVIDER).toBe('resend');
    expect(resendParsed.EMAIL_FROM).toBe('onboarding@resend.dev');

    const brevoParsed = validateEnv({
      ...validBase,
      EMAIL_PROVIDER: 'brevo',
      BREVO_API_KEY: 'xkeysib-test-123',
      EMAIL_FROM: 'sender@example.com',
    });
    expect(brevoParsed.EMAIL_PROVIDER).toBe('brevo');
    expect(brevoParsed.EMAIL_FROM).toBe('sender@example.com');
  });

  it('disables Swagger by default in production unless explicitly enabled', () => {
    const prod = validateEnv({
      ...validBase,
      NODE_ENV: 'production',
    });
    expect(prod.SWAGGER_ENABLED).toBe(false);

    const prodEnabled = validateEnv({
      ...validBase,
      NODE_ENV: 'production',
      SWAGGER_ENABLED: 'true',
    });
    expect(prodEnabled.SWAGGER_ENABLED).toBe(true);
  });

  it('throws when DATABASE_URL is missing or invalid', () => {
    expect(() =>
      validateEnv({
        ...validBase,
        DATABASE_URL: 'mysql://localhost/test',
      }),
    ).toThrow(/DATABASE_URL/);
  });

  it('throws when JWT secrets are shorter than 32 characters or identical', () => {
    expect(() =>
      validateEnv({
        ...validBase,
        JWT_ACCESS_SECRET: 'short',
      }),
    ).toThrow(/JWT_ACCESS_SECRET/);

    expect(() =>
      validateEnv({
        ...validBase,
        JWT_REFRESH_SECRET: validBase.JWT_ACCESS_SECRET,
      }),
    ).toThrow(/JWT_REFRESH_SECRET/);
  });
});
