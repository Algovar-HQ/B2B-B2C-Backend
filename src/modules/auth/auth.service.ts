import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { type Prisma } from '@prisma/client';
import * as argon2 from 'argon2';
import { randomUUID } from 'node:crypto';
import { AppConfigService } from '../../common/config/app-config.service';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { type JwtAccessPayload, type JwtRefreshPayload } from '../../common/types/auth-user.type';
import { PrismaService } from '../../database/prisma.service';
import { type UserProfileDto } from '../users/dto/user.dto';
import { UsersService } from '../users/users.service';
import {
  type AuthResponseDto,
  type AuthTokensDto,
  type LoginInput,
  type LogoutResponseDto,
  type RegisterInput,
  type SessionSummaryDto,
} from './dto/auth.dto';
import { parseDurationToSeconds } from './utils/duration.util';
import { hashRefreshToken } from './utils/token-hash.util';

export interface RequestClientContext {
  ipAddress: string | null;
  userAgent: string | null;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly config: AppConfigService,
  ) {}

  async register(input: RegisterInput, context: RequestClientContext): Promise<AuthResponseDto> {
    const email = input.email.trim().toLowerCase();
    const passwordHash = await argon2.hash(input.password, {
      type: argon2.argon2id,
    });

    const roleScope = input.account_type === 'b2b_buyer' ? 'organization' : 'customer';
    const roleCode = input.account_type;
    const roleName = input.account_type === 'b2b_buyer' ? 'B2B Buyer' : 'Customer';

    const result = await this.prisma.$transaction(async (tx) => {
      const existingEmail = await tx.user.findUnique({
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

      if (input.phone) {
        const existingPhone = await tx.user.findUnique({
          where: { phone: input.phone },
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

      const createdUser = await tx.user.create({
        data: {
          email,
          phone: input.phone ?? null,
          passwordHash,
          fullName: input.full_name,
          marketingOptIn: input.marketing_opt_in,
          termsAcceptedAt: new Date(),
          lastLoginAt: new Date(),
        },
      });

      await tx.userRole.create({
        data: {
          userId: createdUser.id,
          roleId: role.id,
        },
      });

      const userWithAccess = await tx.user.findUniqueOrThrow({
        where: { id: createdUser.id },
        include: {
          userRoles: {
            include: {
              role: {
                include: {
                  rolePermissions: {
                    include: { permission: true },
                  },
                },
              },
            },
          },
          platformStaff: {
            include: {
              role: {
                include: {
                  rolePermissions: {
                    include: { permission: true },
                  },
                },
              },
            },
          },
        },
      });

      const profile = this.usersService.toProfileDto(userWithAccess);
      const { tokens } = await this.issueSessionTokensTx(tx, profile, randomUUID(), context);

      return { user: profile, tokens };
    });

    this.logger.log(`Registered user ${result.user.id} (${input.account_type})`);
    return result;
  }

  async login(input: LoginInput, context: RequestClientContext): Promise<AuthResponseDto> {
    const authUser = await this.usersService.findAuthUserByEmail(input.email);

    if (!authUser || !authUser.passwordHash) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'Invalid email or password',
      });
    }

    const passwordValid = await argon2.verify(authUser.passwordHash, input.password);
    if (!passwordValid) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'Invalid email or password',
      });
    }

    if (!authUser.isActive) {
      throw new AppException({
        statusCode: HttpStatus.FORBIDDEN,
        code: ErrorCode.FORBIDDEN,
        message: 'Account is disabled',
      });
    }

    const tokens = await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: authUser.id },
        data: { lastLoginAt: new Date() },
      });

      const issued = await this.issueSessionTokensTx(tx, authUser.profile, randomUUID(), context);
      return issued.tokens;
    });

    this.logger.log(`User ${authUser.profile.id} logged in`);
    return {
      user: authUser.profile,
      tokens,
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
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.TOKEN_EXPIRED,
        message: 'Refresh token expired',
      });
    }

    const authUser = await this.usersService.findAuthUserById(session.userId);
    if (!authUser || !authUser.isActive) {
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

    this.logger.log(`Rotated refresh token for user ${authUser.profile.id}`);
    return {
      user: authUser.profile,
      tokens: rotationResult.tokens,
    };
  }

  async logout(
    rawUserId: string,
    currentSessionId: string,
    rawRefreshToken?: string,
  ): Promise<LogoutResponseDto> {
    const userId = this.usersService.parseUserId(rawUserId);

    if (rawRefreshToken) {
      const tokenHash = hashRefreshToken(rawRefreshToken);
      await this.prisma.userSession.updateMany({
        where: {
          userId,
          refreshTokenHash: tokenHash,
          revokedAt: null,
        },
        data: {
          revokedAt: new Date(),
          revokedReason: 'LOGOUT',
        },
      });
    } else {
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
    }

    this.logger.log(`User ${rawUserId} logged out`);
    return {
      success: true,
      message: 'Logged out successfully',
    };
  }

  async logoutAll(rawUserId: string): Promise<LogoutResponseDto> {
    const userId = this.usersService.parseUserId(rawUserId);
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
    this.logger.warn(
      `Security alert: ${reason} for user ${userId.toString()} (tokenFamily=${tokenFamily})`,
    );
  }

  private async issueSessionTokensTx(
    tx: Prisma.TransactionClient,
    profile: UserProfileDto,
    tokenFamily: string,
    context: RequestClientContext,
  ): Promise<{ sessionId: bigint; tokens: AuthTokensDto }> {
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
      tokens: {
        access_token: accessToken,
        refresh_token: refreshToken,
        token_type: 'Bearer',
        expires_in: accessTtlSeconds,
      },
    };
  }
}
