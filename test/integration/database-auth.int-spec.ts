import { jest } from '@jest/globals';
import { Test, type TestingModule } from '@nestjs/testing';
import { AppModule } from '../../src/app.module';
import { AppException } from '../../src/common/errors/app.exception';
import { ErrorCode } from '../../src/common/errors/error-codes';
import { PrismaService } from '../../src/database/prisma.service';
import { AuthService } from '../../src/modules/auth/auth.service';
import { EmailService } from '../../src/modules/notifications/email.service';
import { RedisService } from '../../src/redis/redis.service';

describe('PostgreSQL & Auth Integration (int)', () => {
  let moduleRef: TestingModule | undefined;
  let prisma: PrismaService;
  let authService: AuthService;
  const testEmail = `int-${Date.now()}@example.com`;
  const redisStore = new Map<string, string>();
  const dispatchedOtps = new Map<string, string>();

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(RedisService)
      .useValue({
        isAvailable: () => true,
        get: jest.fn((key: string) => Promise.resolve(redisStore.get(key) ?? null)),
        set: jest.fn((key: string, value: string) => {
          redisStore.set(key, value);
          return Promise.resolve();
        }),
        getJson: jest.fn(<T>(key: string): Promise<T | null> => {
          const raw = redisStore.get(key);
          return Promise.resolve(raw ? (JSON.parse(raw) as T) : null);
        }),
        setJson: jest.fn((key: string, value: unknown) => {
          redisStore.set(key, JSON.stringify(value));
          return Promise.resolve();
        }),
        del: jest.fn((...keys: string[]) => {
          for (const key of keys) {
            redisStore.delete(key);
          }
          return Promise.resolve();
        }),
      })
      .overrideProvider(EmailService)
      .useValue({
        sendOtpEmail: jest.fn((to: string, code: string) => {
          dispatchedOtps.set(to, code);
          return Promise.resolve();
        }),
      })
      .compile();

    await moduleRef.init();
    prisma = moduleRef.get(PrismaService);
    authService = moduleRef.get(AuthService);
  }, 30_000);

  afterAll(async () => {
    if (prisma) {
      await prisma.user.deleteMany({ where: { email: testEmail } });
    }
    if (moduleRef) {
      await moduleRef.close();
    }
  }, 30_000);

  it('verifies PostgreSQL connectivity through PrismaService', async () => {
    const check = await prisma.checkConnection();
    expect(check.status).toBe('up');
    expect(check.latency_ms).toBeGreaterThanOrEqual(0);
  }, 30_000);

  it('persists user registration after OTP verification, rotates refresh tokens, and revokes family on reuse', async () => {
    const pending = await authService.register({
      email: testEmail,
      password: 'IntegrationPass123!',
      full_name: 'Integration User',
      locale: 'en',
      account_type: 'customer',
      marketing_opt_in: false,
      terms_accepted: true,
    });

    expect(pending.email).toBe(testEmail);
    const code = dispatchedOtps.get(testEmail);
    expect(code).toMatch(/^\d{6}$/);

    const registered = await authService.verifyRegistration(
      { email: testEmail, code: code! },
      { ipAddress: '127.0.0.1', userAgent: 'jest-integration' },
    );

    if (!registered.tokens) {
      throw new Error('Expected initial tokens on verifyRegistration');
    }

    const rotated = await authService.refresh(registered.tokens.refresh_token, {
      ipAddress: '127.0.0.1',
      userAgent: 'jest-integration',
    });

    if (!rotated.tokens) {
      throw new Error('Expected rotated tokens on refresh');
    }

    expect(rotated.tokens.refresh_token).not.toBe(registered.tokens.refresh_token);

    await expect(
      authService.refresh(registered.tokens.refresh_token, {
        ipAddress: '127.0.0.1',
        userAgent: 'attacker',
      }),
    ).rejects.toMatchObject({
      code: ErrorCode.TOKEN_REUSE_DETECTED,
    });

    try {
      await authService.refresh(rotated.tokens.refresh_token, {
        ipAddress: '127.0.0.1',
        userAgent: 'jest-integration',
      });
      fail('Expected rotated token to be revoked after reuse');
    } catch (error) {
      expect(error).toBeInstanceOf(AppException);
      expect((error as AppException).code).toBe(ErrorCode.TOKEN_REUSE_DETECTED);
    }
  }, 30_000);
});
