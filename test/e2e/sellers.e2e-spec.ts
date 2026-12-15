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

function createSellerTestPrismaMock() {
  let userSeq = 1n;
  let sessionSeq = 1n;
  let roleSeq = 1n;
  let otpSeq = 1n;
  let sellerSeq = 1n;
  let memberSeq = 1n;
  let verificationSeq = 1n;
  let inviteSeq = 1n;
  let payoutSeq = 1n;
  let policySeq = 1n;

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
        { permission: { code: 'seller:read' } },
        { permission: { code: 'seller:write' } },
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
      scope: 'seller',
      code: 'seller',
      name: 'Seller',
      rolePermissions: [{ permission: { code: 'seller:read' } }],
    },
  ];
  const sellers: Array<Record<string, unknown>> = [];
  const sellerMembers: Array<Record<string, unknown>> = [];
  const verifications: Array<Record<string, unknown>> = [];
  const invitations: Array<Record<string, unknown>> = [];
  const payoutMethods: Array<Record<string, unknown>> = [];
  const policies: Array<Record<string, unknown>> = [];
  const taxRegistrations: Array<Record<string, unknown>> = [];
  let taxRegSeq = 1n;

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
      findFirst: jest.fn(
        ({
          where,
        }: {
          where: {
            countryCode?: string;
            taxId?: string | null;
            id?: { not?: bigint };
          };
        }) => {
          const found = sellers.find(
            (s) =>
              (where.countryCode === undefined || s.countryCode === where.countryCode) &&
              (where.taxId === undefined || s.taxId === where.taxId) &&
              (where.id?.not === undefined || s.id !== where.id.not),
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
          logoUrl: data.logoUrl ?? null,
          bannerUrl: data.bannerUrl ?? null,
          description: data.description ?? null,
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
          const matches = filterSellersMock(sellers, where)
            .slice()
            .sort((a, b) => (b.createdAt as Date).getTime() - (a.createdAt as Date).getTime());
          return Promise.resolve(matches.slice(skip, skip + take));
        },
      ),
      count: jest.fn(({ where }: { where?: Record<string, unknown> }) =>
        Promise.resolve(filterSellersMock(sellers, where).length),
      ),
    },
    sellerMember: {
      findUnique: jest.fn(
        ({
          where,
        }: {
          where: {
            id?: bigint;
            userId?: bigint;
            sellerId_userId?: { sellerId: bigint; userId: bigint };
          };
        }) => {
          const found = sellerMembers.find(
            (m) =>
              (where.id !== undefined && m.id === where.id) ||
              (where.userId !== undefined && m.userId === where.userId) ||
              (where.sellerId_userId !== undefined &&
                m.sellerId === where.sellerId_userId.sellerId &&
                m.userId === where.sellerId_userId.userId),
          );
          if (!found) return Promise.resolve(null);
          return Promise.resolve({
            ...found,
            seller: sellers.find((s) => s.id === found.sellerId),
            user: users.find((u) => u.id === found.userId),
            role: roles.find((r) => r.id === found.roleId),
          });
        },
      ),
      findMany: jest.fn(({ where }: { where: { sellerId: bigint } }) =>
        Promise.resolve(
          sellerMembers
            .filter((m) => m.sellerId === where.sellerId)
            .map((m) => ({
              ...m,
              user: users.find((u) => u.id === m.userId),
              role: roles.find((r) => r.id === m.roleId),
            })),
        ),
      ),
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        const now = new Date();
        const created = {
          id: memberSeq++,
          sellerId: data.sellerId,
          userId: data.userId,
          roleId: data.roleId,
          roleScope: data.roleScope ?? 'seller',
          status: data.status ?? 'active',
          createdAt: now,
          updatedAt: now,
        };
        sellerMembers.push(created);
        return Promise.resolve({
          ...created,
          user: users.find((u) => u.id === created.userId),
          role: roles.find((r) => r.id === created.roleId),
        });
      }),
      update: jest.fn(
        ({ where, data }: { where: { id: bigint }; data: Record<string, unknown> }) => {
          const found = sellerMembers.find((m) => m.id === where.id);
          if (!found) return Promise.reject(new Error('Member not found'));
          Object.assign(found, data, { updatedAt: new Date() });
          return Promise.resolve({
            ...found,
            user: users.find((u) => u.id === found.userId),
            role: roles.find((r) => r.id === found.roleId),
          });
        },
      ),
      delete: jest.fn(({ where }: { where: { id: bigint } }) => {
        const idx = sellerMembers.findIndex((m) => m.id === where.id);
        if (idx >= 0) sellerMembers.splice(idx, 1);
        return Promise.resolve({});
      }),
      count: jest.fn(({ where }: { where: { sellerId: bigint; id: { not: bigint } } }) => {
        const count = sellerMembers.filter((m) => {
          const role = roles.find((r) => r.id === m.roleId);
          return (
            m.sellerId === where.sellerId &&
            m.id !== where.id.not &&
            m.status === 'active' &&
            role?.code === 'seller_owner'
          );
        }).length;
        return Promise.resolve(count);
      }),
    },
    sellerVerification: {
      findFirst: jest.fn(({ where }: { where: { sellerId: bigint; status: string } }) =>
        Promise.resolve(
          verifications.find((v) => v.sellerId === where.sellerId && v.status === where.status) ??
            null,
        ),
      ),
      findMany: jest.fn(({ where }: { where: { sellerId: bigint } }) =>
        Promise.resolve(verifications.filter((v) => v.sellerId === where.sellerId)),
      ),
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        const now = new Date();
        const created = {
          id: verificationSeq++,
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
        verifications.push(created);
        return Promise.resolve(created);
      }),
      update: jest.fn(
        ({ where, data }: { where: { id: bigint }; data: Record<string, unknown> }) => {
          const found = verifications.find((v) => v.id === where.id);
          if (!found) return Promise.reject(new Error('Verification not found'));
          Object.assign(found, data, { updatedAt: new Date() });
          return Promise.resolve(found);
        },
      ),
    },
    sellerPayoutMethod: {
      findMany: jest.fn(({ where }: { where: { sellerId: bigint } }) =>
        Promise.resolve(payoutMethods.filter((p) => p.sellerId === where.sellerId)),
      ),
      findFirst: jest.fn(({ where }: { where: { id?: bigint; sellerId?: bigint } }) =>
        Promise.resolve(
          payoutMethods.find(
            (p) =>
              (where.id === undefined || p.id === where.id) &&
              (where.sellerId === undefined || p.sellerId === where.sellerId),
          ) ?? null,
        ),
      ),
      updateMany: jest.fn(
        ({
          where,
          data,
        }: {
          where: { sellerId: bigint; isDefault: boolean; id?: { not?: bigint } };
          data: Record<string, unknown>;
        }) => {
          let count = 0;
          for (const item of payoutMethods) {
            if (
              item.sellerId === where.sellerId &&
              item.isDefault === where.isDefault &&
              (where.id?.not === undefined || item.id !== where.id.not)
            ) {
              Object.assign(item, data);
              count++;
            }
          }
          return Promise.resolve({ count });
        },
      ),
      update: jest.fn(
        ({ where, data }: { where: { id: bigint }; data: Record<string, unknown> }) => {
          const item = payoutMethods.find((p) => p.id === where.id);
          if (!item) throw new Error('Payout method not found');
          Object.assign(item, data, { updatedAt: new Date() });
          return Promise.resolve(item);
        },
      ),
      delete: jest.fn(({ where }: { where: { id: bigint } }) => {
        const idx = payoutMethods.findIndex((p) => p.id === where.id);
        if (idx === -1) throw new Error('Payout method not found');
        const [removed] = payoutMethods.splice(idx, 1);
        return Promise.resolve(removed);
      }),
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        const now = new Date();
        const created = {
          id: payoutSeq++,
          ...data,
          verifiedByUserId: null,
          verifiedAt: null,
          createdAt: now,
          updatedAt: now,
        };
        payoutMethods.push(created);
        return Promise.resolve(created);
      }),
    },
    taxRegistration: {
      findMany: jest.fn(({ where }: { where: { sellerId?: bigint } }) =>
        Promise.resolve(
          taxRegistrations.filter(
            (r) => where.sellerId === undefined || r.sellerId === where.sellerId,
          ),
        ),
      ),
      findFirst: jest.fn(
        ({
          where,
        }: {
          where: {
            id?: bigint | { not?: bigint };
            sellerId?: bigint;
            countryCode?: string;
            taxType?: string;
            taxId?: string;
          };
        }) => {
          const found = taxRegistrations.find((r) => {
            if (typeof where.id === 'bigint' && r.id !== where.id) return false;
            if (
              typeof where.id === 'object' &&
              where.id?.not !== undefined &&
              r.id === where.id.not
            ) {
              return false;
            }
            if (where.sellerId !== undefined && r.sellerId !== where.sellerId) return false;
            if (where.countryCode !== undefined && r.countryCode !== where.countryCode)
              return false;
            if (where.taxType !== undefined && r.taxType !== where.taxType) return false;
            if (where.taxId !== undefined && r.taxId !== where.taxId) return false;
            return true;
          });
          return Promise.resolve(found ?? null);
        },
      ),
      updateMany: jest.fn(
        ({
          where,
          data,
        }: {
          where: { sellerId?: bigint; isPrimary?: boolean; id?: { not?: bigint } };
          data: Record<string, unknown>;
        }) => {
          let count = 0;
          for (const item of taxRegistrations) {
            if (
              (where.sellerId === undefined || item.sellerId === where.sellerId) &&
              (where.isPrimary === undefined || item.isPrimary === where.isPrimary) &&
              (where.id?.not === undefined || item.id !== where.id.not)
            ) {
              Object.assign(item, data);
              count++;
            }
          }
          return Promise.resolve({ count });
        },
      ),
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        const now = new Date();
        const created = {
          id: taxRegSeq++,
          status: 'pending',
          rejectionReason: null,
          verifiedAt: null,
          verifiedByUserId: null,
          expiresOn: null,
          ...data,
          createdAt: now,
          updatedAt: now,
        };
        taxRegistrations.push(created);
        return Promise.resolve(created);
      }),
      update: jest.fn(
        ({ where, data }: { where: { id: bigint }; data: Record<string, unknown> }) => {
          const item = taxRegistrations.find((r) => r.id === where.id);
          if (!item) throw new Error('Tax registration not found');
          Object.assign(item, data, { updatedAt: new Date() });
          return Promise.resolve(item);
        },
      ),
      delete: jest.fn(({ where }: { where: { id: bigint } }) => {
        const idx = taxRegistrations.findIndex((r) => r.id === where.id);
        if (idx === -1) throw new Error('Tax registration not found');
        const [removed] = taxRegistrations.splice(idx, 1);
        return Promise.resolve(removed);
      }),
    },
    sellerPolicy: {
      findFirst: jest.fn(({ where }: { where: { sellerId: bigint; type: string } }) => {
        const matches = policies
          .filter((p) => p.sellerId === where.sellerId && p.type === where.type)
          .sort((a, b) => (b.version as number) - (a.version as number));
        return Promise.resolve(matches[0] ?? null);
      }),
      findMany: jest.fn(({ where }: { where: { sellerId: bigint } }) =>
        Promise.resolve(policies.filter((p) => p.sellerId === where.sellerId)),
      ),
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        const now = new Date();
        const created = {
          id: policySeq++,
          ...data,
          effectiveFrom: now,
          createdAt: now,
        };
        policies.push(created);
        return Promise.resolve(created);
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
          seller: sellers.find((s) => s.id === found.sellerId),
          role: roles.find((r) => r.id === found.roleId),
        });
      }),
      findMany: jest.fn(({ where }: { where: { sellerId: bigint } }) =>
        Promise.resolve(
          invitations
            .filter((i) => i.sellerId === where.sellerId)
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
      return Array.isArray(arg) ? Promise.all(arg as Promise<unknown>[]) : Promise.resolve(arg);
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
        permissions: ['seller:read', 'seller:write'],
      };
      users.push(admin);
    },
  };

  return client;
}

describe('Seller Auth & Store Onboarding (e2e)', () => {
  let app: INestApplication<App> | undefined;
  const prismaMock = createSellerTestPrismaMock();
  const dispatchedEmailOtps = new Map<string, string>();
  const dispatchedSellerInvites = new Map<string, string>();

  const emailMock = {
    isConfigured: () => true,
    sendMail: jest.fn(() => Promise.resolve()),
    sendOtpEmail: jest.fn((to: string, code: string) => {
      dispatchedEmailOtps.set(to, code);
      return Promise.resolve();
    }),
    sendSellerInvitationEmail: jest.fn((to: string, _store: string, token: string) => {
      dispatchedSellerInvites.set(to, token);
      return Promise.resolve();
    }),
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

  it('registers seller account via email OTP verification, enforces 1 store per user, supports invites, payouts, policies & KYC', async () => {
    // 1. Customer registers + verifies OTP, then cannot create a seller store (403)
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

    await request(app!.getHttpServer())
      .post('/api/v1/sellers')
      .set('Authorization', `Bearer ${custReg.body.tokens.access_token}`)
      .send({
        legal_name: 'Blocked Store',
        store_name: 'Blocked Store',
        store_slug: 'blocked-store',
        country_code: 'US',
        default_currency_code: 'USD',
        b2b_min_order_currency_code: 'USD',
      })
      .expect(403);

    // 2. Initiate seller registration -> account not created until OTP verified (login fails with 401)
    await request(app!.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'owner@dhakasupply.com',
        password: 'Password123!',
        full_name: 'Seller Owner',
        account_type: 'seller',
      })
      .expect(201);

    await request(app!.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'owner@dhakasupply.com', password: 'Password123!' })
      .expect(401);

    // 3. Verify 6-digit OTP -> creates verified seller account -> create 1st store
    const sellerReg = await request(app!.getHttpServer())
      .post('/api/v1/auth/register/verify')
      .send({
        email: 'owner@dhakasupply.com',
        code: dispatchedEmailOtps.get('owner@dhakasupply.com'),
      })
      .expect(201);

    expect(sellerReg.body.user.roles).toContain('seller');
    expect(sellerReg.body.user.email_verified_at).toBeTruthy();
    const ownerToken = sellerReg.body.tokens.access_token as string;

    // 3b. Missing explicit country_code / currencies is rejected (400)
    await request(app!.getHttpServer())
      .post('/api/v1/sellers')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        legal_name: 'Missing Locale Store',
        store_name: 'Missing Locale Store',
      })
      .expect(400);

    const storeRes = await request(app!.getHttpServer())
      .post('/api/v1/sellers')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        legal_name: 'Dhaka Supply Ltd',
        store_name: 'Dhaka Supply',
        store_slug: 'dhaka-supply',
        tax_id: 'TAX-SHARED-001',
        country_code: 'BD',
        default_currency_code: 'BDT',
        b2b_min_order_value: '2500.00',
        b2b_min_order_currency_code: 'BDT',
      })
      .expect(201);

    expect(storeRes.body.verification_status).toBe('pending');
    expect(storeRes.body.approved_at).toBeNull();
    const storeId = storeRes.body.id as string;

    // 4. Same user CANNOT create a 2nd store (409 CONFLICT)
    await request(app!.getHttpServer())
      .post('/api/v1/sellers')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        legal_name: 'Second Store Ltd',
        store_name: 'Second Store',
        store_slug: 'second-store',
        country_code: 'BD',
        default_currency_code: 'BDT',
        b2b_min_order_currency_code: 'BDT',
      })
      .expect(409);

    const mineRes = await request(app!.getHttpServer())
      .get('/api/v1/sellers/mine')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(mineRes.body.id).toBe(storeId);
    expect(mineRes.body.my_role).toBe('seller_owner');

    // 5. Invite store manager -> manager onboards in a single step -> cannot edit store or create another store
    await request(app!.getHttpServer())
      .post(`/api/v1/sellers/${storeId}/invitations`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        email: 'manager@dhakasupply.com',
        role_code: 'seller_manager',
      })
      .expect(201);

    const inviteToken = dispatchedSellerInvites.get('manager@dhakasupply.com');
    expect(inviteToken).toBeTruthy();

    const managerOnboardRes = await request(app!.getHttpServer())
      .post('/api/v1/sellers/invitations/onboard')
      .send({
        token: inviteToken,
        full_name: 'Store Manager',
        password: 'Password123!',
      })
      .expect(201);

    const managerToken = managerOnboardRes.body.tokens.access_token as string;
    expect(managerOnboardRes.body.member.role_code).toBe('seller_manager');

    // Manager can read store, cannot update store settings (403), and cannot create a 2nd store (409)
    await request(app!.getHttpServer())
      .get(`/api/v1/sellers/${storeId}`)
      .set('Authorization', `Bearer ${managerToken}`)
      .expect(200);

    await request(app!.getHttpServer())
      .patch(`/api/v1/sellers/${storeId}`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ store_name: 'Hacked Store Name' })
      .expect(403);

    await request(app!.getHttpServer())
      .post('/api/v1/sellers')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({
        legal_name: 'Manager Own Store',
        store_name: 'Manager Own Store',
        store_slug: 'manager-own-store',
        country_code: 'BD',
        default_currency_code: 'BDT',
        b2b_min_order_currency_code: 'BDT',
      })
      .expect(409);

    // 6. Payout method (encrypted, masked last4) & versioned policy
    const payoutRes = await request(app!.getHttpServer())
      .post(`/api/v1/sellers/${storeId}/payout-methods`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        type: 'bank',
        provider_name: 'BRAC Bank',
        account_holder_name: 'Dhaka Supply Ltd',
        account_number: '1501204455660001',
        bank_name: 'BRAC Bank PLC',
        swift_bic: 'BRAKBDDH',
        bank_country_code: 'BD',
        account_currency_code: 'BDT',
        is_default: true,
      })
      .expect(201);

    expect(payoutRes.body.account_last4).toBe('0001');
    expect(payoutRes.body.account_currency_code).toBe('BDT');
    expect(payoutRes.body.account_number_encrypted).toBeUndefined();

    const policyRes = await request(app!.getHttpServer())
      .post(`/api/v1/sellers/${storeId}/policies`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        type: 'return',
        content: 'Returns accepted within 7 days for unused items.',
        return_window_days: 7,
      })
      .expect(201);

    expect(policyRes.body.version).toBe(1);

    // 7. Platform admin approves seller KYC
    const adminLogin = await request(app!.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'admin@example.com', password: 'AdminPass123!' })
      .expect(200);

    const approveRes = await request(app!.getHttpServer())
      .patch(`/api/v1/sellers/${storeId}/verify`)
      .set('Authorization', `Bearer ${adminLogin.body.tokens.access_token}`)
      .send({ decision: 'approved', payout_hold: false })
      .expect(200);

    expect(approveRes.body.verification_status).toBe('approved');
    expect(approveRes.body.approved_at).toBeTruthy();

    // 8. Single-step invitation onboarding (register + verify + accept + login in one call)
    await request(app!.getHttpServer())
      .post(`/api/v1/sellers/${storeId}/invitations`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        email: 'staff.onboard@dhakasupply.com',
        role_code: 'seller_staff',
      })
      .expect(201);

    const staffInviteToken = dispatchedSellerInvites.get('staff.onboard@dhakasupply.com');
    expect(staffInviteToken).toBeTruthy();

    // Frontend form previews invitation metadata before showing onboard form
    const previewRes = await request(app!.getHttpServer())
      .get('/api/v1/sellers/invitations/preview')
      .query({ token: staffInviteToken })
      .expect(200);

    expect(previewRes.body).toMatchObject({
      store_name: 'Dhaka Supply',
      store_slug: 'dhaka-supply',
      role_code: 'seller_staff',
      role_name: 'Seller Staff',
      email: 'staff.onboard@dhakasupply.com',
      phone: null,
      account_exists: false,
    });

    const onboardRes = await request(app!.getHttpServer())
      .post('/api/v1/sellers/invitations/onboard')
      .send({
        token: staffInviteToken,
        full_name: 'Onboarded Staff',
        password: 'StaffPassword123!',
      })
      .expect(201);

    expect(onboardRes.body.user.email).toBe('staff.onboard@dhakasupply.com');
    expect(onboardRes.body.user.email_verified_at).toBeTruthy();
    expect(onboardRes.body.user.roles).toContain('seller');
    expect(onboardRes.body.tokens.access_token).toBeTruthy();
    expect(onboardRes.body.seller.id).toBe(storeId);
    expect(onboardRes.body.member.role_code).toBe('seller_staff');
    expect(onboardRes.headers['set-cookie']).toBeDefined();

    // Onboarded staff can immediately access their store using the returned access_token
    const staffMineRes = await request(app!.getHttpServer())
      .get('/api/v1/sellers/mine')
      .set('Authorization', `Bearer ${onboardRes.body.tokens.access_token}`)
      .expect(200);
    expect(staffMineRes.body.id).toBe(storeId);
    expect(staffMineRes.body.my_role).toBe('seller_staff');

    // Reusing the claimed token fails with 400
    await request(app!.getHttpServer())
      .post('/api/v1/sellers/invitations/onboard')
      .send({
        token: staffInviteToken,
        full_name: 'Duplicate Attempt',
        password: 'StaffPassword123!',
      })
      .expect(400);

    // Existing users cannot be invited as seller staff (409 CONFLICT)
    await request(app!.getHttpServer())
      .post(`/api/v1/sellers/${storeId}/invitations`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        email: 'shopper@example.com',
        role_code: 'seller_staff',
      })
      .expect(409);

    // If an email registers after an invite was created, /onboard still blocks it (409)
    await request(app!.getHttpServer())
      .post(`/api/v1/sellers/${storeId}/invitations`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        email: 'late.register@example.com',
        role_code: 'seller_staff',
      })
      .expect(201);

    await request(app!.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'late.register@example.com',
        password: 'Password123!',
        full_name: 'Late Register User',
        account_type: 'customer',
      })
      .expect(201);

    await request(app!.getHttpServer())
      .post('/api/v1/auth/register/verify')
      .send({
        email: 'late.register@example.com',
        code: dispatchedEmailOtps.get('late.register@example.com'),
      })
      .expect(201);

    const existingPreviewRes = await request(app!.getHttpServer())
      .get('/api/v1/sellers/invitations/preview')
      .query({ token: dispatchedSellerInvites.get('late.register@example.com') })
      .expect(200);
    expect(existingPreviewRes.body.account_exists).toBe(true);

    await request(app!.getHttpServer())
      .post('/api/v1/sellers/invitations/onboard')
      .send({
        token: dispatchedSellerInvites.get('late.register@example.com'),
        full_name: 'Already Exists',
        password: 'StaffPassword123!',
      })
      .expect(409);

    // 10. Country-scoped tax_id uniqueness (uq_sellers_country_tax_id)
    await request(app!.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        email: 'intl.seller@example.com',
        password: 'Password123!',
        full_name: 'Intl Seller',
        account_type: 'seller',
      })
      .expect(201);

    const intlReg = await request(app!.getHttpServer())
      .post('/api/v1/auth/register/verify')
      .send({
        email: 'intl.seller@example.com',
        code: dispatchedEmailOtps.get('intl.seller@example.com'),
      })
      .expect(201);
    const intlToken = intlReg.body.tokens.access_token as string;

    // Duplicate (country_code='BD', tax_id='TAX-SHARED-001') -> 409 Conflict
    await request(app!.getHttpServer())
      .post('/api/v1/sellers')
      .set('Authorization', `Bearer ${intlToken}`)
      .send({
        legal_name: 'Duplicate Tax BD Ltd',
        store_name: 'Duplicate Tax BD',
        tax_id: 'TAX-SHARED-001',
        country_code: 'BD',
        default_currency_code: 'BDT',
        b2b_min_order_currency_code: 'BDT',
      })
      .expect(409);

    // Same tax_id in a different country ('US') -> 201 Created
    await request(app!.getHttpServer())
      .post('/api/v1/sellers')
      .set('Authorization', `Bearer ${intlToken}`)
      .send({
        legal_name: 'US Tax Store LLC',
        store_name: 'US Tax Store',
        tax_id: 'TAX-SHARED-001',
        country_code: 'US',
        default_currency_code: 'USD',
        b2b_min_order_currency_code: 'USD',
      })
      .expect(201);

    // 11. Step 2: Payout method update / set-default / delete + explicit currency
    await request(app!.getHttpServer())
      .post(`/api/v1/sellers/${storeId}/payout-methods`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        type: 'bank',
        provider_name: 'Missing Currency Bank',
        account_holder_name: 'Dhaka Supply Ltd',
        account_number: '1111222233334444',
      })
      .expect(400);

    const secondPayoutRes = await request(app!.getHttpServer())
      .post(`/api/v1/sellers/${storeId}/payout-methods`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        type: 'bank',
        provider_name: 'Wise Business',
        account_holder_name: 'Dhaka Supply Ltd',
        account_number: '9999888877776666',
        account_currency_code: 'USD',
        bank_country_code: 'US',
        is_default: false,
      })
      .expect(201);
    const secondPayoutId = secondPayoutRes.body.id as string;

    const updatedPayoutRes = await request(app!.getHttpServer())
      .patch(`/api/v1/sellers/${storeId}/payout-methods/${secondPayoutId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ provider_name: 'Wise USD Business' })
      .expect(200);
    expect(updatedPayoutRes.body.provider_name).toBe('Wise USD Business');

    const defaultPayoutRes = await request(app!.getHttpServer())
      .post(`/api/v1/sellers/${storeId}/payout-methods/${secondPayoutId}/default`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(201);
    expect(defaultPayoutRes.body.is_default).toBe(true);

    await request(app!.getHttpServer())
      .delete(`/api/v1/sellers/${storeId}/payout-methods/${secondPayoutId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    // 12. Step 2: Seller country tax registrations CRUD
    const taxCreateRes = await request(app!.getHttpServer())
      .post(`/api/v1/sellers/${storeId}/tax-registrations`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        country_code: 'DE',
        tax_type: 'VAT',
        tax_id: 'DE123456789',
        is_primary: true,
        expires_on: '2028-12-31',
      })
      .expect(201);
    expect(taxCreateRes.body.country_code).toBe('DE');
    expect(taxCreateRes.body.is_primary).toBe(true);
    const taxId1 = taxCreateRes.body.id as string;

    // Duplicate (country_code, tax_type, tax_id) -> 409 Conflict
    await request(app!.getHttpServer())
      .post(`/api/v1/sellers/${storeId}/tax-registrations`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        country_code: 'DE',
        tax_type: 'VAT',
        tax_id: 'DE123456789',
      })
      .expect(409);

    const taxListRes = await request(app!.getHttpServer())
      .get(`/api/v1/sellers/${storeId}/tax-registrations`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(taxListRes.body.length).toBe(1);

    const taxPatchRes = await request(app!.getHttpServer())
      .patch(`/api/v1/sellers/${storeId}/tax-registrations/${taxId1}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ tax_id: 'DE987654321' })
      .expect(200);
    expect(taxPatchRes.body.tax_id).toBe('DE987654321');
    expect(taxPatchRes.body.status).toBe('pending');

    await request(app!.getHttpServer())
      .delete(`/api/v1/sellers/${storeId}/tax-registrations/${taxId1}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    // Admin lists seller stores with RBAC enforcement and filters
    await request(app!.getHttpServer()).get('/api/v1/sellers').expect(401);

    await request(app!.getHttpServer())
      .get('/api/v1/sellers')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(403);

    await request(app!.getHttpServer())
      .get('/api/v1/sellers?payout_hold=not-a-boolean')
      .set('Authorization', `Bearer ${adminLogin.body.tokens.access_token}`)
      .expect(400);

    const listRes = await request(app!.getHttpServer())
      .get('/api/v1/sellers?search=Dhaka&verification_status=approved&country_code=BD')
      .set('Authorization', `Bearer ${adminLogin.body.tokens.access_token}`)
      .expect(200);

    expect(listRes.body.items).toHaveLength(1);
    expect(listRes.body.items[0].id).toBe(storeId);
    expect(listRes.body.meta).toEqual({
      page: 1,
      limit: 20,
      total: 1,
      total_pages: 1,
    });

    const payoutHoldListRes = await request(app!.getHttpServer())
      .get('/api/v1/sellers?payout_hold=true')
      .set('Authorization', `Bearer ${adminLogin.body.tokens.access_token}`)
      .expect(200);

    expect(payoutHoldListRes.body.items).toHaveLength(0);
    expect(payoutHoldListRes.body.meta.total).toBe(0);
  });
});

function matchesSellerClause(
  seller: Record<string, unknown>,
  clause: Record<string, unknown>,
): boolean {
  if (Array.isArray(clause.AND)) {
    return (clause.AND as Record<string, unknown>[]).every((c) => matchesSellerClause(seller, c));
  }
  if (Array.isArray(clause.OR)) {
    return (clause.OR as Record<string, unknown>[]).some((c) => matchesSellerClause(seller, c));
  }
  for (const [key, expected] of Object.entries(clause)) {
    const actual = seller[key];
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

function filterSellersMock(
  rows: Array<Record<string, unknown>>,
  where?: Record<string, unknown>,
): Array<Record<string, unknown>> {
  if (!where || Object.keys(where).length === 0) return rows;
  return rows.filter((row) => matchesSellerClause(row, where));
}
