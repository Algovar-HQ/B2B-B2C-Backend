import { jest } from '@jest/globals';
import { type INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import * as argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { type App } from 'supertest/types';
import { AppModule } from '../../src/app.module';
import { AppConfigService } from '../../src/common/config/app-config.service';
import { PrismaService } from '../../src/database/prisma.service';
import { EmailService } from '../../src/modules/notifications/email.service';
import { SmsService } from '../../src/modules/notifications/sms.service';
import { RedisService } from '../../src/redis/redis.service';

interface MockUser {
  id: bigint;
  email: string | null;
  phone: string | null;
  emailVerifiedAt: Date | null;
  phoneVerifiedAt: Date | null;
  passwordHash: string | null;
  fullName: string;
  avatarUrl: string | null;
  locale: string;
  mfaEnabled: boolean;
  mfaSecret: string | null;
  referralCode: string | null;
  referredByUserId: bigint | null;
  marketingOptIn: boolean;
  termsAcceptedAt: Date | null;
  lastLoginAt: Date | null;
  failedLoginAttempts: number;
  lockedUntil: Date | null;
  passwordChangedAt: Date | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  roles: string[];
  permissions: string[];
}

function createCatalogPricingMock() {
  let userSeq = 1n;
  let sessionSeq = 1n;
  let catSeq = 1n;
  let attrSeq = 1n;
  let optSeq = 1n;
  let fxSeq = 1n;

  const users: MockUser[] = [];
  const sessions: Array<Record<string, unknown>> = [];
  const companies: Array<{ id: bigint; createdByUserId: bigint; verificationStatus: string }> = [];
  const categories: Array<Record<string, unknown>> = [
    {
      id: 1n,
      parentId: null,
      name: 'Safety & PPE',
      slug: 'safety-ppe',
      sortOrder: 0,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      id: 2n,
      parentId: 1n,
      name: 'Helmets',
      slug: 'helmets',
      sortOrder: 0,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ];
  const attributes: Array<Record<string, unknown>> = [
    {
      id: 1n,
      code: 'color',
      name: 'Color',
      inputType: 'select',
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ];
  const attributeOptions: Array<Record<string, unknown>> = [
    { id: 1n, attributeId: 1n, value: 'Yellow', sortOrder: 0, createdAt: new Date() },
    { id: 2n, attributeId: 1n, value: 'White', sortOrder: 1, createdAt: new Date() },
  ];
  const categoryAttributes: Array<Record<string, unknown>> = [
    {
      categoryId: 2n,
      attributeId: 1n,
      isRequired: true,
      isVariantAxis: true,
      isFilterable: true,
      sortOrder: 0,
    },
  ];
  const currencies = [
    { code: 'USD', name: 'US Dollar', symbol: '$', minorUnit: 2, isBase: false, isActive: true },
    {
      code: 'BDT',
      name: 'Bangladeshi Taka',
      symbol: '৳',
      minorUnit: 2,
      isBase: true,
      isActive: true,
    },
  ];
  const units = [{ code: 'pcs', name: 'Piece', allowsFraction: false }];
  const taxCategories = [{ id: 1n, code: 'standard', name: 'Standard Rate' }];
  const exchangeRates: Array<Record<string, unknown>> = [
    {
      id: 1n,
      baseCurrencyCode: 'USD',
      quoteCurrencyCode: 'BDT',
      rate: '120.500000',
      effectiveAt: new Date('2026-12-01T00:00:00.000Z'),
      source: 'test_seed',
      createdAt: new Date(),
    },
  ];
  const listingVariants: Array<Record<string, unknown>> = [
    {
      id: 101n,
      isActive: true,
      taxInclusive: false,
      retailPrice: '160.0000',
      compareAtPrice: '200.0000',
      wholesalePrice: '146.0000',
      minOrderQty: '1.000',
      maxOrderQty: null,
      orderIncrement: '1.000',
      listing: {
        status: 'approved',
        visibility: 'public',
        sellsB2c: true,
        sellsB2b: true,
        seller: { verificationStatus: 'approved' },
      },
      unit: { code: 'pcs', allowsFraction: false },
      currency: { code: 'USD', minorUnit: 2 },
      priceTiers: [
        { minQty: '1.000', unitPrice: '146.0000', currencyCode: 'USD' },
        { minQty: '5.000', unitPrice: '137.0000', currencyCode: 'USD' },
        { minQty: '20.000', unitPrice: '128.0000', currencyCode: 'USD' },
      ],
    },
    {
      id: 102n,
      isActive: true,
      taxInclusive: false,
      retailPrice: '90.0000',
      compareAtPrice: null,
      wholesalePrice: '75.0000',
      minOrderQty: '1.000',
      maxOrderQty: null,
      orderIncrement: '1.000',
      listing: {
        status: 'approved',
        visibility: 'private',
        sellsB2c: true,
        sellsB2b: true,
        seller: { verificationStatus: 'approved' },
      },
      unit: { code: 'pcs', allowsFraction: false },
      currency: { code: 'USD', minorUnit: 2 },
      priceTiers: [],
    },
  ];
  const priceListItems: Array<Record<string, unknown>> = [
    {
      listingVariantId: 103n,
      currencyCode: 'USD',
      minQty: '1.000',
      unitPrice: '115.0000',
      priceListBySeller: { id: 1n, priority: 10, companies: [{ companyId: 1n }] },
    },
  ];
  listingVariants.push({
    id: 103n,
    isActive: true,
    taxInclusive: false,
    retailPrice: '150.0000',
    compareAtPrice: null,
    wholesalePrice: '140.0000',
    minOrderQty: '1.000',
    maxOrderQty: null,
    orderIncrement: '1.000',
    listing: {
      status: 'approved',
      visibility: 'public',
      sellsB2c: true,
      sellsB2b: true,
      seller: { verificationStatus: 'approved' },
    },
    unit: { code: 'pcs', allowsFraction: false },
    currency: { code: 'USD', minorUnit: 2 },
    priceTiers: [{ minQty: '1.000', unitPrice: '140.0000', currencyCode: 'USD' }],
  });

  const buildUserWithAccess = (u: MockUser) => ({
    ...u,
    userRoles: u.roles.map((code, idx) => ({
      userId: u.id,
      roleId: BigInt(idx + 1),
      role: {
        id: BigInt(idx + 1),
        scope: code === 'platform_admin' ? 'platform' : 'company',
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
      findUnique: jest.fn(({ where }: { where: { id?: bigint; email?: string } }) => {
        const found = users.find(
          (u) =>
            (where.id !== undefined && u.id === where.id) ||
            (where.email !== undefined && u.email === where.email),
        );
        return Promise.resolve(found ? buildUserWithAccess(found) : null);
      }),
      update: jest.fn(
        ({ where, data }: { where: { id: bigint }; data: Record<string, unknown> }) => {
          const found = users.find((u) => u.id === where.id);
          if (!found) return Promise.reject(new Error('User not found'));
          Object.assign(found, data, { updatedAt: new Date() });
          return Promise.resolve(buildUserWithAccess(found));
        },
      ),
    },
    userSession: {
      findUnique: jest.fn(({ where }: { where: { id: bigint } }) =>
        Promise.resolve(sessions.find((s) => s.id === where.id) ?? null),
      ),
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        const created = {
          id: sessionSeq++,
          userId: data.userId,
          tokenFamily: data.tokenFamily,
          refreshTokenHash: data.refreshTokenHash,
          replacedBySessionId: null,
          ipAddress: data.ipAddress ?? null,
          userAgent: data.userAgent ?? null,
          lastUsedAt: data.lastUsedAt ?? null,
          expiresAt: data.expiresAt,
          revokedAt: null,
          revokedReason: null,
          createdAt: new Date(),
        };
        sessions.push(created);
        return Promise.resolve(created);
      }),
      update: jest.fn(
        ({ where, data }: { where: { id: bigint }; data: Record<string, unknown> }) => {
          const found = sessions.find((s) => s.id === where.id);
          if (!found) return Promise.reject(new Error('Session not found'));
          Object.assign(found, data);
          return Promise.resolve(found);
        },
      ),
    },
    company: {
      findUnique: jest.fn(({ where }: { where: { createdByUserId: bigint } }) =>
        Promise.resolve(companies.find((c) => c.createdByUserId === where.createdByUserId) ?? null),
      ),
    },
    category: {
      findMany: jest.fn(({ where }: { where?: { isActive?: boolean } }) =>
        Promise.resolve(
          where?.isActive !== undefined
            ? categories.filter((c) => c.isActive === where.isActive)
            : categories,
        ),
      ),
      findUnique: jest.fn(({ where }: { where: { id?: bigint; slug?: string } }) => {
        const found = categories.find(
          (c) =>
            (where.id !== undefined && c.id === where.id) ||
            (where.slug !== undefined && c.slug === where.slug),
        );
        if (!found) return Promise.resolve(null);
        return Promise.resolve({
          ...found,
          children: categories.filter((c) => c.parentId === found.id && c.isActive),
          categoryAttributes: categoryAttributes
            .filter((ca) => ca.categoryId === found.id)
            .map((ca) => {
              const attr = attributes.find((a) => a.id === ca.attributeId)!;
              return {
                ...ca,
                attribute: {
                  ...attr,
                  options: attributeOptions.filter((o) => o.attributeId === attr.id),
                },
              };
            }),
        });
      }),
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        const now = new Date();
        const created = {
          id: catSeq++,
          parentId: data.parentId ?? null,
          name: data.name,
          slug: data.slug,
          sortOrder: data.sortOrder ?? 0,
          isActive: data.isActive ?? true,
          createdAt: now,
          updatedAt: now,
        };
        categories.push(created);
        return Promise.resolve(created);
      }),
    },
    attribute: {
      findMany: jest.fn(({ where }: { where?: { id?: { in: bigint[] } } }) => {
        const list = where?.id?.in
          ? attributes.filter((a) => where.id!.in.includes(a.id as bigint))
          : attributes;
        return Promise.resolve(
          list.map((a) => ({
            ...a,
            options: attributeOptions.filter((o) => o.attributeId === a.id),
          })),
        );
      }),
      create: jest.fn(
        ({
          data,
        }: {
          data: {
            code: string;
            name: string;
            inputType: string;
            options?: { create: Array<{ value: string; sortOrder: number }> };
          };
        }) => {
          const now = new Date();
          const attr = {
            id: attrSeq++,
            code: data.code,
            name: data.name,
            inputType: data.inputType,
            createdAt: now,
            updatedAt: now,
          };
          attributes.push(attr);
          const createdOpts = (data.options?.create ?? []).map((o) => {
            const opt = {
              id: optSeq++,
              attributeId: attr.id,
              value: o.value,
              sortOrder: o.sortOrder,
              createdAt: now,
            };
            attributeOptions.push(opt);
            return opt;
          });
          return Promise.resolve({ ...attr, options: createdOpts });
        },
      ),
    },
    categoryAttribute: {
      deleteMany: jest.fn(({ where }: { where: { categoryId: bigint } }) => {
        for (let i = categoryAttributes.length - 1; i >= 0; i -= 1) {
          if (categoryAttributes[i].categoryId === where.categoryId) {
            categoryAttributes.splice(i, 1);
          }
        }
        return Promise.resolve({ count: 0 });
      }),
      createMany: jest.fn(({ data }: { data: Array<Record<string, unknown>> }) => {
        for (const item of data) {
          categoryAttributes.push({ ...item, createdAt: new Date() });
        }
        return Promise.resolve({ count: data.length });
      }),
      findMany: jest.fn(({ where }: { where: { categoryId: bigint } }) =>
        Promise.resolve(
          categoryAttributes
            .filter((ca) => ca.categoryId === where.categoryId)
            .map((ca) => {
              const attr = attributes.find((a) => a.id === ca.attributeId)!;
              return {
                ...ca,
                attribute: {
                  ...attr,
                  options: attributeOptions.filter((o) => o.attributeId === attr.id),
                },
              };
            }),
        ),
      ),
    },
    unit: {
      findMany: jest.fn(() => Promise.resolve(units)),
    },
    taxCategory: {
      findMany: jest.fn(() => Promise.resolve(taxCategories)),
    },
    currency: {
      findMany: jest.fn(({ where }: { where?: { code?: { in: string[] } } }) =>
        Promise.resolve(
          where?.code?.in ? currencies.filter((c) => where.code!.in.includes(c.code)) : currencies,
        ),
      ),
      findUnique: jest.fn(({ where }: { where: { code: string } }) =>
        Promise.resolve(currencies.find((c) => c.code === where.code) ?? null),
      ),
    },
    exchangeRate: {
      findMany: jest.fn(
        ({
          where,
        }: {
          where?: { baseCurrencyCode?: string | { in: string[] }; quoteCurrencyCode?: string };
        }) => {
          const matches = exchangeRates.filter((r) => {
            if (where?.quoteCurrencyCode && r.quoteCurrencyCode !== where.quoteCurrencyCode) {
              return false;
            }
            if (typeof where?.baseCurrencyCode === 'string') {
              return r.baseCurrencyCode === where.baseCurrencyCode;
            }
            if (
              where?.baseCurrencyCode &&
              typeof where.baseCurrencyCode === 'object' &&
              'in' in where.baseCurrencyCode
            ) {
              return where.baseCurrencyCode.in.includes(r.baseCurrencyCode as string);
            }
            return true;
          });
          return Promise.resolve(matches);
        },
      ),
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        const created = {
          id: fxSeq++,
          baseCurrencyCode: data.baseCurrencyCode,
          quoteCurrencyCode: data.quoteCurrencyCode,
          rate: data.rate,
          effectiveAt: data.effectiveAt ?? new Date(),
          source: data.source ?? null,
          createdAt: new Date(),
        };
        exchangeRates.push(created);
        return Promise.resolve(created);
      }),
    },
    listingVariant: {
      findMany: jest.fn(({ where }: { where: { id: { in: bigint[] } } }) =>
        Promise.resolve(listingVariants.filter((lv) => where.id.in.includes(lv.id as bigint))),
      ),
    },
    priceListItem: {
      findMany: jest.fn(({ where }: { where: { listingVariantId: { in: bigint[] } } }) =>
        Promise.resolve(
          priceListItems.filter((item) =>
            where.listingVariantId.in.includes(item.listingVariantId as bigint),
          ),
        ),
      ),
    },
    auditLog: {
      create: jest.fn(() => Promise.resolve({ id: 1n })),
    },
    $transaction: jest.fn((arg: unknown) => {
      if (typeof arg === 'function') {
        return (arg as (tx: unknown) => Promise<unknown>)(client);
      }
      return Array.isArray(arg) ? Promise.all(arg as Promise<unknown>[]) : Promise.resolve(arg);
    }),
    seedTestUsers: async () => {
      const hash = await argon2.hash('Password123!', { type: argon2.argon2id });
      users.push({
        id: userSeq++,
        email: 'admin@example.com',
        phone: null,
        emailVerifiedAt: new Date(),
        phoneVerifiedAt: null,
        passwordHash: hash,
        fullName: 'Catalog Admin',
        avatarUrl: null,
        locale: 'en',
        mfaEnabled: false,
        mfaSecret: null,
        referralCode: null,
        referredByUserId: null,
        marketingOptIn: false,
        termsAcceptedAt: new Date(),
        lastLoginAt: null,
        failedLoginAttempts: 0,
        lockedUntil: null,
        passwordChangedAt: null,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
        roles: ['platform_admin'],
        permissions: ['catalog:read', 'catalog:write'],
      });

      const verifiedBuyerId = userSeq++;
      users.push({
        id: verifiedBuyerId,
        email: 'verified.buyer@apex.com',
        phone: null,
        emailVerifiedAt: new Date(),
        phoneVerifiedAt: null,
        passwordHash: hash,
        fullName: 'Verified B2B Buyer',
        avatarUrl: null,
        locale: 'en',
        mfaEnabled: false,
        mfaSecret: null,
        referralCode: null,
        referredByUserId: null,
        marketingOptIn: false,
        termsAcceptedAt: new Date(),
        lastLoginAt: null,
        failedLoginAttempts: 0,
        lockedUntil: null,
        passwordChangedAt: null,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
        roles: ['b2b_buyer'],
        permissions: ['company:read'],
      });
      companies.push({
        id: 1n,
        createdByUserId: verifiedBuyerId,
        verificationStatus: 'verified',
      });

      const pendingBuyerId = userSeq++;
      users.push({
        id: pendingBuyerId,
        email: 'pending.buyer@apex.com',
        phone: null,
        emailVerifiedAt: new Date(),
        phoneVerifiedAt: null,
        passwordHash: hash,
        fullName: 'Pending B2B Buyer',
        avatarUrl: null,
        locale: 'en',
        mfaEnabled: false,
        mfaSecret: null,
        referralCode: null,
        referredByUserId: null,
        marketingOptIn: false,
        termsAcceptedAt: new Date(),
        lastLoginAt: null,
        failedLoginAttempts: 0,
        lockedUntil: null,
        passwordChangedAt: null,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
        roles: ['b2b_buyer'],
        permissions: ['company:read'],
      });
      companies.push({
        id: 2n,
        createdByUserId: pendingBuyerId,
        verificationStatus: 'pending',
      });
    },
  };

  return client;
}

describe('Catalog Taxonomy & Pricing Engine (e2e)', () => {
  let app: INestApplication<App> | undefined;
  const prismaMock = createCatalogPricingMock();

  const emailMock = {
    isConfigured: () => true,
    sendMail: jest.fn(() => Promise.resolve()),
    sendOtpEmail: jest.fn(() => Promise.resolve()),
    sendSellerInvitationEmail: jest.fn(() => Promise.resolve()),
  };

  const smsMock = {
    sendOtpSms: jest.fn(() => Promise.resolve()),
    sendSellerInvitationSms: jest.fn(() => Promise.resolve()),
  };

  const redisStore = new Map<string, string>();
  const redisMock = {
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
  };

  beforeAll(async () => {
    await prismaMock.seedTestUsers();

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .overrideProvider(RedisService)
      .useValue(redisMock)
      .overrideProvider(EmailService)
      .useValue(emailMock)
      .overrideProvider(SmsService)
      .useValue(smsMock)
      .compile();

    app = moduleRef.createNestApplication();
    const config = app.get(AppConfigService);
    app.setGlobalPrefix(config.apiPrefix);
    app.use(cookieParser());
    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('serves public taxonomy/FX reads and resolves guest, private, tier, and contract PriceList pricing', async () => {
    // Public reference endpoints work without auth
    const unitsRes = await request(app!.getHttpServer()).get('/api/v1/units').expect(200);
    expect(unitsRes.body[0].code).toBe('pcs');

    const taxRes = await request(app!.getHttpServer()).get('/api/v1/tax-categories').expect(200);
    expect(taxRes.body[0].code).toBe('standard');

    const treeRes = await request(app!.getHttpServer()).get('/api/v1/categories').expect(200);
    expect(treeRes.body).toHaveLength(1);
    expect(treeRes.body[0].children).toHaveLength(1);

    const detailRes = await request(app!.getHttpServer())
      .get('/api/v1/categories/helmets')
      .expect(200);
    expect(detailRes.body.attributes[0].code).toBe('color');
    expect(detailRes.body.attributes[0].options).toHaveLength(2);

    const fxRes = await request(app!.getHttpServer())
      .get('/api/v1/pricing/exchange-rates')
      .expect(200);
    expect(fxRes.body).toHaveLength(1);

    // 1. Guest resolves B2C price (no B2B tiers exposed) and private listing is hidden
    const guestResolve = await request(app!.getHttpServer())
      .post('/api/v1/pricing/resolve')
      .send({
        items: [
          { listing_variant_id: '101', quantity: '5' },
          { listing_variant_id: '102', quantity: '1' },
        ],
        target_currency_code: 'BDT',
      })
      .expect(200);

    expect(guestResolve.body.viewer_tier).toBe('guest');
    expect(guestResolve.body.items[0]).toMatchObject({
      channel_applied: 'b2c',
      pricing_source: 'retail',
      b2b_pricing_visible: false,
      unit_price: '160.00',
      line_subtotal: '800.00',
      price_tiers: [],
    });
    expect(guestResolve.body.items[0].converted_estimate).toMatchObject({
      currency_code: 'BDT',
      unit_price: '19280.00',
      line_subtotal: '96400.00',
      is_estimate: true,
    });
    expect(guestResolve.body.items[1]).toMatchObject({
      purchasable: false,
      price_visible: false,
      pricing_source: 'unavailable',
    });

    // 2. Unverified B2B buyer still sees B2C pricing only
    const pendingLogin = await request(app!.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'pending.buyer@apex.com', password: 'Password123!' })
      .expect(200);

    const pendingResolve = await request(app!.getHttpServer())
      .post('/api/v1/pricing/resolve')
      .set('Authorization', `Bearer ${pendingLogin.body.tokens.access_token}`)
      .send({ items: [{ listing_variant_id: '101', quantity: '5' }] })
      .expect(200);

    expect(pendingResolve.body.viewer_tier).toBe('b2b_unverified');
    expect(pendingResolve.body.items[0].channel_applied).toBe('b2c');
    expect(pendingResolve.body.items[0].b2b_pricing_visible).toBe(false);

    // 3. Verified B2B buyer receives tiered B2B pricing + company contract PriceList pricing
    const verifiedLogin = await request(app!.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'verified.buyer@apex.com', password: 'Password123!' })
      .expect(200);

    const verifiedResolve = await request(app!.getHttpServer())
      .post('/api/v1/pricing/resolve')
      .set('Authorization', `Bearer ${verifiedLogin.body.tokens.access_token}`)
      .send({
        items: [
          { listing_variant_id: '101', quantity: '5' },
          { listing_variant_id: '103', quantity: '2' },
        ],
        target_currency_code: 'BDT',
      })
      .expect(200);

    expect(verifiedResolve.body.viewer_tier).toBe('b2b_verified');
    expect(verifiedResolve.body.items[0]).toMatchObject({
      channel_applied: 'b2b',
      pricing_source: 'tier',
      b2b_pricing_visible: true,
      unit_price: '137.00',
      line_subtotal: '685.00',
      applied_tier: { min_qty: '5', max_qty: '19', unit_price: '137.00' },
      next_tier: { min_qty: '20', max_qty: null, unit_price: '128.00' },
    });
    expect(verifiedResolve.body.items[1]).toMatchObject({
      channel_applied: 'b2b',
      pricing_source: 'price_list',
      unit_price: '115.00',
      line_subtotal: '230.00',
    });
    expect(verifiedResolve.body.items[0].price_tiers).toEqual([
      {
        min_qty: '1',
        max_qty: '4',
        upper_bound_exclusive: null,
        unit_price: '146.00',
        currency_code: 'USD',
      },
      {
        min_qty: '5',
        max_qty: '19',
        upper_bound_exclusive: null,
        unit_price: '137.00',
        currency_code: 'USD',
      },
      {
        min_qty: '20',
        max_qty: null,
        upper_bound_exclusive: null,
        unit_price: '128.00',
        currency_code: 'USD',
      },
    ]);
  });
});
