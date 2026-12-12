import { jest } from '@jest/globals';
import { Readable } from 'node:stream';
import sharp from 'sharp';
import { type AppConfigService } from '../../common/config/app-config.service';
import { type PrismaService } from '../../database/prisma.service';
import { type AuthCacheService } from '../../redis/auth-cache.service';
import { type AuditLogService } from '../audit/audit-log.service';
import { type StorageService } from '../documents/storage/storage.interface';
import { UsersService, type UserWithAccess } from './users.service';

function makeUserRecord(overrides: Partial<UserWithAccess> = {}): UserWithAccess {
  const now = new Date('2026-12-08T10:00:00.000Z');
  return {
    id: 10n,
    email: 'buyer@example.com',
    phone: '+8801712345678',
    emailVerifiedAt: now,
    phoneVerifiedAt: now,
    passwordHash: 'argon2-hash',
    fullName: 'Tariq Hasan',
    avatarUrl: null,
    locale: 'en',
    mfaEnabled: false,
    mfaSecret: null,
    referralCode: 'USR-AB12CD34',
    referredByUserId: null,
    marketingOptIn: false,
    termsAcceptedAt: now,
    lastLoginAt: now,
    failedLoginAttempts: 0,
    lockedUntil: null,
    passwordChangedAt: null,
    isActive: true,
    countryCode: 'BD',
    phoneCountryCode: 'BD',
    timezone: 'Asia/Dhaka',
    createdAt: now,
    updatedAt: now,
    userRoles: [
      {
        userId: 10n,
        roleId: 1n,
        createdAt: now,
        role: {
          id: 1n,
          scope: 'company',
          code: 'b2b_buyer',
          name: 'B2B Buyer',
          description: null,
          isSystem: true,
          createdAt: now,
          updatedAt: now,
          rolePermissions: [
            {
              roleId: 1n,
              permissionId: 1n,
              createdAt: now,
              permission: {
                id: 1n,
                code: 'profile:read',
                description: 'Read profile',
                allowedScopes: ['platform'],
                createdAt: now,
              },
            },
          ],
        },
      },
    ],
    platformStaff: null,
    ...overrides,
  } as UserWithAccess;
}

describe('UsersService', () => {
  it('maps referral_code and deduplicated roles/permissions in toProfileDto', () => {
    const service = new UsersService({} as PrismaService);
    const now = new Date();
    const record = makeUserRecord({
      platformStaff: {
        id: 2n,
        userId: 10n,
        roleId: 9n,
        roleScope: 'platform',
        status: 'active',
        invitedByUserId: null,
        department: null,
        notes: null,
        createdAt: now,
        updatedAt: now,
        role: {
          id: 9n,
          scope: 'platform',
          code: 'platform_admin',
          name: 'Platform Admin',
          description: null,
          isSystem: true,
          createdAt: now,
          updatedAt: now,
          rolePermissions: [
            {
              roleId: 9n,
              permissionId: 2n,
              createdAt: now,
              permission: {
                id: 2n,
                code: 'users:read',
                description: 'Read users',
                allowedScopes: ['platform'],
                createdAt: now,
              },
            },
          ],
        },
      },
    } as Partial<UserWithAccess>);

    const dto = service.toProfileDto(record);

    expect(dto.id).toBe('10');
    expect(dto.referral_code).toBe('USR-AB12CD34');
    expect(dto.roles).toEqual(['b2b_buyer', 'platform_admin']);
    expect(dto.permissions).toEqual(['profile:read', 'users:read']);
  });

  it('validates locale and country codes on updateProfile and resets phoneVerifiedAt on phone change', async () => {
    const existing = makeUserRecord();
    const prisma = {
      user: {
        findUnique: jest.fn(({ where }: { where: { id?: bigint; phone?: string } }) => {
          if (where.id === 10n) return Promise.resolve({ id: 10n, phone: existing.phone });
          return Promise.resolve(null);
        }),
        update: jest.fn(({ data }: { data: Partial<UserWithAccess> }) =>
          Promise.resolve(makeUserRecord({ ...data, phoneVerifiedAt: null })),
        ),
      },
      locale: {
        findUnique: jest.fn(({ where }: { where: { code: string } }) =>
          Promise.resolve(
            where.code === 'en' || where.code === 'bn'
              ? { code: where.code, isActive: true }
              : null,
          ),
        ),
      },
      country: {
        findUnique: jest.fn(({ where }: { where: { code: string } }) =>
          Promise.resolve(where.code === 'BD' ? { code: 'BD', isActive: true } : null),
        ),
      },
    } as unknown as PrismaService;
    const authCache = {
      invalidateUser: jest.fn(() => Promise.resolve()),
    } as unknown as AuthCacheService;

    const service = new UsersService(prisma, authCache);

    await expect(service.updateProfile('10', { country_code: 'ZZ' })).rejects.toThrow(
      'Invalid or inactive country code: ZZ',
    );

    const updated = await service.updateProfile('10', {
      phone: '+8801999999999',
      locale: 'bn',
      country_code: 'BD',
    });

    expect(updated.phone).toBe('+8801999999999');
    expect(updated.phone_verified_at).toBeNull();
    expect(updated.locale).toBe('bn');
    expect(authCache.invalidateUser).toHaveBeenCalledWith('10');
  });

  it('prevents non-super_admin from assigning or modifying super_admin role', async () => {
    const targetUser = makeUserRecord({ id: 20n });
    const prisma = {
      $transaction: jest.fn((cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          user: {
            findUnique: jest.fn(() => Promise.resolve(targetUser)),
          },
        }),
      ),
    } as unknown as PrismaService;

    const service = new UsersService(prisma);

    await expect(
      service.assignRoles('20', ['super_admin'], 'platform', '1', ['platform_admin']),
    ).rejects.toThrow('Only super_admin can assign or modify the super_admin role');
  });

  it('prevents admin self-deactivation and supports self-deactivation with session revocation', async () => {
    const sessions = [{ id: 101n }, { id: 102n }];
    const normalUser = makeUserRecord({ id: 10n });
    const prisma = {
      $transaction: jest.fn((cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          user: {
            findUnique: jest.fn(() => Promise.resolve(normalUser)),
            update: jest.fn(() => Promise.resolve({ ...normalUser, isActive: false })),
          },
          userSession: {
            findMany: jest.fn(() => Promise.resolve(sessions)),
            updateMany: jest.fn(() => Promise.resolve({ count: 2 })),
          },
        }),
      ),
    } as unknown as PrismaService;

    const authCache = {
      invalidateUser: jest.fn(() => Promise.resolve()),
      markSessionsRevoked: jest.fn(() => Promise.resolve()),
    } as unknown as AuthCacheService;
    const auditLog = { record: jest.fn(() => Promise.resolve()) } as unknown as AuditLogService;

    const service = new UsersService(prisma, authCache, auditLog);

    await expect(service.updateUserStatus('10', false, '10', ['platform_admin'])).rejects.toThrow(
      'Administrators cannot deactivate their own account via admin status update',
    );

    const res = await service.deactivateSelf('10');
    expect(res.success).toBe(true);
    expect(authCache.invalidateUser).toHaveBeenCalledWith('10');
    expect(authCache.markSessionsRevoked).toHaveBeenCalledWith([101n, 102n]);
    expect(auditLog.record).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserId: 10n,
        action: 'USER_SELF_DEACTIVATED',
        entityId: '10',
      }),
    );
  });

  it('prevents deactivating the last active super_admin account', async () => {
    const now = new Date();
    const superAdminUser = makeUserRecord({
      id: 1n,
      userRoles: [
        {
          userId: 1n,
          roleId: 99n,
          assignedAt: now,
          role: {
            id: 99n,
            scope: 'platform',
            code: 'super_admin',
            name: 'Super Admin',
            description: null,
            isSystem: true,
            createdAt: now,
            updatedAt: now,
            rolePermissions: [],
          },
        },
      ],
    });

    const prisma = {
      $transaction: jest.fn((cb: (tx: unknown) => Promise<unknown>) =>
        cb({
          user: {
            findUnique: jest.fn(() => Promise.resolve(superAdminUser)),
            count: jest.fn(() => Promise.resolve(1)),
          },
        }),
      ),
    } as unknown as PrismaService;

    const service = new UsersService(prisma);

    await expect(service.deactivateSelf('1')).rejects.toThrow(
      'Cannot deactivate the last active super_admin account',
    );
  });

  it('uploads, replaces, serves, and deletes user avatars safely', async () => {
    const oldUuid = '11111111-1111-4111-8111-111111111111';
    const pngBuffer = await sharp({
      create: {
        width: 8,
        height: 8,
        channels: 4,
        background: { r: 255, g: 0, b: 0, alpha: 1 },
      },
    })
      .png()
      .toBuffer();
    let currentAvatarUrl: string | null = `/api/v1/users/avatars/10/${oldUuid}.jpg`;

    const prisma = {
      user: {
        findUnique: jest.fn(() =>
          Promise.resolve({ id: 10n, isActive: true, avatarUrl: currentAvatarUrl }),
        ),
        update: jest.fn(({ data }: { data: { avatarUrl: string | null } }) => {
          currentAvatarUrl = data.avatarUrl;
          return Promise.resolve(makeUserRecord({ avatarUrl: currentAvatarUrl }));
        }),
      },
    } as unknown as PrismaService;

    const storage = {
      putObject: jest.fn(() => Promise.resolve()),
      getObjectStream: jest.fn(() => Promise.resolve(Readable.from(pngBuffer))),
      deleteObject: jest.fn(() => Promise.resolve()),
    } as unknown as StorageService;

    const authCache = {
      invalidateUser: jest.fn(() => Promise.resolve()),
    } as unknown as AuthCacheService;
    const auditLog = { record: jest.fn(() => Promise.resolve()) } as unknown as AuditLogService;
    const config = { apiPrefix: 'api/v1' } as AppConfigService;

    const service = new UsersService(prisma, authCache, auditLog, storage, config);

    // Rejects PDF payload
    await expect(
      service.uploadAvatar('10', {
        originalname: 'fake.png',
        mimetype: 'image/png',
        size: 10,
        buffer: Buffer.from('%PDF-1.4\n'),
      }),
    ).rejects.toThrow('Unsupported or invalid image content. Allowed formats: JPEG, PNG, WebP');

    const uploaded = await service.uploadAvatar('10', {
      originalname: 'avatar.png',
      mimetype: 'image/png',
      size: pngBuffer.byteLength,
      buffer: pngBuffer,
    });

    expect(uploaded.avatar_url).toMatch(/^\/api\/v1\/users\/avatars\/10\/[0-9a-f-]{36}\.webp$/);
    expect(storage.putObject).toHaveBeenCalledTimes(1);
    expect(storage.deleteObject).toHaveBeenCalledWith(`avatars/users/10/${oldUuid}.jpg`);

    const savedFileName = uploaded.avatar_url!.split('/').pop()!;
    const fetched = await service.getAvatarFile('10', savedFileName);
    expect(fetched.mimeType).toBe('image/webp');

    await expect(service.getAvatarFile('10', '../secret.png')).rejects.toThrow(
      'Invalid avatar file name',
    );

    const removed = await service.deleteAvatar('10');
    expect(removed.avatar_url).toBeNull();
    expect(storage.deleteObject).toHaveBeenCalledWith(`avatars/users/10/${savedFileName}`);
  });
});
