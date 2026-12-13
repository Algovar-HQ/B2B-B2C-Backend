import { jest } from '@jest/globals';
import { type INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import * as argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import sharp from 'sharp';
import request from 'supertest';
import { type App } from 'supertest/types';
import { AppModule } from '../../src/app.module';
import { AppConfigService } from '../../src/common/config/app-config.service';
import { PrismaService } from '../../src/database/prisma.service';
import { LocalStorageService } from '../../src/modules/documents/storage/local-storage.service';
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
  countryCode: string | null;
  phoneCountryCode: string | null;
  timezone: string | null;
  createdAt: Date;
  updatedAt: Date;
  roles: string[];
  permissions: string[];
}

function createDocumentsTestPrismaMock() {
  let userSeq = 1n;
  let sessionSeq = 1n;
  let roleSeq = 1n;
  let sellerSeq = 1n;
  let sellerMemberSeq = 1n;
  let sellerVerificationSeq = 1n;
  let companySeq = 1n;
  let documentSeq = 1n;

  const users: MockUser[] = [];
  const sessions: Array<Record<string, unknown>> = [];
  const sellers: Array<Record<string, unknown>> = [];
  const sellerMembers: Array<Record<string, unknown>> = [];
  const sellerVerifications: Array<Record<string, unknown>> = [];
  const companies: Array<Record<string, unknown>> = [];
  const documents: Array<Record<string, unknown>> = [];

  const roles: Array<{
    id: bigint;
    scope: string;
    code: string;
    name: string;
    rolePermissions: Array<{ permission: { code: string } }>;
  }> = [
    {
      id: roleSeq++,
      scope: 'platform',
      code: 'platform_admin',
      name: 'Platform Admin',
      rolePermissions: [
        { permission: { code: 'seller:read' } },
        { permission: { code: 'seller:write' } },
        { permission: { code: 'company:read' } },
        { permission: { code: 'company:write' } },
        { permission: { code: 'documents:read' } },
        { permission: { code: 'documents:write' } },
      ],
    },
    {
      id: roleSeq++,
      scope: 'seller',
      code: 'seller',
      name: 'Seller',
      rolePermissions: [{ permission: { code: 'seller:read' } }],
    },
    {
      id: roleSeq++,
      scope: 'seller',
      code: 'seller_owner',
      name: 'Seller Owner',
      rolePermissions: [
        { permission: { code: 'seller:read' } },
        { permission: { code: 'seller:write' } },
      ],
    },
    {
      id: roleSeq++,
      scope: 'company',
      code: 'b2b_buyer',
      name: 'B2B Buyer',
      rolePermissions: [
        { permission: { code: 'company:read' } },
        { permission: { code: 'company:write' } },
        { permission: { code: 'documents:read' } },
        { permission: { code: 'documents:write' } },
      ],
    },
  ];

  const documentTypes = [
    {
      code: 'seller_trade_license',
      name: 'Trade License / Business Registration',
      appliesTo: 'seller',
      countryCode: null,
      isRequired: true,
      hasExpiry: true,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      code: 'seller_owner_id',
      name: 'Owner / Authorized Signatory ID',
      appliesTo: 'seller',
      countryCode: null,
      isRequired: true,
      hasExpiry: true,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      code: 'seller_bank_proof',
      name: 'Bank Account / MFS Ownership Proof',
      appliesTo: 'seller',
      countryCode: null,
      isRequired: true,
      hasExpiry: false,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      code: 'company_trade_license',
      name: 'Company Trade License / Certificate of Incorporation',
      appliesTo: 'company',
      countryCode: null,
      isRequired: true,
      hasExpiry: true,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      code: 'company_tax_exemption_certificate',
      name: 'Tax Exemption Certificate',
      appliesTo: 'company',
      countryCode: null,
      isRequired: false,
      hasExpiry: true,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ];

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

  const filterDocuments = (where: Record<string, unknown> | undefined) =>
    documents.filter((doc) => {
      if (!where) return true;
      if (where.sellerId !== undefined && doc.sellerId !== where.sellerId) return false;
      if (where.companyId !== undefined && doc.companyId !== where.companyId) return false;
      if (where.userId !== undefined && doc.userId !== where.userId) return false;
      if (where.documentTypeCode !== undefined && doc.documentTypeCode !== where.documentTypeCode) {
        return false;
      }
      if (where.status !== undefined) {
        if (typeof where.status === 'string' && doc.status !== where.status) return false;
        if (
          typeof where.status === 'object' &&
          where.status !== null &&
          'not' in where.status &&
          doc.status === (where.status as { not: string }).not
        ) {
          return false;
        }
      }
      return true;
    });

  const client = {
    checkConnection: jest.fn(() => Promise.resolve({ status: 'up' as const, latencyMs: 1 })),
    onModuleInit: jest.fn(),
    onModuleDestroy: jest.fn(),
    user: {
      findUnique: jest.fn(
        ({ where }: { where: { id?: bigint; email?: string; phone?: string } }) => {
          const found = users.find(
            (u) =>
              (where.id !== undefined && u.id === where.id) ||
              (where.email !== undefined && u.email === where.email) ||
              (where.phone !== undefined && u.phone === where.phone),
          );
          return Promise.resolve(found ? buildUserWithAccess(found) : null);
        },
      ),
      findUniqueOrThrow: jest.fn(({ where }: { where: { id: bigint } }) => {
        const found = users.find((u) => u.id === where.id);
        if (!found) return Promise.reject(new Error('User not found'));
        return Promise.resolve(buildUserWithAccess(found));
      }),
      create: jest.fn(({ data }: { data: Partial<MockUser> }) => {
        const now = new Date();
        const created: MockUser = {
          id: userSeq++,
          email: data.email ?? null,
          phone: data.phone ?? null,
          emailVerifiedAt: data.emailVerifiedAt ?? null,
          phoneVerifiedAt: data.phoneVerifiedAt ?? null,
          passwordHash: data.passwordHash ?? null,
          fullName: data.fullName ?? '',
          avatarUrl: null,
          locale: data.locale ?? 'en',
          mfaEnabled: false,
          mfaSecret: null,
          referralCode: data.referralCode ?? null,
          referredByUserId: data.referredByUserId ?? null,
          marketingOptIn: data.marketingOptIn ?? false,
          termsAcceptedAt: data.termsAcceptedAt ?? now,
          lastLoginAt: data.lastLoginAt ?? now,
          failedLoginAttempts: 0,
          lockedUntil: null,
          passwordChangedAt: null,
          isActive: true,
          countryCode: data.countryCode ?? null,
          phoneCountryCode: data.phoneCountryCode ?? null,
          timezone: data.timezone ?? null,
          createdAt: now,
          updatedAt: now,
          roles: [],
          permissions: [],
        };
        users.push(created);
        return Promise.resolve(created);
      }),
      update: jest.fn(({ where, data }: { where: { id: bigint }; data: Partial<MockUser> }) => {
        const found = users.find((u) => u.id === where.id);
        if (!found) return Promise.reject(new Error('User not found'));
        Object.assign(found, data, { updatedAt: new Date() });
        return Promise.resolve(buildUserWithAccess(found));
      }),
    },
    role: {
      upsert: jest.fn(
        ({
          where,
          create,
        }: {
          where: { scope_code: { scope: string; code: string } };
          create: { scope: string; code: string; name: string };
        }) => {
          let role = roles.find(
            (r) => r.scope === where.scope_code.scope && r.code === where.scope_code.code,
          );
          if (!role) {
            role = {
              id: roleSeq++,
              scope: create.scope,
              code: create.code,
              name: create.name,
              rolePermissions: [],
            };
            roles.push(role);
          }
          return Promise.resolve(role);
        },
      ),
    },
    userRole: {
      create: jest.fn(({ data }: { data: { userId: bigint; roleId: bigint } }) => {
        const user = users.find((u) => u.id === data.userId);
        const role = roles.find((r) => r.id === data.roleId);
        if (user && role && !user.roles.includes(role.code)) {
          user.roles.push(role.code);
        }
        return Promise.resolve(data);
      }),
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
      findUnique: jest.fn(({ where }: { where: { id?: bigint; createdByUserId?: bigint } }) => {
        const found = companies.find(
          (c) =>
            (where.id !== undefined && c.id === where.id) ||
            (where.createdByUserId !== undefined && c.createdByUserId === where.createdByUserId),
        );
        return Promise.resolve(found ?? null);
      }),
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        const now = new Date();
        const created = {
          id: companySeq++,
          legalName: data.legalName,
          tradingName: data.tradingName ?? null,
          taxId: data.taxId ?? null,
          vatNumber: data.vatNumber ?? null,
          tradeLicenseNumber: data.tradeLicenseNumber ?? null,
          email: data.email ?? null,
          phone: data.phone ?? null,
          countryCode: data.countryCode ?? 'BD',
          defaultCurrencyCode: data.defaultCurrencyCode ?? 'BDT',
          defaultLocale: data.defaultLocale ?? null,
          timezone: data.timezone ?? null,
          isTaxExempt: false,
          taxExemptReference: null,
          taxExemptUntil: null,
          verificationStatus: 'pending',
          rejectionReason: null,
          verifiedByUserId: null,
          verifiedAt: null,
          createdByUserId: data.createdByUserId,
          createdAt: now,
          updatedAt: now,
        };
        companies.push(created);
        return Promise.resolve(created);
      }),
    },
    seller: {
      findUnique: jest.fn(
        ({ where }: { where: { id?: bigint; createdByUserId?: bigint; storeSlug?: string } }) => {
          const found = sellers.find(
            (s) =>
              (where.id !== undefined && s.id === where.id) ||
              (where.createdByUserId !== undefined &&
                s.createdByUserId === where.createdByUserId) ||
              (where.storeSlug !== undefined && s.storeSlug === where.storeSlug),
          );
          return Promise.resolve(found ?? null);
        },
      ),
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        const now = new Date();
        const created = {
          id: sellerSeq++,
          legalName: data.legalName,
          storeName: data.storeName,
          storeSlug: data.storeSlug,
          taxId: data.taxId ?? null,
          vatNumber: data.vatNumber ?? null,
          tradeLicenseNumber: data.tradeLicenseNumber ?? null,
          email: data.email ?? null,
          phone: data.phone ?? null,
          addressLine1: data.addressLine1 ?? null,
          addressLine2: data.addressLine2 ?? null,
          city: data.city ?? null,
          region: data.region ?? null,
          postalCode: data.postalCode ?? null,
          countryCode: data.countryCode ?? 'BD',
          defaultCurrencyCode: data.defaultCurrencyCode ?? 'BDT',
          defaultLocale: data.defaultLocale ?? null,
          timezone: data.timezone ?? null,
          logoUrl: null,
          bannerUrl: null,
          description: null,
          b2bMinOrderValue: data.b2bMinOrderValue ?? '0.00',
          b2bMinOrderCurrencyCode: data.b2bMinOrderCurrencyCode ?? 'BDT',
          payoutHold: false,
          verificationStatus: 'pending',
          rejectionReason: null,
          termsAcceptedAt: data.termsAcceptedAt ?? now,
          approvedAt: null,
          createdByUserId: data.createdByUserId,
          createdAt: now,
          updatedAt: now,
        };
        sellers.push(created);
        return Promise.resolve(created);
      }),
      update: jest.fn(
        ({ where, data }: { where: { id: bigint }; data: Record<string, unknown> }) => {
          const found = sellers.find((s) => s.id === where.id);
          if (!found) return Promise.reject(new Error('Seller not found'));
          Object.assign(found, data, { updatedAt: new Date() });
          return Promise.resolve(found);
        },
      ),
    },
    sellerMember: {
      findUnique: jest.fn(
        ({
          where,
        }: {
          where: { userId?: bigint; sellerId_userId?: { sellerId: bigint; userId: bigint } };
        }) => {
          const m = sellerMembers.find(
            (row) =>
              (where.userId !== undefined && row.userId === where.userId) ||
              (where.sellerId_userId !== undefined &&
                row.sellerId === where.sellerId_userId.sellerId &&
                row.userId === where.sellerId_userId.userId),
          );
          if (!m) return Promise.resolve(null);
          const seller = sellers.find((s) => s.id === m.sellerId);
          const role = roles.find((r) => r.id === m.roleId);
          const user = users.find((u) => u.id === m.userId);
          return Promise.resolve({
            ...m,
            seller,
            role: role
              ? { ...role, rolePermissions: role.rolePermissions }
              : { code: 'seller_owner', name: 'Seller Owner', rolePermissions: [] },
            user,
          });
        },
      ),
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        const now = new Date();
        const created = {
          id: sellerMemberSeq++,
          sellerId: data.sellerId,
          userId: data.userId,
          roleId: data.roleId,
          roleScope: data.roleScope ?? 'seller',
          status: data.status ?? 'active',
          createdAt: now,
          updatedAt: now,
        };
        sellerMembers.push(created);
        return Promise.resolve(created);
      }),
    },
    sellerVerification: {
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        const now = new Date();
        const created = {
          id: sellerVerificationSeq++,
          sellerId: data.sellerId,
          status: data.status ?? 'pending',
          profileSnapshot: data.profileSnapshot,
          submittedByUserId: data.submittedByUserId,
          submittedAt: now,
          reviewedByUserId: data.reviewedByUserId ?? null,
          reviewedAt: data.reviewedAt ?? null,
          reviewNote: data.reviewNote ?? null,
          createdAt: now,
          updatedAt: now,
        };
        sellerVerifications.push(created);
        return Promise.resolve(created);
      }),
    },
    documentType: {
      findMany: jest.fn(
        ({
          where,
        }: {
          where?: { appliesTo?: string; isActive?: boolean; code?: { in?: string[] } };
        }) =>
          Promise.resolve(
            documentTypes.filter((dt) => {
              if (where?.appliesTo && dt.appliesTo !== where.appliesTo) return false;
              if (where?.isActive !== undefined && dt.isActive !== where.isActive) return false;
              if (where?.code?.in && !where.code.in.includes(dt.code)) return false;
              return true;
            }),
          ),
      ),
      findUnique: jest.fn(({ where }: { where: { code: string } }) =>
        Promise.resolve(documentTypes.find((dt) => dt.code === where.code) ?? null),
      ),
    },
    document: {
      findUnique: jest.fn(({ where }: { where: { id: bigint } }) =>
        Promise.resolve(documents.find((d) => d.id === where.id) ?? null),
      ),
      findMany: jest.fn(({ where }: { where?: Record<string, unknown> }) =>
        Promise.resolve(filterDocuments(where)),
      ),
      count: jest.fn(({ where }: { where?: Record<string, unknown> }) =>
        Promise.resolve(filterDocuments(where).length),
      ),
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        const now = new Date();
        const created = {
          id: documentSeq++,
          ...data,
          userId: data.userId ?? null,
          sellerId: data.sellerId ?? null,
          companyId: data.companyId ?? null,
          reviewedByUserId: null,
          reviewedAt: null,
          reviewNote: null,
          createdAt: now,
          updatedAt: now,
        };
        documents.push(created);
        return Promise.resolve(created);
      }),
      update: jest.fn(
        ({ where, data }: { where: { id: bigint }; data: Record<string, unknown> }) => {
          const found = documents.find((d) => d.id === where.id);
          if (!found) return Promise.reject(new Error('Document not found'));
          Object.assign(found, data, { updatedAt: new Date() });
          return Promise.resolve(found);
        },
      ),
    },
    auditLog: {
      create: jest.fn(() => Promise.resolve({})),
    },
    $transaction: jest.fn(async (cb: (tx: typeof client) => Promise<unknown>) => cb(client)),
    seedAdmin: async () => {
      const now = new Date();
      users.push({
        id: userSeq++,
        email: 'admin@platform.com',
        phone: null,
        emailVerifiedAt: now,
        phoneVerifiedAt: null,
        passwordHash: await argon2.hash('AdminPass123!'),
        fullName: 'Platform Admin',
        avatarUrl: null,
        locale: 'en',
        mfaEnabled: false,
        mfaSecret: null,
        referralCode: null,
        referredByUserId: null,
        marketingOptIn: false,
        termsAcceptedAt: now,
        lastLoginAt: null,
        failedLoginAttempts: 0,
        lockedUntil: null,
        passwordChangedAt: null,
        isActive: true,
        countryCode: 'BD',
        phoneCountryCode: null,
        timezone: null,
        createdAt: now,
        updatedAt: now,
        roles: ['platform_admin'],
        permissions: [
          'seller:read',
          'seller:write',
          'company:read',
          'company:write',
          'documents:read',
          'documents:write',
        ],
      });
    },
  };

  return client;
}

describe('Documents & Private Storage (e2e)', () => {
  let app: INestApplication<App> | undefined;
  let tempStorageDir: string;
  const redisStore = new Map<string, string>();
  const dispatchedEmailOtps = new Map<string, string>();
  const prismaMock = createDocumentsTestPrismaMock();

  beforeAll(async () => {
    await prismaMock.seedAdmin();
    tempStorageDir = await fs.mkdtemp(path.join(os.tmpdir(), 'b2b-documents-e2e-'));

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .overrideProvider(LocalStorageService)
      .useValue(
        new LocalStorageService({
          localStoragePath: tempStorageDir,
        } as AppConfigService),
      )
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
      .overrideProvider(EmailService)
      .useValue({
        isConfigured: () => true,
        sendOtpEmail: jest.fn((to: string, code: string) => {
          dispatchedEmailOtps.set(to, code);
          return Promise.resolve();
        }),
        sendSellerInvitationEmail: jest.fn(() => Promise.resolve()),
        sendPlatformInvitationEmail: jest.fn(() => Promise.resolve()),
      })
      .overrideProvider(SmsService)
      .useValue({
        sendOtpSms: jest.fn(() => Promise.resolve()),
        sendSellerInvitationSms: jest.fn(() => Promise.resolve()),
        sendPlatformInvitationSms: jest.fn(() => Promise.resolve()),
      })
      .compile();

    app = moduleFixture.createNestApplication();
    const config = app.get(AppConfigService);
    app.use(cookieParser());
    app.setGlobalPrefix(config.apiPrefix);
    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
    if (tempStorageDir) {
      await fs.rm(tempStorageDir, { recursive: true, force: true });
    }
  });

  it('supports seller & company PDF/image uploads to private storage, RBAC isolation, snapshots, and admin review', async () => {
    // 1. Register + verify seller & buyer accounts
    await request(app!.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'seller@dhaka.com',
        password: 'Password123!',
        full_name: 'Dhaka Seller',
        account_type: 'seller',
      })
      .expect(201);

    const sellerVerify = await request(app!.getHttpServer())
      .post('/api/v1/auth/register/verify')
      .send({
        email: 'seller@dhaka.com',
        code: dispatchedEmailOtps.get('seller@dhaka.com'),
      })
      .expect(201);
    const sellerToken = sellerVerify.body.tokens.access_token as string;

    await request(app!.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'buyer@apex.com',
        password: 'Password123!',
        full_name: 'Apex Buyer',
        account_type: 'b2b_buyer',
      })
      .expect(201);

    const buyerVerify = await request(app!.getHttpServer())
      .post('/api/v1/auth/register/verify')
      .send({
        email: 'buyer@apex.com',
        code: dispatchedEmailOtps.get('buyer@apex.com'),
      })
      .expect(201);
    const buyerToken = buyerVerify.body.tokens.access_token as string;

    // 2. Create seller store & buyer company
    const storeRes = await request(app!.getHttpServer())
      .post('/api/v1/sellers')
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({
        legal_name: 'Dhaka Trade Ltd',
        store_name: 'Dhaka Trade',
        store_slug: 'dhaka-trade',
        country_code: 'BD',
        default_currency_code: 'BDT',
        b2b_min_order_currency_code: 'BDT',
      })
      .expect(201);
    const sellerId = storeRes.body.id as string;

    const companyRes = await request(app!.getHttpServer())
      .post('/api/v1/companies')
      .set('Authorization', `Bearer ${buyerToken}`)
      .send({
        legal_name: 'Apex Buyers Ltd',
      })
      .expect(201);
    const companyId = companyRes.body.id as string;

    // 3. List supported document types
    const typesRes = await request(app!.getHttpServer())
      .get('/api/v1/documents/types')
      .query({ applies_to: 'seller' })
      .set('Authorization', `Bearer ${sellerToken}`)
      .expect(200);
    expect((typesRes.body as Array<{ code: string }>).map((t) => t.code)).toContain(
      'seller_trade_license',
    );

    // 4. Reject spoofed non-PDF file content (HTML disguised as .pdf)
    await request(app!.getHttpServer())
      .post('/api/v1/documents')
      .set('Authorization', `Bearer ${sellerToken}`)
      .field('document_type_code', 'seller_trade_license')
      .field('seller_id', sellerId)
      .attach('file', Buffer.from('<html>not a pdf</html>'), {
        filename: 'spoof.pdf',
        contentType: 'application/pdf',
      })
      .expect(400);

    // 5. Reject unauthenticated upload
    await request(app!.getHttpServer()).post('/api/v1/documents').expect(401);

    // 6. Seller uploads valid trade license PDF
    const pdfPayload = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n');
    const sellerDocRes = await request(app!.getHttpServer())
      .post('/api/v1/documents')
      .set('Authorization', `Bearer ${sellerToken}`)
      .field('document_type_code', 'seller_trade_license')
      .field('seller_id', sellerId)
      .field('reference_number', 'TRAD-001')
      .field('issued_on', '2026-01-01')
      .field('expires_on', '2027-01-01')
      .attach('file', pdfPayload, {
        filename: 'trade-license.pdf',
        contentType: 'application/pdf',
      })
      .expect(201);

    expect(sellerDocRes.body.status).toBe('pending');
    expect(sellerDocRes.body.seller_id).toBe(sellerId);
    expect(sellerDocRes.body.checksum_sha256).toHaveLength(64);
    const sellerDocId = sellerDocRes.body.id as string;

    // 7. Seller verification snapshot includes uploaded document checksum
    const verificationRes = await request(app!.getHttpServer())
      .post(`/api/v1/sellers/${sellerId}/verifications`)
      .set('Authorization', `Bearer ${sellerToken}`)
      .expect(201);
    expect(verificationRes.body.status).toBe('pending');
    expect(prismaMock.sellerVerification.create).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          profileSnapshot: expect.objectContaining({
            documents: expect.arrayContaining([
              expect.objectContaining({
                id: sellerDocId,
                document_type_code: 'seller_trade_license',
                status: 'pending',
              }),
            ]),
          }),
        }),
      }),
    );

    // 8. Buyer uploads company PNG image
    const pngPayload = await sharp({
      create: { width: 8, height: 8, channels: 4, background: { r: 0, g: 120, b: 255, alpha: 1 } },
    })
      .png()
      .toBuffer();
    const companyDocRes = await request(app!.getHttpServer())
      .post('/api/v1/documents')
      .set('Authorization', `Bearer ${buyerToken}`)
      .field('document_type_code', 'company_trade_license')
      .field('company_id', companyId)
      .attach('file', pngPayload, {
        filename: 'company-license.png',
        contentType: 'image/png',
      })
      .expect(201);
    const companyDocId = companyDocRes.body.id as string;

    // 9. Strict IDOR isolation: buyer cannot view/download seller doc & seller cannot access buyer doc
    await request(app!.getHttpServer())
      .get(`/api/v1/documents/${sellerDocId}`)
      .set('Authorization', `Bearer ${buyerToken}`)
      .expect(403);

    await request(app!.getHttpServer())
      .get(`/api/v1/documents/${sellerDocId}/download`)
      .set('Authorization', `Bearer ${buyerToken}`)
      .expect(403);

    await request(app!.getHttpServer())
      .get(`/api/v1/documents/${companyDocId}/download`)
      .set('Authorization', `Bearer ${sellerToken}`)
      .expect(403);

    // Non-admin cannot review documents (403)
    await request(app!.getHttpServer())
      .patch(`/api/v1/documents/${sellerDocId}/review`)
      .set('Authorization', `Bearer ${sellerToken}`)
      .send({ decision: 'approved' })
      .expect(403);

    // 10. Admin lists pending queue, downloads file with security headers, rejects doc
    const adminLogin = await request(app!.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'admin@platform.com', password: 'AdminPass123!' })
      .expect(200);
    const adminToken = adminLogin.body.tokens.access_token as string;

    const queueRes = await request(app!.getHttpServer())
      .get('/api/v1/documents')
      .query({ status: 'pending' })
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(queueRes.body.meta.total).toBe(2);

    const downloadRes = await request(app!.getHttpServer())
      .get(`/api/v1/documents/${sellerDocId}/download`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(downloadRes.headers['content-type']).toContain('application/pdf');
    expect(downloadRes.headers['x-content-type-options']).toBe('nosniff');
    expect(downloadRes.headers['content-disposition']).toContain('attachment;');
    expect(Buffer.from(downloadRes.body as Buffer).equals(pdfPayload)).toBe(true);

    const rejectRes = await request(app!.getHttpServer())
      .patch(`/api/v1/documents/${sellerDocId}/review`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'rejected', review_note: 'Blurry scan' })
      .expect(200);
    expect(rejectRes.body.status).toBe('rejected');

    // 11. Seller uploads replacement PDF and admin approves it
    const replacementRes = await request(app!.getHttpServer())
      .post('/api/v1/documents')
      .set('Authorization', `Bearer ${sellerToken}`)
      .field('document_type_code', 'seller_trade_license')
      .field('seller_id', sellerId)
      .field('replaces_document_id', sellerDocId)
      .attach('file', Buffer.from('%PDF-1.4\nclear scan'), {
        filename: 'trade-license-v2.pdf',
        contentType: 'application/pdf',
      })
      .expect(201);
    expect(replacementRes.body.replaces_document_id).toBe(sellerDocId);

    const approveRes = await request(app!.getHttpServer())
      .patch(`/api/v1/documents/${replacementRes.body.id}/review`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'approved', review_note: 'Verified' })
      .expect(200);
    expect(approveRes.body.status).toBe('approved');
  }, 30_000);

  it('creates a seller store AND uploads multiple KYC documents in a single multipart POST /api/v1/sellers request', async () => {
    await request(app!.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'onecall.seller@dhaka.com',
        password: 'Password123!',
        full_name: 'One Call Seller',
        account_type: 'seller',
      })
      .expect(201);

    const verifyRes = await request(app!.getHttpServer())
      .post('/api/v1/auth/register/verify')
      .send({
        email: 'onecall.seller@dhaka.com',
        code: dispatchedEmailOtps.get('onecall.seller@dhaka.com'),
      })
      .expect(201);
    const token = verifyRes.body.tokens.access_token as string;

    // 1. Invalid file content fails before creating the store
    await request(app!.getHttpServer())
      .post('/api/v1/sellers')
      .set('Authorization', `Bearer ${token}`)
      .field('legal_name', 'One Call Ltd')
      .field('store_name', 'One Call Store')
      .field('country_code', 'BD')
      .field('default_currency_code', 'BDT')
      .field('b2b_min_order_currency_code', 'BDT')
      .field('terms_accepted', 'true')
      .attach('trade_license', Buffer.from('<html/>'), {
        filename: 'spoof.pdf',
        contentType: 'application/pdf',
      })
      .expect(400);

    // 2. Valid multipart request omits store_slug (auto-generated) and stores 3 KYC files atomically
    const pdfBytes = Buffer.from('%PDF-1.4\nsingle-call-license\n');
    const jpgBytes = await sharp({
      create: { width: 8, height: 8, channels: 3, background: { r: 220, g: 40, b: 40 } },
    })
      .jpeg()
      .toBuffer();
    const pngBytes = await sharp({
      create: { width: 8, height: 8, channels: 4, background: { r: 40, g: 200, b: 40, alpha: 1 } },
    })
      .png()
      .toBuffer();

    const storeRes = await request(app!.getHttpServer())
      .post('/api/v1/sellers')
      .set('Authorization', `Bearer ${token}`)
      .field('legal_name', 'One Call Ltd')
      .field('store_name', 'One Call Store')
      .field('country_code', 'BD')
      .field('default_currency_code', 'BDT')
      .field('b2b_min_order_value', '1500.00')
      .field('b2b_min_order_currency_code', 'BDT')
      .field('terms_accepted', 'true')
      .attach('trade_license', pdfBytes, {
        filename: 'trade-license.pdf',
        contentType: 'application/pdf',
      })
      .attach('owner_id', jpgBytes, {
        filename: 'owner-nid.jpg',
        contentType: 'image/jpeg',
      })
      .attach('bank_proof', pngBytes, {
        filename: 'bank-proof.png',
        contentType: 'image/png',
      })
      .expect(201);

    expect(storeRes.body.store_slug).toBe('one-call-store');
    expect(storeRes.body.b2b_min_order_value).toBe('1500.00');
    expect(storeRes.body.documents).toHaveLength(3);
    const docs = storeRes.body.documents as Array<{ id: string; document_type_code: string }>;
    expect(docs.map((d) => d.document_type_code)).toEqual(
      expect.arrayContaining(['seller_trade_license', 'seller_owner_id', 'seller_bank_proof']),
    );

    const licenseDocId = docs.find((d) => d.document_type_code === 'seller_trade_license')!.id;

    // Initial verification snapshot created with the store includes all 3 docs
    expect(prismaMock.sellerVerification.create).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          profileSnapshot: expect.objectContaining({
            documents: expect.arrayContaining([
              expect.objectContaining({ document_type_code: 'seller_trade_license' }),
              expect.objectContaining({ document_type_code: 'seller_owner_id' }),
              expect.objectContaining({ document_type_code: 'seller_bank_proof' }),
            ]),
          }),
        }),
      }),
    );

    // Uploaded document is downloadable from private storage by authorized owner
    const downloadRes = await request(app!.getHttpServer())
      .get(`/api/v1/documents/${licenseDocId}/download`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(Buffer.from(downloadRes.body as Buffer).equals(pdfBytes)).toBe(true);
  }, 30_000);

  it('creates a company AND uploads multiple KYB documents in a single multipart POST /api/v1/companies request', async () => {
    await request(app!.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'onecall.buyer@apex.com',
        password: 'Password123!',
        full_name: 'One Call Buyer',
        account_type: 'b2b_buyer',
      })
      .expect(201);

    const verifyRes = await request(app!.getHttpServer())
      .post('/api/v1/auth/register/verify')
      .send({
        email: 'onecall.buyer@apex.com',
        code: dispatchedEmailOtps.get('onecall.buyer@apex.com'),
      })
      .expect(201);
    const buyerToken = verifyRes.body.tokens.access_token as string;

    // 1. Spoofed file rejected before creating company
    await request(app!.getHttpServer())
      .post('/api/v1/companies')
      .set('Authorization', `Bearer ${buyerToken}`)
      .field('legal_name', 'One Call Buyer Corp')
      .attach('trade_license', Buffer.from('<script>alert(1)</script>'), {
        filename: 'spoof.pdf',
        contentType: 'application/pdf',
      })
      .expect(400);

    // 2. Valid multipart request creates company + stores 2 KYB files atomically
    const coPdfBytes = Buffer.from('%PDF-1.4\ncompany-license\n');
    const exemptionPngBytes = await sharp({
      create: {
        width: 8,
        height: 8,
        channels: 4,
        background: { r: 100, g: 100, b: 200, alpha: 1 },
      },
    })
      .png()
      .toBuffer();

    const companyRes = await request(app!.getHttpServer())
      .post('/api/v1/companies')
      .set('Authorization', `Bearer ${buyerToken}`)
      .field('legal_name', 'One Call Buyer Corp')
      .field('trading_name', 'One Call Corp')
      .attach('trade_license', coPdfBytes, {
        filename: 'company-license.pdf',
        contentType: 'application/pdf',
      })
      .attach('tax_exemption_certificate', exemptionPngBytes, {
        filename: 'tax-exemption.png',
        contentType: 'image/png',
      })
      .expect(201);

    expect(companyRes.body.legal_name).toBe('One Call Buyer Corp');
    expect(companyRes.body.verification_status).toBe('pending');
    expect(companyRes.body.documents).toHaveLength(2);

    const docs = companyRes.body.documents as Array<{ id: string; document_type_code: string }>;
    expect(docs.map((d) => d.document_type_code)).toEqual(
      expect.arrayContaining(['company_trade_license', 'company_tax_exemption_certificate']),
    );

    const coLicenseDocId = docs.find((d) => d.document_type_code === 'company_trade_license')!.id;
    const downloadRes = await request(app!.getHttpServer())
      .get(`/api/v1/documents/${coLicenseDocId}/download`)
      .set('Authorization', `Bearer ${buyerToken}`)
      .expect(200);
    expect(Buffer.from(downloadRes.body as Buffer).equals(coPdfBytes)).toBe(true);
  }, 30_000);
});
