import { jest } from '@jest/globals';
import { HttpStatus } from '@nestjs/common';
import { type Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { type AppConfigService } from '../../../common/config/app-config.service';
import { IS_OPTIONAL_AUTH_KEY } from '../../../common/decorators/optional-auth.decorator';
import { IS_PUBLIC_KEY } from '../../../common/decorators/public.decorator';
import { AppException } from '../../../common/errors/app.exception';
import { ErrorCode } from '../../../common/errors/error-codes';
import { type PrismaService } from '../../../database/prisma.service';
import { type AuthCacheService } from '../../../redis/auth-cache.service';
import { type UsersService } from '../../users/users.service';
import { JwtAuthGuard } from './jwt-auth.guard';

describe('JwtAuthGuard', () => {
  const config = {
    jwtAccessSecret: 'test-access-secret-minimum-32-characters-long',
    jwtIssuer: 'b2b-b2c-backend',
    jwtAudience: 'b2b-b2c-clients',
  } as AppConfigService;

  const jwtService = new JwtService();

  const createHttpContext = (authHeader?: string) => {
    const request: Record<string, unknown> = {
      headers: authHeader ? { authorization: authHeader } : {},
    };
    const context = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => request,
      }),
    };
    return { context: context as never, request };
  };

  const signAccessToken = (overrides?: Record<string, unknown>) =>
    jwtService.signAsync(
      {
        sub: '42',
        email: 'user@example.com',
        sessionId: '10',
        roles: ['customer'],
        permissions: [],
        type: 'access',
        ...overrides,
      },
      {
        secret: config.jwtAccessSecret,
        expiresIn: 900,
        issuer: config.jwtIssuer,
        audience: config.jwtAudience,
      },
    );

  it('allows @Public() routes without authorization header', async () => {
    const reflector = { getAllAndOverride: () => true } as unknown as Reflector;
    const guard = new JwtAuthGuard(
      reflector,
      jwtService,
      config,
      {} as PrismaService,
      {} as UsersService,
    );

    const { context } = createHttpContext();
    await expect(guard.canActivate(context)).resolves.toBe(true);
  });

  it('accepts valid token from Redis session & user cache and populates fresh user snapshot', async () => {
    const token = await signAccessToken();
    const reflector = { getAllAndOverride: () => false } as unknown as Reflector;

    const authCache = {
      getSession: jest.fn<() => Promise<unknown>>().mockResolvedValue({
        userId: '42',
        active: true,
        expiresAtMs: Date.now() + 60_000,
      }),
      getUser: jest.fn<() => Promise<unknown>>().mockResolvedValue({
        isActive: true,
        fullName: 'Cached User',
        roles: ['platform_admin'],
        permissions: ['users:read'],
      }),
    } as unknown as AuthCacheService;

    const prisma = { userSession: { findUnique: jest.fn() } } as unknown as PrismaService;
    const usersService = { findAuthUserById: jest.fn() } as unknown as UsersService;

    const guard = new JwtAuthGuard(reflector, jwtService, config, prisma, usersService, authCache);
    const { context, request } = createHttpContext(`Bearer ${token}`);

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.user).toEqual({
      id: '42',
      email: 'user@example.com',
      fullName: 'Cached User',
      sessionId: '10',
      roles: ['platform_admin'],
      permissions: ['users:read'],
    });
    expect(prisma.userSession.findUnique).not.toHaveBeenCalled();
  });

  it('rejects access token when cached session is revoked', async () => {
    const token = await signAccessToken();
    const reflector = { getAllAndOverride: () => false } as unknown as Reflector;
    const authCache = {
      getSession: jest.fn<() => Promise<unknown>>().mockResolvedValue({
        userId: '',
        active: false,
        expiresAtMs: 0,
      }),
    } as unknown as AuthCacheService;

    const guard = new JwtAuthGuard(
      reflector,
      jwtService,
      config,
      {} as PrismaService,
      {} as UsersService,
      authCache,
    );
    const { context } = createHttpContext(`Bearer ${token}`);

    try {
      await guard.canActivate(context);
      fail('Expected UNAUTHORIZED');
    } catch (error) {
      expect(error).toBeInstanceOf(AppException);
      expect((error as AppException).getStatus()).toBe(HttpStatus.UNAUTHORIZED);
      expect((error as AppException).code).toBe(ErrorCode.UNAUTHORIZED);
    }
  });

  it('falls back to PostgreSQL on Redis cache miss and caches active state', async () => {
    const token = await signAccessToken();
    const reflector = { getAllAndOverride: () => false } as unknown as Reflector;
    const authCache = {
      getSession: jest.fn<() => Promise<null>>().mockResolvedValue(null),
      setSessionActive: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
      getUser: jest.fn<() => Promise<null>>().mockResolvedValue(null),
      setUser: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
    } as unknown as AuthCacheService;

    const prisma = {
      userSession: {
        findUnique: jest.fn<() => Promise<unknown>>().mockResolvedValue({
          userId: 42n,
          revokedAt: null,
          expiresAt: new Date(Date.now() + 60_000),
        }),
      },
    } as unknown as PrismaService;

    const usersService = {
      findAuthUserById: jest.fn<() => Promise<unknown>>().mockResolvedValue({
        id: 42n,
        email: 'user@example.com',
        fullName: 'DB User',
        passwordHash: 'hash',
        isActive: true,
        profile: { roles: ['customer'], permissions: [] },
      }),
    } as unknown as UsersService;

    const guard = new JwtAuthGuard(reflector, jwtService, config, prisma, usersService, authCache);
    const { context, request } = createHttpContext(`Bearer ${token}`);

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.user).toMatchObject({ fullName: 'DB User', roles: ['customer'] });
    expect(authCache.setSessionActive).toHaveBeenCalled();
    expect(authCache.setUser).toHaveBeenCalled();
  });

  it('allows guests and populates user when valid token is sent on @OptionalAuth() routes', async () => {
    const reflector = {
      getAllAndOverride: (key: string) => key === IS_PUBLIC_KEY || key === IS_OPTIONAL_AUTH_KEY,
    } as unknown as Reflector;

    const authCache = {
      getSession: jest.fn<() => Promise<unknown>>().mockResolvedValue({
        userId: '42',
        active: true,
        expiresAtMs: Date.now() + 60_000,
      }),
      getUser: jest.fn<() => Promise<unknown>>().mockResolvedValue({
        isActive: true,
        fullName: 'B2B Buyer',
        roles: ['b2b_buyer'],
        permissions: ['company:read'],
      }),
    } as unknown as AuthCacheService;

    const guard = new JwtAuthGuard(
      reflector,
      jwtService,
      config,
      {} as PrismaService,
      {} as UsersService,
      authCache,
    );

    // Guest without token -> allowed, no user
    const guest = createHttpContext();
    await expect(guard.canActivate(guest.context)).resolves.toBe(true);
    expect(guest.request.user).toBeUndefined();

    // Authenticated user with valid token -> allowed, user populated
    const token = await signAccessToken();
    const authed = createHttpContext(`Bearer ${token}`);
    await expect(guard.canActivate(authed.context)).resolves.toBe(true);
    expect(authed.request.user).toMatchObject({
      id: '42',
      roles: ['b2b_buyer'],
    });

    // Invalid token on optional auth route -> falls back to guest
    const bad = createHttpContext('Bearer invalid.token.value');
    await expect(guard.canActivate(bad.context)).resolves.toBe(true);
    expect(bad.request.user).toBeUndefined();
  });
});
