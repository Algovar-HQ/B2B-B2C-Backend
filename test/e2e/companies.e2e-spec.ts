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

function createCompanyTestPrismaMock() {
  let userSeq = 1n;
  let sessionSeq = 1n;
  let roleSeq = 1n;
  let otpSeq = 1n;
  let companySeq = 1n;

  const users: MockUser[] = [];
  const sessions: Array<Record<string, unknown>> = [];
  const otpChallenges: Array<Record<string, unknown>> = [];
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
        { permission: { code: 'company:read' } },
        { permission: { code: 'company:write' } },
      ],
    },
    {
      id: roleSeq++,
      scope: 'customer',
      code: 'customer',
      name: 'Customer',
      rolePermissions: [],
    },
    {
      id: roleSeq++,
      scope: 'company',
      code: 'b2b_buyer',
      name: 'B2B Buyer',
      rolePermissions: [
        { permission: { code: 'company:read' } },
        { permission: { code: 'company:write' } },
      ],
    },
  ];
  const companies: Array<Record<string, unknown>> = [];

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
      findUnique: jest.fn(
        ({
          where,
        }: {
          where: { id?: bigint; email?: string; phone?: string; referralCode?: string };
        }) => {
          const found = users.find(
            (u) =>
              (where.id !== undefined && u.id === where.id) ||
              (where.email !== undefined && u.email === where.email) ||
              (where.phone !== undefined && u.phone === where.phone) ||
              (where.referralCode !== undefined && u.referralCode === where.referralCode),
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
    otpChallenge: {
      findFirst: jest.fn(
        ({
          where,
        }: {
          where: {
            identifier: string;
            channel: string;
            purpose: string;
            consumedAt?: null;
          };
        }) => {
          const matches = otpChallenges
            .filter(
              (c) =>
                c.identifier === where.identifier &&
                c.channel === where.channel &&
                c.purpose === where.purpose &&
                (where.consumedAt !== null || c.consumedAt === null),
            )
            .sort((a, b) => (b.createdAt as Date).getTime() - (a.createdAt as Date).getTime());
          return Promise.resolve(matches[0] ?? null);
        },
      ),
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        const created = {
          id: otpSeq++,
          ...data,
          attempts: 0,
          consumedAt: null,
          createdAt: new Date(),
        };
        otpChallenges.push(created);
        return Promise.resolve(created);
      }),
      updateMany: jest.fn(
        ({
          where,
          data,
        }: {
          where: { id?: bigint; identifier?: string; consumedAt?: null };
          data: Record<string, unknown>;
        }) => {
          let count = 0;
          for (const c of otpChallenges) {
            if (where.id !== undefined && c.id !== where.id) continue;
            if (where.identifier !== undefined && c.identifier !== where.identifier) continue;
            if (where.consumedAt === null && c.consumedAt !== null) continue;
            Object.assign(c, data);
            count++;
          }
          return Promise.resolve({ count });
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
      update: jest.fn(
        ({ where, data }: { where: { id: bigint }; data: Record<string, unknown> }) => {
          const found = companies.find((c) => c.id === where.id);
          if (!found) return Promise.reject(new Error('Company not found'));
          Object.assign(found, data, { updatedAt: new Date() });
          return Promise.resolve(found);
        },
      ),
      findMany: jest.fn(
        ({
          where,
          skip = 0,
          take = 20,
        }: {
          where?: Record<string, unknown>;
          skip?: number;
          take?: number;
        }) => {
          const matches = filterCompaniesMock(companies, where)
            .slice()
            .sort((a, b) => (b.createdAt as Date).getTime() - (a.createdAt as Date).getTime());
          return Promise.resolve(matches.slice(skip, skip + take));
        },
      ),
      count: jest.fn(({ where }: { where?: Record<string, unknown> }) =>
        Promise.resolve(filterCompaniesMock(companies, where).length),
      ),
    },
    auditLog: {
      create: jest.fn(() => Promise.resolve({ id: 1n })),
    },
    $transaction: jest.fn(async (arg: unknown) => {
      if (typeof arg === 'function') {
        return (arg as (tx: unknown) => Promise<unknown>)(client);
      }
      return Promise.all(arg as Promise<unknown>[]);
    }),
    seedAdmin: async () => {
      const adminHash = await argon2.hash('AdminPass123!', { type: argon2.argon2id });
      const admin: MockUser = {
        id: userSeq++,
        email: 'admin@example.com',
        phone: null,
        emailVerifiedAt: new Date(),
        phoneVerifiedAt: null,
        passwordHash: adminHash,
        fullName: 'Platform Admin',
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
        permissions: ['company:read', 'company:write'],
      };
      users.push(admin);
    },
  };

  return client;
}

describe('Companies B2B Onboarding (e2e)', () => {
  let app: INestApplication<App> | undefined;
  const prismaMock = createCompanyTestPrismaMock();
  const dispatchedEmailOtps = new Map<string, string>();

  const emailMock = {
    isConfigured: () => true,
    sendMail: jest.fn(() => Promise.resolve()),
    sendOtpEmail: jest.fn((to: string, code: string) => {
      dispatchedEmailOtps.set(to, code);
      return Promise.resolve();
    }),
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
    await prismaMock.seedAdmin();

    const moduleFixture: TestingModule = await Test.createTestingModule({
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

    app = moduleFixture.createNestApplication();
    app.use(cookieParser());
    const config = app.get(AppConfigService);
    app.setGlobalPrefix(config.apiPrefix);
    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('verifies email before creating user, enforces 1 company per user, isolates owners, and supports admin KYB verification', async () => {
    // 1. B2C customer registers + verifies email, then cannot create a company (403)
    await request(app!.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'retail@example.com',
        password: 'Password123!',
        full_name: 'Retail Customer',
        account_type: 'customer',
      })
      .expect(201);

    const custReg = await request(app!.getHttpServer())
      .post('/api/v1/auth/register/verify')
      .send({
        email: 'retail@example.com',
        code: dispatchedEmailOtps.get('retail@example.com'),
      })
      .expect(201);

    await request(app!.getHttpServer())
      .post('/api/v1/companies')
      .set('Authorization', `Bearer ${custReg.body.tokens.access_token}`)
      .send({ legal_name: 'Blocked Retail Co' })
      .expect(403);

    // 2. Pending b2b_buyer cannot log in before verifying email OTP (401)
    await request(app!.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'owner@apex.com',
        password: 'Password123!',
        full_name: 'Apex Owner',
        account_type: 'b2b_buyer',
      })
      .expect(201);

    await request(app!.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'owner@apex.com', password: 'Password123!' })
      .expect(401);

    // 3. Verify 6-digit OTP to create verified b2b_buyer account
    const buyerVerifyRes = await request(app!.getHttpServer())
      .post('/api/v1/auth/register/verify')
      .send({
        email: 'owner@apex.com',
        code: dispatchedEmailOtps.get('owner@apex.com'),
      })
      .expect(201);

    expect(buyerVerifyRes.body.user.email_verified_at).toBeTruthy();
    const ownerToken = buyerVerifyRes.body.tokens.access_token as string;

    // 4. Verified b2b_buyer creates ONE company, and second creation is rejected (409)
    const companyRes = await request(app!.getHttpServer())
      .post('/api/v1/companies')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        legal_name: 'Apex Industrial Ltd.',
        trading_name: 'Apex Industrial',
      })
      .expect(201);

    expect(companyRes.body.verification_status).toBe('pending');
    const companyId = companyRes.body.id as string;

    await request(app!.getHttpServer())
      .post('/api/v1/companies')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ legal_name: 'Second Company Ltd.' })
      .expect(409);

    const meRes = await request(app!.getHttpServer())
      .get('/api/v1/companies/me')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    expect(meRes.body.id).toBe(companyId);

    // 5. Another buyer cannot view or update someone else's company (403)
    await request(app!.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'other@apex.com',
        password: 'Password123!',
        full_name: 'Other Buyer',
        account_type: 'b2b_buyer',
      })
      .expect(201);

    const otherBuyerReg = await request(app!.getHttpServer())
      .post('/api/v1/auth/register/verify')
      .send({
        email: 'other@apex.com',
        code: dispatchedEmailOtps.get('other@apex.com'),
      })
      .expect(201);

    const otherToken = otherBuyerReg.body.tokens.access_token as string;

    await request(app!.getHttpServer())
      .get(`/api/v1/companies/${companyId}`)
      .set('Authorization', `Bearer ${otherToken}`)
      .expect(403);

    await request(app!.getHttpServer())
      .patch(`/api/v1/companies/${companyId}`)
      .set('Authorization', `Bearer ${otherToken}`)
      .send({ trading_name: 'Unauthorized Rename' })
      .expect(403);

    // Owner can update their own company
    const updatedRes = await request(app!.getHttpServer())
      .patch(`/api/v1/companies/${companyId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ trading_name: 'Apex Trading' })
      .expect(200);
    expect(updatedRes.body.trading_name).toBe('Apex Trading');

    // 6. Platform admin verifies the company
    const adminLogin = await request(app!.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'admin@example.com', password: 'AdminPass123!' })
      .expect(200);

    const verifyRes = await request(app!.getHttpServer())
      .patch(`/api/v1/companies/${companyId}/verify`)
      .set('Authorization', `Bearer ${adminLogin.body.tokens.access_token}`)
      .send({ decision: 'verified', is_tax_exempt: true })
      .expect(200);

    expect(verifyRes.body.verification_status).toBe('verified');
    expect(verifyRes.body.is_tax_exempt).toBe(true);

    // 7. Admin lists companies with RBAC enforcement and filters
    await request(app!.getHttpServer()).get('/api/v1/companies').expect(401);

    await request(app!.getHttpServer())
      .get('/api/v1/companies')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(403);

    await request(app!.getHttpServer())
      .get('/api/v1/companies?verification_status=invalid')
      .set('Authorization', `Bearer ${adminLogin.body.tokens.access_token}`)
      .expect(400);

    const listRes = await request(app!.getHttpServer())
      .get('/api/v1/companies?search=Apex&verification_status=verified&is_tax_exempt=true')
      .set('Authorization', `Bearer ${adminLogin.body.tokens.access_token}`)
      .expect(200);

    expect(listRes.body.items).toHaveLength(1);
    expect(listRes.body.items[0].id).toBe(companyId);
    expect(listRes.body.meta).toEqual({
      page: 1,
      limit: 20,
      total: 1,
      total_pages: 1,
    });

    const emptyListRes = await request(app!.getHttpServer())
      .get('/api/v1/companies?verification_status=pending')
      .set('Authorization', `Bearer ${adminLogin.body.tokens.access_token}`)
      .expect(200);

    expect(emptyListRes.body.items).toHaveLength(0);
    expect(emptyListRes.body.meta.total).toBe(0);
  });
});

function matchesCompanyClause(
  company: Record<string, unknown>,
  clause: Record<string, unknown>,
): boolean {
  if (Array.isArray(clause.AND)) {
    return (clause.AND as Record<string, unknown>[]).every((c) => matchesCompanyClause(company, c));
  }
  if (Array.isArray(clause.OR)) {
    return (clause.OR as Record<string, unknown>[]).some((c) => matchesCompanyClause(company, c));
  }
  for (const [key, expected] of Object.entries(clause)) {
    const actual = company[key];
    if (
      expected &&
      typeof expected === 'object' &&
      'contains' in (expected as Record<string, unknown>)
    ) {
      const term = String((expected as { contains: string }).contains).toLowerCase();
      if (typeof actual !== 'string' || !actual.toLowerCase().includes(term)) {
        return false;
      }
    } else if (actual !== expected) {
      return false;
    }
  }
  return true;
}

function filterCompaniesMock(
  rows: Array<Record<string, unknown>>,
  where?: Record<string, unknown>,
): Array<Record<string, unknown>> {
  if (!where || Object.keys(where).length === 0) return rows;
  return rows.filter((row) => matchesCompanyClause(row, where));
}
