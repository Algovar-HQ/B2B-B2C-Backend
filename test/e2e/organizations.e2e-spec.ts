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

function createOrgTestPrismaMock() {
  let userSeq = 1n;
  let sessionSeq = 1n;
  let roleSeq = 1n;
  let otpSeq = 1n;
  let orgSeq = 1n;
  let branchSeq = 1n;
  let memberSeq = 1n;
  let inviteSeq = 1n;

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
        { permission: { code: 'org:read' } },
        { permission: { code: 'org:write' } },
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
      scope: 'organization',
      code: 'b2b_buyer',
      name: 'B2B Buyer',
      rolePermissions: [{ permission: { code: 'org:read' } }],
    },
  ];
  const organizations: Array<Record<string, unknown>> = [];
  const branches: Array<Record<string, unknown>> = [];
  const members: Array<Record<string, unknown>> = [];
  const invitations: Array<Record<string, unknown>> = [];

  const buildUserWithAccess = (u: MockUser) => ({
    ...u,
    userRoles: u.roles.map((code, idx) => ({
      userId: u.id,
      roleId: BigInt(idx + 1),
      role: {
        id: BigInt(idx + 1),
        scope: code === 'platform_admin' ? 'platform' : 'organization',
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
    organization: {
      findUnique: jest.fn(({ where }: { where: { id: bigint } }) =>
        Promise.resolve(organizations.find((o) => o.id === where.id) ?? null),
      ),
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        const now = new Date();
        const created = {
          id: orgSeq++,
          legalName: data.legalName,
          tradingName: data.tradingName ?? null,
          taxId: data.taxId ?? null,
          vatNumber: data.vatNumber ?? null,
          tradeLicenseNumber: data.tradeLicenseNumber ?? null,
          email: data.email ?? null,
          phone: data.phone ?? null,
          isTaxExempt: false,
          verificationStatus: 'pending',
          rejectionReason: null,
          verifiedByUserId: null,
          verifiedAt: null,
          createdByUserId: data.createdByUserId,
          createdAt: now,
          updatedAt: now,
        };
        organizations.push(created);
        return Promise.resolve(created);
      }),
      update: jest.fn(
        ({ where, data }: { where: { id: bigint }; data: Record<string, unknown> }) => {
          const found = organizations.find((o) => o.id === where.id);
          if (!found) return Promise.reject(new Error('Org not found'));
          Object.assign(found, data, { updatedAt: new Date() });
          return Promise.resolve(found);
        },
      ),
    },
    organizationBranch: {
      findUnique: jest.fn(
        ({
          where,
        }: {
          where: { id?: bigint; organizationId_name?: { organizationId: bigint; name: string } };
        }) => {
          const found = branches.find(
            (b) =>
              (where.id !== undefined && b.id === where.id) ||
              (where.organizationId_name !== undefined &&
                b.organizationId === where.organizationId_name.organizationId &&
                b.name === where.organizationId_name.name),
          );
          return Promise.resolve(found ?? null);
        },
      ),
      findMany: jest.fn(({ where }: { where: { organizationId: bigint } }) =>
        Promise.resolve(branches.filter((b) => b.organizationId === where.organizationId)),
      ),
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        const now = new Date();
        const created = {
          id: branchSeq++,
          organizationId: data.organizationId,
          name: data.name,
          isActive: true,
          createdAt: now,
          updatedAt: now,
        };
        branches.push(created);
        return Promise.resolve(created);
      }),
      update: jest.fn(
        ({ where, data }: { where: { id: bigint }; data: Record<string, unknown> }) => {
          const found = branches.find((b) => b.id === where.id);
          if (!found) return Promise.reject(new Error('Branch not found'));
          Object.assign(found, data, { updatedAt: new Date() });
          return Promise.resolve(found);
        },
      ),
    },
    organizationMember: {
      findUnique: jest.fn(
        ({
          where,
        }: {
          where: {
            id?: bigint;
            organizationId_userId?: { organizationId: bigint; userId: bigint };
          };
        }) => {
          const found = members.find(
            (m) =>
              (where.id !== undefined && m.id === where.id) ||
              (where.organizationId_userId !== undefined &&
                m.organizationId === where.organizationId_userId.organizationId &&
                m.userId === where.organizationId_userId.userId),
          );
          if (!found) return Promise.resolve(null);
          return Promise.resolve({
            ...found,
            user: users.find((u) => u.id === found.userId),
            role: roles.find((r) => r.id === found.roleId),
          });
        },
      ),
      findMany: jest.fn(({ where }: { where: { userId?: bigint; organizationId?: bigint } }) =>
        Promise.resolve(
          members
            .filter(
              (m) =>
                (where.userId === undefined || m.userId === where.userId) &&
                (where.organizationId === undefined || m.organizationId === where.organizationId),
            )
            .map((m) => ({
              ...m,
              organization: organizations.find((o) => o.id === m.organizationId),
              user: users.find((u) => u.id === m.userId),
              role: roles.find((r) => r.id === m.roleId),
            })),
        ),
      ),
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        const now = new Date();
        const created = {
          id: memberSeq++,
          organizationId: data.organizationId,
          userId: data.userId,
          roleId: data.roleId,
          roleScope: data.roleScope ?? 'organization',
          branchId: data.branchId ?? null,
          spendingLimit: data.spendingLimit ?? null,
          status: data.status ?? 'active',
          joinedAt: now,
          removedAt: null,
          createdAt: now,
          updatedAt: now,
        };
        members.push(created);
        return Promise.resolve({
          ...created,
          user: users.find((u) => u.id === created.userId),
          role: roles.find((r) => r.id === created.roleId),
        });
      }),
      update: jest.fn(
        ({ where, data }: { where: { id: bigint }; data: Record<string, unknown> }) => {
          const found = members.find((m) => m.id === where.id);
          if (!found) return Promise.reject(new Error('Member not found'));
          Object.assign(found, data, { updatedAt: new Date() });
          return Promise.resolve({
            ...found,
            user: users.find((u) => u.id === found.userId),
            role: roles.find((r) => r.id === found.roleId),
          });
        },
      ),
      count: jest.fn(({ where }: { where: { organizationId: bigint; id: { not: bigint } } }) => {
        const count = members.filter((m) => {
          const role = roles.find((r) => r.id === m.roleId);
          return (
            m.organizationId === where.organizationId &&
            m.id !== where.id.not &&
            m.status === 'active' &&
            role?.code === 'org_admin'
          );
        }).length;
        return Promise.resolve(count);
      }),
    },
    invitation: {
      findUnique: jest.fn(({ where }: { where: { id?: bigint; tokenHash?: string } }) => {
        const found = invitations.find(
          (i) =>
            (where.id !== undefined && i.id === where.id) ||
            (where.tokenHash !== undefined && i.tokenHash === where.tokenHash),
        );
        if (!found) return Promise.resolve(null);
        return Promise.resolve({
          ...found,
          organization: organizations.find((o) => o.id === found.organizationId),
          role: roles.find((r) => r.id === found.roleId),
        });
      }),
      findMany: jest.fn(({ where }: { where: { organizationId: bigint } }) =>
        Promise.resolve(
          invitations
            .filter((i) => i.organizationId === where.organizationId)
            .map((i) => ({ ...i, role: roles.find((r) => r.id === i.roleId) })),
        ),
      ),
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        const created = {
          id: inviteSeq++,
          ...data,
          acceptedAt: null,
          acceptedByUserId: null,
          revokedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        invitations.push(created);
        return Promise.resolve(created);
      }),
      updateMany: jest.fn(
        ({ where, data }: { where: { id: bigint }; data: Record<string, unknown> }) => {
          const found = invitations.find((i) => i.id === where.id && i.acceptedAt === null);
          if (!found) return Promise.resolve({ count: 0 });
          Object.assign(found, data);
          return Promise.resolve({ count: 1 });
        },
      ),
    },
    auditLog: {
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => Promise.resolve(data)),
    },
    $transaction: jest.fn((arg: unknown) => {
      if (typeof arg === 'function') {
        return (arg as (tx: unknown) => Promise<unknown>)(client);
      }
      return Promise.resolve(arg);
    }),
    seedAdmin: async () => {
      const passwordHash = await argon2.hash('AdminPass123!', { type: argon2.argon2id });
      const admin: MockUser = {
        id: userSeq++,
        email: 'admin@example.com',
        phone: null,
        emailVerifiedAt: new Date(),
        phoneVerifiedAt: null,
        passwordHash,
        fullName: 'Platform Admin',
        avatarUrl: null,
        locale: 'en',
        mfaEnabled: false,
        mfaSecret: null,
        referralCode: 'USR-ADMIN01',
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
        permissions: ['org:read', 'org:write'],
      };
      users.push(admin);
    },
  };

  return client;
}

describe('Organizations Two-Step B2B Onboarding (e2e)', () => {
  let app: INestApplication<App> | undefined;
  const prismaMock = createOrgTestPrismaMock();
  const dispatchedEmailOtps = new Map<string, string>();
  const dispatchedInvites = new Map<string, string>();

  const emailMock = {
    isConfigured: () => true,
    sendMail: jest.fn(() => Promise.resolve()),
    sendOtpEmail: jest.fn((to: string, code: string) => {
      dispatchedEmailOtps.set(to, code);
      return Promise.resolve();
    }),
    sendOrganizationInvitationEmail: jest.fn((to: string, _org: string, token: string) => {
      dispatchedInvites.set(to, token);
      return Promise.resolve();
    }),
  };

  const smsMock = {
    sendOtpSms: jest.fn(() => Promise.resolve()),
    sendOrganizationInvitationSms: jest.fn(() => Promise.resolve()),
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

  it('requires verified email/phone, supports multiple orgs per b2b_buyer, isolates tenants, and supports invites', async () => {
    // 1. B2C customer cannot create an organization (403)
    const custReg = await request(app!.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'retail@example.com',
        password: 'Password123!',
        full_name: 'Retail Customer',
        account_type: 'customer',
      })
      .expect(201);

    await request(app!.getHttpServer())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${custReg.body.tokens.access_token}`)
      .send({ legal_name: 'Blocked Retail Org' })
      .expect(403);

    // 2. Unverified b2b_buyer cannot create an organization (403)
    const buyerReg = await request(app!.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'owner@apex.com',
        password: 'Password123!',
        full_name: 'Apex Owner',
        account_type: 'b2b_buyer',
      })
      .expect(201);

    const ownerToken = buyerReg.body.tokens.access_token as string;

    const unverifiedRes = await request(app!.getHttpServer())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ legal_name: 'Apex Ltd' })
      .expect(403);
    expect(unverifiedRes.body.error.message).toContain('Verify your email or phone');

    // 3. Verify email via Google SMTP OTP flow
    await request(app!.getHttpServer())
      .post('/api/v1/auth/verify-email/request')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    await request(app!.getHttpServer())
      .post('/api/v1/auth/verify-email/confirm')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ code: dispatchedEmailOtps.get('owner@apex.com') })
      .expect(200);

    // 4. Verified b2b_buyer creates TWO organizations (multiple orgs allowed)
    const org1Res = await request(app!.getHttpServer())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        legal_name: 'Apex Industrial Ltd.',
        trading_name: 'Apex Industrial',
        branch_name: 'Dhaka HQ',
      })
      .expect(201);

    const org2Res = await request(app!.getHttpServer())
      .post('/api/v1/organizations')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ legal_name: 'Apex Logistics Ltd.' })
      .expect(201);

    const mineRes = await request(app!.getHttpServer())
      .get('/api/v1/organizations/mine')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    expect(mineRes.body).toHaveLength(2);
    expect(mineRes.body[0].my_role).toBe('org_admin');

    const org1Id = org1Res.body.id as string;
    const org2Id = org2Res.body.id as string;

    // 5. Invite teammate to Org 1 -> teammate registers & verifies email -> accepts invite
    const branchesRes = await request(app!.getHttpServer())
      .get(`/api/v1/organizations/${org1Id}/branches`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    const branchId = branchesRes.body[0].id as string;

    await request(app!.getHttpServer())
      .post(`/api/v1/organizations/${org1Id}/invitations`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        email: 'approver@apex.com',
        role_code: 'b2b_approver',
        branch_id: branchId,
        spending_limit: '100000.00',
      })
      .expect(201);

    const inviteToken = dispatchedInvites.get('approver@apex.com');
    expect(inviteToken).toBeTruthy();

    const teammateReg = await request(app!.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'approver@apex.com',
        password: 'Password123!',
        full_name: 'Apex Approver',
        account_type: 'b2b_buyer',
      })
      .expect(201);

    const teammateToken = teammateReg.body.tokens.access_token as string;

    await request(app!.getHttpServer())
      .post('/api/v1/auth/verify-email/request')
      .set('Authorization', `Bearer ${teammateToken}`)
      .expect(200);

    await request(app!.getHttpServer())
      .post('/api/v1/auth/verify-email/confirm')
      .set('Authorization', `Bearer ${teammateToken}`)
      .send({ code: dispatchedEmailOtps.get('approver@apex.com') })
      .expect(200);

    const acceptRes = await request(app!.getHttpServer())
      .post('/api/v1/organizations/invitations/accept')
      .set('Authorization', `Bearer ${teammateToken}`)
      .send({ token: inviteToken })
      .expect(201);

    expect(acceptRes.body.member.role_code).toBe('b2b_approver');
    expect(acceptRes.body.member.branch_id).toBe(branchId);

    // 6. Cross-tenant & org-role isolation: teammate can view Org 1, cannot edit Org 1, cannot view Org 2
    await request(app!.getHttpServer())
      .get(`/api/v1/organizations/${org1Id}`)
      .set('Authorization', `Bearer ${teammateToken}`)
      .expect(200);

    await request(app!.getHttpServer())
      .patch(`/api/v1/organizations/${org1Id}`)
      .set('Authorization', `Bearer ${teammateToken}`)
      .send({ trading_name: 'Unauthorized Rename' })
      .expect(403);

    await request(app!.getHttpServer())
      .get(`/api/v1/organizations/${org2Id}`)
      .set('Authorization', `Bearer ${teammateToken}`)
      .expect(403);

    // 7. Platform admin verifies Org 1
    const adminLogin = await request(app!.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'admin@example.com', password: 'AdminPass123!' })
      .expect(200);

    const verifyRes = await request(app!.getHttpServer())
      .patch(`/api/v1/organizations/${org1Id}/verify`)
      .set('Authorization', `Bearer ${adminLogin.body.tokens.access_token}`)
      .send({ decision: 'verified', is_tax_exempt: true })
      .expect(200);

    expect(verifyRes.body.verification_status).toBe('verified');
    expect(verifyRes.body.is_tax_exempt).toBe(true);
  });
});
