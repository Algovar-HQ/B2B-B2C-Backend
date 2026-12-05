import { jest } from '@jest/globals';
import { HttpStatus } from '@nestjs/common';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { type PrismaService } from '../../database/prisma.service';
import { type EmailService } from '../notifications/email.service';
import { type SmsService } from '../notifications/sms.service';
import { OrganizationsService } from './organizations.service';

describe('OrganizationsService', () => {
  const emailService = {
    sendOrganizationInvitationEmail: jest.fn(() => Promise.resolve()),
  } as unknown as EmailService;

  const smsService = {
    sendOrganizationInvitationSms: jest.fn(() => Promise.resolve()),
  } as unknown as SmsService;

  it('rejects organization creation when neither email nor phone is verified', async () => {
    const prisma = {
      user: {
        findUnique: jest.fn<() => Promise<unknown>>().mockResolvedValue({
          id: 1n,
          emailVerifiedAt: null,
          phoneVerifiedAt: null,
          isActive: true,
        }),
      },
    } as unknown as PrismaService;

    const service = new OrganizationsService(prisma, emailService, smsService);

    try {
      await service.createOrganization('1', { legal_name: 'Unverified Corp' });
      fail('Expected FORBIDDEN');
    } catch (error) {
      expect(error).toBeInstanceOf(AppException);
      expect((error as AppException).getStatus()).toBe(HttpStatus.FORBIDDEN);
      expect((error as AppException).code).toBe(ErrorCode.FORBIDDEN);
    }
  });

  it('allows verified b2b_buyer to create organization with optional initial branch', async () => {
    const now = new Date();
    const tx = {
      role: {
        upsert: jest.fn<() => Promise<unknown>>().mockResolvedValue({
          id: 10n,
          code: 'org_admin',
          name: 'Organization Admin',
        }),
      },
      organization: {
        create: jest.fn<() => Promise<unknown>>().mockResolvedValue({
          id: 100n,
          legalName: 'Apex Supplies Ltd',
          tradingName: null,
          taxId: null,
          vatNumber: null,
          tradeLicenseNumber: null,
          email: null,
          phone: null,
          isTaxExempt: false,
          verificationStatus: 'pending',
          rejectionReason: null,
          verifiedByUserId: null,
          verifiedAt: null,
          createdByUserId: 1n,
          createdAt: now,
          updatedAt: now,
        }),
      },
      organizationBranch: {
        create: jest.fn<() => Promise<unknown>>().mockResolvedValue({ id: 200n }),
      },
      organizationMember: {
        create: jest.fn<() => Promise<unknown>>().mockResolvedValue({ id: 300n }),
      },
    };

    const prisma = {
      user: {
        findUnique: jest.fn<() => Promise<unknown>>().mockResolvedValue({
          id: 1n,
          emailVerifiedAt: now,
          phoneVerifiedAt: null,
          isActive: true,
        }),
      },
      $transaction: jest.fn((cb: (client: typeof tx) => Promise<unknown>) => cb(tx)),
    } as unknown as PrismaService;

    const service = new OrganizationsService(prisma, emailService, smsService);
    const org = await service.createOrganization('1', {
      legal_name: 'Apex Supplies Ltd',
      branch_name: 'Dhaka HQ',
    });

    expect(org.id).toBe('100');
    expect(org.verification_status).toBe('pending');
    expect(tx.organizationBranch.create).toHaveBeenCalled();
    expect(tx.organizationMember.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        organizationId: 100n,
        userId: 1n,
        branchId: 200n,
        roleScope: 'organization',
        status: 'active',
      }),
    });
  });

  it('prevents removing the last active org_admin from an organization', async () => {
    const tx = {
      organizationMember: {
        findUnique: jest.fn<() => Promise<unknown>>().mockResolvedValue({
          id: 5n,
          organizationId: 100n,
          status: 'active',
          role: { code: 'org_admin' },
        }),
        count: jest.fn<() => Promise<number>>().mockResolvedValue(0),
        update: jest.fn(),
      },
    };

    const prisma = {
      $transaction: jest.fn((cb: (client: typeof tx) => Promise<unknown>) => cb(tx)),
    } as unknown as PrismaService;

    const service = new OrganizationsService(prisma, emailService, smsService);

    await expect(service.removeMember('100', '5', '1')).rejects.toMatchObject({
      code: ErrorCode.BAD_REQUEST,
    });
    expect(tx.organizationMember.update).not.toHaveBeenCalled();
  });
});
