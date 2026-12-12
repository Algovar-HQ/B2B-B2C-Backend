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
import { generateTotpCode } from '../../src/modules/auth/utils/totp.util';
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

function createAdminProfileTestPrismaMock() {
  let userSeq = 1n;
  let sessionSeq = 1n;
  let backupSeq = 1n;

  const users: MockUser[] = [];
  const sessions: Array<Record<string, unknown>> = [];
  const mfaBackupCodes: Array<Record<string, unknown>> = [];
  const platformStaffRows: Array<{
    userId: bigint;
    roleId: bigint;
    roleScope: string;
    status: string;
    createdAt: Date;
    updatedAt: Date;
  }> = [];

  const roles: Array<{
    id: bigint;
    scope: string;
    code: string;
    name: string;
    rolePermissions: Array<{ permission: { code: string } }>;
  }> = [
    {
      id: 1n,
      scope: 'platform',
      code: 'super_admin',
      name: 'Super Admin',
      rolePermissions: [
        { permission: { code: 'users:read' } },
        { permission: { code: 'users:write' } },
      ],
    },
    {
      id: 2n,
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
      update: jest.fn(({ where, data }: { where: { id: bigint }; data: Partial<MockUser> }) => {
        const found = users.find((u) => u.id === where.id);
        if (!found) return Promise.reject(new Error('User not found'));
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
          user: {
            isActive: user.isActive,
            mfaEnabled: user.mfaEnabled,
          },
        });
      }),
    },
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
      findUnique: jest.fn(({ where }: { where: { id?: bigint; refreshTokenHash?: string } }) => {
        const found = sessions.find(
          (s) =>
            (where.id !== undefined && s.id === where.id) ||
            (where.refreshTokenHash !== undefined && s.refreshTokenHash === where.refreshTokenHash),
        );
        return Promise.resolve(found ?? null);
      }),
      count: jest.fn(({ where }: { where: { userId: bigint; revokedAt: null } }) => {
        const now = new Date();
        const count = sessions.filter(
          (s) => s.userId === where.userId && s.revokedAt === null && (s.expiresAt as Date) > now,
        ).length;
        return Promise.resolve(count);
      }),
      update: jest.fn(
        ({ where, data }: { where: { id: bigint }; data: Record<string, unknown> }) => {
          const found = sessions.find((s) => s.id === where.id);
          if (!found) return Promise.reject(new Error('Session not found'));
          Object.assign(found, data);
          return Promise.resolve(found);
        },
      ),
      updateMany: jest.fn(() => Promise.resolve({ count: 0 })),
    },
    mfaBackupCode: {
      deleteMany: jest.fn(({ where }: { where: { userId: bigint } }) => {
        for (let i = mfaBackupCodes.length - 1; i >= 0; i--) {
          if (mfaBackupCodes[i].userId === where.userId) {
            mfaBackupCodes.splice(i, 1);
          }
        }
        return Promise.resolve({ count: 0 });
      }),
      createMany: jest.fn(({ data }: { data: Array<{ userId: bigint; codeHash: string }> }) => {
        for (const row of data) {
          mfaBackupCodes.push({ id: backupSeq++, ...row, usedAt: null, createdAt: new Date() });
        }
        return Promise.resolve({ count: data.length });
      }),
    },
    locale: {
      findUnique: jest.fn(({ where }: { where: { code: string } }) =>
        Promise.resolve(
          where.code === 'en' || where.code === 'bn'
            ? { code: where.code, name: where.code, isActive: true }
            : null,
        ),
      ),
    },
    country: {
      findUnique: jest.fn(({ where }: { where: { code: string } }) =>
        Promise.resolve(
          where.code === 'BD' || where.code === 'US'
            ? { code: where.code, name: where.code, isActive: true }
            : null,
        ),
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
    async seedUsers() {
      const now = new Date();
      const passwordHash = await argon2.hash('AdminPass123!', { type: argon2.argon2id });

      const superAdminRole = roles.find((r) => r.code === 'super_admin')!;
      const adminUser: MockUser = {
        id: userSeq++,
        email: 'admin@example.com',
        phone: null,
        emailVerifiedAt: now,
        phoneVerifiedAt: null,
        passwordHash,
        fullName: 'Root Admin',
        avatarUrl: null,
        locale: 'en',
        countryCode: 'BD',
        phoneCountryCode: 'BD',
        timezone: 'Asia/Dhaka',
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
        roles: ['super_admin'],
      };
      users.push(adminUser);
      platformStaffRows.push({
        userId: adminUser.id,
        roleId: superAdminRole.id,
        roleScope: 'platform',
        status: 'active',
        createdAt: now,
        updatedAt: now,
      });

      const customerUser: MockUser = {
        id: userSeq++,
        email: 'customer@example.com',
        phone: null,
        emailVerifiedAt: now,
        phoneVerifiedAt: null,
        passwordHash,
        fullName: 'Regular Customer',
        avatarUrl: null,
        locale: 'en',
        countryCode: 'US',
        phoneCountryCode: 'US',
        timezone: 'America/New_York',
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
        roles: ['customer'],
      };
      users.push(customerUser);

      return { adminUser, customerUser, platformStaffRows };
    },
  };

  return client;
}

describe('Admin Profile & Staff Security Guard (e2e)', () => {
  let app: INestApplication<App> | undefined;
  let prismaMock: ReturnType<typeof createAdminProfileTestPrismaMock>;

  beforeAll(async () => {
    prismaMock = createAdminProfileTestPrismaMock();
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

  it('rejects unauthenticated access to /api/v1/admin/profile with 401', async () => {
    await request(app!.getHttpServer()).get('/api/v1/admin/profile').expect(401);
  });

  it('rejects non-staff customer access to /api/v1/admin/profile with 403', async () => {
    const loginRes = await request(app!.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'customer@example.com', password: 'AdminPass123!' })
      .expect(200);

    const token = loginRes.body.tokens.access_token as string;

    await request(app!.getHttpServer())
      .get('/api/v1/admin/profile')
      .set('Authorization', `Bearer ${token}`)
      .expect(403);
  });

  it('allows active platform staff to read/update profile and enforces @RequireStaffMfa() on security-status', async () => {
    const loginRes = await request(app!.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'admin@example.com', password: 'AdminPass123!' })
      .expect(200);

    const token = loginRes.body.tokens.access_token as string;

    // 1. Read admin profile
    const getRes = await request(app!.getHttpServer())
      .get('/api/v1/admin/profile')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(getRes.body).toMatchObject({
      email: 'admin@example.com',
      full_name: 'Root Admin',
      staff_role_code: 'super_admin',
      staff_role_name: 'Super Admin',
      staff_status: 'active',
    });

    // 2. Reject empty update payload with 400
    await request(app!.getHttpServer())
      .patch('/api/v1/admin/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({})
      .expect(400);

    // 3. Update admin profile
    const patchRes = await request(app!.getHttpServer())
      .patch('/api/v1/admin/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({
        full_name: 'Root Admin Updated',
        country_code: 'US',
        timezone: 'America/New_York',
      })
      .expect(200);

    expect(patchRes.body).toMatchObject({
      full_name: 'Root Admin Updated',
      country_code: 'US',
      timezone: 'America/New_York',
      staff_role_code: 'super_admin',
    });

    // 4. Security status requires MFA -> 403 before MFA is enabled
    await request(app!.getHttpServer())
      .get('/api/v1/admin/profile/security-status')
      .set('Authorization', `Bearer ${token}`)
      .expect(403);

    // 5. Setup and enable TOTP MFA
    const setupRes = await request(app!.getHttpServer())
      .post('/api/v1/auth/mfa/setup')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    const secret = setupRes.body.secret as string;
    const totpCode = generateTotpCode(secret);

    await request(app!.getHttpServer())
      .post('/api/v1/auth/mfa/enable')
      .set('Authorization', `Bearer ${token}`)
      .send({ code: totpCode })
      .expect(200);

    // 6. Security status succeeds now that MFA is enabled
    const secRes = await request(app!.getHttpServer())
      .get('/api/v1/admin/profile/security-status')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(secRes.body).toMatchObject({
      staff_role_code: 'super_admin',
      staff_status: 'active',
      mfa_enabled: true,
    });
    expect(secRes.body.active_sessions_count).toBeGreaterThanOrEqual(1);
  });
});
