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

function createFxTaxMockPrisma() {
  const currencies = new Map([
    ['USD', { code: 'USD' }],
    ['EUR', { code: 'EUR' }],
  ]);
  const countries = new Map([['US', { code: 'US' }]]);
  const exchangeRates: Array<{
    id: bigint;
    baseCurrencyCode: string;
    quoteCurrencyCode: string;
    rate: Prisma.Decimal;
    effectiveAt: Date;
    source: string | null;
    createdAt: Date;
  }> = [];
  const taxCategories = [
    {
      id: 1n,
      code: 'standard',
      name: 'Standard Rate',
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ];
  const jurisdictions: Array<{
    id: bigint;
    countryCode: string;
    regionId: bigint | null;
    code: string;
    name: string;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
  }> = [];
  const taxRates: Array<{
    id: bigint;
    taxCategoryId: bigint;
    countryCode: string;
    jurisdictionId: bigint;
    taxType: string;
    rate: Prisma.Decimal;
    isInclusive: boolean;
    reverseCharge: boolean;
    validFrom: Date;
    validTo: Date | null;
    isActive: boolean;
    createdAt: Date;
  }> = [];
  let seq = 1n;

  const superUser = {
    id: 1n,
    email: 'super@example.com',
    phone: null,
    fullName: 'Super Admin',
    isActive: true,
    deletedAt: null,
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
        userId: 1n,
        roleId: 1n,
        role: {
          id: 1n,
          scope: 'platform',
          code: 'super_admin',
          name: 'Super Admin',
          rolePermissions: [
            { permission: { code: 'roles:read' } },
            { permission: { code: 'roles:write' } },
            { permission: { code: 'fx_tax:read' } },
            { permission: { code: 'fx_tax:write' } },
          ],
        },
      },
    ],
    platformStaff: {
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
          { permission: { code: 'roles:read' } },
          { permission: { code: 'roles:write' } },
          { permission: { code: 'fx_tax:read' } },
          { permission: { code: 'fx_tax:write' } },
        ],
      },
    },
  };

  const prismaMock = {
    $queryRaw: jest.fn(() => Promise.resolve([{ '?column?': 1 }])),
    $disconnect: jest.fn(() => Promise.resolve()),
    $transaction: jest.fn((cb: unknown) => (cb as (tx: unknown) => Promise<unknown>)(prismaMock)),
    user: {
      findUnique: jest.fn(({ where }: { where: { id?: bigint } }) =>
        Promise.resolve(where.id === 1n ? superUser : null),
      ),
    },
    userSession: {
      findUnique: jest.fn(({ where }: { where: { id: bigint } }) =>
        Promise.resolve({
          id: where.id,
          userId: 1n,
          revokedAt: null,
          expiresAt: new Date(Date.now() + 600_000),
        }),
      ),
    },
    platformStaff: {
      findUnique: jest.fn(() =>
        Promise.resolve({
          id: 1n,
          userId: 1n,
          roleId: 1n,
          roleScope: 'platform',
          status: 'active',
          user: { isActive: true, mfaEnabled: false },
          role: {
            code: 'super_admin',
            rolePermissions: [
              { permission: { code: 'roles:read' } },
              { permission: { code: 'roles:write' } },
              { permission: { code: 'fx_tax:read' } },
              { permission: { code: 'fx_tax:write' } },
            ],
          },
        }),
      ),
    },
    currency: {
      findUnique: jest.fn(({ where }: { where: { code: string } }) =>
        Promise.resolve(currencies.get(where.code) ?? null),
      ),
    },
    country: {
      findUnique: jest.fn(({ where }: { where: { code: string } }) =>
        Promise.resolve(countries.get(where.code) ?? null),
      ),
    },
    countryRegion: {
      findUnique: jest.fn(() => Promise.resolve(null)),
    },
    exchangeRate: {
      findMany: jest.fn(() => Promise.resolve([...exchangeRates])),
      findUnique: jest.fn(() => Promise.resolve(null)),
      create: jest.fn(
        ({ data }: { data: Omit<(typeof exchangeRates)[number], 'id' | 'createdAt'> }) => {
          const created = { id: seq++, ...data, createdAt: new Date() };
          exchangeRates.push(created);
          return Promise.resolve(created);
        },
      ),
    },
    taxCategory: {
      findMany: jest.fn(() => Promise.resolve([...taxCategories])),
      findUnique: jest.fn(({ where }: { where: { id?: bigint; code?: string } }) =>
        Promise.resolve(
          taxCategories.find(
            (c) =>
              (where.id !== undefined && c.id === where.id) ||
              (where.code !== undefined && c.code === where.code),
          ) ?? null,
        ),
      ),
      create: jest.fn(({ data }: { data: { code: string; name: string } }) => {
        const now = new Date();
        const created = { id: seq++, ...data, createdAt: now, updatedAt: now };
        taxCategories.push(created);
        return Promise.resolve(created);
      }),
      update: jest.fn(),
    },
    taxJurisdiction: {
      findMany: jest.fn(() => Promise.resolve([...jurisdictions])),
      findUnique: jest.fn(
        ({
          where,
        }: {
          where: { id?: bigint; countryCode_code?: { countryCode: string; code: string } };
        }) =>
          Promise.resolve(
            jurisdictions.find(
              (j) =>
                (where.id !== undefined && j.id === where.id) ||
                (where.countryCode_code !== undefined &&
                  j.countryCode === where.countryCode_code.countryCode &&
                  j.code === where.countryCode_code.code),
            ) ?? null,
          ),
      ),
      create: jest.fn(
        ({
          data,
        }: {
          data: Omit<(typeof jurisdictions)[number], 'id' | 'createdAt' | 'updatedAt'>;
        }) => {
          const now = new Date();
          const created = { id: seq++, ...data, createdAt: now, updatedAt: now };
          jurisdictions.push(created);
          return Promise.resolve(created);
        },
      ),
      update: jest.fn(),
    },
    taxRate: {
      findMany: jest.fn(() =>
        Promise.resolve(
          taxRates.map((r) => ({
            ...r,
            taxCategory: {
              code: taxCategories.find((c) => c.id === r.taxCategoryId)?.code ?? 'standard',
            },
            jurisdiction: {
              code: jurisdictions.find((j) => j.id === r.jurisdictionId)?.code ?? 'US-FED',
            },
          })),
        ),
      ),
      findUnique: jest.fn(() => Promise.resolve(null)),
      create: jest.fn(({ data }: { data: Omit<(typeof taxRates)[number], 'id' | 'createdAt'> }) => {
        const created = { id: seq++, ...data, createdAt: new Date() };
        taxRates.push(created);
        return Promise.resolve({
          ...created,
          taxCategory: {
            code: taxCategories.find((c) => c.id === created.taxCategoryId)?.code ?? 'standard',
          },
          jurisdiction: {
            code: jurisdictions.find((j) => j.id === created.jurisdictionId)?.code ?? 'US-FED',
          },
        });
      }),
      update: jest.fn(),
    },
    auditLog: {
      create: jest.fn(() => Promise.resolve({ id: 1n })),
    },
  };

  return prismaMock;
}

describe('Admin FX & Tax (e2e)', () => {
  let app: INestApplication | undefined;
  let token: string;

  beforeAll(async () => {
    const prismaMock = createFxTaxMockPrisma();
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
    const config = app.get(AppConfigService);
    app.setGlobalPrefix(config.apiPrefix);
    await app.init();

    const jwtService = moduleRef.get(JwtService);
    token = jwtService.sign(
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
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  it('creates FX rates, tax jurisdictions, and tax rates', async () => {
    await request(app!.getHttpServer()).get('/api/v1/admin/exchange-rates').expect(401);

    const fxRes = await request(app!.getHttpServer())
      .post('/api/v1/admin/exchange-rates')
      .set('Authorization', `Bearer ${token}`)
      .send({
        base_currency_code: 'USD',
        quote_currency_code: 'EUR',
        rate: 0.92,
        source: 'ECB',
      })
      .expect(201);
    expect(fxRes.body.quote_currency_code).toBe('EUR');

    const jurRes = await request(app!.getHttpServer())
      .post('/api/v1/admin/tax-jurisdictions')
      .set('Authorization', `Bearer ${token}`)
      .send({ country_code: 'US', code: 'US-FED', name: 'US Federal' })
      .expect(201);
    const jurId = (jurRes.body as { id: string }).id;

    const rateRes = await request(app!.getHttpServer())
      .post('/api/v1/admin/tax-rates')
      .set('Authorization', `Bearer ${token}`)
      .send({
        tax_category_id: '1',
        jurisdiction_id: jurId,
        tax_type: 'SALES_TAX',
        rate: 0.08,
        valid_from: '2026-01-01',
      })
      .expect(201);
    expect(rateRes.body.country_code).toBe('US');
  });
});
