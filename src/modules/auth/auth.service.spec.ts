import { jest } from '@jest/globals';
import { HttpStatus } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { type AppConfigService } from '../../common/config/app-config.service';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { type PrismaService } from '../../database/prisma.service';
import { type UsersService } from '../users/users.service';
import { AuthService } from './auth.service';
import { hashRefreshToken } from './utils/token-hash.util';

describe('AuthService', () => {
  const config = {
    jwtAccessSecret: 'test-access-secret-minimum-32-characters-long',
    jwtRefreshSecret: 'test-refresh-secret-minimum-32-characters-long',
    jwtAccessExpiresIn: '15m',
    jwtRefreshExpiresIn: '7d',
    jwtIssuer: 'b2b-b2c-backend',
    jwtAudience: 'b2b-b2c-clients',
  } as AppConfigService;

  const jwtService = new JwtService();

  const buildProfile = () => ({
    id: '42',
    email: 'buyer@example.com',
    phone: null,
    full_name: 'Buyer One',
    avatar_url: null,
    locale: 'en',
    mfa_enabled: false,
    marketing_opt_in: false,
    is_active: true,
    roles: ['customer'],
    permissions: [],
    last_login_at: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  });

  it('rotates refresh token and issues new pair on valid active session', async () => {
    const profile = buildProfile();
    const rawRefreshToken = await jwtService.signAsync(
      {
        sub: '42',
        sessionId: '10',
        familyId: 'fam-1',
        jti: 'jti-1',
        type: 'refresh',
      },
      {
        secret: config.jwtRefreshSecret,
        expiresIn: 3600,
        issuer: config.jwtIssuer,
        audience: config.jwtAudience,
      },
    );

    const tx = {
      userSession: {
        updateMany: jest.fn<() => Promise<{ count: number }>>().mockResolvedValue({ count: 1 }),
        create: jest.fn<() => Promise<{ id: bigint }>>().mockResolvedValue({ id: 11n }),
        update: jest.fn<() => Promise<unknown>>().mockResolvedValue({}),
      },
    };

    const prisma = {
      userSession: {
        findUnique: jest.fn<() => Promise<unknown>>().mockResolvedValue({
          id: 10n,
          userId: 42n,
          tokenFamily: 'fam-1',
          refreshTokenHash: hashRefreshToken(rawRefreshToken),
          revokedAt: null,
          expiresAt: new Date(Date.now() + 3600_000),
        }),
        updateMany: jest.fn(),
      },
      $transaction: jest.fn(async (cb: (client: typeof tx) => Promise<unknown>) => cb(tx)),
    } as unknown as PrismaService;

    const usersService = {
      parseUserId: (id: string) => BigInt(id),
      findAuthUserById: jest.fn<() => Promise<unknown>>().mockResolvedValue({
        id: 42n,
        email: profile.email,
        fullName: profile.full_name,
        passwordHash: 'hash',
        isActive: true,
        profile,
      }),
    } as unknown as UsersService;

    const authService = new AuthService(prisma, usersService, jwtService, config);

    const response = await authService.refresh(rawRefreshToken, {
      ipAddress: '127.0.0.1',
      userAgent: 'jest',
    });

    expect(response.user?.id).toBe('42');
    expect(response.tokens?.access_token).toBeTruthy();
    expect(response.tokens?.refresh_token).toBeTruthy();
    expect(response.tokens?.refresh_token).not.toBe(rawRefreshToken);
    expect(tx.userSession.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: 10n, revokedAt: null }),
        data: expect.objectContaining({ revokedReason: 'ROTATED' }),
      }),
    );
    expect(tx.userSession.update).toHaveBeenCalledWith({
      where: { id: 10n },
      data: { replacedBySessionId: 11n },
    });
  });

  it('detects refresh token reuse and revokes the entire token family', async () => {
    const rawRefreshToken = await jwtService.signAsync(
      {
        sub: '42',
        sessionId: '10',
        familyId: 'fam-compromised',
        jti: 'jti-old',
        type: 'refresh',
      },
      {
        secret: config.jwtRefreshSecret,
        expiresIn: 3600,
        issuer: config.jwtIssuer,
        audience: config.jwtAudience,
      },
    );

    const updateMany = jest.fn<() => Promise<{ count: number }>>().mockResolvedValue({ count: 2 });

    const prisma = {
      userSession: {
        findUnique: jest.fn<() => Promise<unknown>>().mockResolvedValue({
          id: 10n,
          userId: 42n,
          tokenFamily: 'fam-compromised',
          refreshTokenHash: hashRefreshToken(rawRefreshToken),
          revokedAt: new Date(Date.now() - 10_000),
          revokedReason: 'ROTATED',
          expiresAt: new Date(Date.now() + 3600_000),
        }),
        findMany: jest.fn<() => Promise<Array<{ id: bigint }>>>().mockResolvedValue([{ id: 11n }]),
        updateMany,
      },
    } as unknown as PrismaService;

    const usersService = {
      parseUserId: (id: string) => BigInt(id),
    } as unknown as UsersService;

    const authService = new AuthService(prisma, usersService, jwtService, config);

    try {
      await authService.refresh(rawRefreshToken, {
        ipAddress: '10.0.0.1',
        userAgent: 'attacker',
      });
      fail('Expected TOKEN_REUSE_DETECTED');
    } catch (error) {
      expect(error).toBeInstanceOf(AppException);
      expect((error as AppException).getStatus()).toBe(HttpStatus.UNAUTHORIZED);
      expect((error as AppException).code).toBe(ErrorCode.TOKEN_REUSE_DETECTED);
    }

    expect(updateMany).toHaveBeenCalledWith({
      where: {
        tokenFamily: 'fam-compromised',
        userId: 42n,
        revokedAt: null,
      },
      data: expect.objectContaining({
        revokedReason: 'TOKEN_REUSE_DETECTED',
      }),
    });
  });
});
