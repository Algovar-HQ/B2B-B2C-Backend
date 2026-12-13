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

const dispatchedEmailOtps = new Map<string, string>();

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
}

function createPlatformStaffTestPrismaMock() {
  let userSeq = 1n;
  let sessionSeq = 1n;
  let roleSeq = 1n;
  let inviteSeq = 1n;

  const users: MockUser[] = [];
  const sessions: Array<Record<string, unknown>> = [];
  const platformStaffRows: Array<{
    userId: bigint;
    roleId: bigint;
    roleScope: string;
    status: string;
    createdAt: Date;
    updatedAt: Date;
  }> = [];
  const invitations: Array<Record<string, unknown>> = [];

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
      code: 'super_admin',
      name: 'Super Admin',
      rolePermissions: [
        { permission: { code: 'users:read' } },
        { permission: { code: 'users:write' } },
        { permission: { code: 'roles:read' } },
        { permission: { code: 'roles:write' } },
        { permission: { code: 'staff:read' } },
        { permission: { code: 'staff:write' } },
      ],
    },
    {
      id: roleSeq++,
      scope: 'platform',
      code: 'platform_admin',
      name: 'Platform Admin',
      rolePermissions: [
        { permission: { code: 'users:read' } },
        { permission: { code: 'users:write' } },
        { permission: { code: 'roles:read' } },
        { permission: { code: 'staff:read' } },
      ],
    },
    {
      id: roleSeq++,
      scope: 'customer',
      code: 'customer',
      name: 'Customer',
      rolePermissions: [],
    },
  ];

  const buildRolePayload = (role: (typeof roles)[number]) => ({
    id: role.id,
    scope: role.scope,
    code: role.code,
    name: role.name,
    description: null,
    isSystem: true,
    createdAt: new Date(),
    updatedAt: new Date(),
    rolePermissions: role.rolePermissions.map((rp, idx) => ({
      roleId: role.id,
      permissionId: BigInt(idx + 1),
      permission: {
        id: BigInt(idx + 1),
        code: rp.permission.code,
        description: rp.permission.code,
      },
    })),
  });

  const buildUserWithAccess = (u: MockUser) => {
    const staff = platformStaffRows.find((s) => s.userId === u.id);
    const staffRole = staff ? roles.find((r) => r.id === staff.roleId) : undefined;
    return {
      ...u,
      userRoles: u.roles.map((code, idx) => {
        const matched = roles.find((r) => r.code === code) ?? {
          id: BigInt(idx + 1),
          scope: 'customer',
          code,
          name: code,
          rolePermissions: [],
        };
        return {
          userId: u.id,
          roleId: matched.id,
          role: buildRolePayload(matched),
        };
      }),
      platformStaff:
        staff && staffRole
          ? {
              ...staff,
              role: buildRolePayload(staffRole),
            }
          : null,
    };
  };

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
      findMany: jest.fn(() => Promise.resolve(users.map(buildUserWithAccess))),
      count: jest.fn(() => Promise.resolve(users.length)),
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
    platformStaff: {
      findUnique: jest.fn(({ where }: { where: { userId: bigint } }) => {
        const found = platformStaffRows.find((s) => s.userId === where.userId);
        if (!found) return Promise.resolve(null);
        const role = roles.find((r) => r.id === found.roleId)!;
        const user = users.find((u) => u.id === found.userId)!;
        return Promise.resolve({ ...found, role, user });
      }),
      findUniqueOrThrow: jest.fn(({ where }: { where: { userId: bigint } }) => {
        const found = platformStaffRows.find((s) => s.userId === where.userId);
        if (!found) return Promise.reject(new Error('Platform staff not found'));
        const role = roles.find((r) => r.id === found.roleId)!;
        const user = users.find((u) => u.id === found.userId)!;
        return Promise.resolve({ ...found, role, user });
      }),
      findMany: jest.fn(() =>
        Promise.resolve(
          platformStaffRows.map((s) => ({
            ...s,
            role: roles.find((r) => r.id === s.roleId)!,
            user: users.find((u) => u.id === s.userId)!,
          })),
        ),
      ),
      count: jest.fn(
        ({
          where,
        }: {
          where: { userId?: { not: bigint }; status?: string; role?: { code?: string } };
        }) => {
          const matches = platformStaffRows.filter((s) => {
            if (where.userId?.not !== undefined && s.userId === where.userId.not) return false;
            if (where.status !== undefined && s.status !== where.status) return false;
            const role = roles.find((r) => r.id === s.roleId);
            if (where.role?.code !== undefined && role?.code !== where.role.code) return false;
            return true;
          });
          return Promise.resolve(matches.length);
        },
      ),
      create: jest.fn(
        ({
          data,
        }: {
          data: { userId: bigint; roleId: bigint; roleScope: string; status: string };
        }) => {
          const now = new Date();
          const created = {
            ...data,
            createdAt: now,
            updatedAt: now,
          };
          platformStaffRows.push(created);
          return Promise.resolve(created);
        },
      ),
      update: jest.fn(
        ({ where, data }: { where: { userId: bigint }; data: Record<string, unknown> }) => {
          const found = platformStaffRows.find((s) => s.userId === where.userId);
          if (!found) return Promise.reject(new Error('Platform staff not found'));
          Object.assign(found, data, { updatedAt: new Date() });
          const role = roles.find((r) => r.id === found.roleId)!;
          const user = users.find((u) => u.id === found.userId)!;
          return Promise.resolve({ ...found, role, user });
        },
      ),
      delete: jest.fn(({ where }: { where: { userId: bigint } }) => {
        const idx = platformStaffRows.findIndex((s) => s.userId === where.userId);
        if (idx === -1) return Promise.reject(new Error('Platform staff not found'));
        const [removed] = platformStaffRows.splice(idx, 1);
        return Promise.resolve(removed);
      }),
    },
    userSession: {
      findUnique: jest.fn(({ where }: { where: { id: bigint } }) =>
        Promise.resolve(sessions.find((s) => s.id === where.id) ?? null),
      ),
      findMany: jest.fn(({ where }: { where: { userId: bigint; revokedAt: null } }) =>
        Promise.resolve(sessions.filter((s) => s.userId === where.userId && s.revokedAt === null)),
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
      updateMany: jest.fn(
        ({
          where,
          data,
        }: {
          where: { userId?: bigint; revokedAt?: null };
          data: Record<string, unknown>;
        }) => {
          let count = 0;
          for (const s of sessions) {
            if (where.userId !== undefined && s.userId !== where.userId) continue;
            if (where.revokedAt === null && s.revokedAt !== null) continue;
            Object.assign(s, data);
            count++;
          }
          return Promise.resolve({ count });
        },
      ),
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
          role: roles.find((r) => r.id === found.roleId),
        });
      }),
      findMany: jest.fn(({ where }: { where: { roleScope?: string; sellerId?: bigint | null } }) =>
        Promise.resolve(
          invitations
            .filter(
              (i) =>
                (where.roleScope === undefined || i.roleScope === where.roleScope) &&
                (where.sellerId === undefined || i.sellerId === where.sellerId),
            )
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
      update: jest.fn(
        ({ where, data }: { where: { id: bigint }; data: Record<string, unknown> }) => {
          const found = invitations.find((i) => i.id === where.id);
          if (!found) return Promise.reject(new Error('Invitation not found'));
          Object.assign(found, data);
          return Promise.resolve(found);
        },
      ),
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
      if (Array.isArray(arg)) {
        return Promise.all(arg);
      }
      return Promise.resolve(arg);
    }),
    seedSuperAdmin: async () => {
      const passwordHash = await argon2.hash('SuperAdmin123!', { type: argon2.argon2id });
      const now = new Date();
      const superAdmin: MockUser = {
        id: userSeq++,
        email: 'superadmin@platform.com',
        phone: null,
        emailVerifiedAt: now,
        phoneVerifiedAt: null,
        passwordHash,
        fullName: 'Root Super Admin',
        avatarUrl: null,
        locale: 'en',
        mfaEnabled: false,
        mfaSecret: null,
        referralCode: 'USR-ROOT01',
        referredByUserId: null,
        marketingOptIn: false,
        termsAcceptedAt: now,
        lastLoginAt: null,
        failedLoginAttempts: 0,
        lockedUntil: null,
        passwordChangedAt: null,
        isActive: true,
        createdAt: now,
        updatedAt: now,
        roles: [],
      };
      users.push(superAdmin);
      platformStaffRows.push({
        userId: superAdmin.id,
        roleId: roles[0].id,
        roleScope: 'platform',
        status: 'active',
        createdAt: now,
        updatedAt: now,
      });
      return superAdmin;
    },
  };

  return client;
}

describe('Platform Staff Single-Step Invitations (e2e)', () => {
  let app: INestApplication<App> | undefined;
  let prismaMock: ReturnType<typeof createPlatformStaffTestPrismaMock>;
  const dispatchedPlatformInvites = new Map<string, string>();

  beforeAll(async () => {
    prismaMock = createPlatformStaffTestPrismaMock();
    await prismaMock.seedSuperAdmin();
    dispatchedPlatformInvites.clear();

    const redisStore = new Map<string, string>();
    const moduleFixture: TestingModule = await Test.createTestingModule({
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
      .overrideProvider(EmailService)
      .useValue({
        isConfigured: () => true,
        sendOtpEmail: jest.fn((to: string, code: string) => {
          dispatchedEmailOtps.set(to, code);
          return Promise.resolve();
        }),
        sendSellerInvitationEmail: jest.fn(() => Promise.resolve()),
        sendPlatformInvitationEmail: jest.fn((to: string, _roleName: string, token: string) => {
          dispatchedPlatformInvites.set(to, token);
          return Promise.resolve();
        }),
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
  });

  it('allows super_admin to invite new platform staff, onboards in one step, blocks existing users, and revokes on suspend', async () => {
    await request(app!.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'shopper@example.com',
        password: 'Password123!',
        full_name: 'Shopper One',
        account_type: 'customer',
      })
      .expect(201);

    const custReg = await request(app!.getHttpServer())
      .post('/api/v1/auth/register/verify')
      .send({
        email: 'shopper@example.com',
        code: dispatchedEmailOtps.get('shopper@example.com'),
      })
      .expect(201);

    // Non-admin customer cannot invite platform staff (403)
    await request(app!.getHttpServer())
      .post('/api/v1/platform-staff/invitations')
      .set('Authorization', `Bearer ${custReg.body.tokens.access_token}`)
      .send({ email: 'ops@platform.com', role_code: 'platform_admin' })
      .expect(403);

    const superLogin = await request(app!.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'superadmin@platform.com', password: 'SuperAdmin123!' })
      .expect(200);

    const superToken = superLogin.body.tokens.access_token as string;
    const superAdminId = superLogin.body.user.id as string;

    // Cannot invite an existing customer email (409)
    await request(app!.getHttpServer())
      .post('/api/v1/platform-staff/invitations')
      .set('Authorization', `Bearer ${superToken}`)
      .send({ email: 'shopper@example.com', role_code: 'platform_admin' })
      .expect(409);

    // Super admin invites a brand-new platform_admin
    await request(app!.getHttpServer())
      .post('/api/v1/platform-staff/invitations')
      .set('Authorization', `Bearer ${superToken}`)
      .send({ email: 'ops@platform.com', role_code: 'platform_admin' })
      .expect(201);

    const inviteToken = dispatchedPlatformInvites.get('ops@platform.com');
    expect(inviteToken).toBeTruthy();

    // Preview invitation for frontend redirect form
    const previewRes = await request(app!.getHttpServer())
      .get('/api/v1/platform-staff/invitations/preview')
      .query({ token: inviteToken })
      .expect(200);
    expect(previewRes.body).toMatchObject({
      role_code: 'platform_admin',
      role_name: 'Platform Admin',
      email: 'ops@platform.com',
      phone: null,
      account_exists: false,
    });

    // Single-step onboard creates verified user + platform_staff + JWTs
    const onboardRes = await request(app!.getHttpServer())
      .post('/api/v1/platform-staff/invitations/onboard')
      .send({
        token: inviteToken,
        full_name: 'Nadia Operations',
        password: 'OpsPassword123!',
      })
      .expect(201);

    expect(onboardRes.body.user.email).toBe('ops@platform.com');
    expect(onboardRes.body.user.email_verified_at).toBeTruthy();
    expect(onboardRes.body.user.roles).toEqual(['platform_admin']);
    expect(onboardRes.body.staff.role_code).toBe('platform_admin');
    expect(onboardRes.body.staff.status).toBe('active');
    expect(onboardRes.headers['set-cookie']).toBeDefined();

    const opsToken = onboardRes.body.tokens.access_token as string;
    const opsUserId = onboardRes.body.user.id as string;

    // Onboarded platform_admin can list users & platform staff, but cannot invite more platform staff (403)
    await request(app!.getHttpServer())
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${opsToken}`)
      .expect(200);

    await request(app!.getHttpServer())
      .get('/api/v1/platform-staff')
      .set('Authorization', `Bearer ${opsToken}`)
      .expect(200);

    await request(app!.getHttpServer())
      .post('/api/v1/platform-staff/invitations')
      .set('Authorization', `Bearer ${opsToken}`)
      .send({ email: 'another@platform.com', role_code: 'platform_admin' })
      .expect(403);

    // Reusing the claimed token fails with 400
    await request(app!.getHttpServer())
      .post('/api/v1/platform-staff/invitations/onboard')
      .send({
        token: inviteToken,
        full_name: 'Duplicate',
        password: 'OpsPassword123!',
      })
      .expect(400);

    // Super admin cannot remove the last active super_admin (400)
    await request(app!.getHttpServer())
      .delete(`/api/v1/platform-staff/${superAdminId}`)
      .set('Authorization', `Bearer ${superToken}`)
      .expect(400);

    // Super admin suspends platform_admin -> existing session is immediately revoked (401)
    const suspendRes = await request(app!.getHttpServer())
      .patch(`/api/v1/platform-staff/${opsUserId}`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({ status: 'suspended' })
      .expect(200);
    expect(suspendRes.body.status).toBe('suspended');

    await request(app!.getHttpServer())
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${opsToken}`)
      .expect(401);
  });
});
