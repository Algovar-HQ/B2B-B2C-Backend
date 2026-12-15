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
  countryCode: string | null;
  phoneCountryCode: string | null;
  timezone: string | null;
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

function createAdminRolesTestPrismaMock() {
  let userSeq = 1n;
  let sessionSeq = 1n;
  let roleSeq = 1n;
  let permSeq = 1n;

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

  const permissions = [
    {
      id: permSeq++,
      code: 'users:read',
      description: 'Read users',
      allowedScopes: ['platform'],
      createdAt: new Date(),
    },
    {
      id: permSeq++,
      code: 'users:write',
      description: 'Write users',
      allowedScopes: ['platform'],
      createdAt: new Date(),
    },
    {
      id: permSeq++,
      code: 'roles:read',
      description: 'Read roles',
      allowedScopes: ['platform'],
      createdAt: new Date(),
    },
    {
      id: permSeq++,
      code: 'roles:write',
      description: 'Write roles',
      allowedScopes: ['platform'],
      createdAt: new Date(),
    },
    {
      id: permSeq,
      code: 'listings:write',
      description: 'Manage seller listings',
      allowedScopes: ['seller'],
      createdAt: new Date(),
    },
  ];

  const roles: Array<{
    id: bigint;
    scope: string;
    code: string;
    name: string;
    description: string | null;
    isSystem: boolean;
    createdAt: Date;
    updatedAt: Date;
  }> = [
    {
      id: roleSeq++,
      scope: 'platform',
      code: 'super_admin',
      name: 'Super Admin',
      description: 'Full access',
      isSystem: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      id: roleSeq++,
      scope: 'platform',
      code: 'platform_admin',
      name: 'Platform Admin',
      description: 'Ops admin',
      isSystem: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      id: roleSeq++,
      scope: 'customer',
      code: 'customer',
      name: 'Customer',
      description: 'B2C buyer',
      isSystem: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ];

  const rolePermissions: Array<{ roleId: bigint; permissionId: bigint }> = [
    // super_admin: all permissions
    ...permissions.map((p) => ({ roleId: 1n, permissionId: p.id })),
    // platform_admin: users:read, roles:read (no roles:write)
    { roleId: 2n, permissionId: 1n },
    { roleId: 2n, permissionId: 3n },
  ];

  const buildRolePayload = (role: (typeof roles)[number]) => ({
    ...role,
    rolePermissions: rolePermissions
      .filter((rp) => rp.roleId === role.id)
      .map((rp) => ({
        roleId: role.id,
        permissionId: rp.permissionId,
        permission: permissions.find((p) => p.id === rp.permissionId)!,
      })),
  });

  const buildUserWithAccess = (u: MockUser) => {
    const staff = platformStaffRows.find((s) => s.userId === u.id);
    const staffRole = staff ? roles.find((r) => r.id === staff.roleId) : undefined;
    return {
      ...u,
      userRoles: u.roles.map((code) => {
        const matched = roles.find((r) => r.code === code)!;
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
      findUnique: jest.fn(({ where }: { where: { id?: bigint; email?: string } }) => {
        const found = users.find(
          (u) =>
            (where.id !== undefined && u.id === where.id) ||
            (where.email !== undefined && u.email === where.email),
        );
        return Promise.resolve(found ? buildUserWithAccess(found) : null);
      }),
      update: jest.fn(({ where, data }: { where: { id: bigint }; data: Partial<MockUser> }) => {
        const found = users.find((u) => u.id === where.id)!;
        Object.assign(found, data, { updatedAt: new Date() });
        return Promise.resolve(buildUserWithAccess(found));
      }),
    },
    platformStaff: {
      findUnique: jest.fn(({ where }: { where: { userId: bigint } }) => {
        const found = platformStaffRows.find((s) => s.userId === where.userId);
        if (!found) return Promise.resolve(null);
        const role = roles.find((r) => r.id === found.roleId)!;
        const user = users.find((u) => u.id === found.userId)!;
        return Promise.resolve({
          ...found,
          role: buildRolePayload(role),
          user: { isActive: user.isActive, mfaEnabled: user.mfaEnabled },
        });
      }),
      findMany: jest.fn(({ where }: { where: { roleId: bigint } }) =>
        Promise.resolve(platformStaffRows.filter((s) => s.roleId === where.roleId)),
      ),
      count: jest.fn(({ where }: { where: { roleId: bigint } }) =>
        Promise.resolve(platformStaffRows.filter((s) => s.roleId === where.roleId).length),
      ),
    },
    permission: {
      findMany: jest.fn(
        ({ where }: { where?: { code?: { in?: string[] }; allowedScopes?: { has?: string } } }) => {
          let result = [...permissions];
          if (where?.allowedScopes?.has) {
            const scope = where.allowedScopes.has;
            result = result.filter((p) => p.allowedScopes.includes(scope));
          }
          if (where?.code?.in) {
            result = result.filter((p) => where.code!.in!.includes(p.code));
          }
          return Promise.resolve(result);
        },
      ),
    },
    role: {
      findMany: jest.fn(({ where }: { where?: { scope?: string } }) => {
        const filtered = where?.scope ? roles.filter((r) => r.scope === where.scope) : roles;
        return Promise.resolve(filtered.map(buildRolePayload));
      }),
      findUnique: jest.fn(
        ({ where }: { where: { id?: bigint; scope_code?: { scope: string; code: string } } }) => {
          const found = roles.find(
            (r) =>
              (where.id !== undefined && r.id === where.id) ||
              (where.scope_code !== undefined &&
                r.scope === where.scope_code.scope &&
                r.code === where.scope_code.code),
          );
          return Promise.resolve(found ? buildRolePayload(found) : null);
        },
      ),
      findUniqueOrThrow: jest.fn(({ where }: { where: { id: bigint } }) => {
        const found = roles.find((r) => r.id === where.id);
        if (!found) return Promise.reject(new Error('Role not found'));
        return Promise.resolve(buildRolePayload(found));
      }),
      create: jest.fn(
        ({
          data,
        }: {
          data: {
            scope: string;
            code: string;
            name: string;
            description: string | null;
            isSystem: boolean;
          };
        }) => {
          const now = new Date();
          const created = {
            id: roleSeq++,
            scope: data.scope,
            code: data.code,
            name: data.name,
            description: data.description,
            isSystem: data.isSystem,
            createdAt: now,
            updatedAt: now,
          };
          roles.push(created);
          return Promise.resolve(created);
        },
      ),
      update: jest.fn(
        ({
          where,
          data,
        }: {
          where: { id: bigint };
          data: { name?: string; description?: string | null };
        }) => {
          const found = roles.find((r) => r.id === where.id)!;
          Object.assign(found, data, { updatedAt: new Date() });
          return Promise.resolve(buildRolePayload(found));
        },
      ),
      delete: jest.fn(({ where }: { where: { id: bigint } }) => {
        const idx = roles.findIndex((r) => r.id === where.id);
        const [removed] = roles.splice(idx, 1);
        return Promise.resolve(removed);
      }),
    },
    rolePermission: {
      deleteMany: jest.fn(({ where }: { where: { roleId: bigint } }) => {
        for (let i = rolePermissions.length - 1; i >= 0; i--) {
          if (rolePermissions[i].roleId === where.roleId) {
            rolePermissions.splice(i, 1);
          }
        }
        return Promise.resolve({ count: 0 });
      }),
      createMany: jest.fn(({ data }: { data: Array<{ roleId: bigint; permissionId: bigint }> }) => {
        for (const row of data) {
          rolePermissions.push(row);
        }
        return Promise.resolve({ count: data.length });
      }),
    },
    userRole: {
      findMany: jest.fn(() => Promise.resolve([])),
      count: jest.fn(() => Promise.resolve(0)),
    },
    sellerMember: { count: jest.fn(() => Promise.resolve(0)) },
    invitation: { count: jest.fn(() => Promise.resolve(0)) },
    userSession: {
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        const created = {
          id: sessionSeq++,
          revokedAt: null,
          revokedReason: null,
          replacedBySessionId: null,
          lastUsedAt: null,
          createdAt: new Date(),
          ...data,
        };
        sessions.push(created);
        return Promise.resolve(created);
      }),
      findUnique: jest.fn(({ where }: { where: { id?: bigint } }) => {
        const found = sessions.find((s) => s.id === where.id);
        return Promise.resolve(found ?? null);
      }),
      update: jest.fn(
        ({ where, data }: { where: { id: bigint }; data: Record<string, unknown> }) => {
          const found = sessions.find((s) => s.id === where.id)!;
          Object.assign(found, data);
          return Promise.resolve(found);
        },
      ),
    },
    auditLog: { create: jest.fn(() => Promise.resolve({ id: 1n })) },
    $transaction: jest.fn(async (arg: unknown) => {
      if (typeof arg === 'function') {
        return (arg as (tx: unknown) => Promise<unknown>)(client);
      }
      return Promise.all(arg as Promise<unknown>[]);
    }),
    async seedUsers() {
      const now = new Date();
      const passwordHash = await argon2.hash('AdminPass123!', { type: argon2.argon2id });

      const makeUser = (email: string, fullName: string, roleCodes: string[]): MockUser => ({
        id: userSeq++,
        email,
        phone: null,
        emailVerifiedAt: now,
        phoneVerifiedAt: null,
        passwordHash,
        fullName,
        avatarUrl: null,
        locale: 'en',
        countryCode: 'US',
        phoneCountryCode: 'US',
        timezone: 'UTC',
        mfaEnabled: false,
        mfaSecret: null,
        referralCode: null,
        referredByUserId: null,
        marketingOptIn: false,
        termsAcceptedAt: now,
        lastLoginAt: now,
        failedLoginAttempts: 0,
        lockedUntil: null,
        passwordChangedAt: now,
        isActive: true,
        createdAt: now,
        updatedAt: now,
        roles: roleCodes,
      });

      const superAdmin = makeUser('super@example.com', 'Super Admin', ['super_admin']);
      users.push(superAdmin);
      platformStaffRows.push({
        userId: superAdmin.id,
        roleId: 1n,
        roleScope: 'platform',
        status: 'active',
        createdAt: now,
        updatedAt: now,
      });

      const platformAdmin = makeUser('ops@example.com', 'Platform Admin', ['platform_admin']);
      users.push(platformAdmin);
      platformStaffRows.push({
        userId: platformAdmin.id,
        roleId: 2n,
        roleScope: 'platform',
        status: 'active',
        createdAt: now,
        updatedAt: now,
      });

      const customer = makeUser('buyer@example.com', 'Customer User', ['customer']);
      users.push(customer);
    },
  };

  return client;
}

describe('Admin RBAC Roles & Permissions (e2e)', () => {
  let app: INestApplication<App> | undefined;
  let prismaMock: ReturnType<typeof createAdminRolesTestPrismaMock>;

  beforeAll(async () => {
    prismaMock = createAdminRolesTestPrismaMock();
    await prismaMock.seedUsers();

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
        sendOtpEmail: jest.fn(() => Promise.resolve()),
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
  });

  it('enforces RBAC on /admin/permissions and /admin/roles and supports full custom role lifecycle', async () => {
    // 1. Unauthenticated blocked
    await request(app!.getHttpServer()).get('/api/v1/admin/roles').expect(401);

    // 2. Non-staff customer blocked
    const buyerLogin = await request(app!.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'buyer@example.com', password: 'AdminPass123!' })
      .expect(200);
    await request(app!.getHttpServer())
      .get('/api/v1/admin/roles')
      .set('Authorization', `Bearer ${buyerLogin.body.tokens.access_token}`)
      .expect(403);

    // 3. platform_admin can read permissions & roles, but cannot create roles
    const opsLogin = await request(app!.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'ops@example.com', password: 'AdminPass123!' })
      .expect(200);
    const opsToken = opsLogin.body.tokens.access_token as string;

    const permsRes = await request(app!.getHttpServer())
      .get('/api/v1/admin/permissions')
      .set('Authorization', `Bearer ${opsToken}`)
      .expect(200);
    expect(permsRes.body.length).toBeGreaterThanOrEqual(4);

    await request(app!.getHttpServer())
      .post('/api/v1/admin/roles')
      .set('Authorization', `Bearer ${opsToken}`)
      .send({ code: 'custom_reader', name: 'Custom Reader' })
      .expect(403);

    // 4. super_admin creates custom role, updates metadata, replaces permissions, and deletes it
    const superLogin = await request(app!.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'super@example.com', password: 'AdminPass123!' })
      .expect(200);
    const superToken = superLogin.body.tokens.access_token as string;

    const createRes = await request(app!.getHttpServer())
      .post('/api/v1/admin/roles')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        scope: 'platform',
        code: 'support_lead',
        name: 'Support Lead',
        description: 'Handles support queues',
        permission_codes: ['users:read'],
      })
      .expect(201);

    const roleId = createRes.body.id as string;
    expect(createRes.body).toMatchObject({
      scope: 'platform',
      code: 'support_lead',
      name: 'Support Lead',
      is_system: false,
      permissions: ['users:read'],
    });

    // Duplicate code -> 409
    await request(app!.getHttpServer())
      .post('/api/v1/admin/roles')
      .set('Authorization', `Bearer ${superToken}`)
      .send({ scope: 'platform', code: 'support_lead', name: 'Duplicate' })
      .expect(409);

    // Update name/description -> 200
    const patchRes = await request(app!.getHttpServer())
      .patch(`/api/v1/admin/roles/${roleId}`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({ name: 'Support Operations Lead' })
      .expect(200);
    expect(patchRes.body.name).toBe('Support Operations Lead');

    // Replace permissions -> 200
    const putPermsRes = await request(app!.getHttpServer())
      .put(`/api/v1/admin/roles/${roleId}/permissions`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({ permission_codes: ['users:read', 'roles:read'] })
      .expect(200);
    expect(putPermsRes.body.permissions).toEqual(['roles:read', 'users:read']);

    // System role super_admin cannot be stripped of roles:read/roles:write or deleted
    await request(app!.getHttpServer())
      .put('/api/v1/admin/roles/1/permissions')
      .set('Authorization', `Bearer ${superToken}`)
      .send({ permission_codes: ['users:read'] })
      .expect(400);

    // Default GET /admin/permissions only returns platform-scoped permissions (excludes seller-only listings:write)
    const permsListRes = await request(app!.getHttpServer())
      .get('/api/v1/admin/permissions')
      .set('Authorization', `Bearer ${superToken}`)
      .expect(200);
    const permCodes = (permsListRes.body as Array<{ code: string }>).map((p) => p.code);
    expect(permCodes).not.toContain('listings:write');

    // Assigning seller-only permission to a platform role is rejected -> 400
    await request(app!.getHttpServer())
      .post('/api/v1/admin/roles')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        scope: 'platform',
        code: 'invalid_seller_perm_role',
        name: 'Invalid Role',
        permission_codes: ['listings:write'],
      })
      .expect(400);

    await request(app!.getHttpServer())
      .delete('/api/v1/admin/roles/1')
      .set('Authorization', `Bearer ${superToken}`)
      .expect(400);

    // Delete custom role -> 200, then 404
    await request(app!.getHttpServer())
      .delete(`/api/v1/admin/roles/${roleId}`)
      .set('Authorization', `Bearer ${superToken}`)
      .expect(200);

    await request(app!.getHttpServer())
      .get(`/api/v1/admin/roles/${roleId}`)
      .set('Authorization', `Bearer ${superToken}`)
      .expect(404);
  });
});
