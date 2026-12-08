import { jest } from '@jest/globals';
import { HttpStatus } from '@nestjs/common';
import { type JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { type AppConfigService } from '../../common/config/app-config.service';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { type PrismaService } from '../../database/prisma.service';
import { type AuthCacheService } from '../../redis/auth-cache.service';
import { type RedisService } from '../../redis/redis.service';
import { type AuditLogService } from '../audit/audit-log.service';
import { type EmailService } from '../notifications/email.service';
import { type UsersService } from '../users/users.service';
import { AuthService } from './auth.service';

describe('AuthService pending email OTP registration', () => {
  const clientContext = {
    ipAddress: '127.0.0.1',
    userAgent: 'jest-unit',
  };

  function createHarness(options?: { redisAvailable?: boolean; maxAttempts?: number }) {
    const redisMap = new Map<string, string>();
    const sentEmails: Array<{
      to: string;
      code: string;
      purposeLabel: string;
      ttlMinutes: number;
    }> = [];

    const txMock = {
      user: {
        findUnique: jest.fn<() => Promise<{ id: bigint } | null>>(() => Promise.resolve(null)),
      },
    };

    const userFindUnique = jest.fn<() => Promise<{ id: bigint } | null>>(() =>
      Promise.resolve(null),
    );
    const prisma = {
      user: {
        findUnique: userFindUnique,
      },
      $transaction: jest.fn(async (cb: (tx: typeof txMock) => Promise<unknown>) => cb(txMock)),
    } as unknown as PrismaService;

    const usersService = {} as UsersService;
    const jwtService = {} as JwtService;
    const config = {
      otpTtlSeconds: 600,
      otpCooldownSeconds: 60,
      otpMaxAttempts: options?.maxAttempts ?? 5,
      otpHmacSecret: 'unit-test-otp-hmac-secret-1234567890',
      jwtAccessTtl: '15m',
      jwtRefreshTtl: '7d',
      cookieRefreshName: 'refresh_token',
      isProduction: false,
      bcryptRounds: 10,
    } as unknown as AppConfigService;

    const authCache = {
      setSessionActive: jest.fn<() => Promise<void>>(() => Promise.resolve()),
      setUser: jest.fn<() => Promise<void>>(() => Promise.resolve()),
    } as unknown as AuthCacheService;

    const auditLog = {
      record: jest.fn<() => Promise<void>>(() => Promise.resolve()),
    } as unknown as AuditLogService;

    const redis = {
      isAvailable: jest.fn(() => options?.redisAvailable ?? true),
      getJson: jest.fn(<T>(key: string): Promise<T | null> => {
        const raw = redisMap.get(key);
        return Promise.resolve(raw ? (JSON.parse(raw) as T) : null);
      }),
      setJson: jest.fn((key: string, value: unknown) => {
        redisMap.set(key, JSON.stringify(value));
        return Promise.resolve();
      }),
      del: jest.fn((...keys: string[]) => {
        for (const key of keys) {
          redisMap.delete(key);
        }
        return Promise.resolve();
      }),
    } as unknown as RedisService;

    const emailService = {
      sendOtpEmail: jest.fn(
        (to: string, code: string, purposeLabel: string, ttlMinutes: number) => {
          sentEmails.push({ to, code, purposeLabel, ttlMinutes });
          return Promise.resolve();
        },
      ),
    } as unknown as EmailService;

    const service = new AuthService(
      prisma,
      usersService,
      jwtService,
      config,
      authCache,
      undefined,
      undefined,
      auditLog,
      redis,
      emailService,
    );

    const createAccountTxSpy = jest
      .spyOn(
        service as unknown as {
          createAccountWithSessionTx: (
            tx: unknown,
            params: Record<string, unknown>,
          ) => Promise<unknown>;
        },
        'createAccountWithSessionTx',
      )
      .mockImplementation((_tx, params) =>
        Promise.resolve({
          sessionId: 99n,
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          user: {
            id: '42',
            email: params.email,
            phone: params.phone,
            full_name: params.fullName,
            email_verified_at: (params.emailVerifiedAt as Date).toISOString(),
            roles: [params.accountType],
          },
          tokens: {
            access_token: 'access.jwt.token',
            refresh_token: 'refresh.jwt.token',
            token_type: 'Bearer',
            expires_in: 900,
          },
        }),
      );

    return {
      service,
      prisma,
      userFindUnique,
      txMock,
      redis,
      redisMap,
      emailService,
      sentEmails,
      authCache,
      auditLog,
      createAccountTxSpy,
    };
  }

  it('stores pending registration in Redis, sends 6-digit OTP, and creates verified account only after verifyRegistration', async () => {
    const h = createHarness();

    const regRes = await h.service.register({
      email: 'NewUser@Example.com',
      password: 'StrongPassword123!',
      full_name: 'New User',
      account_type: 'b2b_buyer',
      locale: 'en',
      marketing_opt_in: false,
      terms_accepted: true,
    });

    expect(regRes).toEqual({
      message: 'Verification code sent to your email. Please verify to complete registration.',
      email: 'newuser@example.com',
      expires_in_seconds: 600,
    });
    expect(h.prisma.$transaction).not.toHaveBeenCalled();
    expect(h.createAccountTxSpy).not.toHaveBeenCalled();
    expect(h.sentEmails).toHaveLength(1);
    expect(h.sentEmails[0].to).toBe('newuser@example.com');
    expect(h.sentEmails[0].code).toMatch(/^\d{6}$/);

    const storedRaw = h.redisMap.get('auth:pending_reg:newuser@example.com');
    expect(storedRaw).toBeDefined();
    expect(storedRaw).not.toContain('StrongPassword123!');
    expect(storedRaw).not.toContain(h.sentEmails[0].code);

    const verifyRes = await h.service.verifyRegistration(
      {
        email: 'newuser@example.com',
        code: h.sentEmails[0].code,
      },
      clientContext,
    );

    expect(verifyRes.user).toBeDefined();
    expect(verifyRes.user!.email).toBe('newuser@example.com');
    expect(verifyRes.user!.email_verified_at).toBeTruthy();
    expect(verifyRes.tokens?.access_token).toBe('access.jwt.token');
    expect(h.createAccountTxSpy).toHaveBeenCalledTimes(1);
    expect(h.createAccountTxSpy.mock.calls[0][1]).toEqual(
      expect.objectContaining({
        email: 'newuser@example.com',
        accountType: 'b2b_buyer',
        emailVerifiedAt: expect.any(Date),
      }),
    );
    expect(h.redisMap.has('auth:pending_reg:newuser@example.com')).toBe(false);
    expect(h.authCache.setSessionActive).toHaveBeenCalledTimes(1);
    expect(h.auditLog.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'AUTH_REGISTER',
      }),
    );
  });

  it('rejects duplicate email or phone before sending an OTP', async () => {
    const h = createHarness();
    h.userFindUnique.mockResolvedValueOnce({ id: 10n });

    await expect(
      h.service.register({
        email: 'taken@example.com',
        password: 'StrongPassword123!',
        full_name: 'Taken',
        account_type: 'customer',
        locale: 'en',
        marketing_opt_in: false,
        terms_accepted: true,
      }),
    ).rejects.toMatchObject({
      code: ErrorCode.CONFLICT,
    });

    expect(h.sentEmails).toHaveLength(0);
    expect(h.redisMap.size).toBe(0);
  });

  it('throws 503 when Redis is unavailable', async () => {
    const h = createHarness({ redisAvailable: false });

    try {
      await h.service.register({
        email: 'user@example.com',
        password: 'StrongPassword123!',
        full_name: 'User',
        account_type: 'customer',
        locale: 'en',
        marketing_opt_in: false,
        terms_accepted: true,
      });
      fail('Expected 503 AppException');
    } catch (error) {
      expect(error).toBeInstanceOf(AppException);
      expect((error as AppException).getStatus()).toBe(HttpStatus.SERVICE_UNAVAILABLE);
    }
  });

  it('tracks failed verification attempts and deletes pending record once max attempts are reached', async () => {
    const h = createHarness({ maxAttempts: 3 });

    await h.service.register({
      email: 'attempts@example.com',
      password: 'StrongPassword123!',
      full_name: 'Attempts User',
      account_type: 'customer',
      locale: 'en',
      marketing_opt_in: false,
      terms_accepted: true,
    });

    const validCode = h.sentEmails[0].code;
    const wrongCode = validCode === '000000' ? '111111' : '000000';

    await expect(
      h.service.verifyRegistration(
        { email: 'attempts@example.com', code: wrongCode },
        clientContext,
      ),
    ).rejects.toMatchObject({ code: ErrorCode.UNAUTHORIZED });

    await expect(
      h.service.verifyRegistration(
        { email: 'attempts@example.com', code: wrongCode },
        clientContext,
      ),
    ).rejects.toMatchObject({ code: ErrorCode.UNAUTHORIZED });

    await expect(
      h.service.verifyRegistration(
        { email: 'attempts@example.com', code: wrongCode },
        clientContext,
      ),
    ).rejects.toMatchObject({ code: ErrorCode.TOO_MANY_REQUESTS });

    expect(h.redisMap.has('auth:pending_reg:attempts@example.com')).toBe(false);
    expect(h.createAccountTxSpy).not.toHaveBeenCalled();
  });

  it('enforces cooldown on resend and invalidates the previous OTP once resent', async () => {
    const h = createHarness();

    await h.service.register({
      email: 'resend@example.com',
      password: 'StrongPassword123!',
      full_name: 'Resend User',
      account_type: 'seller',
      locale: 'en',
      marketing_opt_in: false,
      terms_accepted: true,
    });

    const firstCode = h.sentEmails[0].code;

    await expect(
      h.service.resendRegistrationOtp({ email: 'resend@example.com' }),
    ).rejects.toMatchObject({ code: ErrorCode.TOO_MANY_REQUESTS });

    // Expire cooldown in Redis mock
    const pending = JSON.parse(h.redisMap.get('auth:pending_reg:resend@example.com')!) as {
      cooldownUntilMs: number;
    };
    pending.cooldownUntilMs = Date.now() - 1000;
    h.redisMap.set('auth:pending_reg:resend@example.com', JSON.stringify(pending));

    const resendRes = await h.service.resendRegistrationOtp({ email: 'resend@example.com' });
    expect(resendRes.email).toBe('resend@example.com');
    expect(h.sentEmails).toHaveLength(2);
    const secondCode = h.sentEmails[1].code;
    expect(secondCode).toMatch(/^\d{6}$/);

    // Old code no longer valid if different from secondCode
    if (firstCode !== secondCode) {
      await expect(
        h.service.verifyRegistration(
          { email: 'resend@example.com', code: firstCode },
          clientContext,
        ),
      ).rejects.toMatchObject({ code: ErrorCode.UNAUTHORIZED });
    }

    const verifyRes = await h.service.verifyRegistration(
      { email: 'resend@example.com', code: secondCode },
      clientContext,
    );
    expect(verifyRes.user!.email).toBe('resend@example.com');
  });

  it('supports 2-step OTP email change with password verification and cache invalidation', async () => {
    const passwordHash = await argon2.hash('CurrentPass123!', { type: argon2.argon2id });
    const sentEmails: Array<{ to: string; code: string }> = [];
    const redisMap = new Map<string, string>();
    const now = new Date();

    const txMock = {
      user: {
        findUnique: jest.fn<() => Promise<{ id: bigint } | null>>(() => Promise.resolve(null)),
        update: jest.fn<() => Promise<unknown>>(() =>
          Promise.resolve({
            id: 42n,
            email: 'new.email@example.com',
            emailVerifiedAt: now,
          }),
        ),
      },
    };

    const prisma = {
      user: {
        findUnique: jest
          .fn<() => Promise<unknown>>()
          .mockResolvedValueOnce({
            id: 42n,
            email: 'old.email@example.com',
            passwordHash,
            isActive: true,
          })
          .mockResolvedValueOnce(null),
      },
      $transaction: jest.fn((cb: (tx: typeof txMock) => Promise<unknown>) => cb(txMock)),
    } as unknown as PrismaService;

    const invalidateUser = jest.fn<() => Promise<void>>(() => Promise.resolve());
    const authCache = { invalidateUser } as unknown as AuthCacheService;
    const auditRecord = jest.fn<() => Promise<void>>(() => Promise.resolve());
    const auditLog = { record: auditRecord } as unknown as AuditLogService;

    const usersService = {
      parseUserId: (id: string) => BigInt(id),
      toProfileDto: jest.fn(() => ({
        id: '42',
        email: 'new.email@example.com',
        email_verified_at: now.toISOString(),
        full_name: 'Buyer User',
        roles: ['b2b_buyer'],
      })),
    } as unknown as UsersService;

    const redis = {
      isAvailable: () => true,
      getJson: jest.fn(<T>(key: string): Promise<T | null> => {
        const raw = redisMap.get(key);
        return Promise.resolve(raw ? (JSON.parse(raw) as T) : null);
      }),
      setJson: jest.fn((key: string, value: unknown) => {
        redisMap.set(key, JSON.stringify(value));
        return Promise.resolve();
      }),
      del: jest.fn((...keys: string[]) => {
        for (const k of keys) redisMap.delete(k);
        return Promise.resolve();
      }),
    } as unknown as RedisService;

    const emailService = {
      sendOtpEmail: jest.fn((to: string, code: string) => {
        sentEmails.push({ to, code });
        return Promise.resolve();
      }),
    } as unknown as EmailService;

    const config = {
      otpTtlSeconds: 600,
      otpCooldownSeconds: 60,
      otpMaxAttempts: 5,
      otpHmacSecret: 'unit-test-otp-hmac-secret-1234567890',
    } as unknown as AppConfigService;

    const service = new AuthService(
      prisma,
      usersService,
      {} as JwtService,
      config,
      authCache,
      undefined,
      undefined,
      auditLog,
      redis,
      emailService,
    );

    const dispatchRes = await service.requestEmailChange('42', {
      new_email: 'New.Email@Example.com',
      current_password: 'CurrentPass123!',
    });
    expect(dispatchRes.success).toBe(true);
    expect(sentEmails).toHaveLength(1);
    expect(sentEmails[0].to).toBe('new.email@example.com');

    // Wrong OTP fails with 401
    const wrongCode = sentEmails[0].code === '000000' ? '111111' : '000000';
    await expect(
      service.confirmEmailChange('42', { code: wrongCode }, clientContext),
    ).rejects.toMatchObject({ code: ErrorCode.UNAUTHORIZED });

    const profile = await service.confirmEmailChange(
      '42',
      { code: sentEmails[0].code },
      clientContext,
    );
    expect(profile.email).toBe('new.email@example.com');
    expect(profile.email_verified_at).toBeTruthy();
    expect(redisMap.size).toBe(0);
    expect(invalidateUser).toHaveBeenCalledWith('42');
    expect(auditRecord).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'AUTH_EMAIL_CHANGED' }),
    );
  });
});
