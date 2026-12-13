import { jest } from '@jest/globals';
import { type INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { AppConfigService } from '../../src/common/config/app-config.service';
import { PrismaService } from '../../src/database/prisma.service';
import { RedisService } from '../../src/redis/redis.service';

function createTaxonomyMockPrisma() {
  const now = new Date('2026-12-13T00:00:00.000Z');
  let seq = 10n;

  const categories: Array<{
    id: bigint;
    parentId: bigint | null;
    name: string;
    slug: string;
    imageUrl: string | null;
    sortOrder: number;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
  }> = [];

  const brands: Array<{
    id: bigint;
    name: string;
    slug: string;
    logoUrl: string | null;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
  }> = [];

  const attributes: Array<{
    id: bigint;
    code: string;
    name: string;
    inputType: string;
    createdAt: Date;
    updatedAt: Date;
  }> = [];

  const options: Array<{
    id: bigint;
    attributeId: bigint;
    value: string;
    sortOrder: number;
    createdAt: Date;
  }> = [];

  const categoryAttributes: Array<{
    categoryId: bigint;
    attributeId: bigint;
    isRequired: boolean;
    isVariantAxis: boolean;
    isFilterable: boolean;
    sortOrder: number;
    createdAt: Date;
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
                      { permission: { code: 'taxonomy:read' } },
                      { permission: { code: 'taxonomy:write' } },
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
                    { permission: { code: 'taxonomy:read' } },
                    { permission: { code: 'taxonomy:write' } },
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
                  { permission: { code: 'taxonomy:read' } },
                  { permission: { code: 'taxonomy:write' } },
                ],
              },
            })
          : Promise.resolve(null),
      ),
    },
    category: {
      findMany: jest.fn(() =>
        Promise.resolve(
          categories.map((c) => ({
            ...c,
            parent: c.parentId
              ? { name: categories.find((p) => p.id === c.parentId)?.name ?? '' }
              : null,
            _count: {
              children: categories.filter((ch) => ch.parentId === c.id).length,
              categoryAttributes: categoryAttributes.filter((ca) => ca.categoryId === c.id).length,
            },
          })),
        ),
      ),
      findUnique: jest.fn(({ where }: { where: { id?: bigint; slug?: string } }) =>
        Promise.resolve(
          categories.find(
            (c) =>
              (where.id !== undefined && c.id === where.id) ||
              (where.slug !== undefined && c.slug === where.slug),
          ) ?? null,
        ),
      ),
      count: jest.fn(({ where }: { where: { parentId?: bigint } }) =>
        Promise.resolve(categories.filter((c) => c.parentId === where.parentId).length),
      ),
      create: jest.fn(
        ({
          data,
        }: {
          data: Omit<(typeof categories)[number], 'id' | 'createdAt' | 'updatedAt'>;
        }) => {
          const created = { id: seq++, ...data, createdAt: now, updatedAt: now };
          categories.push(created);
          return Promise.resolve({
            ...created,
            parent: created.parentId
              ? { name: categories.find((p) => p.id === created.parentId)?.name ?? '' }
              : null,
            _count: { children: 0, categoryAttributes: 0 },
          });
        },
      ),
      update: jest.fn(
        ({
          where,
          data,
        }: {
          where: { id: bigint };
          data: Partial<(typeof categories)[number]>;
        }) => {
          const row = categories.find((c) => c.id === where.id)!;
          Object.assign(row, data, { updatedAt: now });
          return Promise.resolve({
            ...row,
            parent: row.parentId
              ? { name: categories.find((p) => p.id === row.parentId)?.name ?? '' }
              : null,
            _count: { children: 0, categoryAttributes: 0 },
          });
        },
      ),
      delete: jest.fn(({ where }: { where: { id: bigint } }) => {
        const idx = categories.findIndex((c) => c.id === where.id);
        const [removed] = categories.splice(idx, 1);
        return Promise.resolve(removed);
      }),
    },
    brand: {
      findMany: jest.fn(() => Promise.resolve([...brands])),
      findUnique: jest.fn(({ where }: { where: { id?: bigint; name?: string; slug?: string } }) =>
        Promise.resolve(
          brands.find(
            (b) =>
              (where.id !== undefined && b.id === where.id) ||
              (where.name !== undefined && b.name === where.name) ||
              (where.slug !== undefined && b.slug === where.slug),
          ) ?? null,
        ),
      ),
      create: jest.fn(
        ({ data }: { data: Omit<(typeof brands)[number], 'id' | 'createdAt' | 'updatedAt'> }) => {
          const created = { id: seq++, ...data, createdAt: now, updatedAt: now };
          brands.push(created);
          return Promise.resolve(created);
        },
      ),
      update: jest.fn(
        ({ where, data }: { where: { id: bigint }; data: Partial<(typeof brands)[number]> }) => {
          const row = brands.find((b) => b.id === where.id)!;
          Object.assign(row, data, { updatedAt: now });
          return Promise.resolve(row);
        },
      ),
      delete: jest.fn(({ where }: { where: { id: bigint } }) => {
        const idx = brands.findIndex((b) => b.id === where.id);
        const [removed] = brands.splice(idx, 1);
        return Promise.resolve(removed);
      }),
    },
    attribute: {
      findMany: jest.fn(({ where }: { where?: { id?: { in: bigint[] } } }) => {
        const list = where?.id?.in
          ? attributes.filter((a) => where.id!.in.includes(a.id))
          : attributes;
        return Promise.resolve(
          list.map((a) => ({
            ...a,
            options: options.filter((o) => o.attributeId === a.id),
            _count: {
              categoryAttributes: categoryAttributes.filter((ca) => ca.attributeId === a.id).length,
            },
          })),
        );
      }),
      findUnique: jest.fn(({ where }: { where: { id?: bigint; code?: string } }) =>
        Promise.resolve(
          attributes.find(
            (a) =>
              (where.id !== undefined && a.id === where.id) ||
              (where.code !== undefined && a.code === where.code),
          ) ?? null,
        ),
      ),
      create: jest.fn(
        ({
          data,
        }: {
          data: Omit<(typeof attributes)[number], 'id' | 'createdAt' | 'updatedAt'>;
        }) => {
          const created = { id: seq++, ...data, createdAt: now, updatedAt: now };
          attributes.push(created);
          return Promise.resolve({
            ...created,
            options: [],
            _count: { categoryAttributes: 0 },
          });
        },
      ),
      update: jest.fn(
        ({
          where,
          data,
        }: {
          where: { id: bigint };
          data: Partial<(typeof attributes)[number]>;
        }) => {
          const row = attributes.find((a) => a.id === where.id)!;
          Object.assign(row, data, { updatedAt: now });
          return Promise.resolve({
            ...row,
            options: options.filter((o) => o.attributeId === row.id),
            _count: { categoryAttributes: 0 },
          });
        },
      ),
      delete: jest.fn(({ where }: { where: { id: bigint } }) => {
        const idx = attributes.findIndex((a) => a.id === where.id);
        const [removed] = attributes.splice(idx, 1);
        return Promise.resolve(removed);
      }),
    },
    attributeOption: {
      findUnique: jest.fn(
        ({
          where,
        }: {
          where: { id?: bigint; attributeId_value?: { attributeId: bigint; value: string } };
        }) =>
          Promise.resolve(
            options.find(
              (o) =>
                (where.id !== undefined && o.id === where.id) ||
                (where.attributeId_value !== undefined &&
                  o.attributeId === where.attributeId_value.attributeId &&
                  o.value === where.attributeId_value.value),
            ) ?? null,
          ),
      ),
      create: jest.fn(({ data }: { data: Omit<(typeof options)[number], 'id' | 'createdAt'> }) => {
        const created = { id: seq++, ...data, createdAt: now };
        options.push(created);
        return Promise.resolve(created);
      }),
      update: jest.fn(
        ({ where, data }: { where: { id: bigint }; data: Partial<(typeof options)[number]> }) => {
          const row = options.find((o) => o.id === where.id)!;
          Object.assign(row, data);
          return Promise.resolve(row);
        },
      ),
      delete: jest.fn(({ where }: { where: { id: bigint } }) => {
        const idx = options.findIndex((o) => o.id === where.id);
        const [removed] = options.splice(idx, 1);
        return Promise.resolve(removed);
      }),
    },
    categoryAttribute: {
      findMany: jest.fn(({ where }: { where: { categoryId: bigint } }) =>
        Promise.resolve(
          categoryAttributes
            .filter((ca) => ca.categoryId === where.categoryId)
            .map((ca) => {
              const attr = attributes.find((a) => a.id === ca.attributeId)!;
              return {
                ...ca,
                attribute: { code: attr.code, name: attr.name, inputType: attr.inputType },
              };
            }),
        ),
      ),
      deleteMany: jest.fn(({ where }: { where: { categoryId: bigint } }) => {
        for (let i = categoryAttributes.length - 1; i >= 0; i--) {
          if (categoryAttributes[i].categoryId === where.categoryId) {
            categoryAttributes.splice(i, 1);
          }
        }
        return Promise.resolve({ count: 1 });
      }),
      create: jest.fn(
        ({ data }: { data: Omit<(typeof categoryAttributes)[number], 'createdAt'> }) => {
          const created = { ...data, createdAt: now };
          categoryAttributes.push(created);
          return Promise.resolve(created);
        },
      ),
      count: jest.fn(({ where }: { where: { attributeId: bigint } }) =>
        Promise.resolve(
          categoryAttributes.filter((ca) => ca.attributeId === where.attributeId).length,
        ),
      ),
    },
    auditLog: { create: jest.fn(() => Promise.resolve({})) },
  };

  return prisma;
}

describe('Admin Catalog Taxonomy (e2e)', () => {
  let app: INestApplication;
  let adminToken: string;
  let sellerToken: string;

  beforeAll(async () => {
    const mockPrisma = createTaxonomyMockPrisma();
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

  it('blocks non-staff access to taxonomy endpoints', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/admin/categories')
      .set('Authorization', `Bearer ${sellerToken}`)
      .expect(403);
  });

  it('manages categories, brands, attributes, options, and category-attribute mapping', async () => {
    // 1. Create root & child category
    const rootRes = await request(app.getHttpServer())
      .post('/api/v1/admin/categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Electronics', slug: 'electronics', sort_order: 1 })
      .expect(201);
    const rootId = rootRes.body.id as string;

    const childRes = await request(app.getHttpServer())
      .post('/api/v1/admin/categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ parent_id: rootId, name: 'Audio', slug: 'audio', sort_order: 1 })
      .expect(201);
    const childId = childRes.body.id as string;

    // Cycle check: root cannot have child as parent
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/categories/${rootId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ parent_id: childId })
      .expect(400);

    // 2. Brand CRUD
    const brandRes = await request(app.getHttpServer())
      .post('/api/v1/admin/brands')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'SonicPro', slug: 'sonicpro' })
      .expect(201);
    await request(app.getHttpServer())
      .delete(`/api/v1/admin/brands/${brandRes.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    // 3. Attribute + Option CRUD
    const attrRes = await request(app.getHttpServer())
      .post('/api/v1/admin/attributes')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ code: 'voltage', name: 'Voltage', input_type: 'select' })
      .expect(201);
    const attrId = attrRes.body.id as string;

    const optRes = await request(app.getHttpServer())
      .post(`/api/v1/admin/attributes/${attrId}/options`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ value: '220V', sort_order: 0 })
      .expect(201);
    expect(optRes.body.value).toBe('220V');

    // 4. Map attribute to category
    const mapRes = await request(app.getHttpServer())
      .put(`/api/v1/admin/categories/${childId}/attributes`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        items: [
          {
            attribute_id: attrId,
            is_required: true,
            is_variant_axis: false,
            is_filterable: true,
            sort_order: 0,
          },
        ],
      })
      .expect(200);
    expect(mapRes.body).toHaveLength(1);
    expect(mapRes.body[0].attribute_code).toBe('voltage');

    // Deleting mapped attribute is blocked (409)
    await request(app.getHttpServer())
      .delete(`/api/v1/admin/attributes/${attrId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(409);
  });
});
