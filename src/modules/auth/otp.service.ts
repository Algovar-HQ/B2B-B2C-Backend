import { HttpStatus, Injectable, Logger, Optional } from '@nestjs/common';
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { AppConfigService } from '../../common/config/app-config.service';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { PrismaService } from '../../database/prisma.service';
import { RedisService } from '../../redis/redis.service';
import { EmailService } from '../notifications/email.service';
import { SmsService } from '../notifications/sms.service';

export type OtpChannel = 'email' | 'phone';
export type OtpPurpose = 'register' | 'login' | 'verify_email' | 'verify_phone' | 'password_reset';

const PURPOSE_LABELS: Record<OtpPurpose, string> = {
  register: 'account registration',
  login: 'login',
  verify_email: 'email verification',
  verify_phone: 'phone verification',
  password_reset: 'password reset',
};

@Injectable()
export class OtpService {
  private readonly logger = new Logger(OtpService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly emailService: EmailService,
    private readonly smsService: SmsService,
    @Optional() private readonly redis?: RedisService,
  ) {}

  normalizeIdentifier(channel: OtpChannel, rawIdentifier: string): string {
    const trimmed = rawIdentifier.trim();
    if (channel === 'email') {
      return trimmed.toLowerCase();
    }
    return trimmed.replace(/[\s()-]/g, '');
  }

  async issueAndSendOtp(params: {
    userId?: bigint | null;
    channel: OtpChannel;
    purpose: OtpPurpose;
    identifier: string;
    ipAddress: string | null;
  }): Promise<{ expiresInSeconds: number }> {
    const identifier = this.normalizeIdentifier(params.channel, params.identifier);
    const cooldownKey = `otp:cooldown:${params.channel}:${params.purpose}:${identifier}`;

    const activeCooldown = await this.redis?.getJson<{ untilMs: number }>(cooldownKey);
    if (activeCooldown && activeCooldown.untilMs > Date.now()) {
      throw new AppException({
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        code: ErrorCode.TOO_MANY_REQUESTS,
        message: 'Please wait before requesting another verification code',
      });
    }

    const latestChallenge = await this.prisma.otpChallenge.findFirst({
      where: {
        identifier,
        channel: params.channel,
        purpose: params.purpose,
      },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });

    const cooldownCutoff = Date.now() - this.config.otpCooldownSeconds * 1000;
    if (latestChallenge && latestChallenge.createdAt.getTime() > cooldownCutoff) {
      throw new AppException({
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        code: ErrorCode.TOO_MANY_REQUESTS,
        message: 'Please wait before requesting another verification code',
      });
    }

    const code = randomInt(100000, 1000000).toString();
    const codeHash = this.hashOtp(params.channel, params.purpose, identifier, code);
    const ttlSeconds = this.config.otpTtlSeconds;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + ttlSeconds * 1000);
console.log(code)
    await this.prisma.$transaction(async (tx) => {
      await tx.otpChallenge.updateMany({
        where: {
          identifier,
          channel: params.channel,
          purpose: params.purpose,
          consumedAt: null,
        },
        data: {
          consumedAt: now,
        },
      });

      await tx.otpChallenge.create({
        data: {
          userId: params.userId ?? null,
          identifier,
          channel: params.channel,
          purpose: params.purpose,
          codeHash,
          maxAttempts: this.config.otpMaxAttempts,
          ipAddress: params.ipAddress,
          expiresAt,
        },
      });
    });

    await this.redis?.setJson(
      cooldownKey,
      { untilMs: now.getTime() + this.config.otpCooldownSeconds * 1000 },
      this.config.otpCooldownSeconds,
    );

    const ttlMinutes = Math.max(1, Math.ceil(ttlSeconds / 60));
    if (params.channel === 'email') {
      await this.emailService.sendOtpEmail(
        identifier,
        code,
        PURPOSE_LABELS[params.purpose],
        ttlMinutes,
      );
    } else {
      await this.smsService.sendOtpSms(identifier, code, ttlMinutes);
    }

    this.logger.log(`Issued ${params.channel} OTP (${params.purpose})`);
    return { expiresInSeconds: ttlSeconds };
  }

  async verifyAndConsumeOtp(params: {
    channel: OtpChannel;
    purpose: OtpPurpose;
    identifier: string;
    code: string;
  }): Promise<{ challengeId: bigint; userId: bigint | null; identifier: string }> {
    const identifier = this.normalizeIdentifier(params.channel, params.identifier);
    const now = new Date();

    const challenge = await this.prisma.otpChallenge.findFirst({
      where: {
        identifier,
        channel: params.channel,
        purpose: params.purpose,
        consumedAt: null,
        expiresAt: { gt: now },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!challenge) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'Invalid or expired verification code',
      });
    }

    if (challenge.attempts >= challenge.maxAttempts) {
      await this.prisma.otpChallenge.update({
        where: { id: challenge.id },
        data: { consumedAt: now },
      });
      throw new AppException({
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        code: ErrorCode.TOO_MANY_REQUESTS,
        message: 'Maximum OTP verification attempts exceeded',
      });
    }

    const expectedHash = this.hashOtp(params.channel, params.purpose, identifier, params.code);
    const isMatch = this.constantTimeEqualsHex(expectedHash, challenge.codeHash);

    if (!isMatch) {
      const nextAttempts = challenge.attempts + 1;
      await this.prisma.otpChallenge.update({
        where: { id: challenge.id },
        data: {
          attempts: { increment: 1 },
          ...(nextAttempts >= challenge.maxAttempts ? { consumedAt: now } : {}),
        },
      });

      if (nextAttempts >= challenge.maxAttempts) {
        throw new AppException({
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          code: ErrorCode.TOO_MANY_REQUESTS,
          message: 'Maximum OTP verification attempts exceeded',
        });
      }

      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'Invalid verification code',
      });
    }

    const claimed = await this.prisma.otpChallenge.updateMany({
      where: {
        id: challenge.id,
        consumedAt: null,
      },
      data: {
        consumedAt: now,
      },
    });

    if (claimed.count === 0) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'Verification code has already been used',
      });
    }

    return {
      challengeId: challenge.id,
      userId: challenge.userId,
      identifier,
    };
  }

  private hashOtp(
    channel: OtpChannel,
    purpose: OtpPurpose,
    identifier: string,
    code: string,
  ): string {
    return createHmac('sha256', this.config.otpHmacSecret)
      .update(`${channel}:${purpose}:${identifier}:${code}`)
      .digest('hex');
  }

  private constantTimeEqualsHex(a: string, b: string): boolean {
    if (a.length !== b.length) {
      return false;
    }
    return timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  }
}
