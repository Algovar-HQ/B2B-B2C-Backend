import { jest } from '@jest/globals';
import { type INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { AppConfigService } from '../../src/common/config/app-config.service';
import { PrismaService } from '../../src/database/prisma.service';
import { RedisService } from '../../src/redis/redis.service';

function createCommunicationsMockPrisma() {
  const now = new Date('2026-12-13T00:00:00.000Z');
  let seq = 10n;

  const locales = new Map([
    ['en', { code: 'en', name: 'English', isActive: true, isDefault: true }],
    ['bn', { code: 'bn', name: 'Bengali', isActive: true, isDefault: false }],
  ]);

  const translations: Array<{
    id: bigint;
    entityType: string;
    entityId: bigint;
    locale: string;
    field: string;
    value: string;
    createdAt: Date;
    updatedAt: Date;
  }> = [];

  const templates: Array<{
    id: bigint;
    code: string;
    channel: string;
    locale: string;
    subject: string | null;
    body: string;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
  }> = [];

  const prisma = {
    $queryRaw: jest.fn(() => Promise.resolve([{ '?column?': 1 }])),
    $transaction: jest.fn((cb: unknown) => (cb as (tx: unknown) => Promise<unknown>)(prisma)),
    user: {
      findUnique: jest.fn(({ where }: { where: { id?: bigint } }) => {
        const isAdmin = where.id === 1n;
        return Promise.resolve({
          id: where.id ?? 2n,
          email: isAdmin ? 'super@example.com' : 'seller@example.com',
          phone: null,
          fullName: isAdmin ? 'Super Admin' : 'Seller User',
          avatarUrl: null,
          locale: 'en',
          countryCode: null,
          phoneCountryCode: null,
          timezone: null,
          emailVerifiedAt: now,
          phoneVerifiedAt: null,
          marketingOptIn: false,
          lastLoginAt: null,
          isActive: true,
          mfaEnabled: isAdmin,
          passwordHash: null,
          failedLoginAttempts: 0,
          lockedUntil: null,
          passwordChangedAt: null,
          createdAt: now,
          updatedAt: now,
          userRoles: [
            {
              role: {
                code: isAdmin ? 'super_admin' : 'seller_owner',
                rolePermissions: isAdmin
                  ? [
                      { permission: { code: 'translations:read' } },
                      { permission: { code: 'translations:write' } },
                      { permission: { code: 'notifications:read' } },
                      { permission: { code: 'notifications:write' } },
                    ]
                  : [],
              },
            },
          ],
          platformStaff: isAdmin
            ? {
                id: 1n,
                userId: 1n,
                roleId: 1n,
                roleScope: 'platform',
                status: 'active',
                role: {
                  id: 1n,
                  scope: 'platform',
                  code: 'super_admin',
                  name: 'Super Admin',
                  rolePermissions: [
                    { permission: { code: 'translations:read' } },
                    { permission: { code: 'translations:write' } },
                    { permission: { code: 'notifications:read' } },
                    { permission: { code: 'notifications:write' } },
                  ],
                },
              }
            : null,
        });
      }),
    },
    userSession: {
      findUnique: jest.fn(({ where }: { where: { id: bigint } }) =>
        Promise.resolve({
          id: where.id,
          userId: where.id === 1n ? 1n : 2n,
          revokedAt: null,
          expiresAt: new Date(Date.now() + 600_000),
        }),
      ),
    },
    platformStaff: {
      findUnique: jest.fn(({ where }: { where: { userId?: bigint } }) =>
        where.userId === 1n
          ? Promise.resolve({
              userId: 1n,
              status: 'active',
              user: { isActive: true, mfaEnabled: true },
              role: {
                code: 'super_admin',
                rolePermissions: [
                  { permission: { code: 'translations:read' } },
                  { permission: { code: 'translations:write' } },
                  { permission: { code: 'notifications:read' } },
                  { permission: { code: 'notifications:write' } },
                ],
              },
            })
          : Promise.resolve(null),
      ),
    },
    locale: {
      findUnique: jest.fn(({ where }: { where: { code: string } }) =>
        Promise.resolve(locales.get(where.code) ?? null),
      ),
    },
    translation: {
      count: jest.fn(() => Promise.resolve(translations.length)),
      findMany: jest.fn(() =>
        Promise.resolve(
          translations.map((t) => ({
            ...t,
            localeRef: { name: locales.get(t.locale)?.name ?? t.locale },
          })),
        ),
      ),
      findUnique: jest.fn(({ where }: { where: { id: bigint } }) =>
        Promise.resolve(translations.find((t) => t.id === where.id) ?? null),
      ),
      upsert: jest.fn(
        ({
          where,
          update,
          create,
        }: {
          where: {
            entityType_entityId_locale_field: {
              entityType: string;
              entityId: bigint;
              locale: string;
              field: string;
            };
          };
          update: { value: string };
          create: Omit<(typeof translations)[number], 'id' | 'createdAt' | 'updatedAt'>;
        }) => {
          const key = where.entityType_entityId_locale_field;
          const existing = translations.find(
            (t) =>
              t.entityType === key.entityType &&
              t.entityId === key.entityId &&
              t.locale === key.locale &&
              t.field === key.field,
          );
          if (existing) {
            existing.value = update.value;
            existing.updatedAt = now;
            return Promise.resolve({
              ...existing,
              localeRef: { name: locales.get(existing.locale)?.name ?? existing.locale },
            });
          }
          const created = { id: seq++, ...create, createdAt: now, updatedAt: now };
          translations.push(created);
          return Promise.resolve({
            ...created,
            localeRef: { name: locales.get(created.locale)?.name ?? created.locale },
          });
        },
      ),
      delete: jest.fn(({ where }: { where: { id: bigint } }) => {
        const idx = translations.findIndex((t) => t.id === where.id);
        const [removed] = translations.splice(idx, 1);
        return Promise.resolve(removed);
      }),
    },
    notificationTemplate: {
      count: jest.fn(() => Promise.resolve(templates.length)),
      findMany: jest.fn(() =>
        Promise.resolve(
          templates.map((t) => ({
            ...t,
            localeRef: { name: locales.get(t.locale)?.name ?? t.locale },
          })),
        ),
      ),
      findUnique: jest.fn(
        ({
          where,
        }: {
          where: {
            id?: bigint;
            code_channel_locale?: { code: string; channel: string; locale: string };
          };
        }) =>
          Promise.resolve(
            templates.find(
              (t) =>
                (where.id !== undefined && t.id === where.id) ||
                (where.code_channel_locale !== undefined &&
                  t.code === where.code_channel_locale.code &&
                  t.channel === where.code_channel_locale.channel &&
                  t.locale === where.code_channel_locale.locale),
            ) ?? null,
          ),
      ),
      create: jest.fn(
        ({
          data,
        }: {
          data: Omit<(typeof templates)[number], 'id' | 'createdAt' | 'updatedAt'>;
        }) => {
          const created = { id: seq++, ...data, createdAt: now, updatedAt: now };
          templates.push(created);
          return Promise.resolve({
            ...created,
            localeRef: { name: locales.get(created.locale)?.name ?? created.locale },
          });
        },
      ),
      update: jest.fn(
        ({ where, data }: { where: { id: bigint }; data: Partial<(typeof templates)[number]> }) => {
          const row = templates.find((t) => t.id === where.id)!;
          Object.assign(row, data, { updatedAt: now });
          return Promise.resolve({
            ...row,
            localeRef: { name: locales.get(row.locale)?.name ?? row.locale },
          });
        },
      ),
      delete: jest.fn(({ where }: { where: { id: bigint } }) => {
        const idx = templates.findIndex((t) => t.id === where.id);
        const [removed] = templates.splice(idx, 1);
        return Promise.resolve(removed);
      }),
    },
    auditLog: { create: jest.fn(() => Promise.resolve({})) },
  };

  return prisma;
}

describe('Admin Translations & Notification Templates (e2e)', () => {
  let app: INestApplication;
  let adminToken: string;
  let sellerToken: string;

  beforeAll(async () => {
    const mockPrisma = createCommunicationsMockPrisma();
    const redisStore = new Map<string, string>();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(mockPrisma)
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
    const config = app.get(AppConfigService);
    app.setGlobalPrefix(config.apiPrefix);
    await app.init();

    const jwtService = moduleRef.get(JwtService);
    adminToken = jwtService.sign(
      {
        sub: '1',
        sessionId: '1',
        email: 'super@example.com',
        type: 'access',
        roles: ['super_admin'],
        permissions: [],
      },
      { secret: config.jwtAccessSecret, issuer: config.jwtIssuer, audience: config.jwtAudience },
    );
    sellerToken = jwtService.sign(
      {
        sub: '2',
        sessionId: '2',
        email: 'seller@example.com',
        type: 'access',
        roles: ['seller_owner'],
        permissions: [],
      },
      { secret: config.jwtAccessSecret, issuer: config.jwtIssuer, audience: config.jwtAudience },
    );
  });

  afterAll(async () => {
    await app.close();
  });

  it('blocks non-staff access', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/admin/translations')
      .set('Authorization', `Bearer ${sellerToken}`)
      .expect(403);
  });

  it('upserts, lists, and deletes entity translations', async () => {
    const putRes = await request(app.getHttpServer())
      .put('/api/v1/admin/translations')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        entity_type: 'category',
        entity_id: '1',
        locale: 'bn',
        field: 'name',
        value: 'ইলেকট্রনিক্স',
      })
      .expect(200);
    expect(putRes.body.locale).toBe('bn');

    const listRes = await request(app.getHttpServer())
      .get('/api/v1/admin/translations')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(listRes.body.total).toBe(1);

    await request(app.getHttpServer())
      .delete(`/api/v1/admin/translations/${putRes.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
  });

  it('creates, updates, previews, and deletes notification templates', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/admin/notification-templates')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'order_confirmed',
        channel: 'email',
        locale: 'en',
        subject: 'Order {{order_no}}',
        body: 'Hello {{name}}, order {{order_no}} confirmed.',
      })
      .expect(201);
    const id = createRes.body.id as string;

    const previewRes = await request(app.getHttpServer())
      .post(`/api/v1/admin/notification-templates/${id}/preview`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ variables: { name: 'Alex', order_no: 'ORD-100' } })
      .expect(200);
    expect(previewRes.body.subject).toBe('Order ORD-100');
    expect(previewRes.body.missing_variables).toEqual([]);

    await request(app.getHttpServer())
      .patch(`/api/v1/admin/notification-templates/${id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ is_active: false })
      .expect(200);

    await request(app.getHttpServer())
      .delete(`/api/v1/admin/notification-templates/${id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
  });
});
