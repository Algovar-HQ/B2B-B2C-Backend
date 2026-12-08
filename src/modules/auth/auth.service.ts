import { HttpStatus, Injectable, Logger, Optional } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { type Prisma } from '@prisma/client';
import * as argon2 from 'argon2';
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { AppConfigService } from '../../common/config/app-config.service';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import {
  type CookieDescriptor,
  type RequestClientContext,
} from '../../common/http/request-context.util';
import { type JwtAccessPayload, type JwtRefreshPayload } from '../../common/types/auth-user.type';
import { PrismaService } from '../../database/prisma.service';
import { AuthCacheService } from '../../redis/auth-cache.service';
import { RedisService } from '../../redis/redis.service';
import { AuditLogService } from '../audit/audit-log.service';
import { EmailService } from '../notifications/email.service';
import { type UserProfileDto } from '../users/dto/user.dto';
import { UsersService, userWithAccessInclude } from '../users/users.service';
import {
  type AuthResponseDto,
  type AuthTokensDto,
  type LoginInput,
  type LogoutResponseDto,
  type RegisterInput,
  type RegisterPendingResponseDto,
  type ResendRegistrationInput,
  type SessionSummaryDto,
  type VerifyRegistrationInput,
} from './dto/auth.dto';
import {
  type ChangePasswordInput,
  type ConfirmEmailChangeInput,
  type ForgotPasswordInput,
  type OtpDispatchResponseDto,
  type OtpRequestInput,
  type OtpVerifyInput,
  type RequestEmailChangeInput,
  type ResetPasswordInput,
} from './dto/otp-password.dto';
import { MfaService } from './mfa.service';
import { OtpService } from './otp.service';
import { parseDurationToSeconds } from './utils/duration.util';
import { constantTimeEqualsHex, hashScopedOtp } from './utils/otp-crypto.util';
import { hashRefreshToken } from './utils/token-hash.util';

export type { RequestClientContext };

interface PendingRegistrationRecord {
  email: string;
  phone: string | null;
  passwordHash: string;
  fullName: string;
  locale: string;
  accountType: RegisterInput['account_type'];
  referredByUserId: string | null;
  marketingOptIn: boolean;
  codeHash: string;
  attempts: number;
  maxAttempts: number;
  cooldownUntilMs: number;
  expiresAtMs: number;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private dummyHashPromise: Promise<string> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly config: AppConfigService,
    @Optional() private readonly authCache?: AuthCacheService,
    @Optional() private readonly otpService?: OtpService,
    @Optional() private readonly mfaService?: MfaService,
    @Optional() private readonly auditLog?: AuditLogService,
    @Optional() private readonly redis?: RedisService,
    @Optional() private readonly emailService?: EmailService,
  ) {}

  async register(input: RegisterInput): Promise<RegisterPendingResponseDto> {
    if (!this.redis?.isAvailable() || !this.emailService) {
      throw new AppException({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        code: ErrorCode.SERVICE_UNAVAILABLE,
        message: 'Email registration verification service is unavailable',
      });
    }

    const email = input.email.trim().toLowerCase();
    const phone = input.phone?.trim() || null;

    const existingEmail = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });

    if (existingEmail) {
      throw new AppException({
        statusCode: HttpStatus.CONFLICT,
        code: ErrorCode.CONFLICT,
        message: 'An account with this email already exists',
      });
    }

    if (phone) {
      const existingPhone = await this.prisma.user.findUnique({
        where: { phone },
        select: { id: true },
      });
      if (existingPhone) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: 'An account with this phone number already exists',
        });
      }
    }

    let referredByUserId: string | null = null;
    if (input.referral_code) {
      const referrer = await this.prisma.user.findUnique({
        where: { referralCode: input.referral_code },
        select: { id: true },
      });
      if (!referrer) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: 'Invalid referral code',
        });
      }
      referredByUserId = referrer.id.toString();
    }

    const pendingKey = this.pendingRegistrationKey(email);
    const existingPending = await this.redis.getJson<PendingRegistrationRecord>(pendingKey);
    const nowMs = Date.now();
    if (existingPending && existingPending.cooldownUntilMs > nowMs) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((existingPending.cooldownUntilMs - nowMs) / 1000),
      );
      throw new AppException({
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        code: ErrorCode.TOO_MANY_REQUESTS,
        message: `Please wait ${retryAfterSeconds}s before requesting another verification code`,
      });
    }

    const passwordHash = await this.hashPassword(input.password);
    const code = randomInt(100_000, 1_000_000).toString();
    const ttlSeconds = this.config.otpTtlSeconds;
    const cooldownSeconds = this.config.otpCooldownSeconds;
    const maxAttempts = this.config.otpMaxAttempts;

    const pendingRecord: PendingRegistrationRecord = {
      email,
      phone,
      passwordHash,
      fullName: input.full_name,
      locale: input.locale ?? 'en',
      accountType: input.account_type,
      referredByUserId,
      marketingOptIn: input.marketing_opt_in,
      codeHash: hashScopedOtp(this.config.otpHmacSecret, 'email', 'register', email, code),
      attempts: 0,
      maxAttempts,
      cooldownUntilMs: nowMs + cooldownSeconds * 1000,
      expiresAtMs: nowMs + ttlSeconds * 1000,
    };

    await this.redis.setJson(pendingKey, pendingRecord, ttlSeconds);

    try {
      await this.emailService.sendOtpEmail(
        email,
        code,
        'account registration',
        Math.max(1, Math.ceil(ttlSeconds / 60)),
      );
    } catch (error) {
      await this.redis.del(pendingKey);
      throw error;
    }

    this.logger.log(`Dispatched registration OTP for ${email} (${input.account_type})`);
    return {
      message: 'Verification code sent to your email. Please verify to complete registration.',
      email,
      expires_in_seconds: ttlSeconds,
    };
  }

  async verifyRegistration(
    input: VerifyRegistrationInput,
    context: RequestClientContext,
  ): Promise<AuthResponseDto> {
    if (!this.redis?.isAvailable()) {
      throw new AppException({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        code: ErrorCode.SERVICE_UNAVAILABLE,
        message: 'Email registration verification service is unavailable',
      });
    }

    const email = input.email.trim().toLowerCase();
    const pendingKey = this.pendingRegistrationKey(email);
    const pending = await this.redis.getJson<PendingRegistrationRecord>(pendingKey);
    const nowMs = Date.now();

    if (!pending || pending.expiresAtMs <= nowMs) {
      if (pending) {
        await this.redis.del(pendingKey);
      }
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'Verification code is invalid or expired',
      });
    }

    if (pending.attempts >= pending.maxAttempts) {
      await this.redis.del(pendingKey);
      throw new AppException({
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        code: ErrorCode.TOO_MANY_REQUESTS,
        message: 'Maximum verification attempts exceeded. Please register again.',
      });
    }

    const submittedHash = hashScopedOtp(
      this.config.otpHmacSecret,
      'email',
      'register',
      email,
      input.code.trim(),
    );

    if (!constantTimeEqualsHex(submittedHash, pending.codeHash)) {
      const nextAttempts = pending.attempts + 1;
      if (nextAttempts >= pending.maxAttempts) {
        await this.redis.del(pendingKey);
        throw new AppException({
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          code: ErrorCode.TOO_MANY_REQUESTS,
          message: 'Maximum verification attempts exceeded. Please register again.',
        });
      }

      const remainingTtl = Math.max(1, Math.ceil((pending.expiresAtMs - nowMs) / 1000));
      await this.redis.setJson(
        pendingKey,
        {
          ...pending,
          attempts: nextAttempts,
        },
        remainingTtl,
      );

      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'Verification code is invalid or expired',
      });
    }

    const now = new Date();
    const result = await this.prisma.$transaction(async (tx) => {
      const existingEmail = await tx.user.findUnique({
        where: { email: pending.email },
        select: { id: true },
      });

      if (existingEmail) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: 'An account with this email already exists',
        });
      }

      if (pending.phone) {
        const existingPhone = await tx.user.findUnique({
          where: { phone: pending.phone },
          select: { id: true },
        });
        if (existingPhone) {
          throw new AppException({
            statusCode: HttpStatus.CONFLICT,
            code: ErrorCode.CONFLICT,
            message: 'An account with this phone number already exists',
          });
        }
      }

      let referredByUserId: bigint | null = null;
      if (pending.referredByUserId) {
        const referrer = await tx.user.findUnique({
          where: { id: BigInt(pending.referredByUserId) },
          select: { id: true },
        });
        referredByUserId = referrer?.id ?? null;
      }

      return this.createAccountWithSessionTx(tx, {
        email: pending.email,
        phone: pending.phone,
        emailVerifiedAt: now,
        passwordHash: pending.passwordHash,
        fullName: pending.fullName,
        locale: pending.locale,
        accountType: pending.accountType,
        referredByUserId,
        marketingOptIn: pending.marketingOptIn,
        now,
        context,
      });
    });

    await this.redis.del(pendingKey);

    await this.cacheActiveSessionAndUser(
      result.sessionId.toString(),
      result.user,
      result.expiresAt,
    );

    await this.recordAudit('AUTH_REGISTER', result.user.id, result.user.id, context, {
      account_type: pending.accountType,
      verification_method: 'email_otp',
    });
    this.logger.log(`Registered verified user ${result.user.id} (${pending.accountType})`);
    return { user: result.user, tokens: result.tokens };
  }

  async resendRegistrationOtp(input: ResendRegistrationInput): Promise<RegisterPendingResponseDto> {
    if (!this.redis?.isAvailable() || !this.emailService) {
      throw new AppException({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        code: ErrorCode.SERVICE_UNAVAILABLE,
        message: 'Email registration verification service is unavailable',
      });
    }

    const email = input.email.trim().toLowerCase();
    const pendingKey = this.pendingRegistrationKey(email);
    const pending = await this.redis.getJson<PendingRegistrationRecord>(pendingKey);
    const nowMs = Date.now();

    if (!pending || pending.expiresAtMs <= nowMs) {
      if (pending) {
        await this.redis.del(pendingKey);
      }
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'No active pending registration found for this email. Please register again.',
      });
    }

    if (pending.cooldownUntilMs > nowMs) {
      const retryAfterSeconds = Math.max(1, Math.ceil((pending.cooldownUntilMs - nowMs) / 1000));
      throw new AppException({
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        code: ErrorCode.TOO_MANY_REQUESTS,
        message: `Please wait ${retryAfterSeconds}s before requesting another verification code`,
      });
    }

    const code = randomInt(100_000, 1_000_000).toString();
    const ttlSeconds = this.config.otpTtlSeconds;
    const cooldownSeconds = this.config.otpCooldownSeconds;
    const maxAttempts = this.config.otpMaxAttempts;

    const updatedRecord: PendingRegistrationRecord = {
      ...pending,
      codeHash: hashScopedOtp(this.config.otpHmacSecret, 'email', 'register', email, code),
      attempts: 0,
      maxAttempts,
      cooldownUntilMs: nowMs + cooldownSeconds * 1000,
      expiresAtMs: nowMs + ttlSeconds * 1000,
    };

    await this.redis.setJson(pendingKey, updatedRecord, ttlSeconds);

    try {
      await this.emailService.sendOtpEmail(
        email,
        code,
        'account registration',
        Math.max(1, Math.ceil(ttlSeconds / 60)),
      );
    } catch (error) {
      const remainingTtl = Math.max(1, Math.ceil((pending.expiresAtMs - nowMs) / 1000));
      await this.redis.setJson(pendingKey, pending, remainingTtl);
      throw error;
    }

    this.logger.log(`Resent registration OTP for ${email}`);
    return {
      message: 'A new verification code has been sent to your email.',
      email,
      expires_in_seconds: ttlSeconds,
    };
  }

  private pendingRegistrationKey(email: string): string {
    return `auth:pending_reg:${email}`;
  }

  async login(input: LoginInput, context: RequestClientContext): Promise<AuthResponseDto> {
    const authUser = await this.usersService.findAuthUserByEmail(input.email);

    if (!authUser || !authUser.passwordHash) {
      await this.verifyDummyPassword(input.password);
      await this.recordAudit('AUTH_LOGIN_FAILED', authUser?.id ?? null, input.email, context, {
        reason: 'INVALID_CREDENTIALS',
      });
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'Invalid email or password',
      });
    }

    const now = new Date();
    if (authUser.lockedUntil && authUser.lockedUntil > now) {
      await this.recordAudit('AUTH_LOGIN_FAILED', authUser.id, authUser.profile.id, context, {
        reason: 'ACCOUNT_LOCKED',
      });
      throw new AppException({
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        code: ErrorCode.TOO_MANY_REQUESTS,
        message: 'Account temporarily locked due to too many failed login attempts',
      });
    }

    const passwordValid = await argon2.verify(authUser.passwordHash, input.password);
    if (!passwordValid) {
      await this.handleFailedLoginAttempt(authUser.id, authUser.failedLoginAttempts, context);
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'Invalid email or password',
      });
    }

    if (!authUser.isActive) {
      await this.recordAudit('AUTH_LOGIN_FAILED', authUser.id, authUser.profile.id, context, {
        reason: 'ACCOUNT_DISABLED',
      });
      throw new AppException({
        statusCode: HttpStatus.FORBIDDEN,
        code: ErrorCode.FORBIDDEN,
        message: 'Account is disabled',
      });
    }

    if (authUser.failedLoginAttempts > 0 || authUser.lockedUntil) {
      await this.prisma.user.update({
        where: { id: authUser.id },
        data: { failedLoginAttempts: 0, lockedUntil: null },
      });
    }

    if (authUser.mfaEnabled && this.mfaService) {
      const mfaToken = await this.mfaService.createMfaChallengeToken(authUser.profile.id);
      await this.recordAudit(
        'AUTH_MFA_CHALLENGE_ISSUED',
        authUser.id,
        authUser.profile.id,
        context,
      );
      return {
        user: null,
        tokens: null,
        mfa_required: true,
        mfa_token: mfaToken,
      };
    }

    const issued = await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: authUser.id },
        data: { lastLoginAt: now, failedLoginAttempts: 0, lockedUntil: null },
      });

      return this.issueSessionTokensTx(tx, authUser.profile, randomUUID(), context);
    });

    await this.cacheActiveSessionAndUser(
      issued.sessionId.toString(),
      authUser.profile,
      issued.expiresAt,
    );

    await this.recordAudit('AUTH_LOGIN_SUCCESS', authUser.id, authUser.profile.id, context);
    this.logger.log(`User ${authUser.profile.id} logged in`);
    return {
      user: authUser.profile,
      tokens: issued.tokens,
    };
  }

  async refresh(rawRefreshToken: string, context: RequestClientContext): Promise<AuthResponseDto> {
    const payload = await this.verifyRefreshJwt(rawRefreshToken);

    let sessionId: bigint;
    try {
      sessionId = this.usersService.parseUserId(payload.sessionId);
    } catch {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'Invalid refresh token',
      });
    }

    const session = await this.prisma.userSession.findUnique({
      where: { id: sessionId },
    });

    if (!session || session.userId.toString() !== payload.sub) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'Invalid refresh token',
      });
    }

    const incomingHash = hashRefreshToken(rawRefreshToken);

    if (session.revokedAt !== null || session.refreshTokenHash !== incomingHash) {
      await this.revokeTokenFamily(session.tokenFamily, session.userId, 'TOKEN_REUSE_DETECTED');
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.TOKEN_REUSE_DETECTED,
        message: 'Refresh token reuse detected; session family revoked',
      });
    }

    const now = new Date();
    if (session.expiresAt <= now) {
      await this.prisma.userSession.update({
        where: { id: session.id },
        data: {
          revokedAt: now,
          revokedReason: 'EXPIRED',
        },
      });
      await this.authCache?.markSessionRevoked(session.id.toString());
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.TOKEN_EXPIRED,
        message: 'Refresh token expired',
      });
    }

    const authUser = await this.usersService.findAuthUserById(session.userId);
    if (!authUser || !authUser.isActive) {
      await this.prisma.userSession.update({
        where: { id: session.id },
        data: {
          revokedAt: now,
          revokedReason: 'USER_INACTIVE',
        },
      });
      await this.authCache?.markSessionRevoked(session.id.toString());
      await this.authCache?.invalidateUser(session.userId.toString());
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'User account is unavailable',
      });
    }

    const rotationResult = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.userSession.updateMany({
        where: {
          id: session.id,
          revokedAt: null,
          refreshTokenHash: incomingHash,
        },
        data: {
          revokedAt: now,
          lastUsedAt: now,
          revokedReason: 'ROTATED',
        },
      });

      if (claimed.count === 0) {
        return { reuseDetected: true as const };
      }

      const issued = await this.issueSessionTokensTx(
        tx,
        authUser.profile,
        session.tokenFamily,
        context,
      );

      await tx.userSession.update({
        where: { id: session.id },
        data: {
          replacedBySessionId: issued.sessionId,
        },
      });

      return {
        reuseDetected: false as const,
        sessionId: issued.sessionId,
        expiresAt: issued.expiresAt,
        tokens: issued.tokens,
      };
    });

    if (rotationResult.reuseDetected) {
      await this.revokeTokenFamily(session.tokenFamily, session.userId, 'TOKEN_REUSE_DETECTED');
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.TOKEN_REUSE_DETECTED,
        message: 'Refresh token reuse detected; session family revoked',
      });
    }

    await this.authCache?.markSessionRevoked(session.id.toString());
    await this.cacheActiveSessionAndUser(
      rotationResult.sessionId.toString(),
      authUser.profile,
      rotationResult.expiresAt,
    );

    this.logger.log(`Rotated refresh token for user ${authUser.profile.id}`);
    return {
      user: authUser.profile,
      tokens: rotationResult.tokens,
    };
  }

  async logout(
    rawUserId: string,
    currentSessionId: string,
    bodyRefreshToken?: string,
    cookieRefreshToken?: string,
  ): Promise<LogoutResponseDto> {
    const userId = this.usersService.parseUserId(rawUserId);
    const explicitToken = bodyRefreshToken ?? cookieRefreshToken;

    if (explicitToken) {
      const tokenHash = hashRefreshToken(explicitToken);
      const targetSessions = await this.prisma.userSession.findMany({
        where: {
          userId,
          refreshTokenHash: tokenHash,
        },
        select: { id: true, revokedAt: true },
      });

      if (targetSessions.length === 0) {
        if (bodyRefreshToken) {
          throw new AppException({
            statusCode: HttpStatus.UNAUTHORIZED,
            code: ErrorCode.UNAUTHORIZED,
            message: 'Invalid refresh token',
          });
        }
      } else {
        await this.prisma.userSession.updateMany({
          where: {
            id: { in: targetSessions.map((s) => s.id) },
            revokedAt: null,
          },
          data: {
            revokedAt: new Date(),
            revokedReason: 'LOGOUT',
          },
        });
        await this.authCache?.markSessionsRevoked(targetSessions.map((s) => s.id));
        this.logger.log(`User ${rawUserId} logged out`);
        return {
          success: true,
          message: 'Logged out successfully',
        };
      }
    }

    const sessionId = this.usersService.parseUserId(currentSessionId);
    await this.prisma.userSession.updateMany({
      where: {
        id: sessionId,
        userId,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
        revokedReason: 'LOGOUT',
      },
    });
    await this.authCache?.markSessionRevoked(currentSessionId);

    this.logger.log(`User ${rawUserId} logged out`);
    return {
      success: true,
      message: 'Logged out successfully',
    };
  }

  async logoutAll(rawUserId: string): Promise<LogoutResponseDto> {
    const userId = this.usersService.parseUserId(rawUserId);

    const activeSessions = await this.prisma.userSession.findMany({
      where: {
        userId,
        revokedAt: null,
      },
      select: { id: true },
    });

    if (activeSessions.length > 0) {
      await this.prisma.userSession.updateMany({
        where: {
          userId,
          revokedAt: null,
        },
        data: {
          revokedAt: new Date(),
          revokedReason: 'LOGOUT_ALL',
        },
      });
      await this.authCache?.markSessionsRevoked(activeSessions.map((s) => s.id));
    }

    this.logger.log(`Revoked all active sessions for user ${rawUserId}`);
    return {
      success: true,
      message: 'All active sessions revoked',
    };
  }

  async listSessions(rawUserId: string, currentSessionId: string): Promise<SessionSummaryDto[]> {
    const userId = this.usersService.parseUserId(rawUserId);
    const sessions = await this.prisma.userSession.findMany({
      where: {
        userId,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        ipAddress: true,
        userAgent: true,
        lastUsedAt: true,
        expiresAt: true,
        createdAt: true,
      },
    });

    return sessions.map((session) => ({
      id: session.id.toString(),
      ip_address: session.ipAddress,
      user_agent: session.userAgent,
      last_used_at: session.lastUsedAt ? session.lastUsedAt.toISOString() : null,
      expires_at: session.expiresAt.toISOString(),
      created_at: session.createdAt.toISOString(),
      is_current: session.id.toString() === currentSessionId,
    }));
  }

  async revokeSession(
    rawUserId: string,
    rawTargetSessionId: string,
    currentSessionId: string,
  ): Promise<{ response: LogoutResponseDto; revokedCurrent: boolean }> {
    const userId = this.usersService.parseUserId(rawUserId);
    const targetSessionId = this.usersService.parseUserId(rawTargetSessionId);

    const session = await this.prisma.userSession.findUnique({
      where: { id: targetSessionId },
      select: { id: true, userId: true, revokedAt: true },
    });

    if (!session || session.userId !== userId) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Session not found',
      });
    }

    if (session.revokedAt === null) {
      await this.prisma.userSession.updateMany({
        where: {
          id: targetSessionId,
          userId,
          revokedAt: null,
        },
        data: {
          revokedAt: new Date(),
          revokedReason: 'SESSION_REVOKED',
        },
      });
    }

    await this.authCache?.markSessionRevoked(targetSessionId.toString());
    this.logger.log(`Revoked session ${rawTargetSessionId} for user ${rawUserId}`);

    return {
      response: {
        success: true,
        message: 'Session revoked successfully',
      },
      revokedCurrent: targetSessionId.toString() === currentSessionId,
    };
  }

  async requestOtp(
    input: OtpRequestInput,
    context: RequestClientContext,
  ): Promise<OtpDispatchResponseDto> {
    const otpService = this.requireOtpService();
    const identifier = otpService.normalizeIdentifier(input.channel, input.identifier);

    if (input.purpose === 'register') {
      const existing =
        input.channel === 'email'
          ? await this.prisma.user.findUnique({
              where: { email: identifier },
              select: { id: true },
            })
          : await this.prisma.user.findUnique({
              where: { phone: identifier },
              select: { id: true },
            });

      if (existing) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message:
            input.channel === 'email'
              ? 'An account with this email already exists'
              : 'An account with this phone number already exists',
        });
      }

      const { expiresInSeconds } = await otpService.issueAndSendOtp({
        userId: null,
        channel: input.channel,
        purpose: 'register',
        identifier,
        ipAddress: context.ipAddress,
      });

      return {
        success: true,
        message: 'Verification code sent',
        expires_in_seconds: expiresInSeconds,
      };
    }

    const authUser =
      input.channel === 'email'
        ? await this.usersService.findAuthUserByEmail(identifier)
        : await this.usersService.findAuthUserByPhone(identifier);

    if (authUser && authUser.isActive) {
      await otpService.issueAndSendOtp({
        userId: authUser.id,
        channel: input.channel,
        purpose: 'login',
        identifier,
        ipAddress: context.ipAddress,
      });
    }

    return {
      success: true,
      message: 'If an active account exists, a verification code has been sent',
      expires_in_seconds: this.config.otpTtlSeconds,
    };
  }

  async verifyOtpAuth(
    input: OtpVerifyInput,
    context: RequestClientContext,
  ): Promise<AuthResponseDto> {
    const otpService = this.requireOtpService();
    const consumed = await otpService.verifyAndConsumeOtp({
      channel: input.channel,
      purpose: input.purpose,
      identifier: input.identifier,
      code: input.code,
    });

    if (input.purpose === 'register') {
      return this.completeOtpRegistration(input, consumed.identifier, context);
    }

    const authUser =
      input.channel === 'email'
        ? await this.usersService.findAuthUserByEmail(consumed.identifier)
        : await this.usersService.findAuthUserByPhone(consumed.identifier);

    if (!authUser) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'Invalid verification code',
      });
    }

    if (!authUser.isActive) {
      throw new AppException({
        statusCode: HttpStatus.FORBIDDEN,
        code: ErrorCode.FORBIDDEN,
        message: 'Account is disabled',
      });
    }

    if (authUser.mfaEnabled && this.mfaService) {
      await this.prisma.user.update({
        where: { id: authUser.id },
        data: {
          ...(input.channel === 'email' && !authUser.profile.email_verified_at
            ? { emailVerifiedAt: new Date() }
            : {}),
          ...(input.channel === 'phone' && !authUser.profile.phone_verified_at
            ? { phoneVerifiedAt: new Date() }
            : {}),
        },
      });
      const mfaToken = await this.mfaService.createMfaChallengeToken(authUser.profile.id);
      await this.recordAudit(
        'AUTH_MFA_CHALLENGE_ISSUED',
        authUser.id,
        authUser.profile.id,
        context,
        { channel: input.channel },
      );
      return {
        user: null,
        tokens: null,
        mfa_required: true,
        mfa_token: mfaToken,
      };
    }

    const now = new Date();
    const { profile, issued } = await this.prisma.$transaction(async (tx) => {
      const updatedUser = await tx.user.update({
        where: { id: authUser.id },
        data: {
          lastLoginAt: now,
          ...(input.channel === 'email' && !authUser.profile.email_verified_at
            ? { emailVerifiedAt: now }
            : {}),
          ...(input.channel === 'phone' && !authUser.profile.phone_verified_at
            ? { phoneVerifiedAt: now }
            : {}),
        },
        include: userWithAccessInclude,
      });

      const userProfile = this.usersService.toProfileDto(updatedUser);
      const sessionTokens = await this.issueSessionTokensTx(tx, userProfile, randomUUID(), context);
      return { profile: userProfile, issued: sessionTokens };
    });

    await this.cacheActiveSessionAndUser(issued.sessionId.toString(), profile, issued.expiresAt);
    await this.recordAudit('AUTH_OTP_LOGIN', authUser.id, profile.id, context, {
      channel: input.channel,
    });
    this.logger.log(`User ${profile.id} logged in via ${input.channel} OTP`);

    return {
      user: profile,
      tokens: issued.tokens,
    };
  }

  async verifyMfaLogin(
    mfaToken: string,
    code: string,
    context: RequestClientContext,
  ): Promise<AuthResponseDto> {
    if (!this.mfaService) {
      throw new AppException({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        code: ErrorCode.SERVICE_UNAVAILABLE,
        message: 'MFA service is unavailable',
      });
    }

    const userId = await this.mfaService.verifyMfaChallengeTokenAndCode(mfaToken, code);
    const authUser = await this.usersService.findAuthUserById(userId);

    if (!authUser || !authUser.isActive) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'User account is unavailable',
      });
    }

    const issued = await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: authUser.id },
        data: { lastLoginAt: new Date(), failedLoginAttempts: 0, lockedUntil: null },
      });

      return this.issueSessionTokensTx(tx, authUser.profile, randomUUID(), context);
    });

    await this.cacheActiveSessionAndUser(
      issued.sessionId.toString(),
      authUser.profile,
      issued.expiresAt,
    );
    await this.recordAudit('AUTH_MFA_VERIFIED', authUser.id, authUser.profile.id, context);
    this.logger.log(`User ${authUser.profile.id} completed MFA login`);

    return {
      user: authUser.profile,
      tokens: issued.tokens,
    };
  }

  async requestEmailVerification(
    rawUserId: string,
    context: RequestClientContext,
  ): Promise<OtpDispatchResponseDto> {
    const otpService = this.requireOtpService();
    const userId = this.usersService.parseUserId(rawUserId);
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, emailVerifiedAt: true, isActive: true },
    });

    if (!user || !user.isActive) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'User account is unavailable',
      });
    }

    if (!user.email) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'No email address is associated with this account',
      });
    }

    if (user.emailVerifiedAt) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Email address is already verified',
      });
    }

    const { expiresInSeconds } = await otpService.issueAndSendOtp({
      userId: user.id,
      channel: 'email',
      purpose: 'verify_email',
      identifier: user.email,
      ipAddress: context.ipAddress,
    });

    return {
      success: true,
      message: 'Email verification code sent',
      expires_in_seconds: expiresInSeconds,
    };
  }

  async confirmEmailVerification(rawUserId: string, code: string): Promise<LogoutResponseDto> {
    const otpService = this.requireOtpService();
    const userId = this.usersService.parseUserId(rawUserId);
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, emailVerifiedAt: true, isActive: true },
    });

    if (!user || !user.isActive) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'User account is unavailable',
      });
    }

    if (!user.email) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'No email address is associated with this account',
      });
    }

    if (user.emailVerifiedAt) {
      return {
        success: true,
        message: 'Email address is already verified',
      };
    }

    await otpService.verifyAndConsumeOtp({
      channel: 'email',
      purpose: 'verify_email',
      identifier: user.email,
      code,
    });

    await this.prisma.user.update({
      where: { id: userId },
      data: { emailVerifiedAt: new Date() },
    });
    await this.authCache?.invalidateUser(rawUserId);

    this.logger.log(`Verified email for user ${rawUserId}`);
    return {
      success: true,
      message: 'Email verified successfully',
    };
  }

  async requestPhoneVerification(
    rawUserId: string,
    context: RequestClientContext,
  ): Promise<OtpDispatchResponseDto> {
    const otpService = this.requireOtpService();
    const userId = this.usersService.parseUserId(rawUserId);
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, phone: true, phoneVerifiedAt: true, isActive: true },
    });

    if (!user || !user.isActive) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'User account is unavailable',
      });
    }

    if (!user.phone) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'No phone number is associated with this account',
      });
    }

    if (user.phoneVerifiedAt) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Phone number is already verified',
      });
    }

    const { expiresInSeconds } = await otpService.issueAndSendOtp({
      userId: user.id,
      channel: 'phone',
      purpose: 'verify_phone',
      identifier: user.phone,
      ipAddress: context.ipAddress,
    });

    return {
      success: true,
      message: 'Phone verification code sent',
      expires_in_seconds: expiresInSeconds,
    };
  }

  async confirmPhoneVerification(rawUserId: string, code: string): Promise<LogoutResponseDto> {
    const otpService = this.requireOtpService();
    const userId = this.usersService.parseUserId(rawUserId);
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, phone: true, phoneVerifiedAt: true, isActive: true },
    });

    if (!user || !user.isActive) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'User account is unavailable',
      });
    }

    if (!user.phone) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'No phone number is associated with this account',
      });
    }

    if (user.phoneVerifiedAt) {
      return {
        success: true,
        message: 'Phone number is already verified',
      };
    }

    await otpService.verifyAndConsumeOtp({
      channel: 'phone',
      purpose: 'verify_phone',
      identifier: user.phone,
      code,
    });

    await this.prisma.user.update({
      where: { id: userId },
      data: { phoneVerifiedAt: new Date() },
    });
    await this.authCache?.invalidateUser(rawUserId);

    this.logger.log(`Verified phone for user ${rawUserId}`);
    return {
      success: true,
      message: 'Phone number verified successfully',
    };
  }

  async forgotPassword(
    input: ForgotPasswordInput,
    context: RequestClientContext,
  ): Promise<OtpDispatchResponseDto> {
    const otpService = this.requireOtpService();
    const authUser = await this.usersService.findAuthUserByEmail(input.email);

    if (authUser && authUser.isActive && authUser.email) {
      await otpService.issueAndSendOtp({
        userId: authUser.id,
        channel: 'email',
        purpose: 'password_reset',
        identifier: authUser.email,
        ipAddress: context.ipAddress,
      });
    }

    return {
      success: true,
      message: 'If an active account exists, a password reset code has been sent',
      expires_in_seconds: this.config.otpTtlSeconds,
    };
  }

  async resetPassword(input: ResetPasswordInput): Promise<LogoutResponseDto> {
    const otpService = this.requireOtpService();
    const normalizedEmail = input.email.trim().toLowerCase();

    await otpService.verifyAndConsumeOtp({
      channel: 'email',
      purpose: 'password_reset',
      identifier: normalizedEmail,
      code: input.code,
    });

    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true, isActive: true, emailVerifiedAt: true },
    });

    if (!user || !user.isActive) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'Unable to reset password for this account',
      });
    }

    const passwordHash = await argon2.hash(input.new_password, {
      type: argon2.argon2id,
    });
    const now = new Date();

    const revokedSessionIds = await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: {
          passwordHash,
          passwordChangedAt: now,
          failedLoginAttempts: 0,
          lockedUntil: null,
          emailVerifiedAt: user.emailVerifiedAt ?? now,
        },
      });

      const activeSessions = await tx.userSession.findMany({
        where: { userId: user.id, revokedAt: null },
        select: { id: true },
      });

      if (activeSessions.length > 0) {
        await tx.userSession.updateMany({
          where: { userId: user.id, revokedAt: null },
          data: {
            revokedAt: now,
            revokedReason: 'PASSWORD_RESET',
          },
        });
      }

      return activeSessions.map((s) => s.id);
    });

    await this.authCache?.invalidateUser(user.id.toString());
    if (revokedSessionIds.length > 0) {
      await this.authCache?.markSessionsRevoked(revokedSessionIds);
    }

    this.logger.log(`Password reset completed for user ${user.id.toString()}`);
    return {
      success: true,
      message: 'Password reset successfully',
    };
  }

  async changePassword(
    rawUserId: string,
    currentSessionId: string,
    input: ChangePasswordInput,
  ): Promise<LogoutResponseDto> {
    const userId = this.usersService.parseUserId(rawUserId);
    const currentId = this.usersService.parseUserId(currentSessionId);

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, passwordHash: true, isActive: true },
    });

    if (!user || !user.isActive) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'User account is unavailable',
      });
    }

    if (user.passwordHash) {
      const valid = await argon2.verify(user.passwordHash, input.current_password);
      if (!valid) {
        throw new AppException({
          statusCode: HttpStatus.UNAUTHORIZED,
          code: ErrorCode.UNAUTHORIZED,
          message: 'Current password is incorrect',
        });
      }

      if (input.current_password === input.new_password) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: 'New password must differ from current password',
        });
      }
    }

    const passwordHash = await argon2.hash(input.new_password, {
      type: argon2.argon2id,
    });
    const now = new Date();

    const otherSessionIds = await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: {
          passwordHash,
          passwordChangedAt: now,
        },
      });

      const otherSessions = await tx.userSession.findMany({
        where: {
          userId,
          id: { not: currentId },
          revokedAt: null,
        },
        select: { id: true },
      });

      if (otherSessions.length > 0) {
        await tx.userSession.updateMany({
          where: {
            userId,
            id: { not: currentId },
            revokedAt: null,
          },
          data: {
            revokedAt: now,
            revokedReason: 'PASSWORD_CHANGED',
          },
        });
      }

      return otherSessions.map((s) => s.id);
    });

    await this.authCache?.invalidateUser(rawUserId);
    if (otherSessionIds.length > 0) {
      await this.authCache?.markSessionsRevoked(otherSessionIds);
    }

    this.logger.log(`Password changed for user ${rawUserId}`);
    return {
      success: true,
      message: 'Password changed successfully',
    };
  }

  async requestEmailChange(
    rawUserId: string,
    input: RequestEmailChangeInput,
  ): Promise<OtpDispatchResponseDto> {
    if (!this.redis?.isAvailable() || !this.emailService) {
      throw new AppException({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        code: ErrorCode.SERVICE_UNAVAILABLE,
        message: 'Email change verification service is unavailable',
      });
    }

    const userId = this.usersService.parseUserId(rawUserId);
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, passwordHash: true, isActive: true },
    });

    if (!user || !user.isActive) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'User account is unavailable',
      });
    }

    if (user.passwordHash) {
      if (!input.current_password) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: 'Current password is required to change email',
        });
      }
      const passwordOk = await argon2.verify(user.passwordHash, input.current_password);
      if (!passwordOk) {
        throw new AppException({
          statusCode: HttpStatus.UNAUTHORIZED,
          code: ErrorCode.UNAUTHORIZED,
          message: 'Current password is incorrect',
        });
      }
    }

    const newEmail = input.new_email.trim().toLowerCase();
    if (user.email === newEmail) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'New email must differ from current email',
      });
    }

    const existing = await this.prisma.user.findUnique({
      where: { email: newEmail },
      select: { id: true },
    });
    if (existing && existing.id !== userId) {
      throw new AppException({
        statusCode: HttpStatus.CONFLICT,
        code: ErrorCode.CONFLICT,
        message: 'An account with this email already exists',
      });
    }

    const key = `auth:email_change:${rawUserId}`;
    const existingPending = await this.redis.getJson<{
      cooldownUntilMs: number;
    }>(key);
    const nowMs = Date.now();
    if (existingPending && existingPending.cooldownUntilMs > nowMs) {
      const retryAfter = Math.max(1, Math.ceil((existingPending.cooldownUntilMs - nowMs) / 1000));
      throw new AppException({
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        code: ErrorCode.TOO_MANY_REQUESTS,
        message: `Please wait ${retryAfter}s before requesting another verification code`,
      });
    }

    const code = randomInt(100_000, 1_000_000).toString();
    const ttlSeconds = this.config.otpTtlSeconds;
    const cooldownSeconds = this.config.otpCooldownSeconds;
    const maxAttempts = this.config.otpMaxAttempts;

    await this.redis.setJson(
      key,
      {
        userId: rawUserId,
        newEmail,
        codeHash: hashScopedOtp(this.config.otpHmacSecret, 'email', 'email_change', newEmail, code),
        attempts: 0,
        maxAttempts,
        cooldownUntilMs: nowMs + cooldownSeconds * 1000,
        expiresAtMs: nowMs + ttlSeconds * 1000,
      },
      ttlSeconds,
    );

    try {
      await this.emailService.sendOtpEmail(
        newEmail,
        code,
        'email change confirmation',
        Math.max(1, Math.ceil(ttlSeconds / 60)),
      );
    } catch (error) {
      await this.redis.del(key);
      throw error;
    }

    this.logger.log(`Dispatched email change OTP for user ${rawUserId}`);
    return {
      success: true,
      message: 'Verification code sent to your new email address',
      expires_in_seconds: ttlSeconds,
    };
  }

  async confirmEmailChange(
    rawUserId: string,
    input: ConfirmEmailChangeInput,
    context: RequestClientContext,
  ): Promise<UserProfileDto> {
    if (!this.redis?.isAvailable()) {
      throw new AppException({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        code: ErrorCode.SERVICE_UNAVAILABLE,
        message: 'Email change verification service is unavailable',
      });
    }

    const key = `auth:email_change:${rawUserId}`;
    const pending = await this.redis.getJson<{
      userId: string;
      newEmail: string;
      codeHash: string;
      attempts: number;
      maxAttempts: number;
      cooldownUntilMs: number;
      expiresAtMs: number;
    }>(key);

    const nowMs = Date.now();
    if (!pending || pending.userId !== rawUserId || pending.expiresAtMs <= nowMs) {
      if (pending) {
        await this.redis.del(key);
      }
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'Verification code is invalid or expired',
      });
    }

    if (pending.attempts >= pending.maxAttempts) {
      await this.redis.del(key);
      throw new AppException({
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        code: ErrorCode.TOO_MANY_REQUESTS,
        message: 'Maximum verification attempts exceeded. Please request a new code.',
      });
    }

    const submittedHash = hashScopedOtp(
      this.config.otpHmacSecret,
      'email',
      'email_change',
      pending.newEmail,
      input.code.trim(),
    );

    if (!constantTimeEqualsHex(submittedHash, pending.codeHash)) {
      const nextAttempts = pending.attempts + 1;
      if (nextAttempts >= pending.maxAttempts) {
        await this.redis.del(key);
        throw new AppException({
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          code: ErrorCode.TOO_MANY_REQUESTS,
          message: 'Maximum verification attempts exceeded. Please request a new code.',
        });
      }

      const remainingTtl = Math.max(1, Math.ceil((pending.expiresAtMs - nowMs) / 1000));
      await this.redis.setJson(key, { ...pending, attempts: nextAttempts }, remainingTtl);
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'Verification code is invalid or expired',
      });
    }

    const userId = this.usersService.parseUserId(rawUserId);
    const updatedProfile = await this.prisma.$transaction(async (tx) => {
      const conflict = await tx.user.findUnique({
        where: { email: pending.newEmail },
        select: { id: true },
      });
      if (conflict && conflict.id !== userId) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: 'An account with this email already exists',
        });
      }

      const updatedUser = await tx.user.update({
        where: { id: userId },
        data: {
          email: pending.newEmail,
          emailVerifiedAt: new Date(),
        },
        include: userWithAccessInclude,
      });

      return this.usersService.toProfileDto(updatedUser);
    });

    await this.redis.del(key);
    await this.authCache?.invalidateUser(rawUserId);
    await this.recordAudit('AUTH_EMAIL_CHANGED', userId, rawUserId, context, {
      new_email: pending.newEmail,
    });

    this.logger.log(`Changed verified email for user ${rawUserId}`);
    return updatedProfile;
  }

  private async completeOtpRegistration(
    input: OtpVerifyInput,
    normalizedIdentifier: string,
    context: RequestClientContext,
  ): Promise<AuthResponseDto> {
    const now = new Date();

    const result = await this.prisma.$transaction(async (tx) => {
      const existing =
        input.channel === 'email'
          ? await tx.user.findUnique({
              where: { email: normalizedIdentifier },
              select: { id: true },
            })
          : await tx.user.findUnique({
              where: { phone: normalizedIdentifier },
              select: { id: true },
            });

      if (existing) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message:
            input.channel === 'email'
              ? 'An account with this email already exists'
              : 'An account with this phone number already exists',
        });
      }

      let referredByUserId: bigint | null = null;
      if (input.referral_code) {
        const referrer = await tx.user.findUnique({
          where: { referralCode: input.referral_code },
          select: { id: true },
        });
        if (!referrer) {
          throw new AppException({
            statusCode: HttpStatus.BAD_REQUEST,
            code: ErrorCode.BAD_REQUEST,
            message: 'Invalid referral code',
          });
        }
        referredByUserId = referrer.id;
      }

      return this.createAccountWithSessionTx(tx, {
        email: input.channel === 'email' ? normalizedIdentifier : null,
        phone: input.channel === 'phone' ? normalizedIdentifier : null,
        emailVerifiedAt: input.channel === 'email' ? now : null,
        phoneVerifiedAt: input.channel === 'phone' ? now : null,
        passwordHash: null,
        fullName: input.full_name ?? 'User',
        locale: input.locale ?? 'en',
        accountType: input.account_type,
        referredByUserId,
        marketingOptIn: input.marketing_opt_in,
        now,
        context,
      });
    });

    await this.cacheActiveSessionAndUser(
      result.sessionId.toString(),
      result.user,
      result.expiresAt,
    );

    this.logger.log(`Registered user ${result.user.id} via ${input.channel} OTP`);
    return {
      user: result.user,
      tokens: result.tokens,
    };
  }

  private requireOtpService(): OtpService {
    if (!this.otpService) {
      throw new AppException({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        code: ErrorCode.SERVICE_UNAVAILABLE,
        message: 'OTP service is unavailable',
      });
    }
    return this.otpService;
  }

  private async handleFailedLoginAttempt(
    userId: bigint,
    previousAttempts: number,
    context: RequestClientContext,
  ): Promise<void> {
    const nextAttempts = previousAttempts + 1;
    const maxAttempts = this.config.authMaxFailedLoginAttempts;
    const shouldLock = nextAttempts >= maxAttempts;
    const lockedUntil = shouldLock
      ? new Date(Date.now() + this.config.authLockoutMinutes * 60_000)
      : null;

    await this.prisma.user.update({
      where: { id: userId },
      data: {
        failedLoginAttempts: nextAttempts,
        ...(lockedUntil ? { lockedUntil } : {}),
      },
    });

    await this.recordAudit(
      shouldLock ? 'AUTH_ACCOUNT_LOCKED' : 'AUTH_LOGIN_FAILED',
      userId,
      userId.toString(),
      context,
      {
        reason: shouldLock ? 'MAX_FAILED_ATTEMPTS' : 'INVALID_PASSWORD',
        attempts: nextAttempts,
      },
    );
  }

  private async recordAudit(
    action: string,
    actorUserId: bigint | string | null,
    entityId: string,
    context: RequestClientContext,
    newValues?: Prisma.InputJsonValue,
  ): Promise<void> {
    await this.auditLog?.record({
      actorUserId,
      action,
      entityType: 'user',
      entityId,
      newValues,
      ipAddress: context.ipAddress,
      userAgent: context.userAgent,
      requestId: context.requestId ?? null,
    });
  }

  private async verifyRefreshJwt(rawRefreshToken: string): Promise<JwtRefreshPayload> {
    try {
      const payload = await this.jwtService.verifyAsync<JwtRefreshPayload>(rawRefreshToken, {
        secret: this.config.jwtRefreshSecret,
        issuer: this.config.jwtIssuer,
        audience: this.config.jwtAudience,
      });

      if (payload.type !== 'refresh' || !payload.sub || !payload.sessionId || !payload.familyId) {
        throw new AppException({
          statusCode: HttpStatus.UNAUTHORIZED,
          code: ErrorCode.UNAUTHORIZED,
          message: 'Invalid refresh token',
        });
      }

      return payload;
    } catch (error) {
      if (error instanceof AppException) {
        throw error;
      }
      const isExpired = error instanceof Error && error.name === 'TokenExpiredError';
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: isExpired ? ErrorCode.TOKEN_EXPIRED : ErrorCode.UNAUTHORIZED,
        message: isExpired ? 'Refresh token expired' : 'Invalid refresh token',
      });
    }
  }

  private async revokeTokenFamily(
    tokenFamily: string,
    userId: bigint,
    reason: string,
  ): Promise<void> {
    const activeFamilySessions = await this.prisma.userSession.findMany({
      where: {
        tokenFamily,
        userId,
        revokedAt: null,
      },
      select: { id: true },
    });

    await this.prisma.userSession.updateMany({
      where: {
        tokenFamily,
        userId,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
        revokedReason: reason,
      },
    });

    if (activeFamilySessions.length > 0) {
      await this.authCache?.markSessionsRevoked(activeFamilySessions.map((s) => s.id));
    }

    this.logger.warn(
      `Security alert: ${reason} for user ${userId.toString()} (tokenFamily=${tokenFamily})`,
    );
  }

  private async issueSessionTokensTx(
    tx: Prisma.TransactionClient,
    profile: UserProfileDto,
    tokenFamily: string,
    context: RequestClientContext,
  ): Promise<{ sessionId: bigint; expiresAt: Date; tokens: AuthTokensDto }> {
    const accessTtlSeconds = parseDurationToSeconds(this.config.jwtAccessExpiresIn);
    const refreshTtlSeconds = parseDurationToSeconds(this.config.jwtRefreshExpiresIn);
    const expiresAt = new Date(Date.now() + refreshTtlSeconds * 1000);

    const session = await tx.userSession.create({
      data: {
        userId: BigInt(profile.id),
        tokenFamily,
        refreshTokenHash: `pending:${randomUUID()}`,
        ipAddress: context.ipAddress,
        userAgent: context.userAgent,
        lastUsedAt: new Date(),
        expiresAt,
      },
    });

    const sessionIdStr = session.id.toString();

    const accessPayload: JwtAccessPayload = {
      sub: profile.id,
      email: profile.email,
      sessionId: sessionIdStr,
      roles: profile.roles,
      permissions: profile.permissions,
      type: 'access',
    };

    const refreshPayload: JwtRefreshPayload = {
      sub: profile.id,
      sessionId: sessionIdStr,
      familyId: tokenFamily,
      jti: randomUUID(),
      type: 'refresh',
    };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(accessPayload, {
        secret: this.config.jwtAccessSecret,
        expiresIn: accessTtlSeconds,
        issuer: this.config.jwtIssuer,
        audience: this.config.jwtAudience,
      }),
      this.jwtService.signAsync(refreshPayload, {
        secret: this.config.jwtRefreshSecret,
        expiresIn: refreshTtlSeconds,
        issuer: this.config.jwtIssuer,
        audience: this.config.jwtAudience,
      }),
    ]);

    await tx.userSession.update({
      where: { id: session.id },
      data: {
        refreshTokenHash: hashRefreshToken(refreshToken),
      },
    });

    return {
      sessionId: session.id,
      expiresAt,
      tokens: {
        access_token: accessToken,
        refresh_token: refreshToken,
        token_type: 'Bearer',
        expires_in: accessTtlSeconds,
      },
    };
  }

  async hashPassword(password: string): Promise<string> {
    return argon2.hash(password, {
      type: argon2.argon2id,
    });
  }

  getRefreshCookieDescriptor(): CookieDescriptor {
    return {
      name: this.config.cookieRefreshName,
      maxAgeMs: parseDurationToSeconds(this.config.jwtRefreshExpiresIn) * 1000,
      options: {
        httpOnly: true,
        secure: this.config.cookieSecure,
        sameSite: this.config.cookieSameSite,
        path: this.config.cookiePath,
        ...(this.config.cookieDomain ? { domain: this.config.cookieDomain } : {}),
      },
    };
  }

  async createAccountWithSessionTx(
    tx: Prisma.TransactionClient,
    params: {
      email: string | null;
      phone: string | null;
      emailVerifiedAt?: Date | null;
      phoneVerifiedAt?: Date | null;
      passwordHash: string | null;
      fullName: string;
      locale: string;
      accountType?: 'customer' | 'b2b_buyer' | 'seller';
      platformRoleId?: bigint;
      referredByUserId?: bigint | null;
      marketingOptIn?: boolean;
      now?: Date;
      context: RequestClientContext;
    },
  ): Promise<{
    user: UserProfileDto;
    tokens: AuthTokensDto;
    sessionId: bigint;
    expiresAt: Date;
  }> {
    const now = params.now ?? new Date();

    const createdUser = await tx.user.create({
      data: {
        email: params.email,
        phone: params.phone,
        emailVerifiedAt: params.emailVerifiedAt ?? null,
        phoneVerifiedAt: params.phoneVerifiedAt ?? null,
        passwordHash: params.passwordHash,
        fullName: params.fullName,
        locale: params.locale,
        referralCode: this.generateReferralCode(),
        referredByUserId: params.referredByUserId ?? null,
        marketingOptIn: params.marketingOptIn ?? false,
        termsAcceptedAt: now,
        lastLoginAt: now,
      },
    });

    if (params.platformRoleId !== undefined) {
      await tx.platformStaff.create({
        data: {
          userId: createdUser.id,
          roleId: params.platformRoleId,
          roleScope: 'platform',
          status: 'active',
        },
      });
    } else {
      const { roleScope, roleCode, roleName } = this.resolveAccountTypeRole(
        params.accountType ?? 'customer',
      );
      const role = await tx.role.upsert({
        where: {
          scope_code: {
            scope: roleScope,
            code: roleCode,
          },
        },
        update: {},
        create: {
          scope: roleScope,
          code: roleCode,
          name: roleName,
          description: `Default ${roleName} role`,
          isSystem: true,
        },
      });

      await tx.userRole.create({
        data: {
          userId: createdUser.id,
          roleId: role.id,
        },
      });
    }

    const userWithAccess = await tx.user.findUniqueOrThrow({
      where: { id: createdUser.id },
      include: userWithAccessInclude,
    });

    const profile = this.usersService.toProfileDto(userWithAccess);
    const issued = await this.issueSessionTokensTx(tx, profile, randomUUID(), params.context);

    return {
      user: profile,
      tokens: issued.tokens,
      sessionId: issued.sessionId,
      expiresAt: issued.expiresAt,
    };
  }

  async cacheActiveSessionAndUser(
    sessionId: string,
    profile: UserProfileDto,
    expiresAt: Date,
  ): Promise<void> {
    await Promise.all([
      this.authCache?.setSessionActive(sessionId, profile.id, expiresAt),
      this.authCache?.setUser(profile.id, {
        isActive: profile.is_active,
        fullName: profile.full_name,
        roles: profile.roles,
        permissions: profile.permissions,
      }),
    ]);
  }

  private async verifyDummyPassword(password: string): Promise<void> {
    if (!this.dummyHashPromise) {
      this.dummyHashPromise = argon2.hash('dummy-timing-guard-password', {
        type: argon2.argon2id,
      });
    }
    const dummyHash = await this.dummyHashPromise;
    await argon2.verify(dummyHash, password).catch(() => false);
  }

  private generateReferralCode(): string {
    return `USR-${randomBytes(4).toString('hex').toUpperCase()}`;
  }

  private resolveAccountTypeRole(accountType: 'customer' | 'b2b_buyer' | 'seller'): {
    roleScope: string;
    roleCode: string;
    roleName: string;
  } {
    switch (accountType) {
      case 'b2b_buyer':
        return { roleScope: 'company', roleCode: 'b2b_buyer', roleName: 'B2B Buyer' };
      case 'seller':
        return { roleScope: 'seller', roleCode: 'seller', roleName: 'Seller' };
      default:
        return { roleScope: 'customer', roleCode: 'customer', roleName: 'Customer' };
    }
  }
}
