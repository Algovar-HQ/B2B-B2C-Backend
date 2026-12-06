import { jest } from '@jest/globals';
import { HttpStatus } from '@nestjs/common';
import { ErrorCode } from '../../common/errors/error-codes';
import { type PrismaService } from '../../database/prisma.service';
import { type AuthService } from '../auth/auth.service';
import { type EmailService } from '../notifications/email.service';
import { type SmsService } from '../notifications/sms.service';
import { PlatformStaffService } from './platform-staff.service';

describe('PlatformStaffService', () => {
  const emailService = {
    sendPlatformInvitationEmail: jest.fn(() => Promise.resolve()),
  } as unknown as EmailService;

  const smsService = {
    sendPlatformInvitationSms: jest.fn(() => Promise.resolve()),
  } as unknown as SmsService;

  it('rejects inviting an email that already belongs to an existing user', async () => {
    const tx = {
      user: {
        findUnique: jest.fn<() => Promise<unknown>>().mockResolvedValue({ id: 9n }),
      },
      invitation: {
        create: jest.fn(),
      },
    };

    const prisma = {
      $transaction: jest.fn((cb: (client: typeof tx) => Promise<unknown>) => cb(tx)),
    } as unknown as PrismaService;

    const sendInviteEmail = jest.fn(() => Promise.resolve());
    const localEmailService = {
      sendPlatformInvitationEmail: sendInviteEmail,
    } as unknown as EmailService;

    const service = new PlatformStaffService(prisma, localEmailService, smsService);

    await expect(
      service.createInvitation('1', {
        email: 'existing@example.com',
        role_code: 'platform_admin',
        expires_in_hours: 72,
      }),
    ).rejects.toMatchObject({
      code: ErrorCode.CONFLICT,
    });
    expect(tx.invitation.create).not.toHaveBeenCalled();
    expect(sendInviteEmail).not.toHaveBeenCalled();
  });

  it('rejects seller-scoped invitations during platform onboarding', async () => {
    const prisma = {
      invitation: {
        findUnique: jest.fn<() => Promise<unknown>>().mockResolvedValue({
          id: 5n,
          sellerId: 10n,
          roleScope: 'seller',
          roleId: 3n,
          email: 'staff@seller.com',
          phone: null,
          acceptedAt: null,
          revokedAt: null,
          expiresAt: new Date(Date.now() + 3600_000),
          role: { id: 3n, code: 'seller_staff', name: 'Seller Staff' },
        }),
      },
    } as unknown as PrismaService;

    const authService = {
      hashPassword: jest.fn<() => Promise<string>>().mockResolvedValue('hash'),
    } as unknown as AuthService;

    const service = new PlatformStaffService(prisma, emailService, smsService, authService);

    await expect(
      service.onboardInvitation(
        {
          token: 'a'.repeat(32),
          full_name: 'Seller Staff',
          password: 'Password123!',
          locale: 'en',
          terms_accepted: true,
        },
        { ipAddress: null, userAgent: null },
      ),
    ).rejects.toMatchObject({
      code: ErrorCode.BAD_REQUEST,
    });
  });

  it('onboards a new platform staff member in one step and creates platform_staff', async () => {
    const now = new Date();
    const tx = {
      user: {
        findUnique: jest.fn<() => Promise<null>>().mockResolvedValue(null),
      },
      invitation: {
        updateMany: jest.fn<() => Promise<{ count: number }>>().mockResolvedValue({ count: 1 }),
      },
      platformStaff: {
        findUniqueOrThrow: jest.fn<() => Promise<unknown>>().mockResolvedValue({
          userId: 88n,
          status: 'active',
          createdAt: now,
          updatedAt: now,
          user: {
            id: 88n,
            fullName: 'Nadia Islam',
            email: 'nadia@platform.com',
            phone: null,
          },
          role: {
            id: 2n,
            code: 'platform_admin',
            name: 'Platform Admin',
          },
        }),
      },
    };

    const prisma = {
      invitation: {
        findUnique: jest.fn<() => Promise<unknown>>().mockResolvedValue({
          id: 12n,
          sellerId: null,
          roleScope: 'platform',
          roleId: 2n,
          email: 'nadia@platform.com',
          phone: null,
          acceptedAt: null,
          revokedAt: null,
          expiresAt: new Date(Date.now() + 3600_000),
          role: { id: 2n, code: 'platform_admin', name: 'Platform Admin' },
        }),
      },
      $transaction: jest.fn((cb: (client: typeof tx) => Promise<unknown>) => cb(tx)),
    } as unknown as PrismaService;

    const authService = {
      hashPassword: jest.fn<() => Promise<string>>().mockResolvedValue('hashed-password'),
      createAccountWithSessionTx: jest.fn<() => Promise<unknown>>().mockResolvedValue({
        user: {
          id: '88',
          email: 'nadia@platform.com',
          phone: null,
          email_verified_at: now.toISOString(),
          phone_verified_at: null,
          full_name: 'Nadia Islam',
          avatar_url: null,
          locale: 'en',
          mfa_enabled: false,
          marketing_opt_in: false,
          is_active: true,
          roles: ['platform_admin'],
          permissions: ['users:read', 'users:write'],
          last_login_at: now.toISOString(),
          created_at: now.toISOString(),
          updated_at: now.toISOString(),
        },
        tokens: {
          access_token: 'platform-access-jwt',
          refresh_token: 'platform-refresh-jwt',
          token_type: 'Bearer',
          expires_in: 900,
        },
        sessionId: 40n,
        expiresAt: new Date(Date.now() + 7 * 86400_000),
      }),
      cacheActiveSessionAndUser: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
    } as unknown as AuthService;

    const service = new PlatformStaffService(prisma, emailService, smsService, authService);

    const res = await service.onboardInvitation(
      {
        token: 'b'.repeat(32),
        full_name: 'Nadia Islam',
        password: 'StrongPass123!',
        locale: 'en',
        terms_accepted: true,
      },
      { ipAddress: '127.0.0.1', userAgent: 'jest', requestId: 'req-p1' },
    );

    expect(res.user.email).toBe('nadia@platform.com');
    expect(res.user.email_verified_at).toBeTruthy();
    expect(res.user.roles).toEqual(['platform_admin']);
    expect(res.tokens.access_token).toBe('platform-access-jwt');
    expect(res.staff.role_code).toBe('platform_admin');
    expect(res.staff.user_id).toBe('88');
  });

  it('prevents removing or deactivating the last active super_admin', async () => {
    const tx = {
      platformStaff: {
        findUnique: jest.fn<() => Promise<unknown>>().mockResolvedValue({
          userId: 1n,
          roleId: 1n,
          status: 'active',
          role: { code: 'super_admin' },
        }),
        count: jest.fn<() => Promise<number>>().mockResolvedValue(0),
        delete: jest.fn(),
      },
    };

    const prisma = {
      $transaction: jest.fn((cb: (client: typeof tx) => Promise<unknown>) => cb(tx)),
    } as unknown as PrismaService;

    const service = new PlatformStaffService(prisma, emailService, smsService);

    await expect(service.removeStaff('1', '1')).rejects.toMatchObject({
      code: ErrorCode.BAD_REQUEST,
    });
    expect(tx.platformStaff.delete).not.toHaveBeenCalled();

    await expect(service.updateStaff('1', '1', { status: 'suspended' })).rejects.toMatchObject({
      status: HttpStatus.BAD_REQUEST,
    });
  });
});
