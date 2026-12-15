import { jest } from '@jest/globals';
import { type INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { type Prisma } from '@prisma/client';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { AppConfigService } from '../../src/common/config/app-config.service';
import { PrismaService } from '../../src/database/prisma.service';
import { RedisService } from '../../src/redis/redis.service';

function createShippingMockPrisma() {
  const now = new Date('2026-12-13T00:00:00.000Z');
  let seq = 10n;

  const countries = new Map([
    ['US', { code: 'US' }],
    ['DE', { code: 'DE' }],
  ]);
  const currencies = new Map([['USD', { code: 'USD' }]]);
  const carriers: Array<Record<string, unknown>> = [];
  const zones: Array<Record<string, unknown>> = [];
  const zoneAreas: Array<Record<string, unknown>> = [];
  const methods: Array<Record<string, unknown>> = [];
  const methodCountries: Array<Record<string, unknown>> = [];
  const rates: Array<Record<string, unknown>> = [];

  const perms = [
    { permission: { code: 'shipping:read' } },
    { permission: { code: 'shipping:write' } },
  ];

  const prisma = {
    $queryRaw: jest.fn(() => Promise.resolve([{ '?column?': 1 }])),
    $transaction: jest.fn((cb: unknown) => (cb as (tx: unknown) => Promise<unknown>)(prisma)),
    user: {
      findUnique: jest.fn(({ where }: { where: { id?: bigint } }) => {
        const isAdmin = where.id === 1n;
        return Promise.resolve({
          id: where.id ?? 2n,
          email: isAdmin ? 'super@example.com' : 'buyer@example.com',
          phone: null,
          fullName: isAdmin ? 'Super Admin' : 'Buyer One',
          avatarUrl: null,
          locale: 'en',
          countryCode: null,
          phoneCountryCode: null,
          timezone: null,
          isActive: true,
          deletedAt: null,
          emailVerifiedAt: now,
          phoneVerifiedAt: null,
          marketingOptIn: false,
          lastLoginAt: null,
          passwordHash: null,
          failedLoginAttempts: 0,
          lockedUntil: null,
          passwordChangedAt: null,
          mfaEnabled: true,
          createdAt: now,
          updatedAt: now,
          userRoles: [
            {
              role: {
                code: isAdmin ? 'super_admin' : 'customer',
                rolePermissions: isAdmin ? perms : [],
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
                role: { id: 1n, scope: 'platform', code: 'super_admin', rolePermissions: perms },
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
              role: { code: 'super_admin', rolePermissions: perms },
            })
          : Promise.resolve(null),
      ),
    },
    country: {
      findUnique: jest.fn(({ where }: { where: { code: string } }) =>
        Promise.resolve(countries.get(where.code) ?? null),
      ),
      findMany: jest.fn(() => Promise.resolve([...countries.values()])),
    },
    currency: {
      findUnique: jest.fn(({ where }: { where: { code: string } }) =>
        Promise.resolve(currencies.get(where.code) ?? null),
      ),
    },
    carrier: {
      count: jest.fn(() => Promise.resolve(carriers.length)),
      findMany: jest.fn(() => Promise.resolve(carriers)),
      findUnique: jest.fn(({ where }: { where: { id?: bigint; code?: string } }) =>
        Promise.resolve(
          carriers.find(
            (c) =>
              (where.id !== undefined && c.id === where.id) ||
              (where.code !== undefined && c.code === where.code),
          ) ?? null,
        ),
      ),
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        const created = {
          id: seq++,
          ...data,
          createdAt: now,
          updatedAt: now,
          _count: { shippingMethods: 0 },
        };
        carriers.push(created);
        return Promise.resolve(created);
      }),
    },
    shippingZone: {
      count: jest.fn(() => Promise.resolve(zones.length)),
      findMany: jest.fn(() => Promise.resolve(zones)),
      findUnique: jest.fn(({ where }: { where: { id: bigint } }) =>
        Promise.resolve(zones.find((z) => z.id === where.id) ?? null),
      ),
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        const created = {
          id: seq++,
          ...data,
          createdAt: now,
          updatedAt: now,
          areas: [],
          _count: { shippingRates: 0 },
        };
        zones.push(created);
        return Promise.resolve(created);
      }),
    },
    shippingZoneArea: {
      deleteMany: jest.fn(() => {
        zoneAreas.length = 0;
        return Promise.resolve({ count: 0 });
      }),
      createMany: jest.fn(({ data }: { data: Array<Record<string, unknown>> }) => {
        for (const item of data) {
          zoneAreas.push({ id: seq++, ...item, createdAt: now });
        }
        return Promise.resolve({ count: data.length });
      }),
      findMany: jest.fn(() => Promise.resolve(zoneAreas)),
    },
    shippingMethod: {
      count: jest.fn(() => Promise.resolve(methods.length)),
      findMany: jest.fn(() => Promise.resolve(methods)),
      findFirst: jest.fn(({ where }: { where: { id: bigint } }) =>
        Promise.resolve(methods.find((m) => m.id === where.id) ?? null),
      ),
      findUniqueOrThrow: jest.fn(({ where }: { where: { id: bigint } }) => {
        const m = methods.find((row) => row.id === where.id)!;
        return Promise.resolve({ ...m, countries: [...methodCountries] });
      }),
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        const created = {
          id: seq++,
          ...data,
          createdAt: now,
          updatedAt: now,
          carrier: { name: 'DHL Express' },
          countries: [],
          _count: { rates: 0 },
        };
        methods.push(created);
        return Promise.resolve(created);
      }),
    },
    shippingMethodCountry: {
      deleteMany: jest.fn(() => {
        methodCountries.length = 0;
        return Promise.resolve({ count: 0 });
      }),
      createMany: jest.fn(({ data }: { data: Array<Record<string, unknown>> }) => {
        for (const item of data) {
          methodCountries.push({ ...item, createdAt: now });
        }
        return Promise.resolve({ count: data.length });
      }),
    },
    shippingRate: {
      count: jest.fn(() => Promise.resolve(rates.length)),
      findMany: jest.fn(() => Promise.resolve(rates)),
      findUnique: jest.fn(() => Promise.resolve(null)),
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        const created = {
          id: seq++,
          ...data,
          baseFee: data.baseFee as Prisma.Decimal,
          feePerKg: data.feePerKg as Prisma.Decimal,
          freeShippingMinAmount: (data.freeShippingMinAmount as Prisma.Decimal | null) ?? null,
          createdAt: now,
          shippingMethod: { name: 'Global Express' },
          zone: { name: 'North America & EU' },
        };
        rates.push(created);
        return Promise.resolve(created);
      }),
    },
    auditLog: { create: jest.fn(() => Promise.resolve({ id: 1n })) },
  };

  return prisma;
}

describe('Admin Shipping & Carriers (e2e)', () => {
  let app: INestApplication | undefined;
  let adminToken = '';
  let buyerToken = '';

  beforeAll(async () => {
    const prismaMock = createShippingMockPrisma();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .overrideProvider(RedisService)
      .useValue({
        onModuleInit: jest.fn(),
        onModuleDestroy: jest.fn(),
        isAvailable: () => false,
        checkConnection: jest.fn(() => Promise.resolve({ status: 'up' as const, latencyMs: 1 })),
        getJson: jest.fn(() => Promise.resolve(null)),
        setJson: jest.fn(() => Promise.resolve()),
        del: jest.fn(() => Promise.resolve()),
        incrWithTtl: jest.fn(() => Promise.resolve({ count: 1, ttlSeconds: 60 })),
      })
      .compile();

    app = moduleRef.createNestApplication();
    const config = app.get(AppConfigService);
    app.setGlobalPrefix(config.apiPrefix);
    await app.init();

    const jwt = app.get(JwtService);
    adminToken = jwt.sign(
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
    buyerToken = jwt.sign(
      {
        sub: '2',
        sessionId: '2',
        email: 'buyer@example.com',
        type: 'access',
        roles: ['customer'],
        permissions: [],
      },
      { secret: config.jwtAccessSecret, issuer: config.jwtIssuer, audience: config.jwtAudience },
    );
  });

  afterAll(async () => {
    await app?.close();
  });

  it('creates carrier, zone + areas, platform shipping method + countries, and rate', async () => {
    await request(app!.getHttpServer())
      .get('/api/v1/admin/carriers')
      .set('Authorization', `Bearer ${buyerToken}`)
      .expect(403);

    const carrierRes = await request(app!.getHttpServer())
      .post('/api/v1/admin/carriers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ code: 'dhl_express', name: 'DHL Express' })
      .expect(201);
    const carrierId = carrierRes.body.id as string;

    const zoneRes = await request(app!.getHttpServer())
      .post('/api/v1/admin/shipping-zones')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'North America & EU', country_code: 'US' })
      .expect(201);
    const zoneId = zoneRes.body.id as string;

    await request(app!.getHttpServer())
      .put(`/api/v1/admin/shipping-zones/${zoneId}/areas`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        items: [
          { country_code: 'US', region: 'CA' },
          { country_code: 'DE', region: null },
        ],
      })
      .expect(200);

    const methodRes = await request(app!.getHttpServer())
      .post('/api/v1/admin/shipping-methods')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        carrier_id: carrierId,
        name: 'Global Express',
        type: 'courier',
        supports_cod: false,
      })
      .expect(201);
    const methodId = methodRes.body.id as string;

    await request(app!.getHttpServer())
      .put(`/api/v1/admin/shipping-methods/${methodId}/countries`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        items: [
          { country_code: 'US', is_active: true },
          { country_code: 'DE', is_active: true },
        ],
      })
      .expect(200);

    const rateRes = await request(app!.getHttpServer())
      .post('/api/v1/admin/shipping-rates')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        shipping_method_id: methodId,
        zone_id: zoneId,
        currency_code: 'USD',
        base_fee: 20,
        fee_per_kg: 3.5,
        free_shipping_min_amount: 250,
        min_days: 2,
        max_days: 4,
      })
      .expect(201);
    expect(rateRes.body.currency_code).toBe('USD');
  });
});
