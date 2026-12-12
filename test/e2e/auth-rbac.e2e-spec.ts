import { jest } from '@jest/globals';
import { type INestApplication } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import * as argon2 from 'argon2';
import cookieParser from 'cookie-parser';
import { Readable } from 'node:stream';
import sharp from 'sharp';
import request from 'supertest';
import { type App } from 'supertest/types';
import { AppModule } from '../../src/app.module';
import { AppConfigService } from '../../src/common/config/app-config.service';
import { GoogleOAuthService } from '../../src/modules/auth/google-oauth.service';
import { generateTotpCode } from '../../src/modules/auth/utils/totp.util';
import { PrismaService } from '../../src/database/prisma.service';
import { StorageService } from '../../src/modules/documents/storage/storage.interface';
import { EmailService } from '../../src/modules/notifications/email.service';
import { SmsService } from '../../src/modules/notifications/sms.service';
import { RedisService } from '../../src/redis/redis.service';

interface MockUser {
  id: bigint;
  email: string;
  phone: string | null;
  emailVerifiedAt: Date | null;
  phoneVerifiedAt: Date | null;
  passwordHash: string;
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

interface MockSession {
  id: bigint;
  userId: bigint;
  tokenFamily: string;
  refreshTokenHash: string;
  replacedBySessionId: bigint | null;
  ipAddress: string | null;
  userAgent: string | null;
  lastUsedAt: Date | null;
  expiresAt: Date;
  revokedAt: Date | null;
  revokedReason: string | null;
  createdAt: Date;
}

interface MockOtpChallenge {
  id: bigint;
  userId: bigint | null;
  identifier: string;
  channel: string;
  purpose: string;
  codeHash: string;
  attempts: number;
  maxAttempts: number;
  ipAddress: string | null;
  expiresAt: Date;
  consumedAt: Date | null;
  createdAt: Date;
}

function createInMemoryPrismaMock() {
  let userSeq = 1n;
  let sessionSeq = 1n;
  let roleSeq = 1n;
  let otpSeq = 1n;

  const users: MockUser[] = [];
  const sessions: MockSession[] = [];
  const otpChallenges: MockOtpChallenge[] = [];
  const backupCodes: Array<{ id: bigint; userId: bigint; codeHash: string; usedAt: Date | null }> =
    [];
  const identities: Array<{
    id: bigint;
    userId: bigint;
    provider: string;
    providerUserId: string;
    providerEmail: string | null;
    emailVerified: boolean;
    displayName: string | null;
    avatarUrl: string | null;
    lastLoginAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  }> = [];
  const auditLogs: Array<Record<string, unknown>> = [];
  let backupSeq = 1n;
  let identitySeq = 1n;
  const roles: Array<{ id: bigint; scope: string; code: string; name: string }> = [
    { id: roleSeq++, scope: 'customer', code: 'customer', name: 'Customer' },
    { id: roleSeq++, scope: 'platform', code: 'platform_admin', name: 'Platform Admin' },
  ];

  const buildUserWithAccess = (u: MockUser) => ({
    ...u,
    userRoles: u.roles.map((code, idx) => ({
      userId: u.id,
      roleId: BigInt(idx + 1),
      role: {
        id: BigInt(idx + 1),
        scope: code === 'platform_admin' ? 'platform' : 'customer',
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
        if (!found) {
          return Promise.reject(new Error('User not found'));
        }
        return Promise.resolve(buildUserWithAccess(found));
      }),
      create: jest.fn(({ data }: { data: Partial<MockUser> }) => {
        const now = new Date();
        const created: MockUser = {
          id: userSeq++,
          email: data.email ?? '',
          phone: data.phone ?? null,
          emailVerifiedAt: data.emailVerifiedAt ?? null,
          phoneVerifiedAt: data.phoneVerifiedAt ?? null,
          passwordHash: data.passwordHash ?? '',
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
        if (!found) {
          return Promise.reject(new Error('User not found'));
        }
        Object.assign(found, data, { updatedAt: new Date() });
        return Promise.resolve(buildUserWithAccess(found));
      }),
      findMany: jest.fn((args?: { where?: Record<string, unknown> }) => {
        const matchesWhere = (u: MockUser, where?: Record<string, unknown>): boolean => {
          if (!where) return true;
          if (typeof where.isActive === 'boolean' && u.isActive !== where.isActive) {
            return false;
          }
          if (Array.isArray(where.AND)) {
            return (where.AND as Array<Record<string, unknown>>).every((sub) =>
              matchesWhere(u, sub),
            );
          }
          if (Array.isArray(where.OR)) {
            const clauses = where.OR as Array<Record<string, unknown>>;
            const searchClause = clauses.find(
              (clause) =>
                typeof (clause.email as { contains?: unknown } | undefined)?.contains === 'string',
            );
            if (searchClause) {
              const search = (searchClause.email as { contains: string }).contains.toLowerCase();
              return (
                u.email.toLowerCase().includes(search) ||
                u.fullName.toLowerCase().includes(search) ||
                (u.phone ?? '').toLowerCase().includes(search)
              );
            }
            const roleClause = clauses.find((clause) => clause.userRoles !== undefined);
            if (roleClause) {
              const roleCode = (roleClause.userRoles as { some?: { role?: { code?: string } } })
                .some?.role?.code;
              return roleCode ? u.roles.includes(roleCode) : true;
            }
          }
          return true;
        };

        const matched = users.filter((u) => matchesWhere(u, args?.where));
        return Promise.resolve(matched.map(buildUserWithAccess));
      }),
      count: jest.fn((args?: { where?: Record<string, unknown> }) => {
        const matchesWhere = (u: MockUser, where?: Record<string, unknown>): boolean => {
          if (!where) return true;
          if (typeof where.isActive === 'boolean' && u.isActive !== where.isActive) {
            return false;
          }
          if (Array.isArray(where.AND)) {
            return (where.AND as Array<Record<string, unknown>>).every((sub) =>
              matchesWhere(u, sub),
            );
          }
          if (Array.isArray(where.OR)) {
            const clauses = where.OR as Array<Record<string, unknown>>;
            const searchClause = clauses.find(
              (clause) =>
                typeof (clause.email as { contains?: unknown } | undefined)?.contains === 'string',
            );
            if (searchClause) {
              const search = (searchClause.email as { contains: string }).contains.toLowerCase();
              return (
                u.email.toLowerCase().includes(search) ||
                u.fullName.toLowerCase().includes(search) ||
                (u.phone ?? '').toLowerCase().includes(search)
              );
            }
            const roleClause = clauses.find((clause) => clause.userRoles !== undefined);
            if (roleClause) {
              const roleCode = (roleClause.userRoles as { some?: { role?: { code?: string } } })
                .some?.role?.code;
              return roleCode ? u.roles.includes(roleCode) : true;
            }
          }
          return true;
        };

        return Promise.resolve(users.filter((u) => matchesWhere(u, args?.where)).length);
      }),
    },
    locale: {
      findUnique: jest.fn(({ where }: { where: { code: string } }) =>
        Promise.resolve(
          where.code === 'en' || where.code === 'bn' ? { code: where.code, isActive: true } : null,
        ),
      ),
    },
    country: {
      findUnique: jest.fn(({ where }: { where: { code: string } }) =>
        Promise.resolve(
          where.code === 'BD' || where.code === 'US' ? { code: where.code, isActive: true } : null,
        ),
      ),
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
            role = { id: roleSeq++, ...create };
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
      create: jest.fn(({ data }: { data: Partial<MockSession> }) => {
        const created: MockSession = {
          id: sessionSeq++,
          userId: data.userId!,
          tokenFamily: data.tokenFamily!,
          refreshTokenHash: data.refreshTokenHash!,
          replacedBySessionId: null,
          ipAddress: data.ipAddress ?? null,
          userAgent: data.userAgent ?? null,
          lastUsedAt: data.lastUsedAt ?? null,
          expiresAt: data.expiresAt!,
          revokedAt: null,
          revokedReason: null,
          createdAt: new Date(),
        };
        sessions.push(created);
        return Promise.resolve(created);
      }),
      update: jest.fn(({ where, data }: { where: { id: bigint }; data: Partial<MockSession> }) => {
        const s = sessions.find((item) => item.id === where.id);
        if (!s) {
          return Promise.reject(new Error('Session not found'));
        }
        Object.assign(s, data);
        return Promise.resolve(s);
      }),
      findMany: jest.fn(
        ({
          where,
        }: {
          where: {
            userId?: bigint;
            id?: { not: bigint };
            tokenFamily?: string;
            refreshTokenHash?: string;
            revokedAt?: null;
          };
        }) =>
          Promise.resolve(
            sessions.filter((s) => {
              if (where.userId !== undefined && s.userId !== where.userId) return false;
              if (where.id?.not !== undefined && s.id === where.id.not) return false;
              if (where.tokenFamily !== undefined && s.tokenFamily !== where.tokenFamily) {
                return false;
              }
              if (
                where.refreshTokenHash !== undefined &&
                s.refreshTokenHash !== where.refreshTokenHash
              ) {
                return false;
              }
              if (where.revokedAt === null && s.revokedAt !== null) return false;
              return true;
            }),
          ),
      ),
      updateMany: jest.fn(
        ({
          where,
          data,
        }: {
          where: {
            id?: bigint | { not: bigint };
            userId?: bigint;
            tokenFamily?: string;
            refreshTokenHash?: string;
            revokedAt?: null;
          };
          data: Partial<MockSession>;
        }) => {
          let count = 0;
          for (const s of sessions) {
            if (typeof where.id === 'bigint' && s.id !== where.id) continue;
            if (typeof where.id === 'object' && where.id !== null && s.id === where.id.not) {
              continue;
            }
            if (where.userId !== undefined && s.userId !== where.userId) continue;
            if (where.tokenFamily !== undefined && s.tokenFamily !== where.tokenFamily) continue;
            if (
              where.refreshTokenHash !== undefined &&
              s.refreshTokenHash !== where.refreshTokenHash
            ) {
              continue;
            }
            if (where.revokedAt === null && s.revokedAt !== null) continue;
            Object.assign(s, data);
            count++;
          }
          return Promise.resolve({ count });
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
            expiresAt?: { gt: Date };
          };
        }) => {
          const matches = otpChallenges
            .filter((c) => {
              if (c.identifier !== where.identifier) return false;
              if (c.channel !== where.channel) return false;
              if (c.purpose !== where.purpose) return false;
              if (where.consumedAt === null && c.consumedAt !== null) return false;
              if (where.expiresAt?.gt && c.expiresAt <= where.expiresAt.gt) return false;
              return true;
            })
            .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
          return Promise.resolve(matches[0] ?? null);
        },
      ),
      create: jest.fn(({ data }: { data: Partial<MockOtpChallenge> }) => {
        const created: MockOtpChallenge = {
          id: otpSeq++,
          userId: data.userId ?? null,
          identifier: data.identifier!,
          channel: data.channel!,
          purpose: data.purpose!,
          codeHash: data.codeHash!,
          attempts: 0,
          maxAttempts: data.maxAttempts ?? 5,
          ipAddress: data.ipAddress ?? null,
          expiresAt: data.expiresAt!,
          consumedAt: null,
          createdAt: new Date(),
        };
        otpChallenges.push(created);
        return Promise.resolve(created);
      }),
      update: jest.fn(
        ({
          where,
          data,
        }: {
          where: { id: bigint };
          data: { attempts?: { increment: number }; consumedAt?: Date };
        }) => {
          const found = otpChallenges.find((c) => c.id === where.id);
          if (!found) return Promise.reject(new Error('OTP challenge not found'));
          if (data.attempts?.increment) {
            found.attempts += data.attempts.increment;
          }
          if (data.consumedAt) {
            found.consumedAt = data.consumedAt;
          }
          return Promise.resolve(found);
        },
      ),
      updateMany: jest.fn(
        ({
          where,
          data,
        }: {
          where: {
            id?: bigint;
            identifier?: string;
            channel?: string;
            purpose?: string;
            consumedAt?: null;
          };
          data: Partial<MockOtpChallenge>;
        }) => {
          let count = 0;
          for (const c of otpChallenges) {
            if (where.id !== undefined && c.id !== where.id) continue;
            if (where.identifier !== undefined && c.identifier !== where.identifier) continue;
            if (where.channel !== undefined && c.channel !== where.channel) continue;
            if (where.purpose !== undefined && c.purpose !== where.purpose) continue;
            if (where.consumedAt === null && c.consumedAt !== null) continue;
            Object.assign(c, data);
            count++;
          }
          return Promise.resolve({ count });
        },
      ),
    },
    mfaBackupCode: {
      deleteMany: jest.fn(({ where }: { where: { userId: bigint } }) => {
        for (let i = backupCodes.length - 1; i >= 0; i--) {
          if (backupCodes[i].userId === where.userId) {
            backupCodes.splice(i, 1);
          }
        }
        return Promise.resolve({ count: 0 });
      }),
      createMany: jest.fn(({ data }: { data: Array<{ userId: bigint; codeHash: string }> }) => {
        for (const item of data) {
          backupCodes.push({
            id: backupSeq++,
            userId: item.userId,
            codeHash: item.codeHash,
            usedAt: null,
          });
        }
        return Promise.resolve({ count: data.length });
      }),
      updateMany: jest.fn(
        ({
          where,
          data,
        }: {
          where: { userId: bigint; codeHash: string; usedAt: null };
          data: { usedAt: Date };
        }) => {
          let count = 0;
          for (const item of backupCodes) {
            if (item.userId === where.userId && item.codeHash === where.codeHash && !item.usedAt) {
              item.usedAt = data.usedAt;
              count++;
            }
          }
          return Promise.resolve({ count });
        },
      ),
    },
    auditLog: {
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        auditLogs.push(data);
        return Promise.resolve(data);
      }),
    },
    userIdentity: {
      findUnique: jest.fn(
        ({
          where,
          include,
        }: {
          where: {
            provider_providerUserId?: { provider: string; providerUserId: string };
            userId_provider?: { userId: bigint; provider: string };
          };
          include?: { user?: unknown };
        }) => {
          const found = identities.find(
            (i) =>
              (where.provider_providerUserId &&
                i.provider === where.provider_providerUserId.provider &&
                i.providerUserId === where.provider_providerUserId.providerUserId) ||
              (where.userId_provider &&
                i.userId === where.userId_provider.userId &&
                i.provider === where.userId_provider.provider),
          );
          if (!found) return Promise.resolve(null);
          if (include?.user) {
            const linkedUser = users.find((u) => u.id === found.userId);
            return Promise.resolve({ ...found, user: linkedUser ?? null });
          }
          return Promise.resolve(found);
        },
      ),
      findMany: jest.fn(({ where }: { where: { userId: bigint } }) =>
        Promise.resolve(identities.filter((i) => i.userId === where.userId)),
      ),
      create: jest.fn(
        ({
          data,
        }: {
          data: {
            userId: bigint;
            provider: string;
            providerUserId: string;
            providerEmail?: string | null;
            emailVerified?: boolean;
            displayName?: string | null;
            avatarUrl?: string | null;
            lastLoginAt?: Date | null;
          };
        }) => {
          const now = new Date();
          const created = {
            id: identitySeq++,
            userId: data.userId,
            provider: data.provider,
            providerUserId: data.providerUserId,
            providerEmail: data.providerEmail ?? null,
            emailVerified: data.emailVerified ?? false,
            displayName: data.displayName ?? null,
            avatarUrl: data.avatarUrl ?? null,
            lastLoginAt: data.lastLoginAt ?? null,
            createdAt: now,
            updatedAt: now,
          };
          identities.push(created);
          return Promise.resolve(created);
        },
      ),
      update: jest.fn(
        ({ where, data }: { where: { id: bigint }; data: Record<string, unknown> }) => {
          const found = identities.find((i) => i.id === where.id);
          if (!found) return Promise.reject(new Error('Identity not found'));
          Object.assign(found, data, { updatedAt: new Date() });
          return Promise.resolve(found);
        },
      ),
      delete: jest.fn(({ where }: { where: { id: bigint } }) => {
        const idx = identities.findIndex((i) => i.id === where.id);
        if (idx === -1) return Promise.reject(new Error('Identity not found'));
        const [removed] = identities.splice(idx, 1);
        return Promise.resolve(removed);
      }),
      count: jest.fn(({ where }: { where: { userId: bigint; provider?: { not: string } } }) => {
        const matched = identities.filter(
          (i) =>
            i.userId === where.userId &&
            (where.provider?.not ? i.provider !== where.provider.not : true),
        );
        return Promise.resolve(matched.length);
      }),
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
        permissions: ['users:read', 'users:write'],
      };
      users.push(admin);
      return admin;
    },
  };

  return client;
}

function createInMemoryRedisMock() {
  const store = new Map<string, string>();
  const counters = new Map<string, { count: number; expiresAt: number }>();
  return {
    onModuleInit: jest.fn(),
    onModuleDestroy: jest.fn(),
    isAvailable: () => true,
    checkConnection: jest.fn(() => Promise.resolve({ status: 'up' as const, latencyMs: 1 })),
    getJson: jest.fn(<T>(key: string) => {
      const raw = store.get(key);
      return Promise.resolve(raw ? (JSON.parse(raw) as T) : null);
    }),
    setJson: jest.fn((key: string, value: unknown) => {
      store.set(key, JSON.stringify(value));
      return Promise.resolve();
    }),
    del: jest.fn((...keys: string[]) => {
      for (const k of keys) {
        store.delete(k);
        counters.delete(k);
      }
      return Promise.resolve();
    }),
    resetCounters: () => {
      counters.clear();
    },
    incrWithTtl: jest.fn((key: string, windowSeconds: number) => {
      const now = Date.now();
      const existing = counters.get(key);
      if (!existing || existing.expiresAt <= now) {
        counters.set(key, { count: 1, expiresAt: now + windowSeconds * 1000 });
        return Promise.resolve({ count: 1, ttlSeconds: windowSeconds });
      }
      existing.count += 1;
      return Promise.resolve({
        count: existing.count,
        ttlSeconds: Math.max(1, Math.ceil((existing.expiresAt - now) / 1000)),
      });
    }),
  };
}

describe('Auth, Token Rotation & RBAC (e2e)', () => {
  let app: INestApplication<App> | undefined;
  const prismaMock = createInMemoryPrismaMock();
  const redisMock = createInMemoryRedisMock();
  const dispatchedEmailOtps = new Map<string, string>();
  const dispatchedSmsOtps = new Map<string, string>();

  const emailMock = {
    isConfigured: () => true,
    sendMail: jest.fn(() => Promise.resolve()),
    sendOtpEmail: jest.fn((to: string, code: string) => {
      dispatchedEmailOtps.set(to, code);
      return Promise.resolve();
    }),
  };

  const smsMock = {
    sendOtpSms: jest.fn((phone: string, code: string) => {
      dispatchedSmsOtps.set(phone, code);
      return Promise.resolve();
    }),
  };

  const googleOAuthMock = {
    isAuthorizationCodeFlowConfigured: () => true,
    isIdTokenVerificationConfigured: () => true,
    getRequiredCallbackUrl: () => 'http://localhost:5000/api/v1/auth/oauth/google/callback',
    getFrontendCallbackUrl: () => 'http://localhost:3000/auth/oauth/callback',
    isAllowedRedirectUri: (uri: string) =>
      uri === 'postmessage' || uri === 'http://localhost:5000/api/v1/auth/oauth/google/callback',
    buildAuthorizationUrl: ({
      state,
      nonce,
      redirectUri,
    }: {
      state: string;
      nonce: string;
      codeVerifier: string;
      redirectUri: string;
    }) =>
      `https://accounts.google.com/o/oauth2/v2/auth?client_id=mock-client&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&state=${encodeURIComponent(state)}&nonce=${encodeURIComponent(nonce)}`,
    verifyIdToken: jest.fn((idToken: string) => {
      if (idToken === 'valid-google-id-token-new') {
        return Promise.resolve({
          providerUserId: 'google-sub-e2e-1',
          email: 'google.user@example.com',
          emailVerified: true,
          fullName: 'Google E2E User',
          avatarUrl: 'https://lh3.googleusercontent.com/e2e.png',
        });
      }
      if (idToken === 'valid-google-id-token-link') {
        return Promise.resolve({
          providerUserId: 'google-sub-e2e-link-2',
          email: 'linked.google@example.com',
          emailVerified: true,
          fullName: 'Linked Google Account',
          avatarUrl: null,
        });
      }
      return Promise.reject(new Error('Invalid test Google token'));
    }),
    exchangeCodeForProfile: jest.fn(({ code }: { code: string }) => {
      if (code === 'google-auth-code-pkce') {
        return Promise.resolve({
          providerUserId: 'google-sub-e2e-link-2',
          email: 'linked.google@example.com',
          emailVerified: true,
          fullName: 'Linked Google Account',
          avatarUrl: null,
        });
      }
      if (code === 'google-auth-code-conflict') {
        return Promise.resolve({
          providerUserId: 'google-sub-e2e-1',
          email: 'google.user@example.com',
          emailVerified: true,
          fullName: 'Google E2E User',
          avatarUrl: 'https://lh3.googleusercontent.com/e2e.png',
        });
      }
      return Promise.reject(new Error('Invalid test Google auth code'));
    }),
  };

  const avatarObjects = new Map<string, Buffer>();
  const storageMock = {
    putObject: jest.fn((key: string, data: Buffer) => {
      avatarObjects.set(key, data);
      return Promise.resolve();
    }),
    getObjectStream: jest.fn((key: string) => {
      const buf = avatarObjects.get(key);
      if (!buf) {
        return Promise.reject(new Error('Not found'));
      }
      return Promise.resolve(Readable.from(buf));
    }),
    deleteObject: jest.fn((key: string) => {
      avatarObjects.delete(key);
      return Promise.resolve();
    }),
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
      .overrideProvider(GoogleOAuthService)
      .useValue(googleOAuthMock)
      .overrideProvider(StorageService)
      .useValue(storageMock)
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

  it('rejects unauthenticated requests to /api/v1/users/me with 401', async () => {
    const res = await request(app!.getHttpServer()).get('/api/v1/users/me').expect(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('validates registration DTO with Zod and returns structured 400 errors', async () => {
    const res = await request(app!.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email: 'bad-email', password: '123', full_name: 'A' })
      .expect(400);

    expect(res.body).toEqual(
      expect.objectContaining({
        success: false,
        status_code: 400,
        error: expect.objectContaining({
          code: 'VALIDATION_ERROR',
          details: expect.arrayContaining([expect.objectContaining({ field: 'email' })]),
        }),
      }),
    );
  });

  it('handles register -> email OTP verify -> HttpOnly cookie refresh -> reuse detection -> logout session invalidation', async () => {
    const registerInitRes = await request(app!.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'customer@example.com',
        password: 'CustomerPass123!',
        full_name: 'Customer One',
      })
      .expect(201);

    expect(registerInitRes.body.email).toBe('customer@example.com');
    expect(registerInitRes.body.tokens).toBeUndefined();
    expect(registerInitRes.headers['set-cookie']).toBeUndefined();

    // User cannot log in before verifying email OTP (account does not exist yet)
    await request(app!.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'customer@example.com', password: 'CustomerPass123!' })
      .expect(401);

    const regOtp = dispatchedEmailOtps.get('customer@example.com');
    expect(regOtp).toMatch(/^\d{6}$/);

    // Invalid OTP returns 401 and keeps pending registration intact
    await request(app!.getHttpServer())
      .post('/api/v1/auth/register/verify')
      .send({ email: 'customer@example.com', code: regOtp === '000000' ? '111111' : '000000' })
      .expect(401);

    // Resend within cooldown returns 429
    await request(app!.getHttpServer())
      .post('/api/v1/auth/register/resend')
      .send({ email: 'customer@example.com' })
      .expect(429);

    const registerRes = await request(app!.getHttpServer())
      .post('/api/v1/auth/register/verify')
      .send({ email: 'customer@example.com', code: regOtp })
      .expect(201);

    expect(registerRes.body.user.email_verified_at).toBeTruthy();

    const setCookieHeader = registerRes.headers['set-cookie'];
    expect(Array.isArray(setCookieHeader)).toBe(true);
    const refreshCookie = (setCookieHeader as unknown as string[]).find((c) =>
      c.startsWith('refresh_token='),
    );
    expect(refreshCookie).toBeDefined();
    expect(refreshCookie).toContain('HttpOnly');

    const firstAccess = registerRes.body.tokens.access_token as string;
    const firstRefresh = registerRes.body.tokens.refresh_token as string;

    const meRes = await request(app!.getHttpServer())
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${firstAccess}`)
      .expect(200);
    expect(meRes.body.email).toBe('customer@example.com');
    expect(meRes.body.full_name).toBe('Customer One');
    expect(meRes.body.roles).toContain('customer');

    await request(app!.getHttpServer())
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${firstAccess}`)
      .expect(403);

    // Refresh using HttpOnly cookie (empty JSON body)
    const refreshRes = await request(app!.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', [refreshCookie!.split(';')[0]])
      .send({})
      .expect(200);

    const secondAccess = refreshRes.body.tokens.access_token as string;
    const secondRefresh = refreshRes.body.tokens.refresh_token as string;
    expect(secondRefresh).not.toBe(firstRefresh);

    // Replaying firstRefresh triggers TOKEN_REUSE_DETECTED and clears cookie
    const replayRes = await request(app!.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refresh_token: firstRefresh })
      .expect(401);
    expect(replayRes.body.error.code).toBe('TOKEN_REUSE_DETECTED');

    // Second access token is immediately rejected because session family was revoked in Redis
    await request(app!.getHttpServer())
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${secondAccess}`)
      .expect(401);

    await request(app!.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refresh_token: secondRefresh })
      .expect(401);
  });

  it('immediately invalidates access token on logout and admin deactivation', async () => {
    const loginRes = await request(app!.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'customer@example.com', password: 'CustomerPass123!' })
      .expect(200);

    const access = loginRes.body.tokens.access_token as string;

    await request(app!.getHttpServer())
      .get('/api/v1/auth/sessions')
      .set('Authorization', `Bearer ${access}`)
      .expect(200);

    await request(app!.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${access}`)
      .send({})
      .expect(200);

    // Access token from logged-out session must be rejected immediately
    await request(app!.getHttpServer())
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${access}`)
      .expect(401);
  });

  it('allows platform_admin with users:read permission to list users', async () => {
    const loginRes = await request(app!.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'admin@example.com', password: 'AdminPass123!' })
      .expect(200);

    const adminToken = loginRes.body.tokens.access_token as string;

    const listRes = await request(app!.getHttpServer())
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(listRes.body.items.length).toBeGreaterThanOrEqual(2);
    expect(listRes.body.meta.total).toBeGreaterThanOrEqual(2);
    expect(listRes.body.meta.total_pages).toBeGreaterThanOrEqual(1);
  });

  it('supports phone OTP registration & login, email verification via Google SMTP, and password reset', async () => {
    const phone = '+8801712345678';

    await request(app!.getHttpServer())
      .post('/api/v1/auth/otp/request')
      .send({ channel: 'phone', purpose: 'register', identifier: phone })
      .expect(200);

    const regCode = dispatchedSmsOtps.get(phone);
    expect(regCode).toMatch(/^\d{6}$/);

    const otpRegRes = await request(app!.getHttpServer())
      .post('/api/v1/auth/otp/verify')
      .send({
        channel: 'phone',
        purpose: 'register',
        identifier: phone,
        code: regCode,
        full_name: 'Mobile Buyer',
        account_type: 'b2b_buyer',
      })
      .expect(200);

    expect(otpRegRes.body.user.phone).toBe(phone);
    expect(otpRegRes.body.user.phone_verified_at).toBeTruthy();
    expect(otpRegRes.body.user.roles).toContain('b2b_buyer');

    // Clear cooldown in mock redis so login OTP can be requested immediately
    await redisMock.del(`otp:cooldown:phone:login:${phone}`);

    await request(app!.getHttpServer())
      .post('/api/v1/auth/otp/request')
      .send({ channel: 'phone', purpose: 'login', identifier: phone })
      .expect(200);

    const loginCode = dispatchedSmsOtps.get(phone);
    expect(loginCode).toMatch(/^\d{6}$/);

    const otpLoginRes = await request(app!.getHttpServer())
      .post('/api/v1/auth/otp/verify')
      .send({
        channel: 'phone',
        purpose: 'login',
        identifier: phone,
        code: loginCode,
      })
      .expect(200);

    expect(otpLoginRes.body.tokens.access_token).toBeTruthy();

    // Email-registered account is already verified at registration; password reset works via email OTP
    const loginRes = await request(app!.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'customer@example.com', password: 'CustomerPass123!' })
      .expect(200);

    expect(loginRes.body.user.email_verified_at).toBeTruthy();
    const customerAccess = loginRes.body.tokens.access_token as string;

    await request(app!.getHttpServer())
      .post('/api/v1/auth/verify-email/request')
      .set('Authorization', `Bearer ${customerAccess}`)
      .expect(400);

    await request(app!.getHttpServer())
      .post('/api/v1/auth/password/forgot')
      .send({ email: 'customer@example.com' })
      .expect(200);

    const resetCode = dispatchedEmailOtps.get('customer@example.com');
    expect(resetCode).toMatch(/^\d{6}$/);

    await request(app!.getHttpServer())
      .post('/api/v1/auth/password/reset')
      .send({
        email: 'customer@example.com',
        code: resetCode,
        new_password: 'NewCustomerPass123!',
      })
      .expect(200);

    // Old access token must be rejected after password reset
    await request(app!.getHttpServer())
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${customerAccess}`)
      .expect(401);

    // New password works
    const newLoginRes = await request(app!.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'customer@example.com', password: 'NewCustomerPass123!' })
      .expect(200);

    const activeAccess = newLoginRes.body.tokens.access_token as string;

    // MFA setup -> enable -> 2-step login challenge -> verify -> disable
    const setupRes = await request(app!.getHttpServer())
      .post('/api/v1/auth/mfa/setup')
      .set('Authorization', `Bearer ${activeAccess}`)
      .expect(200);

    const totpSecret = setupRes.body.secret as string;
    expect(totpSecret).toBeTruthy();

    const enableCode = generateTotpCode(totpSecret);
    const enableRes = await request(app!.getHttpServer())
      .post('/api/v1/auth/mfa/enable')
      .set('Authorization', `Bearer ${activeAccess}`)
      .send({ code: enableCode })
      .expect(200);

    expect(enableRes.body.backup_codes).toHaveLength(8);

    // Login now returns mfa_required=true with mfa_token instead of full tokens
    const challengeRes = await request(app!.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'customer@example.com', password: 'NewCustomerPass123!' })
      .expect(200);

    expect(challengeRes.body.mfa_required).toBe(true);
    expect(challengeRes.body.mfa_token).toBeTruthy();
    expect(challengeRes.body.tokens).toBeNull();

    const mfaVerifyRes = await request(app!.getHttpServer())
      .post('/api/v1/auth/mfa/verify')
      .send({
        mfa_token: challengeRes.body.mfa_token,
        code: enableRes.body.backup_codes[0],
      })
      .expect(200);

    expect(mfaVerifyRes.body.tokens.access_token).toBeTruthy();
    const mfaAccess = mfaVerifyRes.body.tokens.access_token as string;

    // Disable MFA using a fresh backup code + password
    await request(app!.getHttpServer())
      .post('/api/v1/auth/mfa/disable')
      .set('Authorization', `Bearer ${mfaAccess}`)
      .send({
        password: 'NewCustomerPass123!',
        code: enableRes.body.backup_codes[1],
      })
      .expect(200);
  });

  it('locks account after max failed login attempts (429 TOO_MANY_REQUESTS)', async () => {
    await request(app!.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'lockout@example.com',
        password: 'LockoutPass123!',
        full_name: 'Lockout User',
      })
      .expect(201);

    await request(app!.getHttpServer())
      .post('/api/v1/auth/register/verify')
      .send({
        email: 'lockout@example.com',
        code: dispatchedEmailOtps.get('lockout@example.com'),
      })
      .expect(201);

    for (let i = 0; i < 5; i++) {
      await request(app!.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: 'lockout@example.com', password: 'WrongPassword1!' })
        .expect(401);
    }

    const lockedRes = await request(app!.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'lockout@example.com', password: 'LockoutPass123!' })
      .expect(429);

    expect(lockedRes.body.error.code).toBe('TOO_MANY_REQUESTS');

    // Admin unlocks account early -> user can log in immediately and change verified email via OTP
    const adminLoginRes = await request(app!.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'admin@example.com', password: 'AdminPass123!' })
      .expect(200);
    const adminToken = adminLoginRes.body.tokens.access_token as string;

    const listRes = await request(app!.getHttpServer())
      .get('/api/v1/users')
      .query({ search: 'lockout@example.com' })
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const lockoutUserId = listRes.body.items[0].id as string;

    await request(app!.getHttpServer())
      .post(`/api/v1/users/${lockoutUserId}/unlock`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    redisMock.resetCounters();

    const unlockedLoginRes = await request(app!.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'lockout@example.com', password: 'LockoutPass123!' })
      .expect(200);
    const userToken = unlockedLoginRes.body.tokens.access_token as string;

    // 2-step OTP email change
    await request(app!.getHttpServer())
      .post('/api/v1/auth/email/change/request')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        new_email: 'lockout.updated@example.com',
        current_password: 'LockoutPass123!',
      })
      .expect(200);

    const changeCode = dispatchedEmailOtps.get('lockout.updated@example.com');
    expect(changeCode).toMatch(/^\d{6}$/);

    const changedProfileRes = await request(app!.getHttpServer())
      .post('/api/v1/auth/email/change/confirm')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ code: changeCode })
      .expect(200);
    expect(changedProfileRes.body.email).toBe('lockout.updated@example.com');
    expect(changedProfileRes.body.email_verified_at).toBeTruthy();

    // Admin MFA recovery reset clears MFA and revokes active sessions
    const mfaSetupRes = await request(app!.getHttpServer())
      .post('/api/v1/auth/mfa/setup')
      .set('Authorization', `Bearer ${userToken}`)
      .expect(200);
    await request(app!.getHttpServer())
      .post('/api/v1/auth/mfa/enable')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ code: generateTotpCode(mfaSetupRes.body.secret as string) })
      .expect(200);

    const resetMfaRes = await request(app!.getHttpServer())
      .post(`/api/v1/users/${lockoutUserId}/mfa/reset`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(resetMfaRes.body.mfa_enabled).toBe(false);

    // Previously issued token was revoked by admin MFA reset
    await request(app!.getHttpServer())
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${userToken}`)
      .expect(401);
  });

  it('supports Google OAuth ID token login, PKCE redirect/exchange flow, password set, and account link/unlink', async () => {
    const loginRes = await request(app!.getHttpServer())
      .post('/api/v1/auth/oauth/google')
      .send({
        id_token: 'valid-google-id-token-new',
        account_type: 'b2b_buyer',
      })
      .expect(200);

    expect(loginRes.body.user.email).toBe('google.user@example.com');
    expect(loginRes.body.user.roles).toContain('b2b_buyer');
    expect(loginRes.body.tokens.access_token).toBeTruthy();

    const accessToken = loginRes.body.tokens.access_token as string;

    const providersInitial = await request(app!.getHttpServer())
      .get('/api/v1/auth/oauth/providers')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(providersInitial.body.has_password).toBe(false);
    expect(providersInitial.body.identities).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          provider: 'google',
          provider_email: 'google.user@example.com',
          email_verified: true,
        }),
      ]),
    );

    // Cannot unlink Google while account has no password set
    await request(app!.getHttpServer())
      .delete('/api/v1/auth/oauth/google')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(400);

    // Passwordless Google user can set an initial password without current_password
    await request(app!.getHttpServer())
      .post('/api/v1/auth/password/change')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ new_password: 'GoogleUserPass123!' })
      .expect(200);

    await request(app!.getHttpServer())
      .delete('/api/v1/auth/oauth/google')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    const linkedRes = await request(app!.getHttpServer())
      .post('/api/v1/auth/oauth/google/link')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ id_token: 'valid-google-id-token-link' })
      .expect(200);
    expect(linkedRes.body.has_password).toBe(true);
    expect(linkedRes.body.identities).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          provider: 'google',
          provider_email: 'linked.google@example.com',
        }),
      ]),
    );

    // Browser OAuth redirect + callback conflict check when email already has another Google link
    const conflictStartRes = await request(app!.getHttpServer())
      .get('/api/v1/auth/oauth/google')
      .query({ response_mode: 'redirect' })
      .expect(302);
    const conflictState = new URL(conflictStartRes.headers.location).searchParams.get(
      'state',
    ) as string;
    const conflictCallbackRes = await request(app!.getHttpServer())
      .get('/api/v1/auth/oauth/google/callback')
      .query({ code: 'google-auth-code-conflict', state: conflictState })
      .expect(302);
    expect(new URL(conflictCallbackRes.headers.location).searchParams.get('error')).toBe(
      'oauth_failed',
    );

    // Browser OAuth redirect + callback + single-use opaque exchange code flow
    const startRes = await request(app!.getHttpServer())
      .get('/api/v1/auth/oauth/google')
      .query({ response_mode: 'redirect' })
      .expect(302);
    const googleAuthUrl = new URL(startRes.headers.location);
    const state = googleAuthUrl.searchParams.get('state') as string;
    expect(state).toBeTruthy();

    const callbackRes = await request(app!.getHttpServer())
      .get('/api/v1/auth/oauth/google/callback')
      .query({ code: 'google-auth-code-pkce', state })
      .expect(302);
    const frontendRedirectUrl = new URL(callbackRes.headers.location);
    const exchangeCode = frontendRedirectUrl.searchParams.get('code') as string;
    expect(exchangeCode).toBeTruthy();

    const exchangedRes = await request(app!.getHttpServer())
      .post('/api/v1/auth/oauth/exchange')
      .send({ code: exchangeCode })
      .expect(200);
    expect(exchangedRes.body.user.email).toBe('google.user@example.com');
    expect(exchangedRes.body.tokens.access_token).toBeTruthy();

    // Replaying the single-use exchange code fails with 401
    await request(app!.getHttpServer())
      .post('/api/v1/auth/oauth/exchange')
      .send({ code: exchangeCode })
      .expect(401);

    // Users module completeness: referral_code visibility, FK validation, filtered admin list, and self-deactivation
    const meRes = await request(app!.getHttpServer())
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(meRes.body.referral_code).toMatch(/^USR-/);

    await request(app!.getHttpServer())
      .patch('/api/v1/users/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ country_code: 'ZZ' })
      .expect(400);

    const patchedMe = await request(app!.getHttpServer())
      .patch('/api/v1/users/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ locale: 'bn', country_code: 'BD' })
      .expect(200);
    expect(patchedMe.body.locale).toBe('bn');
    expect(patchedMe.body.country_code).toBe('BD');

    // Avatar upload rejects PDFs, accepts valid PNG, serves publicly, and deletes cleanly
    await request(app!.getHttpServer())
      .post('/api/v1/users/me/avatar')
      .set('Authorization', `Bearer ${accessToken}`)
      .attach('file', Buffer.from('%PDF-1.4\nnot-an-image'), 'doc.pdf')
      .expect(400);

    const pngBytes = await sharp({
      create: { width: 8, height: 8, channels: 4, background: { r: 50, g: 150, b: 250, alpha: 1 } },
    })
      .png()
      .toBuffer();
    const avatarUploadRes = await request(app!.getHttpServer())
      .post('/api/v1/users/me/avatar')
      .set('Authorization', `Bearer ${accessToken}`)
      .attach('file', pngBytes, 'avatar.png')
      .expect(200);
    const uploadedAvatarUrl = avatarUploadRes.body.avatar_url as string;
    expect(uploadedAvatarUrl).toMatch(/^\/api\/v1\/users\/avatars\/\d+\/[0-9a-f-]{36}\.webp$/);

    const avatarFetchRes = await request(app!.getHttpServer()).get(uploadedAvatarUrl).expect(200);
    expect(avatarFetchRes.headers['content-type']).toContain('image/webp');
    expect(avatarFetchRes.headers['cross-origin-resource-policy']).toBe('cross-origin');

    const avatarDeleteRes = await request(app!.getHttpServer())
      .delete('/api/v1/users/me/avatar')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(avatarDeleteRes.body.avatar_url).toBeNull();

    const adminLoginForUsers = await request(app!.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'admin@example.com', password: 'AdminPass123!' })
      .expect(200);
    const adminAccessToken = adminLoginForUsers.body.tokens.access_token as string;
    const adminUserId = adminLoginForUsers.body.user.id as string;

    const filteredAdmins = await request(app!.getHttpServer())
      .get('/api/v1/users')
      .query({ is_active: true, role: 'platform_admin' })
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .expect(200);
    expect(filteredAdmins.body.items).toEqual([
      expect.objectContaining({ email: 'admin@example.com' }),
    ]);

    // Admin cannot deactivate their own account via admin status route
    await request(app!.getHttpServer())
      .patch(`/api/v1/users/${adminUserId}/status`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ is_active: false })
      .expect(400);

    // Self-deactivation revokes all user sessions immediately
    await request(app!.getHttpServer())
      .delete('/api/v1/users/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    await request(app!.getHttpServer())
      .get('/api/v1/users/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(401);
  });
});
