import { z } from 'zod';

const booleanStringSchema = z.union([z.boolean(), z.string()]).transform((val, ctx) => {
  if (typeof val === 'boolean') return val;
  const normalized = val.trim().toLowerCase();
  if (normalized === 'true' || normalized === '1') return true;
  if (normalized === 'false' || normalized === '0') return false;
  ctx.addIssue({
    code: 'custom',
    message: `Invalid boolean string: "${val}"`,
  });
  return z.NEVER;
});

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    APP_NAME: z.string().trim().min(1).default('B2B-B2C Backend API'),
    APP_VERSION: z.string().trim().min(1).default('0.1.0'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    API_PREFIX: z
      .string()
      .trim()
      .min(1)
      .default('api/v1')
      .transform((val) => val.replace(/^\/+|\/+$/g, '')),
    CORS_ORIGINS: z
      .string()
      .default('http://localhost:3000')
      .transform((val) =>
        val
          .split(',')
          .map((origin) => origin.trim())
          .filter(Boolean),
      ),
    FRONTEND_URL: z
      .string()
      .trim()
      .optional()
      .transform((val) => (val && val.length > 0 ? val.replace(/\/+$/, '') : undefined)),
    SELLER_INVITE_PATH: z
      .string()
      .trim()
      .min(1)
      .default('/sellers/invitations/onboard')
      .transform((val) => (val.startsWith('/') ? val : `/${val}`)),
    PLATFORM_INVITE_PATH: z
      .string()
      .trim()
      .min(1)
      .default('/platform/invitations/onboard')
      .transform((val) => (val.startsWith('/') ? val : `/${val}`)),
    SWAGGER_ENABLED: booleanStringSchema.optional(),
    SWAGGER_PATH: z
      .string()
      .trim()
      .min(1)
      .default('docs')
      .transform((val) => val.replace(/^\/+|\/+$/g, '')),

    DATABASE_URL: z
      .string()
      .trim()
      .min(1, 'DATABASE_URL is required')
      .refine(
        (url) => url.startsWith('postgresql://') || url.startsWith('postgres://'),
        'DATABASE_URL must be a valid PostgreSQL connection string (postgresql:// or postgres://)',
      ),

    JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters long'),
    JWT_ACCESS_EXPIRES_IN: z.string().trim().min(2).default('15m'),
    JWT_REFRESH_SECRET: z
      .string()
      .min(32, 'JWT_REFRESH_SECRET must be at least 32 characters long'),
    JWT_REFRESH_EXPIRES_IN: z.string().trim().min(2).default('7d'),
    JWT_ISSUER: z.string().trim().min(1).default('b2b-b2c-backend'),
    JWT_AUDIENCE: z.string().trim().min(1).default('b2b-b2c-clients'),

    REDIS_URL: z
      .string()
      .trim()
      .default('redis://localhost:6379')
      .refine(
        (url) => url.startsWith('redis://') || url.startsWith('rediss://'),
        'REDIS_URL must be a valid Redis connection string (redis:// or rediss://)',
      ),
    REDIS_KEY_PREFIX: z.string().trim().min(1).default('b2b_b2c:'),

    COOKIE_REFRESH_NAME: z.string().trim().min(1).default('refresh_token'),
    COOKIE_SECURE: booleanStringSchema.optional(),
    COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),
    COOKIE_DOMAIN: z
      .string()
      .trim()
      .optional()
      .transform((val) => (val && val.length > 0 ? val : undefined)),
    COOKIE_PATH: z.string().trim().min(1).optional(),

    // Email delivery provider (smtp for VPS/local, brevo or resend HTTPS API for Render)
    EMAIL_PROVIDER: z.enum(['smtp', 'brevo', 'resend']).default('smtp'),
    EMAIL_FROM: z
      .string()
      .trim()
      .optional()
      .transform((val) => (val && val.length > 0 ? val : undefined)),
    EMAIL_FROM_NAME: z
      .string()
      .trim()
      .optional()
      .transform((val) => (val && val.length > 0 ? val : undefined)),
    RESEND_API_KEY: z
      .string()
      .trim()
      .optional()
      .transform((val) => (val && val.length > 0 ? val : undefined)),
    BREVO_API_KEY: z
      .string()
      .trim()
      .optional()
      .transform((val) => (val && val.length > 0 ? val : undefined)),

    SMTP_HOST: z.string().trim().min(1).default('smtp.gmail.com'),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
    SMTP_SECURE: booleanStringSchema.optional(),
    SMTP_USER: z
      .string()
      .trim()
      .optional()
      .transform((val) => (val && val.length > 0 ? val : undefined)),
    SMTP_PASS: z
      .string()
      .optional()
      .transform((val) => (val && val.trim().length > 0 ? val.trim() : undefined)),
    SMTP_FROM: z
      .string()
      .trim()
      .optional()
      .transform((val) => (val && val.length > 0 ? val : undefined)),

    SMS_PROVIDER: z.enum(['log', 'webhook']).default('log'),
    SMS_WEBHOOK_URL: z
      .string()
      .trim()
      .optional()
      .transform((val) => (val && val.length > 0 ? val : undefined)),
    SMS_WEBHOOK_TOKEN: z
      .string()
      .trim()
      .optional()
      .transform((val) => (val && val.length > 0 ? val : undefined)),

    OTP_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(300),
    OTP_COOLDOWN_SECONDS: z.coerce.number().int().min(10).max(600).default(60),
    OTP_MAX_ATTEMPTS: z.coerce.number().int().min(3).max(10).default(5),
    OTP_HMAC_SECRET: z
      .string()
      .optional()
      .transform((val) => (val && val.trim().length > 0 ? val.trim() : undefined)),

    MFA_ENCRYPTION_KEY: z
      .string()
      .optional()
      .transform((val) => (val && val.trim().length > 0 ? val.trim() : undefined)),
    AUTH_MAX_FAILED_LOGIN_ATTEMPTS: z.coerce.number().int().min(3).max(20).default(5),
    AUTH_LOCKOUT_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
    RATE_LIMIT_ENABLED: booleanStringSchema.default(true),
    TRUST_PROXY: booleanStringSchema.default(false),

    GOOGLE_CLIENT_ID: z
      .string()
      .trim()
      .optional()
      .transform((val) => (val && val.length > 0 ? val : undefined)),
    GOOGLE_CLIENT_SECRET: z
      .string()
      .trim()
      .optional()
      .transform((val) => (val && val.length > 0 ? val : undefined)),
    GOOGLE_CALLBACK_URL: z
      .string()
      .trim()
      .optional()
      .transform((val) => (val && val.length > 0 ? val : undefined)),
    GOOGLE_OAUTH_ALLOWED_CLIENT_IDS: z
      .string()
      .optional()
      .transform((val) =>
        val
          ? val
              .split(',')
              .map((id) => id.trim())
              .filter(Boolean)
          : [],
      ),
    GOOGLE_OAUTH_FRONTEND_CALLBACK_PATH: z
      .string()
      .trim()
      .min(1)
      .default('/auth/oauth/callback')
      .transform((val) => (val.startsWith('/') ? val : `/${val}`)),
    GOOGLE_OAUTH_ALLOWED_REDIRECT_URIS: z
      .string()
      .optional()
      .transform((val) =>
        val
          ? val
              .split(',')
              .map((uri) => uri.trim())
              .filter(Boolean)
          : [],
      ),

    LOCAL_STORAGE_PATH: z.string().trim().min(1).default('./storage/private'),
    DOCUMENT_MAX_FILE_BYTES: z.coerce
      .number()
      .int()
      .min(1024)
      .max(50 * 1024 * 1024)
      .default(10 * 1024 * 1024),
  })
  .superRefine((env, ctx) => {
    if (env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_REFRESH_SECRET'],
        message: 'JWT_REFRESH_SECRET must differ from JWT_ACCESS_SECRET',
      });
    }

    const cookieSecure = env.COOKIE_SECURE ?? env.NODE_ENV === 'production';
    if (env.COOKIE_SAME_SITE === 'none' && !cookieSecure) {
      ctx.addIssue({
        code: 'custom',
        path: ['COOKIE_SECURE'],
        message: 'COOKIE_SECURE must be true when COOKIE_SAME_SITE is "none"',
      });
    }

    if (env.OTP_HMAC_SECRET && env.OTP_HMAC_SECRET.length < 32) {
      ctx.addIssue({
        code: 'custom',
        path: ['OTP_HMAC_SECRET'],
        message: 'OTP_HMAC_SECRET must be at least 32 characters long',
      });
    }

    if (env.MFA_ENCRYPTION_KEY && env.MFA_ENCRYPTION_KEY.length < 32) {
      ctx.addIssue({
        code: 'custom',
        path: ['MFA_ENCRYPTION_KEY'],
        message: 'MFA_ENCRYPTION_KEY must be at least 32 characters long',
      });
    }

    if (env.FRONTEND_URL) {
      const urlCheck = z.url().safeParse(env.FRONTEND_URL);
      if (!urlCheck.success) {
        ctx.addIssue({
          code: 'custom',
          path: ['FRONTEND_URL'],
          message: 'FRONTEND_URL must be a valid URL (e.g. http://localhost:3000)',
        });
      }
    }

    if (env.EMAIL_PROVIDER === 'resend' && !env.RESEND_API_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['RESEND_API_KEY'],
        message: 'RESEND_API_KEY is required when EMAIL_PROVIDER is "resend"',
      });
    }

    if (env.EMAIL_PROVIDER === 'brevo' && !env.BREVO_API_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['BREVO_API_KEY'],
        message: 'BREVO_API_KEY is required when EMAIL_PROVIDER is "brevo"',
      });
    }

    if (env.EMAIL_PROVIDER === 'brevo' && !env.EMAIL_FROM && !env.SMTP_FROM && !env.SMTP_USER) {
      ctx.addIssue({
        code: 'custom',
        path: ['EMAIL_FROM'],
        message:
          'EMAIL_FROM (or SMTP_FROM) with a Brevo-verified sender address is required when EMAIL_PROVIDER is "brevo"',
      });
    }

    if (env.SMS_PROVIDER === 'webhook' && !env.SMS_WEBHOOK_URL) {
      ctx.addIssue({
        code: 'custom',
        path: ['SMS_WEBHOOK_URL'],
        message: 'SMS_WEBHOOK_URL is required when SMS_PROVIDER is "webhook"',
      });
    }

    if (env.GOOGLE_CALLBACK_URL) {
      const callbackCheck = z.url().safeParse(env.GOOGLE_CALLBACK_URL);
      if (!callbackCheck.success) {
        ctx.addIssue({
          code: 'custom',
          path: ['GOOGLE_CALLBACK_URL'],
          message:
            'GOOGLE_CALLBACK_URL must be a valid URL (e.g. http://localhost:5000/api/v1/auth/oauth/google/callback)',
        });
      }
    }

    for (const redirectUri of env.GOOGLE_OAUTH_ALLOWED_REDIRECT_URIS) {
      if (!z.url().safeParse(redirectUri).success) {
        ctx.addIssue({
          code: 'custom',
          path: ['GOOGLE_OAUTH_ALLOWED_REDIRECT_URIS'],
          message: `Invalid redirect URI in GOOGLE_OAUTH_ALLOWED_REDIRECT_URIS: "${redirectUri}"`,
        });
      }
    }
  })
  .transform((env) => ({
    ...env,
    FRONTEND_URL: (env.FRONTEND_URL ?? env.CORS_ORIGINS[0] ?? 'http://localhost:3000').replace(
      /\/+$/,
      '',
    ),
    SWAGGER_ENABLED: env.SWAGGER_ENABLED ?? env.NODE_ENV !== 'production',
    COOKIE_SECURE: env.COOKIE_SECURE ?? env.NODE_ENV === 'production',
    COOKIE_PATH: env.COOKIE_PATH ?? `/${env.API_PREFIX}/auth`,
    SMTP_SECURE: env.SMTP_SECURE ?? env.SMTP_PORT === 465,
    SMTP_FROM: env.SMTP_FROM ?? env.SMTP_USER ?? 'no-reply@b2b-b2c.local',
    EMAIL_FROM: env.EMAIL_FROM ?? env.SMTP_FROM ?? env.SMTP_USER ?? 'no-reply@b2b-b2c.local',
    EMAIL_FROM_NAME: env.EMAIL_FROM_NAME ?? env.APP_NAME,
    OTP_HMAC_SECRET: env.OTP_HMAC_SECRET ?? env.JWT_ACCESS_SECRET,
    MFA_ENCRYPTION_KEY: env.MFA_ENCRYPTION_KEY ?? `${env.JWT_ACCESS_SECRET}:mfa`,
  }));

export type EnvConfig = z.output<typeof envSchema>;

export function validateEnv(rawEnv: Record<string, unknown>): EnvConfig {
  const parsed = envSchema.safeParse(rawEnv);
  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'ENV'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }
  return parsed.data;
}
