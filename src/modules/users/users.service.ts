import { HttpStatus, Injectable, Logger, Optional } from '@nestjs/common';
import { type Prisma } from '@prisma/client';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { PrismaService } from '../../database/prisma.service';
import { AuthCacheService } from '../../redis/auth-cache.service';
import { AuditLogService } from '../audit/audit-log.service';
import {
  type ListUsersQuery,
  type PaginatedUsersResponseDto,
  type UpdateProfileInput,
  type UserProfileDto,
} from './dto/user.dto';

export const userWithAccessInclude = {
  userRoles: {
    include: {
      role: {
        include: {
          rolePermissions: {
            include: {
              permission: true,
            },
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
            include: {
              permission: true,
            },
          },
        },
      },
    },
  },
} satisfies Prisma.UserInclude;

export type UserWithAccess = Prisma.UserGetPayload<{
  include: typeof userWithAccessInclude;
}>;

export interface AuthUserRecord {
  id: bigint;
  email: string | null;
  fullName: string;
  passwordHash: string | null;
  isActive: boolean;
  mfaEnabled: boolean;
  failedLoginAttempts: number;
  lockedUntil: Date | null;
  profile: UserProfileDto;
}

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly authCache?: AuthCacheService,
    @Optional() private readonly auditLog?: AuditLogService,
  ) {}

  parseUserId(rawId: string): bigint {
    if (!/^\d+$/.test(rawId)) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Invalid user ID format',
      });
    }
    return BigInt(rawId);
  }

  toProfileDto(user: UserWithAccess): UserProfileDto {
    const roleSet = new Set<string>();
    const permissionSet = new Set<string>();

    for (const ur of user.userRoles) {
      roleSet.add(ur.role.code);
      for (const rp of ur.role.rolePermissions) {
        permissionSet.add(rp.permission.code);
      }
    }

    if (user.platformStaff && user.platformStaff.status === 'active') {
      roleSet.add(user.platformStaff.role.code);
      for (const rp of user.platformStaff.role.rolePermissions) {
        permissionSet.add(rp.permission.code);
      }
    }

    return {
      id: user.id.toString(),
      email: user.email,
      phone: user.phone,
      email_verified_at: user.emailVerifiedAt ? user.emailVerifiedAt.toISOString() : null,
      phone_verified_at: user.phoneVerifiedAt ? user.phoneVerifiedAt.toISOString() : null,
      full_name: user.fullName,
      avatar_url: user.avatarUrl,
      locale: user.locale,
      country_code: user.countryCode ?? null,
      phone_country_code: user.phoneCountryCode ?? null,
      timezone: user.timezone ?? null,
      mfa_enabled: user.mfaEnabled,
      marketing_opt_in: user.marketingOptIn,
      is_active: user.isActive,
      roles: Array.from(roleSet),
      permissions: Array.from(permissionSet),
      last_login_at: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
      created_at: user.createdAt.toISOString(),
      updated_at: user.updatedAt.toISOString(),
    };
  }

  async findAuthUserByEmail(email: string): Promise<AuthUserRecord | null> {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      include: userWithAccessInclude,
    });

    if (!user) {
      return null;
    }

    return this.toAuthUserRecord(user);
  }

  async findAuthUserByPhone(phone: string): Promise<AuthUserRecord | null> {
    const normalizedPhone = phone.trim().replace(/[\s()-]/g, '');
    const user = await this.prisma.user.findUnique({
      where: { phone: normalizedPhone },
      include: userWithAccessInclude,
    });

    if (!user) {
      return null;
    }

    return this.toAuthUserRecord(user);
  }

  async findAuthUserById(userId: bigint): Promise<AuthUserRecord | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: userWithAccessInclude,
    });

    if (!user) {
      return null;
    }

    return this.toAuthUserRecord(user);
  }

  private toAuthUserRecord(user: UserWithAccess): AuthUserRecord {
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      passwordHash: user.passwordHash,
      isActive: user.isActive,
      mfaEnabled: user.mfaEnabled,
      failedLoginAttempts: user.failedLoginAttempts ?? 0,
      lockedUntil: user.lockedUntil ?? null,
      profile: this.toProfileDto(user),
    };
  }

  async getProfile(rawUserId: string): Promise<UserProfileDto> {
    const userId = this.parseUserId(rawUserId);
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: userWithAccessInclude,
    });

    if (!user) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'User not found',
      });
    }

    return this.toProfileDto(user);
  }

  async updateProfile(rawUserId: string, input: UpdateProfileInput): Promise<UserProfileDto> {
    const userId = this.parseUserId(rawUserId);

    const existing = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, phone: true },
    });

    if (!existing) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'User not found',
      });
    }

    const phoneChanged = input.phone !== undefined && input.phone !== existing.phone;

    if (phoneChanged && input.phone) {
      const conflict = await this.prisma.user.findUnique({
        where: { phone: input.phone },
        select: { id: true },
      });
      if (conflict && conflict.id !== userId) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: 'An account with this phone number already exists',
        });
      }
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(input.full_name !== undefined ? { fullName: input.full_name } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(phoneChanged ? { phoneVerifiedAt: null } : {}),
        ...(input.avatar_url !== undefined ? { avatarUrl: input.avatar_url } : {}),
        ...(input.locale !== undefined ? { locale: input.locale } : {}),
        ...(input.country_code !== undefined ? { countryCode: input.country_code } : {}),
        ...(input.phone_country_code !== undefined
          ? { phoneCountryCode: input.phone_country_code }
          : {}),
        ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
        ...(input.marketing_opt_in !== undefined ? { marketingOptIn: input.marketing_opt_in } : {}),
      },
      include: userWithAccessInclude,
    });

    await this.authCache?.invalidateUser(rawUserId);
    this.logger.log(`Updated profile for user ${rawUserId}`);
    return this.toProfileDto(updated);
  }

  async listUsers(query: ListUsersQuery): Promise<PaginatedUsersResponseDto> {
    const { page, limit, search } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.UserWhereInput = search
      ? {
          OR: [
            { email: { contains: search, mode: 'insensitive' } },
            { fullName: { contains: search, mode: 'insensitive' } },
            { phone: { contains: search, mode: 'insensitive' } },
          ],
        }
      : {};

    const [users, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: userWithAccessInclude,
      }),
      this.prisma.user.count({ where }),
    ]);

    return {
      items: users.map((user) => this.toProfileDto(user)),
      meta: {
        page,
        limit,
        total,
        total_pages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async assignRoles(
    rawUserId: string,
    roleCodes: string[],
    scope?: 'platform' | 'company' | 'seller' | 'customer',
  ): Promise<UserProfileDto> {
    const userId = this.parseUserId(rawUserId);
    const uniqueCodes = Array.from(new Set(roleCodes));

    const updatedUser = await this.prisma.$transaction(async (tx) => {
      const targetUser = await tx.user.findUnique({
        where: { id: userId },
        select: { id: true },
      });

      if (!targetUser) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'User not found',
        });
      }

      const foundRoles = await tx.role.findMany({
        where: {
          code: { in: uniqueCodes },
          ...(scope ? { scope } : {}),
        },
      });

      const foundCodes = new Set(foundRoles.map((r) => r.code));
      if (foundCodes.size !== uniqueCodes.length) {
        const missing = uniqueCodes.filter((code) => !foundCodes.has(code));
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: `Unknown role codes: ${missing.join(', ')}`,
        });
      }

      if (foundRoles.length > uniqueCodes.length) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: 'Ambiguous role codes across scopes; specify scope explicitly',
        });
      }

      await tx.userRole.deleteMany({ where: { userId } });
      await tx.userRole.createMany({
        data: foundRoles.map((role) => ({
          userId,
          roleId: role.id,
        })),
      });

      return tx.user.findUniqueOrThrow({
        where: { id: userId },
        include: userWithAccessInclude,
      });
    });

    await this.authCache?.invalidateUser(rawUserId);
    await this.auditLog?.record({
      action: 'USER_ROLES_UPDATED',
      entityType: 'user',
      entityId: rawUserId,
      newValues: { roles: uniqueCodes, scope: scope ?? null },
    });
    this.logger.log(`Assigned roles [${uniqueCodes.join(', ')}] to user ${rawUserId}`);
    return this.toProfileDto(updatedUser);
  }

  async updateUserStatus(rawUserId: string, isActive: boolean): Promise<UserProfileDto> {
    const userId = this.parseUserId(rawUserId);

    const { updatedUser, revokedSessionIds } = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.user.findUnique({
        where: { id: userId },
        select: { id: true },
      });

      if (!existing) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'User not found',
        });
      }

      let sessionIds: bigint[] = [];
      if (!isActive) {
        const activeSessions = await tx.userSession.findMany({
          where: { userId, revokedAt: null },
          select: { id: true },
        });
        sessionIds = activeSessions.map((s) => s.id);

        if (sessionIds.length > 0) {
          await tx.userSession.updateMany({
            where: { userId, revokedAt: null },
            data: {
              revokedAt: new Date(),
              revokedReason: 'USER_DEACTIVATED',
            },
          });
        }
      }

      const user = await tx.user.update({
        where: { id: userId },
        data: { isActive },
        include: userWithAccessInclude,
      });

      return { updatedUser: user, revokedSessionIds: sessionIds };
    });

    await this.authCache?.invalidateUser(rawUserId);
    if (revokedSessionIds.length > 0) {
      await this.authCache?.markSessionsRevoked(revokedSessionIds);
    }
    await this.auditLog?.record({
      action: 'USER_STATUS_UPDATED',
      entityType: 'user',
      entityId: rawUserId,
      newValues: { is_active: isActive },
    });

    this.logger.log(`Updated status for user ${rawUserId} -> is_active=${isActive}`);
    return this.toProfileDto(updatedUser);
  }

  async unlockUser(rawUserId: string, rawActorId: string): Promise<UserProfileDto> {
    const userId = this.parseUserId(rawUserId);
    const actorId = this.parseUserId(rawActorId);

    const existing = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true },
    });

    if (!existing) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'User not found',
      });
    }

    const updatedUser = await this.prisma.user.update({
      where: { id: userId },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
      include: userWithAccessInclude,
    });

    await this.authCache?.invalidateUser(rawUserId);
    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'USER_UNLOCKED',
      entityType: 'user',
      entityId: rawUserId,
    });

    this.logger.log(`Unlocked user ${rawUserId} by admin ${rawActorId}`);
    return this.toProfileDto(updatedUser);
  }

  async resetUserMfa(rawUserId: string, rawActorId: string): Promise<UserProfileDto> {
    const userId = this.parseUserId(rawUserId);
    const actorId = this.parseUserId(rawActorId);

    const { updatedUser, revokedSessionIds } = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.user.findUnique({
        where: { id: userId },
        select: { id: true },
      });

      if (!existing) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'User not found',
        });
      }

      await tx.mfaBackupCode.deleteMany({ where: { userId } });

      const activeSessions = await tx.userSession.findMany({
        where: { userId, revokedAt: null },
        select: { id: true },
      });
      const sessionIds = activeSessions.map((s) => s.id);

      if (sessionIds.length > 0) {
        await tx.userSession.updateMany({
          where: { userId, revokedAt: null },
          data: {
            revokedAt: new Date(),
            revokedReason: 'ADMIN_MFA_RESET',
          },
        });
      }

      const user = await tx.user.update({
        where: { id: userId },
        data: {
          mfaEnabled: false,
          mfaSecret: null,
        },
        include: userWithAccessInclude,
      });

      return { updatedUser: user, revokedSessionIds: sessionIds };
    });

    await this.authCache?.invalidateUser(rawUserId);
    if (revokedSessionIds.length > 0) {
      await this.authCache?.markSessionsRevoked(revokedSessionIds);
    }
    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'USER_MFA_RESET',
      entityType: 'user',
      entityId: rawUserId,
    });

    this.logger.log(`Reset MFA for user ${rawUserId} by admin ${rawActorId}`);
    return this.toProfileDto(updatedUser);
  }
}
