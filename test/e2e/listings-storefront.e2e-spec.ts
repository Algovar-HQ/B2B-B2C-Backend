import { jest } from '@jest/globals';
import { type INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import * as argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import { Readable } from 'node:stream';
import request from 'supertest';
import { type App } from 'supertest/types';
import { AppModule } from '../../src/app.module';
import { AppConfigService } from '../../src/common/config/app-config.service';
import { PrismaService } from '../../src/database/prisma.service';
import { StorageService } from '../../src/modules/documents/storage/storage.interface';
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

function createListingsStorefrontMock() {
  let userSeq = 1n;
  let sessionSeq = 1n;
  let catSeq = 1n;
  let productSeq = 1n;
  let pvSeq = 1n;
  let mediaSeq = 1n;
  let listingSeq = 1n;
  let lvSeq = 1n;
  let tierSeq = 1n;
  let whSeq = 1n;
  let invSeq = 1n;

  const users: MockUser[] = [];
  const sessions: Array<Record<string, unknown>> = [];
  const companies: Array<{ id: bigint; createdByUserId: bigint; verificationStatus: string }> = [];
  const sellers: Array<Record<string, unknown>> = [];
  const sellerMembers: Array<Record<string, unknown>> = [];
  const categories: Array<Record<string, unknown>> = [];
  const products: Array<Record<string, unknown>> = [];
  const productVariants: Array<Record<string, unknown>> = [];
  const productMedia: Array<Record<string, unknown>> = [];
  const listings: Array<Record<string, unknown>> = [];
  const listingVariants: Array<Record<string, unknown>> = [];
  const priceTiers: Array<Record<string, unknown>> = [];
  const warehouses: Array<Record<string, unknown>> = [];
  const inventoryLevels: Array<Record<string, unknown>> = [];

  const units = [{ code: 'pcs', name: 'Piece', allowsFraction: false, isActive: true }];
  const currencies = [
    { code: 'USD', name: 'US Dollar', symbol: '$', minorUnit: 2, isActive: true },
  ];
  const taxCategories = [{ id: 1n, code: 'standard', name: 'Standard Rate', isActive: true }];

  const buildUserWithAccess = (u: MockUser) => ({
    ...u,
    userRoles: u.roles.map((code, idx) => ({
      userId: u.id,
      roleId: BigInt(idx + 1),
      role: {
        id: BigInt(idx + 1),
        scope: code === 'platform_admin' ? 'platform' : 'seller',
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

  const hydrateListingVariant = (lv: Record<string, unknown>) => {
    const pv = productVariants.find((v) => v.id === lv.productVariantId)!;
    const listing = listings.find((l) => l.id === lv.listingId)!;
    const seller = sellers.find((s) => s.id === lv.sellerId)!;
    const unit = units.find((u) => u.code === lv.unitCode)!;
    const currency = currencies.find((c) => c.code === lv.currencyCode)!;
    const tiers = priceTiers.filter((t) => t.listingVariantId === lv.id);
    const inv = inventoryLevels
      .filter((i) => i.listingVariantId === lv.id)
      .map((i) => ({
        ...i,
        warehouse: warehouses.find((w) => w.id === i.warehouseId)!,
      }));

    return {
      ...lv,
      productVariant: pv,
      listing: { ...listing, seller },
      unit,
      currency,
      priceTiers: tiers,
      inventoryLevels: inv,
    };
  };

  const hydrateListing = (l: Record<string, unknown>) => ({
    ...l,
    seller: sellers.find((s) => s.id === l.sellerId)!,
    product: products.find((p) => p.id === l.productId)!,
    variants: listingVariants.filter((lv) => lv.listingId === l.id).map(hydrateListingVariant),
  });

  const hydrateStorefrontProduct = (p: Record<string, unknown>) => ({
    ...p,
    category: categories.find((c) => c.id === p.categoryId)!,
    brand: null,
    taxCategory: taxCategories.find((tc) => tc.id === p.taxCategoryId)!,
    media: productMedia.filter((m) => m.productId === p.id),
    attributeValues: [],
    variants: productVariants
      .filter((pv) => pv.productId === p.id && pv.isActive)
      .map((pv) => ({
        ...pv,
        attributeValues: [],
        listingVariants: listingVariants
          .filter((lv) => {
            if (lv.productVariantId !== pv.id || !lv.isActive) return false;
            const l = listings.find((li) => li.id === lv.listingId)!;
            const s = sellers.find((se) => se.id === l.sellerId)!;
            return (
              l.status === 'active' &&
              l.visibility !== 'hidden' &&
              s.verificationStatus === 'approved'
            );
          })
          .map(hydrateListingVariant),
      })),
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
          const found = users.find((u) => u.id === where.id)!;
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
          ...data,
          replacedBySessionId: null,
          revokedAt: null,
          revokedReason: null,
          createdAt: new Date(),
        };
        sessions.push(created);
        return Promise.resolve(created);
      }),
      update: jest.fn(
        ({ where, data }: { where: { id: bigint }; data: Record<string, unknown> }) => {
          const found = sessions.find((s) => s.id === where.id)!;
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
    seller: {
      findUnique: jest.fn(({ where }: { where: { id?: bigint; storeSlug?: string } }) =>
        Promise.resolve(
          sellers.find(
            (s) =>
              (where.id !== undefined && s.id === where.id) ||
              (where.storeSlug !== undefined && s.storeSlug === where.storeSlug),
          ) ?? null,
        ),
      ),
    },
    sellerMember: {
      findUnique: jest.fn(
        ({ where }: { where: { sellerId_userId: { sellerId: bigint; userId: bigint } } }) =>
          Promise.resolve(
            sellerMembers.find(
              (m) =>
                m.sellerId === where.sellerId_userId.sellerId &&
                m.userId === where.sellerId_userId.userId,
            ) ?? null,
          ),
      ),
    },
    category: {
      findMany: jest.fn(() => Promise.resolve(categories)),
      findUnique: jest.fn(({ where }: { where: { id?: bigint; slug?: string } }) => {
        const found = categories.find(
          (c) =>
            (where.id !== undefined && c.id === where.id) ||
            (where.slug !== undefined && c.slug === where.slug),
        );
        return Promise.resolve(found ? { ...found, categoryAttributes: [] } : null);
      }),
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        const created = { id: catSeq++, ...data, createdAt: new Date(), updatedAt: new Date() };
        categories.push(created);
        return Promise.resolve(created);
      }),
    },
    taxCategory: {
      findUnique: jest.fn(({ where }: { where: { code: string } }) =>
        Promise.resolve(taxCategories.find((t) => t.code === where.code) ?? null),
      ),
    },
    unit: {
      findMany: jest.fn(() => Promise.resolve(units)),
    },
    currency: {
      findMany: jest.fn(() => Promise.resolve(currencies)),
    },
    product: {
      findUnique: jest.fn(({ where }: { where: { id?: bigint; slug?: string } }) => {
        const found = products.find(
          (p) =>
            (where.id !== undefined && p.id === where.id) ||
            (where.slug !== undefined && p.slug === where.slug),
        );
        return Promise.resolve(found ? hydrateStorefrontProduct(found) : null);
      }),
      findMany: jest.fn(({ where }: { where?: Record<string, unknown> }) => {
        const serialized = JSON.stringify(where ?? {}, (_key, value: unknown) =>
          typeof value === 'bigint' ? value.toString() : value,
        );
        const list = products.filter((p) => {
          if (serialized.includes('"status":"approved"') && p.status !== 'approved') return false;
          if (serialized.includes('"listings"')) {
            const hasActive = listings.some((l) => {
              if (l.productId !== p.id || l.status !== 'active') return false;
              const s = sellers.find((se) => se.id === l.sellerId);
              return s?.verificationStatus === 'approved';
            });
            if (!hasActive) return false;
          }
          return true;
        });
        return Promise.resolve(list.map(hydrateStorefrontProduct));
      }),
      count: jest.fn(() => Promise.resolve(products.length)),
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        const now = new Date();
        const created = {
          id: productSeq++,
          ...data,
          reviewedByUserId: null,
          reviewedAt: null,
          reviewNote: null,
          createdAt: now,
          updatedAt: now,
        };
        products.push(created);
        return Promise.resolve(created);
      }),
      update: jest.fn(
        ({ where, data }: { where: { id: bigint }; data: Record<string, unknown> }) => {
          const found = products.find((p) => p.id === where.id)!;
          Object.assign(found, data, { updatedAt: new Date() });
          return Promise.resolve(hydrateStorefrontProduct(found));
        },
      ),
    },
    productVariant: {
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        const now = new Date();
        const created = {
          id: pvSeq++,
          ...data,
          isActive: true,
          createdAt: now,
          updatedAt: now,
        };
        productVariants.push(created);
        return Promise.resolve(created);
      }),
    },
    productMedia: {
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        const created = { id: mediaSeq++, ...data, createdAt: new Date() };
        productMedia.push(created);
        return Promise.resolve(created);
      }),
    },
    listing: {
      findFirst: jest.fn(({ where }: { where: { id: bigint; sellerId: bigint } }) => {
        const found = listings.find((l) => l.id === where.id && l.sellerId === where.sellerId);
        return Promise.resolve(found ? hydrateListing(found) : null);
      }),
      findUnique: jest.fn(({ where }: { where: { id?: bigint } }) => {
        const found = listings.find((l) => l.id === where.id);
        return Promise.resolve(found ? hydrateListing(found) : null);
      }),
      findUniqueOrThrow: jest.fn(({ where }: { where: { id: bigint } }) => {
        const found = listings.find((l) => l.id === where.id)!;
        return Promise.resolve(hydrateListing(found));
      }),
      findMany: jest.fn(({ where }: { where?: { sellerId?: bigint } }) => {
        const rows = where?.sellerId
          ? listings.filter((l) => l.sellerId === where.sellerId)
          : listings;
        return Promise.resolve(rows.map(hydrateListing));
      }),
      count: jest.fn(() => Promise.resolve(listings.length)),
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        const now = new Date();
        const created = {
          id: listingSeq++,
          ...data,
          reviewedByUserId: null,
          reviewedAt: null,
          reviewNote: null,
          createdAt: now,
          updatedAt: now,
        };
        listings.push(created);
        return Promise.resolve(created);
      }),
      update: jest.fn(
        ({ where, data }: { where: { id: bigint }; data: Record<string, unknown> }) => {
          const found = listings.find((l) => l.id === where.id)!;
          Object.assign(found, data, { updatedAt: new Date() });
          return Promise.resolve(hydrateListing(found));
        },
      ),
    },
    listingVariant: {
      findFirst: jest.fn(
        ({ where }: { where: { id: bigint; listingId: bigint; sellerId: bigint } }) => {
          const found = listingVariants.find(
            (lv) =>
              lv.id === where.id &&
              lv.listingId === where.listingId &&
              lv.sellerId === where.sellerId,
          );
          return Promise.resolve(found ? hydrateListingVariant(found) : null);
        },
      ),
      findMany: jest.fn(({ where }: { where: { id: { in: bigint[] } } }) =>
        Promise.resolve(
          listingVariants
            .filter((lv) => where.id.in.includes(lv.id as bigint))
            .map(hydrateListingVariant),
        ),
      ),
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        const now = new Date();
        const created = { id: lvSeq++, ...data, createdAt: now, updatedAt: now };
        listingVariants.push(created);
        return Promise.resolve(created);
      }),
    },
    priceTier: {
      createMany: jest.fn(({ data }: { data: Array<Record<string, unknown>> }) => {
        for (const item of data) {
          priceTiers.push({ id: tierSeq++, ...item, createdAt: new Date() });
        }
        return Promise.resolve({ count: data.length });
      }),
      deleteMany: jest.fn(({ where }: { where: { listingVariantId: bigint } }) => {
        for (let i = priceTiers.length - 1; i >= 0; i -= 1) {
          if (priceTiers[i].listingVariantId === where.listingVariantId) {
            priceTiers.splice(i, 1);
          }
        }
        return Promise.resolve({ count: 0 });
      }),
      findMany: jest.fn(({ where }: { where: { listingVariantId: bigint } }) =>
        Promise.resolve(
          priceTiers
            .filter((t) => t.listingVariantId === where.listingVariantId)
            .sort((a, b) => Number(a.minQty) - Number(b.minQty)),
        ),
      ),
    },
    warehouse: {
      findFirst: jest.fn(({ where }: { where: { sellerId: bigint; isDefault?: boolean } }) =>
        Promise.resolve(
          warehouses.find(
            (w) =>
              w.sellerId === where.sellerId &&
              (where.isDefault === undefined || w.isDefault === where.isDefault),
          ) ?? null,
        ),
      ),
      findMany: jest.fn(({ where }: { where: { sellerId: bigint } }) =>
        Promise.resolve(warehouses.filter((w) => w.sellerId === where.sellerId)),
      ),
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        const now = new Date();
        const created = { id: whSeq++, ...data, isActive: true, createdAt: now, updatedAt: now };
        warehouses.push(created);
        return Promise.resolve(created);
      }),
    },
    inventoryLevel: {
      findUnique: jest.fn(
        ({
          where,
        }: {
          where: {
            warehouseId_listingVariantId: { warehouseId: bigint; listingVariantId: bigint };
          };
        }) =>
          Promise.resolve(
            inventoryLevels.find(
              (i) =>
                i.warehouseId === where.warehouseId_listingVariantId.warehouseId &&
                i.listingVariantId === where.warehouseId_listingVariantId.listingVariantId,
            ) ?? null,
          ),
      ),
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        const created = { id: invSeq++, ...data, updatedAt: new Date() };
        inventoryLevels.push(created);
        return Promise.resolve(created);
      }),
      upsert: jest.fn(
        ({
          where,
          update,
          create,
        }: {
          where: {
            warehouseId_listingVariantId: { warehouseId: bigint; listingVariantId: bigint };
          };
          update: Record<string, unknown>;
          create: Record<string, unknown>;
        }) => {
          const found = inventoryLevels.find(
            (i) =>
              i.warehouseId === where.warehouseId_listingVariantId.warehouseId &&
              i.listingVariantId === where.warehouseId_listingVariantId.listingVariantId,
          );
          if (found) {
            Object.assign(found, update, { updatedAt: new Date() });
            return Promise.resolve(found);
          }
          const created = { id: invSeq++, ...create, updatedAt: new Date() };
          inventoryLevels.push(created);
          return Promise.resolve(created);
        },
      ),
    },
    auditLog: { create: jest.fn(() => Promise.resolve({ id: 1n })) },
    $transaction: jest.fn((arg: unknown) => {
      if (typeof arg === 'function') {
        return (arg as (tx: unknown) => Promise<unknown>)(client);
      }
      return Array.isArray(arg) ? Promise.all(arg as Promise<unknown>[]) : Promise.resolve(arg);
    }),
    seedTestData: async () => {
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

      const sellerUserId = userSeq++;
      users.push({
        id: sellerUserId,
        email: 'seller@dhaka.com',
        phone: null,
        emailVerifiedAt: new Date(),
        phoneVerifiedAt: null,
        passwordHash: hash,
        fullName: 'Seller Owner',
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
        roles: ['seller', 'seller_owner'],
        permissions: ['seller:read', 'listings:write'],
      });

      sellers.push({
        id: 10n,
        legalName: 'Dhaka Supply Ltd.',
        storeName: 'Dhaka Supply Hub',
        storeSlug: 'dhaka-supply-hub',
        countryCode: 'BD',
        defaultCurrencyCode: 'USD',
        logoUrl: null,
        bannerUrl: null,
        description: 'Industrial safety & tools supplier',
        b2bMinOrderValue: '500.0000',
        b2bMinOrderCurrencyCode: 'USD',
        addressLine1: '10 Gulshan Ave',
        city: 'Dhaka',
        phone: '+8801712345678',
        verificationStatus: 'approved',
        approvedAt: new Date(),
        createdByUserId: sellerUserId,
      });

      sellerMembers.push({
        id: 1n,
        sellerId: 10n,
        userId: sellerUserId,
        status: 'active',
        role: {
          code: 'seller_owner',
          rolePermissions: [
            { permission: { code: 'seller:read' } },
            { permission: { code: 'listings:write' } },
          ],
        },
      });

      const buyerUserId = userSeq++;
      users.push({
        id: buyerUserId,
        email: 'buyer@apex.com',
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
        createdByUserId: buyerUserId,
        verificationStatus: 'verified',
      });
    },
  };

  return client;
}

describe('Listings, Moderation & Storefront Catalog (e2e)', () => {
  let app: INestApplication<App> | undefined;
  const prismaMock = createListingsStorefrontMock();
  const objectStore = new Map<string, Buffer>();

  const storageMock: StorageService = {
    putObject: jest.fn((key: string, data: Buffer) => {
      objectStore.set(key, data);
      return Promise.resolve();
    }),
    getObjectStream: jest.fn((key: string) => {
      const buf = objectStore.get(key);
      if (!buf) return Promise.reject(new Error('Not found'));
      return Promise.resolve(Readable.from(buf));
    }),
    deleteObject: jest.fn((key: string) => {
      objectStore.delete(key);
      return Promise.resolve();
    }),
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
    await prismaMock.seedTestData();

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .overrideProvider(StorageService)
      .useValue(storageMock)
      .overrideProvider(RedisService)
      .useValue(redisMock)
      .overrideProvider(EmailService)
      .useValue({ isConfigured: () => true, sendMail: jest.fn(), sendOtpEmail: jest.fn() })
      .overrideProvider(SmsService)
      .useValue({ sendOtpSms: jest.fn() })
      .compile();

    app = moduleRef.createNestApplication();
    const config = app.get(AppConfigService);
    app.setGlobalPrefix(config.apiPrefix);
    app.use(cookieParser());
    await app.init();
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  it('runs seller product creation, media upload, admin moderation, stock update, and storefront B2C/B2B catalog flow', async () => {
    const adminLogin = await request(app!.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'admin@example.com', password: 'Password123!' })
      .expect(200);
    const adminToken = adminLogin.body.tokens.access_token as string;

    const sellerLogin = await request(app!.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'seller@dhaka.com', password: 'Password123!' })
      .expect(200);
    const sellerToken = sellerLogin.body.tokens.access_token as string;

    const buyerLogin = await request(app!.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'buyer@apex.com', password: 'Password123!' })
      .expect(200);
    const buyerToken = buyerLogin.body.tokens.access_token as string;

    const catRes = await request(app!.getHttpServer())
      .post('/api/v1/categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Safety Gear' })
      .expect(201);

    // 1. Seller creates new hybrid B2C+B2B product + listing + 3 tier ranges + initial stock
    const createdRes = await request(app!.getHttpServer())
      .post('/api/v1/sellers/10/products')
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({
        category_id: catRes.body.id,
        name: 'Industrial Safety Helmet Pro',
        sells_b2c: true,
        sells_b2b: true,
        visibility: 'public',
        dispatch_days: 2,
        submit_for_review: true,
        variants: [
          {
            name: 'Yellow / Standard',
            sku: 'HELMET-YLW-001',
            unit_code: 'pcs',
            currency_code: 'USD',
            retail_price: '160.00',
            compare_at_price: '200.00',
            wholesale_price: '146.00',
            b2c_min_order_qty: '1',
            b2b_min_order_qty: '1',
            initial_stock: '50',
            price_tiers: [
              { min_qty: '1', unit_price: '146.00' },
              { min_qty: '5', unit_price: '137.00' },
              { min_qty: '20', unit_price: '128.00' },
            ],
          },
        ],
      })
      .expect(201);

    const productId = createdRes.body.product.id as string;
    const productSlug = createdRes.body.product.slug as string;
    const listingId = createdRes.body.listing.id as string;
    const listingVariantId = createdRes.body.listing.variants[0].id as string;

    expect(createdRes.body.product.status).toBe('pending_review');
    expect(createdRes.body.listing.status).toBe('pending_review');
    expect(createdRes.body.listing.variants[0].inventory[0].available).toBe('50');

    // 2. Seller uploads product PNG image and verifies public streaming endpoint
    const validPng = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    const mediaRes = await request(app!.getHttpServer())
      .post(`/api/v1/sellers/10/products/${productId}/media`)
      .set('Authorization', `Bearer ${sellerToken}`)
      .attach('file', validPng, { filename: 'helmet.png', contentType: 'image/png' })
      .field('alt_text', 'Safety helmet front')
      .expect(201);

    await request(app!.getHttpServer())
      .get(mediaRes.body.url as string)
      .expect(200);

    // 3. Before approval, product does not appear in public storefront
    const preList = await request(app!.getHttpServer()).get('/api/v1/catalog/products').expect(200);
    expect(preList.body.items).toHaveLength(0);
    await request(app!.getHttpServer()).get(`/api/v1/catalog/products/${productSlug}`).expect(404);

    // 4. Admin approves master product and seller listing
    await request(app!.getHttpServer())
      .patch(`/api/v1/products/${productId}/review`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'approved' })
      .expect(200);

    await request(app!.getHttpServer())
      .patch(`/api/v1/listings/${listingId}/review`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'active' })
      .expect(200);

    // 5. Guest sees B2C retail pricing ($160.00, no B2B tiers leaked)
    const guestList = await request(app!.getHttpServer())
      .get('/api/v1/catalog/products?q=Helmet&in_stock=true')
      .expect(200);
    expect(guestList.body.items).toHaveLength(1);
    expect(guestList.body.items[0].lead_price).toMatchObject({
      channel_applied: 'b2c',
      unit_price: '160.00',
      b2b_pricing_visible: false,
      price_tiers: [],
    });

    const guestDetail = await request(app!.getHttpServer())
      .get(`/api/v1/catalog/products/${productSlug}`)
      .expect(200);
    expect(guestDetail.body.variants[0].offers[0].resolved_price.unit_price).toBe('160.00');
    expect(guestDetail.body.variants[0].offers[0].resolved_price.price_tiers).toEqual([]);

    // 6. Verified B2B buyer sees tiered B2B ranges (1-4, 5-19, >=20)
    const b2bDetail = await request(app!.getHttpServer())
      .get(`/api/v1/catalog/products/${productSlug}`)
      .set('Authorization', `Bearer ${buyerToken}`)
      .expect(200);

    const b2bPrice = b2bDetail.body.variants[0].offers[0].resolved_price;
    expect(b2bPrice.channel_applied).toBe('b2b');
    expect(b2bPrice.b2b_pricing_visible).toBe(true);
    expect(b2bPrice.price_tiers).toEqual([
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

    // 7. Public seller storefront profile returns approved store + active listings
    const sellerStoreRes = await request(app!.getHttpServer())
      .get('/api/v1/catalog/sellers/dhaka-supply-hub')
      .set('Authorization', `Bearer ${buyerToken}`)
      .expect(200);
    expect(sellerStoreRes.body.store_name).toBe('Dhaka Supply Hub');
    expect(sellerStoreRes.body.products.items).toHaveLength(1);

    // 8. Seller updates stock on listing variant
    const stockRes = await request(app!.getHttpServer())
      .put(`/api/v1/sellers/10/listings/${listingId}/variants/${listingVariantId}/stock`)
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({ on_hand: '125' })
      .expect(200);
    expect(stockRes.body.available).toBe('125');
  });
});
