import { jest } from '@jest/globals';
import { type INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { AppConfigService } from '../../src/common/config/app-config.service';
import { PrismaService } from '../../src/database/prisma.service';
import { RedisService } from '../../src/redis/redis.service';

function createCatalogMockPrisma() {
  const now = new Date('2026-12-13T00:00:00.000Z');

  const categories = new Map([[1n, { id: 1n, name: 'Electronics' }]]);
  const taxCategories = new Map([[1n, { id: 1n, name: 'Standard Rate' }]]);
  const brands = new Map([[1n, { id: 1n, name: 'Siemens' }]]);

  const products: Array<Record<string, unknown>> = [
    {
      id: 10n,
      categoryId: 1n,
      brandId: 1n,
      taxCategoryId: 1n,
      name: 'Servo Motor 2kW',
      slug: 'servo-motor-2kw',
      description: 'Seller-submitted industrial servo motor',
      status: 'pending',
      submittedBySellerId: 7n,
      reviewedByUserId: null,
      reviewedAt: null,
      reviewNote: null,
      createdAt: now,
      updatedAt: now,
      category: { name: 'Electronics' },
      brand: { name: 'Siemens' },
      taxCategory: { name: 'Standard Rate' },
      submittedBySeller: { storeName: 'Global Wholesale' },
      media: [],
      variants: [
        {
          id: 11n,
          productId: 10n,
          name: '220V',
          barcode: null,
          weightGrams: 1500,
          sortOrder: 0,
          isActive: true,
          hsCode: '8501.52',
          countryOfOriginCode: 'DE',
          customsValue: null,
          customsCurrencyCode: 'USD',
          createdAt: now,
          updatedAt: now,
        },
      ],
      attributeValues: [],
      _count: { variants: 1, listings: 1 },
    },
  ];
  const listings: Array<Record<string, unknown>> = [
    {
      id: 20n,
      sellerId: 7n,
      productId: 10n,
      sellsB2c: true,
      sellsB2b: true,
      visibility: 'public',
      status: 'pending',
      sellerNote: 'In stock',
      originCountry: 'DE',
      warrantyMonths: 24,
      dispatchDays: 2,
      reviewedByUserId: null,
      reviewedAt: null,
      reviewNote: null,
      createdAt: now,
      updatedAt: now,
      seller: { storeName: 'Global Wholesale' },
      product: { name: 'Servo Motor', slug: 'servo-motor' },
    },
  ];
  const questions: Array<Record<string, unknown>> = [
    {
      id: 30n,
      listingId: 20n,
      userId: 2n,
      question: 'Does this support 220V?',
      answer: null,
      answeredByUserId: null,
      answeredAt: null,
      status: 'pending',
      createdAt: now,
      updatedAt: now,
      user: { fullName: 'Buyer One' },
      listing: {
        productId: 10n,
        product: { name: 'Servo Motor' },
        seller: { storeName: 'Global Wholesale' },
      },
    },
  ];
  const reviews: Array<Record<string, unknown>> = [
    {
      id: 40n,
      orderItemId: 99n,
      userId: 2n,
      productId: 10n,
      sellerId: 7n,
      rating: 5,
      sellerRating: 5,
      title: 'Solid build',
      body: 'Arrived fast',
      status: 'pending',
      sellerReply: null,
      sellerRepliedAt: null,
      createdAt: now,
      updatedAt: now,
      user: { fullName: 'Buyer One' },
      product: { name: 'Servo Motor' },
      seller: { storeName: 'Global Wholesale' },
    },
  ];

  const perms = [
    { permission: { code: 'catalog:read' } },
    { permission: { code: 'catalog:write' } },
    { permission: { code: 'moderation:read' } },
    { permission: { code: 'moderation:write' } },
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
    category: {
      findUnique: jest.fn(({ where }: { where: { id: bigint } }) =>
        Promise.resolve(categories.get(where.id) ?? null),
      ),
    },
    taxCategory: {
      findUnique: jest.fn(({ where }: { where: { id: bigint } }) =>
        Promise.resolve(taxCategories.get(where.id) ?? null),
      ),
    },
    brand: {
      findUnique: jest.fn(({ where }: { where: { id: bigint } }) =>
        Promise.resolve(brands.get(where.id) ?? null),
      ),
    },
    product: {
      count: jest.fn(() => Promise.resolve(products.length)),
      findMany: jest.fn(() => Promise.resolve(products)),
      findUnique: jest.fn(({ where }: { where: { id?: bigint; slug?: string } }) =>
        Promise.resolve(
          products.find(
            (p) =>
              (where.id !== undefined && p.id === where.id) ||
              (where.slug !== undefined && p.slug === where.slug),
          ) ?? null,
        ),
      ),
      update: jest.fn(
        ({ where, data }: { where: { id: bigint }; data: Record<string, unknown> }) => {
          const row = products.find((p) => p.id === where.id)!;
          Object.assign(row, data, { updatedAt: now });
          return Promise.resolve(row);
        },
      ),
    },
    listing: {
      count: jest.fn(() => Promise.resolve(listings.length)),
      findMany: jest.fn(() => Promise.resolve(listings)),
      findUnique: jest.fn(({ where }: { where: { id: bigint } }) =>
        Promise.resolve(listings.find((l) => l.id === where.id) ?? null),
      ),
      update: jest.fn(
        ({ where, data }: { where: { id: bigint }; data: Record<string, unknown> }) => {
          const row = listings.find((l) => l.id === where.id)!;
          Object.assign(row, data, { updatedAt: now });
          return Promise.resolve(row);
        },
      ),
    },
    productQuestion: {
      count: jest.fn(() => Promise.resolve(questions.length)),
      findMany: jest.fn(() => Promise.resolve(questions)),
      findUnique: jest.fn(({ where }: { where: { id: bigint } }) =>
        Promise.resolve(questions.find((q) => q.id === where.id) ?? null),
      ),
      update: jest.fn(
        ({ where, data }: { where: { id: bigint }; data: Record<string, unknown> }) => {
          const row = questions.find((q) => q.id === where.id)!;
          Object.assign(row, data, { updatedAt: now });
          return Promise.resolve(row);
        },
      ),
    },
    review: {
      count: jest.fn(() => Promise.resolve(reviews.length)),
      findMany: jest.fn(() => Promise.resolve(reviews)),
      findUnique: jest.fn(({ where }: { where: { id: bigint } }) =>
        Promise.resolve(reviews.find((r) => r.id === where.id) ?? null),
      ),
      update: jest.fn(
        ({ where, data }: { where: { id: bigint }; data: Record<string, unknown> }) => {
          const row = reviews.find((r) => r.id === where.id)!;
          Object.assign(row, data, { updatedAt: now });
          return Promise.resolve(row);
        },
      ),
    },
    auditLog: { create: jest.fn(() => Promise.resolve({ id: 1n })) },
  };

  return prisma;
}

describe('Admin Master Catalog & Moderation (e2e)', () => {
  let app: INestApplication | undefined;
  let adminToken = '';
  let buyerToken = '';

  beforeAll(async () => {
    const prismaMock = createCatalogMockPrisma();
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

  it('manages master products & moderates products, listings, Q&A, and reviews with RBAC protection', async () => {
    await request(app!.getHttpServer())
      .get('/api/v1/admin/products')
      .set('Authorization', `Bearer ${buyerToken}`)
      .expect(403);

    const productsListRes = await request(app!.getHttpServer())
      .get('/api/v1/admin/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(productsListRes.body.items).toHaveLength(1);

    const reviewProductRes = await request(app!.getHttpServer())
      .patch('/api/v1/admin/products/10/review')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'approved', review_note: 'Specs verified' })
      .expect(200);
    expect(reviewProductRes.body.status).toBe('approved');

    await request(app!.getHttpServer())
      .get('/api/v1/admin/listings')
      .set('Authorization', `Bearer ${buyerToken}`)
      .expect(403);

    const listingRes = await request(app!.getHttpServer())
      .patch('/api/v1/admin/listings/20/review')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'approved', review_note: 'Verified' })
      .expect(200);
    expect(listingRes.body.status).toBe('approved');

    const questionRes = await request(app!.getHttpServer())
      .patch('/api/v1/admin/questions/30')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'published', answer: 'Yes, 220V AC.' })
      .expect(200);
    expect(questionRes.body.status).toBe('published');

    const reviewRes = await request(app!.getHttpServer())
      .patch('/api/v1/admin/reviews/40')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'approved' })
      .expect(200);
    expect(reviewRes.body.status).toBe('approved');
  });
});
