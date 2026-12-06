import { jest } from '@jest/globals';
import { HttpStatus } from '@nestjs/common';
import { type AppConfigService } from '../../common/config/app-config.service';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { type PrismaService } from '../../database/prisma.service';
import { type EmailService } from '../notifications/email.service';
import { type SmsService } from '../notifications/sms.service';
import { SellersService } from './sellers.service';

describe('SellersService', () => {
  const config = {
    mfaEncryptionKey: 'test-mfa-encryption-key-minimum-32-chars',
  } as AppConfigService;

  const emailService = {
    sendSellerInvitationEmail: jest.fn(() => Promise.resolve()),
  } as unknown as EmailService;

  const smsService = {
    sendSellerInvitationSms: jest.fn(() => Promise.resolve()),
  } as unknown as SmsService;

  it('rejects store creation when neither email nor phone is verified', async () => {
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

    const service = new SellersService(prisma, config, emailService, smsService);

    try {
      await service.createSeller('1', {
        legal_name: 'Unverified Store Ltd',
        store_name: 'Unverified Store',
        store_slug: 'unverified-store',
        country_code: 'BD',
        b2b_min_order_value: '0.00',
        terms_accepted: true,
      });
      fail('Expected FORBIDDEN');
    } catch (error) {
      expect(error).toBeInstanceOf(AppException);
      expect((error as AppException).getStatus()).toBe(HttpStatus.FORBIDDEN);
      expect((error as AppException).code).toBe(ErrorCode.FORBIDDEN);
    }
  });

  it('enforces 1 store per user when user already belongs to a store', async () => {
    const now = new Date();
    const tx = {
      sellerMember: {
        findUnique: jest.fn<() => Promise<unknown>>().mockResolvedValue({ id: 55n }),
      },
      seller: {
        findUnique: jest.fn<() => Promise<null>>().mockResolvedValue(null),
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

    const service = new SellersService(prisma, config, emailService, smsService);

    try {
      await service.createSeller('1', {
        legal_name: 'Second Store Ltd',
        store_name: 'Second Store',
        store_slug: 'second-store',
        country_code: 'BD',
        b2b_min_order_value: '0.00',
        terms_accepted: true,
      });
      fail('Expected CONFLICT');
    } catch (error) {
      expect(error).toBeInstanceOf(AppException);
      expect((error as AppException).getStatus()).toBe(HttpStatus.CONFLICT);
      expect((error as AppException).code).toBe(ErrorCode.CONFLICT);
    }
  });

  it('prevents removing the last active seller_owner from a store', async () => {
    const tx = {
      sellerMember: {
        findUnique: jest.fn<() => Promise<unknown>>().mockResolvedValue({
          id: 5n,
          sellerId: 100n,
          status: 'active',
          role: { code: 'seller_owner' },
        }),
        count: jest.fn<() => Promise<number>>().mockResolvedValue(0),
        delete: jest.fn(),
      },
    };

    const prisma = {
      $transaction: jest.fn((cb: (client: typeof tx) => Promise<unknown>) => cb(tx)),
    } as unknown as PrismaService;

    const service = new SellersService(prisma, config, emailService, smsService);

    await expect(service.removeMember('100', '5', '1')).rejects.toMatchObject({
      code: ErrorCode.BAD_REQUEST,
    });
    expect(tx.sellerMember.delete).not.toHaveBeenCalled();
  });
});
