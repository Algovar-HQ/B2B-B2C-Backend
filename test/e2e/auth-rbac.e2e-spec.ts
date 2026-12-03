import { jest } from '@jest/globals';
import { type INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import * as argon2 from 'argon2';
import request from 'supertest';
import { type App } from 'supertest/types';
import { AppModule } from '../../src/app.module';
import { AppConfigService } from '../../src/common/config/app-config.service';
import { PrismaService } from '../../src/database/prisma.service';

interface MockUser {
  id: bigint;
  email: string;
  phone: string | null;
  passwordHash: string;
  fullName: string;
  avatarUrl: string | null;
  locale: string;
  mfaEnabled: boolean;
  marketingOptIn: boolean;
  termsAcceptedAt: Date | null;
  lastLoginAt: Date | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  roles: string[];
  permissions: string[];
}

interface MockSession {
  id: bigint;
  userId: bigint;
  tokenFamily: string;
  refreshTokenHash: string;
  replacedBySessionId: bigint | null;
  ipAddress: string | null;
  userAgent: string | null;
  lastUsedAt: Date | null;
  expiresAt: Date;
  revokedAt: Date | null;
  revokedReason: string | null;
  createdAt: Date;
}

function createInMemoryPrismaMock() {
  let userSeq = 1n;
  let sessionSeq = 1n;
  let roleSeq = 1n;

  const users: MockUser[] = [];
  const sessions: MockSession[] = [];
  const roles: Array<{ id: bigint; scope: string; code: string; name: string }> = [
    { id: roleSeq++, scope: 'customer', code: 'customer', name: 'Customer' },
    { id: roleSeq++, scope: 'platform', code: 'platform_admin', name: 'Platform Admin' },
  ];

  const buildUserWithAccess = (u: MockUser) => ({
    ...u,
    userRoles: u.roles.map((code, idx) => ({
      userId: u.id,
      roleId: BigInt(idx + 1),
      role: {
        id: BigInt(idx + 1),
        scope: code === 'platform_admin' ? 'platform' : 'customer',
        code,
        name: code,
        description: null,
        isSystem: true,
        createdAt: new Date(),
        updatedAt: new Date(),
        rolePermissions: u.permissions.map((perm, pIdx) => ({
          roleId: BigInt(idx + 1),
          permissionId: BigInt(pIdx + 1),
          permission: { id: BigInt(pIdx + 1), code: perm, description: perm },
        })),
      },
    })),
    platformStaff: null,
  });

  const client = {
    checkConnection: jest.fn(() => Promise.resolve({ status: 'up' as const, latencyMs: 1 })),
    onModuleInit: jest.fn(),
    onModuleDestroy: jest.fn(),
    user: {
      findUnique: jest.fn(
        ({ where }: { where: { id?: bigint; email?: string; phone?: string } }) => {
          const found = users.find(
            (u) =>
              (where.id !== undefined && u.id === where.id) ||
              (where.email !== undefined && u.email === where.email) ||
              (where.phone !== undefined && u.phone === where.phone),
          );
          return Promise.resolve(found ? buildUserWithAccess(found) : null);
        },
      ),
      findUniqueOrThrow: jest.fn(({ where }: { where: { id: bigint } }) => {
        const found = users.find((u) => u.id === where.id);
        if (!found) {
          return Promise.reject(new Error('User not found'));
        }
        return Promise.resolve(buildUserWithAccess(found));
      }),
      create: jest.fn(({ data }: { data: Partial<MockUser> }) => {
        const now = new Date();
        const created: MockUser = {
          id: userSeq++,
          email: data.email ?? '',
          phone: data.phone ?? null,
          passwordHash: data.passwordHash ?? '',
          fullName: data.fullName ?? '',
          avatarUrl: null,
          locale: 'en',
          mfaEnabled: false,
          marketingOptIn: data.marketingOptIn ?? false,
          termsAcceptedAt: data.termsAcceptedAt ?? now,
          lastLoginAt: data.lastLoginAt ?? now,
          isActive: true,
          createdAt: now,
          updatedAt: now,
          roles: [],
          permissions: [],
        };
        users.push(created);
        return Promise.resolve(created);
      }),
      update: jest.fn(({ where, data }: { where: { id: bigint }; data: Partial<MockUser> }) => {
        const found = users.find((u) => u.id === where.id);
        if (!found) {
          return Promise.reject(new Error('User not found'));
        }
        Object.assign(found, data, { updatedAt: new Date() });
        return Promise.resolve(buildUserWithAccess(found));
      }),
      findMany: jest.fn(() => Promise.resolve(users.map(buildUserWithAccess))),
      count: jest.fn(() => Promise.resolve(users.length)),
    },
    role: {
      upsert: jest.fn(
        ({
          where,
          create,
        }: {
          where: { scope_code: { scope: string; code: string } };
          create: { scope: string; code: string; name: string };
        }) => {
          let role = roles.find(
            (r) => r.scope === where.scope_code.scope && r.code === where.scope_code.code,
          );
          if (!role) {
            role = { id: roleSeq++, ...create };
            roles.push(role);
          }
          return Promise.resolve(role);
        },
      ),
    },
    userRole: {
      create: jest.fn(({ data }: { data: { userId: bigint; roleId: bigint } }) => {
        const user = users.find((u) => u.id === data.userId);
        const role = roles.find((r) => r.id === data.roleId);
        if (user && role && !user.roles.includes(role.code)) {
          user.roles.push(role.code);
        }
        return Promise.resolve(data);
      }),
    },
    userSession: {
      findUnique: jest.fn(({ where }: { where: { id: bigint } }) =>
        Promise.resolve(sessions.find((s) => s.id === where.id) ?? null),
      ),
      create: jest.fn(({ data }: { data: Partial<MockSession> }) => {
        const created: MockSession = {
          id: sessionSeq++,
          userId: data.userId!,
          tokenFamily: data.tokenFamily!,
          refreshTokenHash: data.refreshTokenHash!,
          replacedBySessionId: null,
          ipAddress: data.ipAddress ?? null,
          userAgent: data.userAgent ?? null,
          lastUsedAt: data.lastUsedAt ?? null,
          expiresAt: data.expiresAt!,
          revokedAt: null,
          revokedReason: null,
          createdAt: new Date(),
        };
        sessions.push(created);
        return Promise.resolve(created);
      }),
      update: jest.fn(({ where, data }: { where: { id: bigint }; data: Partial<MockSession> }) => {
        const s = sessions.find((item) => item.id === where.id);
        if (!s) {
          return Promise.reject(new Error('Session not found'));
        }
        Object.assign(s, data);
        return Promise.resolve(s);
      }),
      updateMany: jest.fn(
        ({
          where,
          data,
        }: {
          where: {
            id?: bigint;
            userId?: bigint;
            tokenFamily?: string;
            refreshTokenHash?: string;
            revokedAt?: null;
          };
          data: Partial<MockSession>;
        }) => {
          let count = 0;
          for (const s of sessions) {
            if (where.id !== undefined && s.id !== where.id) continue;
            if (where.userId !== undefined && s.userId !== where.userId) continue;
            if (where.tokenFamily !== undefined && s.tokenFamily !== where.tokenFamily) continue;
            if (
              where.refreshTokenHash !== undefined &&
              s.refreshTokenHash !== where.refreshTokenHash
            ) {
              continue;
            }
            if (where.revokedAt === null && s.revokedAt !== null) continue;
            Object.assign(s, data);
            count++;
          }
          return Promise.resolve({ count });
        },
      ),
      findMany: jest.fn(({ where }: { where: { userId: bigint; revokedAt: null } }) =>
        Promise.resolve(sessions.filter((s) => s.userId === where.userId && s.revokedAt === null)),
      ),
    },
    $transaction: jest.fn((arg: unknown) => {
      if (typeof arg === 'function') {
        return (arg as (tx: unknown) => Promise<unknown>)(client);
      }
      if (Array.isArray(arg)) {
        return Promise.all(arg);
      }
      return Promise.resolve(arg);
    }),
    seedAdmin: async () => {
      const passwordHash = await argon2.hash('AdminPass123!', { type: argon2.argon2id });
      const admin: MockUser = {
        id: userSeq++,
        email: 'admin@example.com',
        phone: null,
        passwordHash,
        fullName: 'Platform Admin',
        avatarUrl: null,
        locale: 'en',
        mfaEnabled: false,
        marketingOptIn: false,
        termsAcceptedAt: new Date(),
        lastLoginAt: null,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
        roles: ['platform_admin'],
        permissions: ['users:read', 'users:write'],
      };
      users.push(admin);
      return admin;
    },
  };

  return client;
}

describe('Auth, Token Rotation & RBAC (e2e)', () => {
  let app: INestApplication<App> | undefined;
  const prismaMock = createInMemoryPrismaMock();

  beforeAll(async () => {
    await prismaMock.seedAdmin();

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .compile();

    app = moduleFixture.createNestApplication();
    const config = app.get(AppConfigService);
    app.setGlobalPrefix(config.apiPrefix);
    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('rejects unauthenticated requests to /api/v1/users/me with 401', async () => {
    const res = await request(app!.getHttpServer()).get('/api/v1/users/me').expect(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('validates registration DTO with Zod and returns structured 400 errors', async () => {
    const res = await request(app!.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email: 'bad-email', password: '123', full_name: 'A' })
      .expect(400);

    expect(res.body).toEqual(
      expect.objectContaining({
        success: false,
        status_code: 400,
        error: expect.objectContaining({
          code: 'VALIDATION_ERROR',
          details: expect.arrayContaining([expect.objectContaining({ field: 'email' })]),
        }),
      }),
    );
  });

  it('handles register -> me -> refresh rotation -> reuse detection -> logout', async () => {
    const registerRes = await request(app!.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'customer@example.com',
        password: 'CustomerPass123!',
        full_name: 'Customer One',
      })
      .expect(201);

    const firstAccess = registerRes.body.tokens.access_token as string;
    const firstRefresh = registerRes.body.tokens.refresh_token as string;

    const meRes = await request(app!.getHttpServer())
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${firstAccess}`)
      .expect(200);
    expect(meRes.body.email).toBe('customer@example.com');
    expect(meRes.body.full_name).toBe('Customer One');
    expect(meRes.body.roles).toContain('customer');

    await request(app!.getHttpServer())
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${firstAccess}`)
      .expect(403);

    const refreshRes = await request(app!.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refresh_token: firstRefresh })
      .expect(200);

    const secondRefresh = refreshRes.body.tokens.refresh_token as string;
    expect(secondRefresh).not.toBe(firstRefresh);

    const replayRes = await request(app!.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refresh_token: firstRefresh })
      .expect(401);
    expect(replayRes.body.error.code).toBe('TOKEN_REUSE_DETECTED');

    await request(app!.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refresh_token: secondRefresh })
      .expect(401);
  });

  it('allows platform_admin with users:read permission to list users', async () => {
    const loginRes = await request(app!.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'admin@example.com', password: 'AdminPass123!' })
      .expect(200);

    const adminToken = loginRes.body.tokens.access_token as string;

    const listRes = await request(app!.getHttpServer())
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(listRes.body.items.length).toBeGreaterThanOrEqual(2);
    expect(listRes.body.meta.total).toBeGreaterThanOrEqual(2);
    expect(listRes.body.meta.total_pages).toBeGreaterThanOrEqual(1);
  });
});
