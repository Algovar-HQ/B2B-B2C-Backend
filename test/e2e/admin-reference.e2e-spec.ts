import { jest } from '@jest/globals';
import { type INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { AppConfigService } from '../../src/common/config/app-config.service';
import { PrismaService } from '../../src/database/prisma.service';
import { RedisService } from '../../src/redis/redis.service';

function createReferenceMockPrisma() {
  const currencies = [
    {
      code: 'USD',
      name: 'US Dollar',
      symbol: '$',
      minorUnit: 2,
      isBase: true,
      isActive: true,
      createdAt: new Date(),
    },
  ];
  const locales = [{ code: 'en', name: 'English', isActive: true, isDefault: true }];
  const countries = [
    {
      code: 'US',
      name: 'United States',
      defaultCurrencyCode: 'USD',
      defaultLocale: 'en',
      phoneCode: '+1',
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ];
  const regions: Array<{
    id: bigint;
    countryCode: string;
    code: string;
    name: string;
    kind: string;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
  }> = [];
  let regionSeq = 1n;
  const units = [{ code: 'pcs', name: 'Pieces', allowsFraction: false, createdAt: new Date() }];
  const docTypes = [
    {
      code: 'seller_trade_license',
      name: 'Trade License',
      appliesTo: 'seller',
      countryCode: null,
      isRequired: true,
      hasExpiry: true,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ];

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
            { permission: { code: 'reference:read' } },
            { permission: { code: 'reference:write' } },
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
          { permission: { code: 'reference:read' } },
          { permission: { code: 'reference:write' } },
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
              { permission: { code: 'reference:read' } },
              { permission: { code: 'reference:write' } },
            ],
          },
        }),
      ),
    },
    currency: {
      findMany: jest.fn(() => Promise.resolve([...currencies])),
      findUnique: jest.fn(({ where }: { where: { code: string } }) =>
        Promise.resolve(currencies.find((c) => c.code === where.code) ?? null),
      ),
      updateMany: jest.fn(() => {
        for (const c of currencies) c.isBase = false;
        return Promise.resolve({ count: currencies.length });
      }),
      create: jest.fn(({ data }: { data: (typeof currencies)[number] }) => {
        const created = { ...data, createdAt: new Date() };
        currencies.push(created);
        return Promise.resolve(created);
      }),
      update: jest.fn(),
    },
    locale: {
      findUnique: jest.fn(({ where }: { where: { code: string } }) =>
        Promise.resolve(locales.find((l) => l.code === where.code) ?? null),
      ),
    },
    country: {
      findMany: jest.fn(() => Promise.resolve([...countries])),
      findUnique: jest.fn(({ where }: { where: { code: string } }) =>
        Promise.resolve(countries.find((c) => c.code === where.code) ?? null),
      ),
      create: jest.fn(
        ({ data }: { data: Omit<(typeof countries)[number], 'createdAt' | 'updatedAt'> }) => {
          const now = new Date();
          const created = { ...data, createdAt: now, updatedAt: now };
          countries.push(created);
          return Promise.resolve(created);
        },
      ),
      update: jest.fn(),
    },
    countryRegion: {
      findMany: jest.fn(({ where }: { where: { countryCode: string } }) =>
        Promise.resolve(regions.filter((r) => r.countryCode === where.countryCode)),
      ),
      findUnique: jest.fn(
        ({
          where,
        }: {
          where: { id?: bigint; countryCode_code?: { countryCode: string; code: string } };
        }) =>
          Promise.resolve(
            regions.find(
              (r) =>
                (where.id !== undefined && r.id === where.id) ||
                (where.countryCode_code !== undefined &&
                  r.countryCode === where.countryCode_code.countryCode &&
                  r.code === where.countryCode_code.code),
            ) ?? null,
          ),
      ),
      create: jest.fn(
        ({ data }: { data: Omit<(typeof regions)[number], 'id' | 'createdAt' | 'updatedAt'> }) => {
          const now = new Date();
          const created = { id: regionSeq++, ...data, createdAt: now, updatedAt: now };
          regions.push(created);
          return Promise.resolve(created);
        },
      ),
      update: jest.fn(),
    },
    unit: {
      findMany: jest.fn(() => Promise.resolve([...units])),
      findUnique: jest.fn(({ where }: { where: { code: string } }) =>
        Promise.resolve(units.find((u) => u.code === where.code) ?? null),
      ),
      create: jest.fn(({ data }: { data: Omit<(typeof units)[number], 'createdAt'> }) => {
        const created = { ...data, createdAt: new Date() };
        units.push(created);
        return Promise.resolve(created);
      }),
      update: jest.fn(),
    },
    documentType: {
      findMany: jest.fn(() => Promise.resolve([...docTypes])),
      findUnique: jest.fn(({ where }: { where: { code: string } }) =>
        Promise.resolve(docTypes.find((d) => d.code === where.code) ?? null),
      ),
      create: jest.fn(
        ({ data }: { data: Omit<(typeof docTypes)[number], 'createdAt' | 'updatedAt'> }) => {
          const now = new Date();
          const created = { ...data, createdAt: now, updatedAt: now };
          docTypes.push(created);
          return Promise.resolve(created);
        },
      ),
      update: jest.fn(),
    },
    auditLog: {
      create: jest.fn(() => Promise.resolve({ id: 1n })),
    },
  };

  return prismaMock;
}

describe('Admin Reference Data (e2e)', () => {
  let app: INestApplication | undefined;
  let token: string;

  beforeAll(async () => {
    const prismaMock = createReferenceMockPrisma();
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

  it('creates and lists currencies, countries, regions, units, and document types', async () => {
    await request(app!.getHttpServer()).get('/api/v1/admin/currencies').expect(401);

    const eurRes = await request(app!.getHttpServer())
      .post('/api/v1/admin/currencies')
      .set('Authorization', `Bearer ${token}`)
      .send({ code: 'EUR', name: 'Euro', symbol: '€', minor_unit: 2, is_base: false })
      .expect(201);
    expect(eurRes.body.code).toBe('EUR');

    const regionRes = await request(app!.getHttpServer())
      .post('/api/v1/admin/countries/US/regions')
      .set('Authorization', `Bearer ${token}`)
      .send({ code: 'NY', name: 'New York', kind: 'state' })
      .expect(201);
    expect(regionRes.body.code).toBe('NY');

    const unitRes = await request(app!.getHttpServer())
      .post('/api/v1/admin/units')
      .set('Authorization', `Bearer ${token}`)
      .send({ code: 'pallet', name: 'Pallets', allows_fraction: false })
      .expect(201);
    expect(unitRes.body.code).toBe('pallet');

    const docRes = await request(app!.getHttpServer())
      .post('/api/v1/admin/document-types')
      .set('Authorization', `Bearer ${token}`)
      .send({ code: 'vat_cert', name: 'VAT Certificate', applies_to: 'company', is_required: true })
      .expect(201);
    expect(docRes.body.code).toBe('vat_cert');
  });
});
