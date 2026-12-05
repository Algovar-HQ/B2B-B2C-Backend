import { jest } from '@jest/globals';
import { HttpStatus } from '@nestjs/common';
import { type AppConfigService } from '../../common/config/app-config.service';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { type PrismaService } from '../../database/prisma.service';
import { type EmailService } from '../notifications/email.service';
import { type SmsService } from '../notifications/sms.service';
import { OtpService } from './otp.service';

describe('OtpService', () => {
  const config = {
    otpTtlSeconds: 300,
    otpCooldownSeconds: 60,
    otpMaxAttempts: 3,
    otpHmacSecret: 'test-otp-hmac-secret-minimum-32-chars',
  } as AppConfigService;

  it('issues phone OTP, dispatches via SmsService, and verifies once', async () => {
    const challenges: Array<{
      id: bigint;
      userId: bigint | null;
      identifier: string;
      channel: string;
      purpose: string;
      codeHash: string;
      attempts: number;
      maxAttempts: number;
      expiresAt: Date;
      consumedAt: Date | null;
      createdAt: Date;
    }> = [];
    let seq = 1n;

    const tx = {
      otpChallenge: {
        updateMany: jest.fn<() => Promise<{ count: number }>>().mockResolvedValue({ count: 0 }),
        create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
          const row = {
            id: seq++,
            userId: (data.userId as bigint | null) ?? null,
            identifier: data.identifier as string,
            channel: data.channel as string,
            purpose: data.purpose as string,
            codeHash: data.codeHash as string,
            attempts: 0,
            maxAttempts: data.maxAttempts as number,
            expiresAt: data.expiresAt as Date,
            consumedAt: null,
            createdAt: new Date(),
          };
          challenges.push(row);
          return Promise.resolve(row);
        }),
      },
    };

    const prisma = {
      otpChallenge: {
        findFirst: jest.fn(({ where }: { where: Record<string, unknown> }) => {
          if (where.consumedAt === null) {
            return Promise.resolve(challenges.find((c) => c.consumedAt === null) ?? null);
          }
          return Promise.resolve(null);
        }),
        update: jest.fn(),
        updateMany: jest.fn(
          ({ where, data }: { where: { id: bigint }; data: { consumedAt: Date } }) => {
            const row = challenges.find((c) => c.id === where.id && c.consumedAt === null);
            if (!row) return Promise.resolve({ count: 0 });
            row.consumedAt = data.consumedAt;
            return Promise.resolve({ count: 1 });
          },
        ),
      },
      $transaction: jest.fn((cb: (client: typeof tx) => Promise<unknown>) => cb(tx)),
    } as unknown as PrismaService;

    let sentCode = '';
    const smsService = {
      sendOtpSms: jest.fn((_phone: string, code: string) => {
        sentCode = code;
        return Promise.resolve();
      }),
    } as unknown as SmsService;

    const emailService = {
      sendOtpEmail: jest.fn(),
    } as unknown as EmailService;

    const otpService = new OtpService(prisma, config, emailService, smsService);

    const dispatch = await otpService.issueAndSendOtp({
      channel: 'phone',
      purpose: 'register',
      identifier: '+880 1712-345678',
      ipAddress: '127.0.0.1',
    });

    expect(dispatch.expiresInSeconds).toBe(300);
    expect(smsService.sendOtpSms).toHaveBeenCalledWith('+8801712345678', sentCode, 5);
    expect(sentCode).toMatch(/^\d{6}$/);

    const consumed = await otpService.verifyAndConsumeOtp({
      channel: 'phone',
      purpose: 'register',
      identifier: '+8801712345678',
      code: sentCode,
    });

    expect(consumed.identifier).toBe('+8801712345678');

    await expect(
      otpService.verifyAndConsumeOtp({
        channel: 'phone',
        purpose: 'register',
        identifier: '+8801712345678',
        code: sentCode,
      }),
    ).rejects.toMatchObject({
      code: ErrorCode.UNAUTHORIZED,
    });
  });

  it('locks challenge after max invalid OTP attempts', async () => {
    const challenge = {
      id: 1n,
      userId: null,
      identifier: 'user@example.com',
      channel: 'email',
      purpose: 'password_reset',
      codeHash: 'a'.repeat(64),
      attempts: 2,
      maxAttempts: 3,
      expiresAt: new Date(Date.now() + 60_000),
      consumedAt: null,
      createdAt: new Date(),
    };

    const prisma = {
      otpChallenge: {
        findFirst: jest.fn<() => Promise<unknown>>().mockResolvedValue(challenge),
        update: jest.fn<() => Promise<unknown>>().mockResolvedValue(challenge),
      },
    } as unknown as PrismaService;

    const otpService = new OtpService(prisma, config, {} as EmailService, {} as SmsService);

    try {
      await otpService.verifyAndConsumeOtp({
        channel: 'email',
        purpose: 'password_reset',
        identifier: 'user@example.com',
        code: '000000',
      });
      fail('Expected TOO_MANY_REQUESTS');
    } catch (error) {
      expect(error).toBeInstanceOf(AppException);
      expect((error as AppException).getStatus()).toBe(HttpStatus.TOO_MANY_REQUESTS);
      expect((error as AppException).code).toBe(ErrorCode.TOO_MANY_REQUESTS);
    }
  });
});
