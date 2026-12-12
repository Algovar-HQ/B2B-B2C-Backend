import { jest } from '@jest/globals';
import { HttpStatus } from '@nestjs/common';
import { type PrismaService } from '../../database/prisma.service';
import { type AuditLogService } from '../audit/audit-log.service';
import { type UserProfileDto } from '../users/dto/user.dto';
import { type UsersService } from '../users/users.service';
import { AdminProfileService } from './admin-profile.service';

describe('AdminProfileService', () => {
  let service: AdminProfileService;
  let usersServiceMock: jest.Mocked<
    Pick<
      UsersService,
      'getProfile' | 'updateProfile' | 'uploadAvatar' | 'deleteAvatar' | 'parseUserId'
    >
  >;
  let prismaMock: {
    platformStaff: { findUnique: jest.Mock };
    user: { findUnique: jest.Mock };
    userSession: { count: jest.Mock };
  };
  let auditLogMock: { record: jest.Mock };

  const baseProfile: UserProfileDto = {
    id: '1',
    email: 'admin@example.com',
    phone: '+8801700000001',
    email_verified_at: '2026-12-01T00:00:00.000Z',
    phone_verified_at: null,
    full_name: 'Admin User',
    avatar_url: null,
    locale: 'en',
    country_code: 'BD',
    phone_country_code: 'BD',
    timezone: 'Asia/Dhaka',
    mfa_enabled: false,
    marketing_opt_in: false,
    referral_code: null,
    is_active: true,
    roles: ['super_admin'],
    permissions: ['users:read'],
    last_login_at: '2026-12-01T00:00:00.000Z',
    created_at: '2026-12-01T00:00:00.000Z',
    updated_at: '2026-12-01T00:00:00.000Z',
  };

  beforeEach(() => {
    usersServiceMock = {
      parseUserId: jest.fn((id: string) => BigInt(id)),
      getProfile: jest.fn(() => Promise.resolve(baseProfile)),
      updateProfile: jest.fn(() =>
        Promise.resolve({ ...baseProfile, full_name: 'Updated Admin', timezone: 'UTC' }),
      ),
      uploadAvatar: jest.fn(() =>
        Promise.resolve({ ...baseProfile, avatar_url: '/api/v1/users/avatars/1/a.png' }),
      ),
      deleteAvatar: jest.fn(() => Promise.resolve({ ...baseProfile, avatar_url: null })),
    };

    prismaMock = {
      platformStaff: {
        findUnique: jest.fn(() =>
          Promise.resolve({
            userId: 1n,
            status: 'active',
            createdAt: new Date('2026-12-01T00:00:00.000Z'),
            updatedAt: new Date('2026-12-01T00:00:00.000Z'),
            role: { code: 'super_admin', name: 'Super Admin' },
          }),
        ),
      },
      user: {
        findUnique: jest.fn(() =>
          Promise.resolve({
            mfaEnabled: true,
            passwordChangedAt: new Date('2026-12-02T00:00:00.000Z'),
            lastLoginAt: new Date('2026-12-03T00:00:00.000Z'),
          }),
        ),
      },
      userSession: {
        count: jest.fn(() => Promise.resolve(2)),
      },
    };

    auditLogMock = {
      record: jest.fn(() => Promise.resolve()),
    };

    service = new AdminProfileService(
      prismaMock as unknown as PrismaService,
      usersServiceMock as unknown as UsersService,
      auditLogMock as unknown as AuditLogService,
    );
  });

  it('returns enriched admin profile with staff metadata', async () => {
    const result = await service.getProfile('1');

    expect(result.id).toBe('1');
    expect(result.staff_role_code).toBe('super_admin');
    expect(result.staff_role_name).toBe('Super Admin');
    expect(result.staff_status).toBe('active');
  });

  it('updates admin profile and records ADMIN_PROFILE_UPDATED audit log', async () => {
    const result = await service.updateProfile('1', {
      full_name: 'Updated Admin',
      timezone: 'UTC',
    });

    expect(usersServiceMock.updateProfile).toHaveBeenCalledWith('1', {
      full_name: 'Updated Admin',
      timezone: 'UTC',
    });
    expect(auditLogMock.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'ADMIN_PROFILE_UPDATED',
        entityType: 'user',
        entityId: '1',
      }),
    );
    expect(result.full_name).toBe('Updated Admin');
    expect(result.staff_role_code).toBe('super_admin');
  });

  it('throws 403 FORBIDDEN when platform_staff record is missing', async () => {
    prismaMock.platformStaff.findUnique.mockResolvedValue(null as never);

    await expect(service.getProfile('1')).rejects.toMatchObject({
      status: HttpStatus.FORBIDDEN,
    });
  });

  it('returns admin security status', async () => {
    const status = await service.getSecurityStatus('1');

    expect(status).toEqual({
      user_id: '1',
      staff_role_code: 'super_admin',
      staff_status: 'active',
      mfa_enabled: true,
      active_sessions_count: 2,
      password_changed_at: '2026-12-02T00:00:00.000Z',
      last_login_at: '2026-12-03T00:00:00.000Z',
    });
  });
});
