import { jest } from '@jest/globals';
import { type INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { AppConfigService } from '../../src/common/config/app-config.service';
import { PrismaService } from '../../src/database/prisma.service';
import { RedisService } from '../../src/redis/redis.service';

function createVerificationsMockPrisma() {
  const now = new Date('2026-12-13T00:00:00.000Z');
  const companies = [
    {
      id: 10n,
      legalName: 'Acme Procurement Ltd.',
      tradingName: 'Acme',
      tradeLicenseNumber: 'REG-9001',
      taxId: 'TAX-9001',
      vatNumber: null,
      email: 'procurement@acme.com',
      phone: '+15550101',
      countryCode: 'US',
      defaultCurrencyCode: 'USD',
      isTaxExempt: false,
      verificationStatus: 'pending',
      rejectionReason: null,
      verifiedAt: null,
      createdAt: now,
      updatedAt: now,
      createdBy: { id: 5n, fullName: 'Buyer Owner', email: 'owner@acme.com' },
      _count: { documents: 1, taxRegistrations: 1 },
    },
  ];
  const sellers = [
    {
      id: 7n,
      storeName: 'Demo Wholesale Store',
      storeSlug: 'demo-wholesale-store',
      legalName: 'Demo Wholesale Trading Ltd.',
      taxId: 'BD-TAX-1',
      vatNumber: null,
      tradeLicenseNumber: 'TL-100',
      email: 'seller@gmail.com',
      phone: null,
      countryCode: 'BD',
      defaultCurrencyCode: 'BDT',
      payoutHold: false,
      verificationStatus: 'pending',
      rejectionReason: null,
      approvedAt: null,
      createdAt: now,
      updatedAt: now,
      createdBy: { id: 4n, fullName: 'Demo Seller', email: 'seller@gmail.com' },
      _count: { documents: 2, verifications: 1, taxRegistrations: 1 },
    },
  ];
  const taxRegistrations = [
    {
      id: 1n,
      companyId: null as bigint | null,
      sellerId: 7n as bigint | null,
      countryCode: 'BD',
      taxType: 'VAT',
      taxId: 'BD-VAT-100200',
      isPrimary: true,
      status: 'pending',
      rejectionReason: null as string | null,
      verifiedAt: null as Date | null,
      verifiedByUserId: null as bigint | null,
      expiresOn: null as Date | null,
      createdAt: now,
      updatedAt: now,
      country: { name: 'Bangladesh' },
      company: null as { legalName: string } | null,
      seller: { storeName: 'Demo Wholesale Store', legalName: 'Demo Wholesale Trading Ltd.' },
    },
  ];

  const prisma = {
    $queryRaw: jest.fn(() => Promise.resolve([{ '?column?': 1 }])),
    $transaction: jest.fn((cb: unknown) => (cb as (tx: unknown) => Promise<unknown>)(prisma)),
    user: {
      findUnique: jest.fn(({ where }: { where: { id?: bigint } }) => {
        if (where.id === 1n) {
          return Promise.resolve({
            id: 1n,
            email: 'super@example.com',
            phone: null,
            fullName: 'Super Admin',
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
            mfaEnabled: true,
            passwordHash: null,
            failedLoginAttempts: 0,
            lockedUntil: null,
            passwordChangedAt: null,
            createdAt: now,
            updatedAt: now,
            userRoles: [
              {
                role: {
                  code: 'super_admin',
                  rolePermissions: [
                    { permission: { code: 'company:read' } },
                    { permission: { code: 'seller:read' } },
                    { permission: { code: 'tax_registrations:read' } },
                    { permission: { code: 'tax_registrations:write' } },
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
                  { permission: { code: 'company:read' } },
                  { permission: { code: 'seller:read' } },
                  { permission: { code: 'tax_registrations:read' } },
                  { permission: { code: 'tax_registrations:write' } },
                ],
              },
            },
          });
        }
        return Promise.resolve({
          id: where.id ?? 2n,
          email: 'seller@example.com',
          phone: null,
          fullName: 'Seller User',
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
          mfaEnabled: false,
          passwordHash: null,
          failedLoginAttempts: 0,
          lockedUntil: null,
          passwordChangedAt: null,
          createdAt: now,
          updatedAt: now,
          userRoles: [{ role: { code: 'seller_owner', rolePermissions: [] } }],
          platformStaff: null,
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
      findUnique: jest.fn(({ where }: { where: { userId?: bigint } }) => {
        if (where.userId === 1n) {
          return Promise.resolve({
            userId: 1n,
            status: 'active',
            user: { isActive: true, mfaEnabled: true },
            role: { code: 'super_admin', rolePermissions: [] },
          });
        }
        return Promise.resolve(null);
      }),
    },
    company: {
      count: jest.fn(({ where }: { where?: { verificationStatus?: string } }) => {
        const list = where?.verificationStatus
          ? companies.filter((c) => c.verificationStatus === where.verificationStatus)
          : companies;
        return Promise.resolve(list.length);
      }),
      findMany: jest.fn(({ where }: { where?: { verificationStatus?: string } }) => {
        const list = where?.verificationStatus
          ? companies.filter((c) => c.verificationStatus === where.verificationStatus)
          : companies;
        return Promise.resolve(list);
      }),
    },
    seller: {
      count: jest.fn(({ where }: { where?: { verificationStatus?: string } }) => {
        const list = where?.verificationStatus
          ? sellers.filter((s) => s.verificationStatus === where.verificationStatus)
          : sellers;
        return Promise.resolve(list.length);
      }),
      findMany: jest.fn(({ where }: { where?: { verificationStatus?: string } }) => {
        const list = where?.verificationStatus
          ? sellers.filter((s) => s.verificationStatus === where.verificationStatus)
          : sellers;
        return Promise.resolve(list);
      }),
    },
    taxRegistration: {
      count: jest.fn(() => Promise.resolve(taxRegistrations.length)),
      findMany: jest.fn(() => Promise.resolve(taxRegistrations)),
      findUnique: jest.fn(({ where }: { where: { id: bigint } }) =>
        Promise.resolve(taxRegistrations.find((r) => r.id === where.id) ?? null),
      ),
      update: jest.fn(
        ({
          where,
          data,
        }: {
          where: { id: bigint };
          data: {
            status: string;
            verifiedAt: Date | null;
            verifiedByUserId: bigint | null;
            rejectionReason: string | null;
          };
        }) => {
          const row = taxRegistrations.find((r) => r.id === where.id)!;
          row.status = data.status;
          row.verifiedAt = data.verifiedAt;
          row.verifiedByUserId = data.verifiedByUserId;
          row.rejectionReason = data.rejectionReason;
          return Promise.resolve(row);
        },
      ),
    },
    auditLog: { create: jest.fn(() => Promise.resolve({})) },
  };

  return prisma;
}

describe('Admin Verifications Queue & Tax Registrations (e2e)', () => {
  let app: INestApplication;
  let adminToken: string;
  let sellerToken: string;

  beforeAll(async () => {
    const mockPrisma = createVerificationsMockPrisma();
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
      {
        secret: config.jwtAccessSecret,
        issuer: config.jwtIssuer,
        audience: config.jwtAudience,
      },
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
      {
        secret: config.jwtAccessSecret,
        issuer: config.jwtIssuer,
        audience: config.jwtAudience,
      },
    );
  });

  afterAll(async () => {
    await app.close();
  });

  it('blocks non-staff access to admin verification queues', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/admin/companies')
      .set('Authorization', `Bearer ${sellerToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/admin/tax-registrations')
      .set('Authorization', `Bearer ${sellerToken}`)
      .expect(403);
  });

  it('lists pending companies and sellers for admin queues', async () => {
    const compRes = await request(app.getHttpServer())
      .get('/api/v1/admin/companies?verification_status=pending')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(compRes.body.total).toBe(1);
    expect(compRes.body.items[0].legal_name).toBe('Acme Procurement Ltd.');

    const sellerRes = await request(app.getHttpServer())
      .get('/api/v1/admin/sellers?verification_status=pending')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(sellerRes.body.total).toBe(1);
    expect(sellerRes.body.items[0].store_name).toBe('Demo Wholesale Store');
  });

  it('lists, validates, rejects, and verifies tax registrations', async () => {
    const listRes = await request(app.getHttpServer())
      .get('/api/v1/admin/tax-registrations')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(listRes.body.total).toBe(1);
    expect(listRes.body.items[0].tax_id).toBe('BD-VAT-100200');

    // Reject without reason -> 400
    await request(app.getHttpServer())
      .patch('/api/v1/admin/tax-registrations/1/verify')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'rejected' })
      .expect(400);

    // Reject with reason -> 200
    const rejectRes = await request(app.getHttpServer())
      .patch('/api/v1/admin/tax-registrations/1/verify')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'rejected', rejection_reason: 'Invalid VAT certificate' })
      .expect(200);
    expect(rejectRes.body.status).toBe('rejected');
    expect(rejectRes.body.rejection_reason).toBe('Invalid VAT certificate');

    // Verify -> 200
    const verifyRes = await request(app.getHttpServer())
      .patch('/api/v1/admin/tax-registrations/1/verify')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'verified' })
      .expect(200);
    expect(verifyRes.body.status).toBe('verified');
    expect(verifyRes.body.rejection_reason).toBeNull();
  });
});
