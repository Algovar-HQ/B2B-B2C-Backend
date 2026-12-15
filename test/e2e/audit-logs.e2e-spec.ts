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
  email: string | null;
  phone: string | null;
  fullName: string;
  isActive: boolean;
  deletedAt: Date | null;
  roleCode: string;
  isPlatformStaff: boolean;
}

function createAuditLogsMockPrisma() {
  const users = new Map<bigint, MockUser>([
    [
      1n,
      {
        id: 1n,
        email: 'super@example.com',
        phone: null,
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
        phone: null,
        fullName: 'Regular Customer',
        isActive: true,
        deletedAt: null,
        roleCode: 'customer',
        isPlatformStaff: false,
      },
    ],
  ]);

  const auditLogs = [
    {
      id: 100n,
      actorUserId: 1n,
      actor: { id: 1n, email: 'super@example.com', fullName: 'Super Admin' },
      action: 'ADMIN_ROLE_CREATED',
      entityType: 'role',
      entityId: '10',
      sellerId: null,
      companyId: null,
      oldValues: null,
      newValues: { code: 'support_lead' },
      ipAddress: '127.0.0.1',
      userAgent: 'Supertest',
      requestId: 'req-100',
      createdAt: new Date('2026-12-12T10:00:00.000Z'),
    },
    {
      id: 101n,
      actorUserId: 1n,
      actor: { id: 1n, email: 'super@example.com', fullName: 'Super Admin' },
      action: 'USER_STATUS_UPDATED',
      entityType: 'user',
      entityId: '2',
      sellerId: 5n,
      companyId: null,
      oldValues: { status: 'active' },
      newValues: { status: 'suspended' },
      ipAddress: '127.0.0.1',
      userAgent: 'Supertest',
      requestId: 'req-101',
      createdAt: new Date('2026-12-12T11:00:00.000Z'),
    },
  ];

  const buildUser = (user: MockUser) => ({
    ...user,
    emailVerifiedAt: new Date('2026-12-01T00:00:00.000Z'),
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
    createdAt: new Date('2026-12-01T00:00:00.000Z'),
    updatedAt: new Date('2026-12-01T00:00:00.000Z'),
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
                { permission: { code: 'users:read' } },
                { permission: { code: 'roles:read' } },
                { permission: { code: 'audit_logs:read' } },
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
              { permission: { code: 'users:read' } },
              { permission: { code: 'roles:read' } },
              { permission: { code: 'audit_logs:read' } },
            ],
          },
        }
      : null,
  });

  const filterLogs = (where?: { AND?: Array<Record<string, unknown>> }) => {
    const conditions = where?.AND ?? [];
    return auditLogs.filter((row) =>
      conditions.every((cond) => {
        if ('action' in cond && cond.action && typeof cond.action === 'object') {
          const contains = (cond.action as { contains?: string }).contains ?? '';
          return row.action.toLowerCase().includes(contains.toLowerCase());
        }
        if ('entityType' in cond && cond.entityType && typeof cond.entityType === 'object') {
          const eq = (cond.entityType as { equals?: string }).equals ?? '';
          return row.entityType.toLowerCase() === eq.toLowerCase();
        }
        if ('sellerId' in cond) {
          return row.sellerId === cond.sellerId;
        }
        if ('requestId' in cond) {
          return row.requestId === cond.requestId;
        }
        return true;
      }),
    );
  };

  return {
    $queryRaw: jest.fn(() => Promise.resolve([{ '?column?': 1 }])),
    $disconnect: jest.fn(() => Promise.resolve()),
    user: {
      findUnique: jest.fn(({ where }: { where: { id?: bigint } }) => {
        const user = where.id !== undefined ? users.get(where.id) : undefined;
        return Promise.resolve(user ? buildUser(user) : null);
      }),
      findFirst: jest.fn(({ where }: { where: { id?: bigint } }) => {
        const user = where.id !== undefined ? users.get(where.id) : undefined;
        return Promise.resolve(user ? buildUser(user) : null);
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
        const user = users.get(where.userId);
        if (!user || !user.isPlatformStaff) return Promise.resolve(null);
        return Promise.resolve({
          id: 1n,
          userId: user.id,
          roleId: 1n,
          roleScope: 'platform',
          status: 'active',
          user: {
            isActive: user.isActive,
            mfaEnabled: false,
          },
          role: {
            code: 'super_admin',
            rolePermissions: [{ permission: { code: 'users:read' } }],
          },
        });
      }),
    },
    auditLog: {
      findMany: jest.fn(
        ({
          where,
          skip = 0,
          take = 25,
        }: {
          where?: { AND?: Array<Record<string, unknown>> };
          skip?: number;
          take?: number;
        }) => {
          const matched = filterLogs(where).sort(
            (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
          );
          return Promise.resolve(matched.slice(skip, skip + take));
        },
      ),
      count: jest.fn(({ where }: { where?: { AND?: Array<Record<string, unknown>> } }) =>
        Promise.resolve(filterLogs(where).length),
      ),
      findUnique: jest.fn(({ where }: { where: { id: bigint } }) => {
        const found = auditLogs.find((r) => r.id === where.id);
        return Promise.resolve(found ?? null);
      }),
      create: jest.fn(() => Promise.resolve({ id: 999n })),
    },
  };
}

describe('Admin Audit Logs (e2e)', () => {
  let app: INestApplication | undefined;
  let jwtService: JwtService;
  let config: AppConfigService;

  beforeAll(async () => {
    const prismaMock = createAuditLogsMockPrisma();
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

  it('denies unauthenticated and non-platform users', async () => {
    await request(app!.getHttpServer()).get('/api/v1/admin/audit-logs').expect(401);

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
      .get('/api/v1/admin/audit-logs')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(403);
  });

  it('lists, filters, and fetches audit log detail for platform staff', async () => {
    const superToken = jwtService.sign(
      {
        sub: '1',
        sessionId: '1',
        email: 'super@example.com',
        type: 'access',
        roles: ['super_admin'],
        permissions: ['users:read', 'roles:read'],
      },
      {
        secret: config.jwtAccessSecret,
        issuer: config.jwtIssuer,
        audience: config.jwtAudience,
      },
    );

    const listRes = await request(app!.getHttpServer())
      .get('/api/v1/admin/audit-logs?action=USER_STATUS_UPDATED&entity_type=user')
      .set('Authorization', `Bearer ${superToken}`)
      .expect(200);

    const body = listRes.body as {
      items: Array<{ id: string; action: string; request_id: string | null }>;
      meta: { total: number; page: number; limit: number; total_pages: number };
    };
    expect(body.meta.total).toBe(1);
    expect(body.items[0].action).toBe('USER_STATUS_UPDATED');
    expect(body.items[0].request_id).toBe('req-101');

    const detailRes = await request(app!.getHttpServer())
      .get('/api/v1/admin/audit-logs/101')
      .set('Authorization', `Bearer ${superToken}`)
      .expect(200);

    expect(detailRes.body).toMatchObject({
      id: '101',
      action: 'USER_STATUS_UPDATED',
      old_values: { status: 'active' },
      new_values: { status: 'suspended' },
      user_agent: 'Supertest',
    });

    await request(app!.getHttpServer())
      .get('/api/v1/admin/audit-logs/999999')
      .set('Authorization', `Bearer ${superToken}`)
      .expect(404);
  });
});
