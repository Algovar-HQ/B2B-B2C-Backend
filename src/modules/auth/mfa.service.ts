import { HttpStatus, Injectable, Logger, Optional } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { AppConfigService } from '../../common/config/app-config.service';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { type JwtMfaChallengePayload } from '../../common/types/auth-user.type';
import { PrismaService } from '../../database/prisma.service';
import { AuthCacheService } from '../../redis/auth-cache.service';
import { RedisService } from '../../redis/redis.service';
import { AuditLogService } from '../audit/audit-log.service';
import { UsersService } from '../users/users.service';
import { type LogoutResponseDto } from './dto/auth.dto';
import {
  type MfaDisableInput,
  type MfaEnableResponseDto,
  type MfaSetupResponseDto,
} from './dto/mfa.dto';
import { decryptSecret, encryptSecret } from './utils/crypto-secret.util';
import { buildOtpAuthUri, generateTotpSecret, verifyTotpCode } from './utils/totp.util';

const MFA_CHALLENGE_TTL_SECONDS = 300;
const BACKUP_CODE_COUNT = 8;

export interface MfaAuditContext {
  ipAddress: string | null;
  userAgent: string | null;
  requestId?: string | null;
}

@Injectable()
export class MfaService {
  private readonly logger = new Logger(MfaService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly config: AppConfigService,
    @Optional() private readonly authCache?: AuthCacheService,
    @Optional() private readonly redis?: RedisService,
    @Optional() private readonly auditLog?: AuditLogService,
  ) {}

  async setupMfa(rawUserId: string): Promise<MfaSetupResponseDto> {
    const userId = this.usersService.parseUserId(rawUserId);
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, phone: true, mfaEnabled: true, isActive: true },
    });

    if (!user || !user.isActive) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'User account is unavailable',
      });
    }

    if (user.mfaEnabled) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'MFA is already enabled on this account',
      });
    }

    const secret = generateTotpSecret();
    const encrypted = encryptSecret(secret, this.config.mfaEncryptionKey);

    await this.prisma.user.update({
      where: { id: userId },
      data: { mfaSecret: encrypted },
    });

    const accountName = user.email ?? user.phone ?? `user-${user.id.toString()}`;
    return {
      secret,
      otpauth_uri: buildOtpAuthUri({
        issuer: this.config.appName,
        accountName,
        secret,
      }),
    };
  }

  async enableMfa(
    rawUserId: string,
    code: string,
    context: MfaAuditContext,
  ): Promise<MfaEnableResponseDto> {
    const userId = this.usersService.parseUserId(rawUserId);
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, mfaEnabled: true, mfaSecret: true, isActive: true },
    });

    if (!user || !user.isActive) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'User account is unavailable',
      });
    }

    if (user.mfaEnabled) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'MFA is already enabled on this account',
      });
    }

    if (!user.mfaSecret) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'MFA setup has not been initiated',
      });
    }

    const plainSecret = decryptSecret(user.mfaSecret, this.config.mfaEncryptionKey);
    if (!verifyTotpCode(plainSecret, code)) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'Invalid TOTP verification code',
      });
    }

    const rawBackupCodes = Array.from({ length: BACKUP_CODE_COUNT }, () =>
      this.generateBackupCode(),
    );

    await this.prisma.$transaction(async (tx) => {
      await tx.mfaBackupCode.deleteMany({ where: { userId } });
      await tx.mfaBackupCode.createMany({
        data: rawBackupCodes.map((raw) => ({
          userId,
          codeHash: this.hashBackupCode(raw),
        })),
      });
      await tx.user.update({
        where: { id: userId },
        data: { mfaEnabled: true },
      });
    });

    await this.authCache?.invalidateUser(rawUserId);
    await this.auditLog?.record({
      actorUserId: userId,
      action: 'AUTH_MFA_ENABLED',
      entityType: 'user',
      entityId: rawUserId,
      ipAddress: context.ipAddress,
      userAgent: context.userAgent,
      requestId: context.requestId,
    });

    this.logger.log(`Enabled MFA for user ${rawUserId}`);
    return {
      success: true,
      message: 'MFA enabled successfully',
      backup_codes: rawBackupCodes,
    };
  }

  async disableMfa(
    rawUserId: string,
    input: MfaDisableInput,
    context: MfaAuditContext,
  ): Promise<LogoutResponseDto> {
    const userId = this.usersService.parseUserId(rawUserId);
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        passwordHash: true,
        mfaEnabled: true,
        mfaSecret: true,
        isActive: true,
      },
    });

    if (!user || !user.isActive) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'User account is unavailable',
      });
    }

    if (!user.mfaEnabled || !user.mfaSecret) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'MFA is not enabled on this account',
      });
    }

    if (user.passwordHash) {
      if (!input.password) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: 'Password is required to disable MFA',
        });
      }
      const passwordOk = await argon2.verify(user.passwordHash, input.password);
      if (!passwordOk) {
        throw new AppException({
          statusCode: HttpStatus.UNAUTHORIZED,
          code: ErrorCode.UNAUTHORIZED,
          message: 'Invalid password',
        });
      }
    }

    const verified = await this.verifyUserTotpOrBackupCode(userId, user.mfaSecret, input.code);
    if (!verified) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'Invalid MFA verification code',
      });
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.mfaBackupCode.deleteMany({ where: { userId } });
      await tx.user.update({
        where: { id: userId },
        data: {
          mfaEnabled: false,
          mfaSecret: null,
        },
      });
    });

    await this.authCache?.invalidateUser(rawUserId);
    await this.auditLog?.record({
      actorUserId: userId,
      action: 'AUTH_MFA_DISABLED',
      entityType: 'user',
      entityId: rawUserId,
      ipAddress: context.ipAddress,
      userAgent: context.userAgent,
      requestId: context.requestId,
    });

    this.logger.log(`Disabled MFA for user ${rawUserId}`);
    return {
      success: true,
      message: 'MFA disabled successfully',
    };
  }

  async createMfaChallengeToken(userId: string): Promise<string> {
    const payload: JwtMfaChallengePayload = {
      sub: userId,
      jti: randomUUID(),
      type: 'mfa_challenge',
    };

    return this.jwtService.signAsync(payload, {
      secret: this.config.jwtAccessSecret,
      expiresIn: MFA_CHALLENGE_TTL_SECONDS,
      issuer: this.config.jwtIssuer,
      audience: this.config.jwtAudience,
    });
  }

  async verifyMfaChallengeTokenAndCode(mfaToken: string, code: string): Promise<bigint> {
    let payload: JwtMfaChallengePayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtMfaChallengePayload>(mfaToken, {
        secret: this.config.jwtAccessSecret,
        issuer: this.config.jwtIssuer,
        audience: this.config.jwtAudience,
      });
    } catch (error) {
      const isExpired = error instanceof Error && error.name === 'TokenExpiredError';
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: isExpired ? ErrorCode.TOKEN_EXPIRED : ErrorCode.UNAUTHORIZED,
        message: isExpired ? 'MFA challenge expired' : 'Invalid MFA challenge token',
      });
    }

    if (payload.type !== 'mfa_challenge' || !payload.sub || !payload.jti) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'Invalid MFA challenge token',
      });
    }

    const challengeKey = `mfa:used:${payload.jti}`;
    const alreadyUsed = await this.redis?.getJson<{ used: boolean }>(challengeKey);
    if (alreadyUsed?.used) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'MFA challenge has already been used',
      });
    }

    const userId = this.usersService.parseUserId(payload.sub);
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, mfaEnabled: true, mfaSecret: true, isActive: true },
    });

    if (!user || !user.isActive || !user.mfaEnabled || !user.mfaSecret) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'MFA challenge is no longer valid',
      });
    }

    const verified = await this.verifyUserTotpOrBackupCode(userId, user.mfaSecret, code);
    if (!verified) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'Invalid MFA verification code',
      });
    }

    await this.redis?.setJson(challengeKey, { used: true }, MFA_CHALLENGE_TTL_SECONDS);
    return userId;
  }

  private async verifyUserTotpOrBackupCode(
    userId: bigint,
    encryptedSecret: string,
    rawCode: string,
  ): Promise<boolean> {
    const plainSecret = decryptSecret(encryptedSecret, this.config.mfaEncryptionKey);
    if (verifyTotpCode(plainSecret, rawCode)) {
      return true;
    }

    const normalizedBackup = rawCode.trim().toUpperCase();
    const codeHash = this.hashBackupCode(normalizedBackup);
    const claimed = await this.prisma.mfaBackupCode.updateMany({
      where: {
        userId,
        codeHash,
        usedAt: null,
      },
      data: {
        usedAt: new Date(),
      },
    });

    return claimed.count > 0;
  }

  private generateBackupCode(): string {
    const raw = randomBytes(4).toString('hex').toUpperCase();
    return `${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
  }

  private hashBackupCode(rawCode: string): string {
    const normalized = rawCode.trim().toUpperCase();
    return createHmac('sha256', this.config.mfaEncryptionKey)
      .update(`mfa_backup:${normalized}`)
      .digest('hex');
  }
}
