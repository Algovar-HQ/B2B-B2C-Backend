import { jest } from '@jest/globals';
import { type INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { AppConfigService } from '../../src/common/config/app-config.service';
import { PrismaService } from '../../src/database/prisma.service';
import { RedisService } from '../../src/redis/redis.service';

interface MockUser {
  id: bigint;
  email: string;
  fullName: string;
  isActive: boolean;
  deletedAt: Date | null;
  roleCode: string;
  isPlatformStaff: boolean;
}

function createSettingsMockPrisma() {
  const users = new Map<bigint, MockUser>([
    [
      1n,
      {
        id: 1n,
        email: 'super@example.com',
        fullName: 'Super Admin',
        isActive: true,
        deletedAt: null,
        roleCode: 'super_admin',
        isPlatformStaff: true,
      },
    ],
    [
      2n,
      {
        id: 2n,
        email: 'customer@example.com',
        fullName: 'Regular Customer',
        isActive: true,
        deletedAt: null,
        roleCode: 'customer',
        isPlatformStaff: false,
      },
    ],
  ]);

  const settings = new Map<
    string,
    {
      key: string;
      value: Record<string, unknown>;
      description: string | null;
      updatedByUserId: bigint | null;
      updatedAt: Date;
    }
  >();

  const buildUser = (user: MockUser) => ({
    ...user,
    phone: null,
    emailVerifiedAt: new Date(),
    phoneVerifiedAt: null,
    passwordHash: null,
    avatarUrl: null,
    locale: 'en',
    countryCode: null,
    phoneCountryCode: null,
    timezone: null,
    mfaEnabled: false,
    referralCode: null,
    marketingOptIn: false,
    lastLoginAt: null,
    failedLoginAttempts: 0,
    lockedUntil: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    userRoles: [
      {
        userId: user.id,
        roleId: user.roleCode === 'super_admin' ? 1n : 2n,
        role: {
          id: user.roleCode === 'super_admin' ? 1n : 2n,
          scope: user.isPlatformStaff ? 'platform' : 'customer',
          code: user.roleCode,
          name: user.roleCode,
          rolePermissions: user.isPlatformStaff
            ? [
                { permission: { code: 'roles:read' } },
                { permission: { code: 'roles:write' } },
                { permission: { code: 'settings:read' } },
                { permission: { code: 'settings:write' } },
              ]
            : [],
        },
      },
    ],
    platformStaff: user.isPlatformStaff
      ? {
          id: 1n,
          userId: user.id,
          roleId: 1n,
          roleScope: 'platform',
          status: 'active',
          role: {
            id: 1n,
            scope: 'platform',
            code: 'super_admin',
            name: 'Super Admin',
            rolePermissions: [
              { permission: { code: 'roles:read' } },
              { permission: { code: 'roles:write' } },
              { permission: { code: 'settings:read' } },
              { permission: { code: 'settings:write' } },
            ],
          },
        }
      : null,
  });

  const prismaMock = {
    $queryRaw: jest.fn(() => Promise.resolve([{ '?column?': 1 }])),
    $disconnect: jest.fn(() => Promise.resolve()),
    $transaction: jest.fn((cb: unknown) => (cb as (tx: unknown) => Promise<unknown>)(prismaMock)),
    user: {
      findUnique: jest.fn(({ where }: { where: { id?: bigint } }) => {
        const u = where.id !== undefined ? users.get(where.id) : undefined;
        return Promise.resolve(u ? buildUser(u) : null);
      }),
    },
    userSession: {
      findUnique: jest.fn(({ where }: { where: { id: bigint } }) =>
        Promise.resolve({
          id: where.id,
          userId: where.id,
          revokedAt: null,
          expiresAt: new Date(Date.now() + 600_000),
        }),
      ),
    },
    platformStaff: {
      findUnique: jest.fn(({ where }: { where: { userId: bigint } }) => {
        const u = users.get(where.userId);
        if (!u || !u.isPlatformStaff) return Promise.resolve(null);
        return Promise.resolve({
          id: 1n,
          userId: u.id,
          roleId: 1n,
          roleScope: 'platform',
          status: 'active',
          user: { isActive: u.isActive, mfaEnabled: false },
          role: {
            code: 'super_admin',
            rolePermissions: [
              { permission: { code: 'roles:read' } },
              { permission: { code: 'roles:write' } },
              { permission: { code: 'settings:read' } },
              { permission: { code: 'settings:write' } },
            ],
          },
        });
      }),
    },
    platformSetting: {
      findMany: jest.fn(() => Promise.resolve(Array.from(settings.values()))),
      findUnique: jest.fn(({ where }: { where: { key: string } }) =>
        Promise.resolve(settings.get(where.key) ?? null),
      ),
      upsert: jest.fn(
        ({
          where,
          update,
          create,
        }: {
          where: { key: string };
          update: {
            value: Record<string, unknown>;
            description?: string | null;
            updatedByUserId?: bigint | null;
          };
          create: {
            key: string;
            value: Record<string, unknown>;
            description?: string | null;
            updatedByUserId?: bigint | null;
          };
        }) => {
          const existing = settings.get(where.key);
          const next = {
            key: where.key,
            value: existing ? update.value : create.value,
            description: existing
              ? (update.description ?? existing.description)
              : (create.description ?? null),
            updatedByUserId: existing
              ? (update.updatedByUserId ?? null)
              : (create.updatedByUserId ?? null),
            updatedAt: new Date(),
          };
          settings.set(where.key, next);
          return Promise.resolve(next);
        },
      ),
    },
    auditLog: {
      create: jest.fn(() => Promise.resolve({ id: 1n })),
    },
  };

  return prismaMock;
}

describe('Admin Platform Settings (e2e)', () => {
  let app: INestApplication | undefined;
  let jwtService: JwtService;
  let config: AppConfigService;

  beforeAll(async () => {
    const prismaMock = createSettingsMockPrisma();
    const redisStore = new Map<string, string>();

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .overrideProvider(RedisService)
      .useValue({
        onModuleInit: jest.fn(),
        onModuleDestroy: jest.fn(),
        isAvailable: () => true,
        checkConnection: jest.fn(() => Promise.resolve({ status: 'up' as const, latencyMs: 1 })),
        getJson: jest.fn(<T>(key: string) => {
          const raw = redisStore.get(key);
          return Promise.resolve(raw ? (JSON.parse(raw) as T) : null);
        }),
        setJson: jest.fn((key: string, val: unknown) => {
          redisStore.set(key, JSON.stringify(val));
          return Promise.resolve();
        }),
        del: jest.fn((...keys: string[]) => {
          for (const k of keys) redisStore.delete(k);
          return Promise.resolve();
        }),
        incrWithTtl: jest.fn(() => Promise.resolve({ count: 1, ttlSeconds: 60 })),
      })
      .compile();

    app = moduleRef.createNestApplication();
    config = app.get(AppConfigService);
    app.setGlobalPrefix(config.apiPrefix);
    await app.init();
    jwtService = moduleRef.get(JwtService);
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('blocks unauthenticated and non-platform users', async () => {
    await request(app!.getHttpServer()).get('/api/v1/admin/settings').expect(401);

    const customerToken = jwtService.sign(
      {
        sub: '2',
        sessionId: '2',
        email: 'customer@example.com',
        type: 'access',
        roles: ['customer'],
        permissions: [],
      },
      {
        secret: config.jwtAccessSecret,
        issuer: config.jwtIssuer,
        audience: config.jwtAudience,
      },
    );

    await request(app!.getHttpServer())
      .get('/api/v1/admin/settings')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(403);
  });

  it('lists, gets, validates, upserts, and bulk updates platform settings', async () => {
    const superToken = jwtService.sign(
      {
        sub: '1',
        sessionId: '1',
        email: 'super@example.com',
        type: 'access',
        roles: ['super_admin'],
        permissions: ['roles:read', 'roles:write'],
      },
      {
        secret: config.jwtAccessSecret,
        issuer: config.jwtIssuer,
        audience: config.jwtAudience,
      },
    );

    const listRes = await request(app!.getHttpServer())
      .get('/api/v1/admin/settings')
      .set('Authorization', `Bearer ${superToken}`)
      .expect(200);
    expect((listRes.body as Array<{ key: string }>).length).toBe(6);

    // Invalid payload rejected -> 400
    await request(app!.getHttpServer())
      .put('/api/v1/admin/settings/site.general')
      .set('Authorization', `Bearer ${superToken}`)
      .send({ value: { platform_name: 'A', support_email: 'not-an-email' } })
      .expect(400);

    // Valid upsert -> 200
    const putRes = await request(app!.getHttpServer())
      .put('/api/v1/admin/settings/system.maintenance')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        value: {
          maintenance_mode: true,
          maintenance_message: 'Planned maintenance window.',
        },
      })
      .expect(200);
    expect(putRes.body).toMatchObject({
      key: 'system.maintenance',
      value: {
        maintenance_mode: true,
        maintenance_message: 'Planned maintenance window.',
      },
    });

    // Bulk update -> 200
    const patchRes = await request(app!.getHttpServer())
      .patch('/api/v1/admin/settings')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        settings: [
          {
            key: 'security.policy',
            value: {
              max_failed_login_attempts: 6,
              lockout_duration_minutes: 30,
              require_mfa_for_staff: true,
            },
          },
        ],
      })
      .expect(200);
    expect((patchRes.body as Array<{ key: string }>)[0].key).toBe('security.policy');
  });
});
