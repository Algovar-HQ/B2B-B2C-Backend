import { forwardRef, HttpStatus, Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { type Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { type Readable } from 'node:stream';
import { AppConfigService } from '../../common/config/app-config.service';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { PrismaService } from '../../database/prisma.service';
import { AuthCacheService } from '../../redis/auth-cache.service';
import { AuditLogService } from '../audit/audit-log.service';
import { OtpService } from '../auth/otp.service';
import { type UploadedDocumentFile } from '../documents/dto/document.dto';
import { StorageService } from '../documents/storage/storage.interface';
import {
  GLOBAL_IMAGE_MAX_FILE_BYTES,
  prepareUploadedImage,
} from '../documents/utils/file-validation.util';
import {
  type DeactivateAccountResponseDto,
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
    @Optional() private readonly storage?: StorageService,
    @Optional() private readonly config?: AppConfigService,
    @Optional()
    @Inject(forwardRef(() => OtpService))
    private readonly otpService?: OtpService,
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
      referral_code: user.referralCode ?? null,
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
      select: { id: true, phone: true, avatarUrl: true },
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

    await this.validateProfileReferences(input);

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

    if (input.avatar_url !== undefined && existing.avatarUrl !== input.avatar_url) {
      await this.deleteLocalAvatarIfManaged(existing.avatarUrl);
    }

    await this.authCache?.invalidateUser(rawUserId);
    this.logger.log(`Updated profile for user ${rawUserId}`);
    return this.toProfileDto(updated);
  }

  async uploadAvatar(
    rawUserId: string,
    file: UploadedDocumentFile | undefined,
  ): Promise<UserProfileDto> {
    if (!this.storage) {
      throw new AppException({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        code: ErrorCode.SERVICE_UNAVAILABLE,
        message: 'Avatar storage service is unavailable',
      });
    }

    const userId = this.parseUserId(rawUserId);
    const existing = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, isActive: true, avatarUrl: true },
    });

    if (!existing || !existing.isActive) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'User account is unavailable',
      });
    }

    const validated = await prepareUploadedImage(file, GLOBAL_IMAGE_MAX_FILE_BYTES, {
      maxWidth: 512,
      maxHeight: 512,
      quality: 82,
    });
    const fileName = `${randomUUID()}${validated.extension}`;
    const storageKey = `avatars/users/${rawUserId}/${fileName}`;
    const apiPrefix = this.config?.apiPrefix ?? 'api/v1';
    const avatarUrl = `/${apiPrefix}/users/avatars/${rawUserId}/${fileName}`;

    await this.storage.putObject(storageKey, validated.buffer);

    let updated: UserWithAccess;
    try {
      updated = await this.prisma.user.update({
        where: { id: userId },
        data: { avatarUrl },
        include: userWithAccessInclude,
      });
    } catch (error) {
      await this.storage.deleteObject(storageKey).catch(() => undefined);
      throw error;
    }

    await this.deleteLocalAvatarIfManaged(existing.avatarUrl, storageKey);
    await this.authCache?.invalidateUser(rawUserId);
    await this.auditLog?.record({
      actorUserId: userId,
      action: 'USER_AVATAR_UPDATED',
      entityType: 'user',
      entityId: rawUserId,
      newValues: { mime_type: validated.mimeType, size_bytes: validated.sizeBytes },
    });

    this.logger.log(`Uploaded avatar for user ${rawUserId} (${validated.mimeType})`);
    return this.toProfileDto(updated);
  }

  async deleteAvatar(rawUserId: string): Promise<UserProfileDto> {
    const userId = this.parseUserId(rawUserId);
    const existing = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, isActive: true, avatarUrl: true },
    });

    if (!existing || !existing.isActive) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'User account is unavailable',
      });
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: { avatarUrl: null },
      include: userWithAccessInclude,
    });

    await this.deleteLocalAvatarIfManaged(existing.avatarUrl);
    await this.authCache?.invalidateUser(rawUserId);
    await this.auditLog?.record({
      actorUserId: userId,
      action: 'USER_AVATAR_DELETED',
      entityType: 'user',
      entityId: rawUserId,
    });

    this.logger.log(`Removed avatar for user ${rawUserId}`);
    return this.toProfileDto(updated);
  }

  async getAvatarFile(
    rawUserId: string,
    fileName: string,
  ): Promise<{ stream: Readable; mimeType: string }> {
    if (!this.storage) {
      throw new AppException({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        code: ErrorCode.SERVICE_UNAVAILABLE,
        message: 'Avatar storage service is unavailable',
      });
    }

    this.parseUserId(rawUserId);
    const match = /^[0-9a-f-]{36}\.(jpg|png|webp)$/.exec(fileName);
    if (!match) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Invalid avatar file name',
      });
    }

    const mimeType =
      match[1] === 'png' ? 'image/png' : match[1] === 'webp' ? 'image/webp' : 'image/jpeg';
    const stream = await this.storage.getObjectStream(`avatars/users/${rawUserId}/${fileName}`);
    return { stream, mimeType };
  }

  private async deleteLocalAvatarIfManaged(
    avatarUrl: string | null | undefined,
    keepStorageKey?: string,
  ): Promise<void> {
    if (!avatarUrl || !this.storage) {
      return;
    }

    const apiPrefix = this.config?.apiPrefix ?? 'api/v1';
    const expectedPrefix = `/${apiPrefix}/users/avatars/`;
    if (!avatarUrl.startsWith(expectedPrefix)) {
      return;
    }

    const suffix = avatarUrl.slice(expectedPrefix.length);
    const parts = suffix.split('/');
    if (
      parts.length !== 2 ||
      !/^\d+$/.test(parts[0]) ||
      !/^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(parts[1])
    ) {
      return;
    }

    const storageKey = `avatars/users/${parts[0]}/${parts[1]}`;
    if (keepStorageKey && storageKey === keepStorageKey) {
      return;
    }

    await this.storage.deleteObject(storageKey).catch(() => undefined);
  }

  async listUsers(query: ListUsersQuery): Promise<PaginatedUsersResponseDto> {
    const { page, limit, search, is_active: isActive, role } = query;
    const skip = (page - 1) * limit;

    const conditions: Prisma.UserWhereInput[] = [];
    if (search) {
      conditions.push({
        OR: [
          { email: { contains: search, mode: 'insensitive' } },
          { fullName: { contains: search, mode: 'insensitive' } },
          { phone: { contains: search, mode: 'insensitive' } },
        ],
      });
    }
    if (isActive !== undefined) {
      conditions.push({ isActive });
    }
    if (role) {
      conditions.push({
        OR: [
          { userRoles: { some: { role: { code: role } } } },
          { platformStaff: { is: { status: 'active', role: { code: role } } } },
        ],
      });
    }

    const where: Prisma.UserWhereInput =
      conditions.length === 0 ? {} : conditions.length === 1 ? conditions[0] : { AND: conditions };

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
    rawActorId?: string,
    actorRoles: string[] = [],
  ): Promise<UserProfileDto> {
    const userId = this.parseUserId(rawUserId);
    const actorUserId = rawActorId ? this.parseUserId(rawActorId) : undefined;
    const uniqueCodes = Array.from(new Set(roleCodes));
    const actorIsSuperAdmin = actorRoles.includes('super_admin');

    const updatedUser = await this.prisma.$transaction(async (tx) => {
      const targetUser = await tx.user.findUnique({
        where: { id: userId },
        include: userWithAccessInclude,
      });

      if (!targetUser) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'User not found',
        });
      }

      const targetRoles = this.toProfileDto(targetUser).roles;
      if (
        !actorIsSuperAdmin &&
        (uniqueCodes.includes('super_admin') || targetRoles.includes('super_admin'))
      ) {
        throw new AppException({
          statusCode: HttpStatus.FORBIDDEN,
          code: ErrorCode.FORBIDDEN,
          message: 'Only super_admin can assign or modify the super_admin role',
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
      actorUserId,
      action: 'USER_ROLES_UPDATED',
      entityType: 'user',
      entityId: rawUserId,
      newValues: { roles: uniqueCodes, scope: scope ?? null },
    });
    this.logger.log(`Assigned roles [${uniqueCodes.join(', ')}] to user ${rawUserId}`);
    return this.toProfileDto(updatedUser);
  }

  async updateUserStatus(
    rawUserId: string,
    isActive: boolean,
    rawActorId?: string,
    actorRoles: string[] = [],
  ): Promise<UserProfileDto> {
    const userId = this.parseUserId(rawUserId);
    const actorUserId = rawActorId ? this.parseUserId(rawActorId) : undefined;

    if (actorUserId !== undefined && actorUserId === userId && !isActive) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Administrators cannot deactivate their own account via admin status update',
      });
    }

    const { updatedUser, revokedSessionIds } = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.user.findUnique({
        where: { id: userId },
        include: userWithAccessInclude,
      });

      if (!existing) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'User not found',
        });
      }

      const targetRoles = this.toProfileDto(existing).roles;
      if (targetRoles.includes('super_admin') && !actorRoles.includes('super_admin')) {
        throw new AppException({
          statusCode: HttpStatus.FORBIDDEN,
          code: ErrorCode.FORBIDDEN,
          message: 'Only super_admin can change the status of a super_admin user',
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
      actorUserId,
      action: 'USER_STATUS_UPDATED',
      entityType: 'user',
      entityId: rawUserId,
      newValues: { is_active: isActive },
    });

    this.logger.log(`Updated status for user ${rawUserId} -> is_active=${isActive}`);
    return this.toProfileDto(updatedUser);
  }

  async deactivateSelf(rawUserId: string): Promise<DeactivateAccountResponseDto> {
    const userId = this.parseUserId(rawUserId);

    const revokedSessionIds = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.user.findUnique({
        where: { id: userId },
        include: userWithAccessInclude,
      });

      if (!existing || !existing.isActive) {
        throw new AppException({
          statusCode: HttpStatus.UNAUTHORIZED,
          code: ErrorCode.UNAUTHORIZED,
          message: 'User account is unavailable',
        });
      }

      const roles = this.toProfileDto(existing).roles;
      if (roles.includes('super_admin')) {
        const activeSuperAdmins = await tx.user.count({
          where: {
            isActive: true,
            OR: [
              { userRoles: { some: { role: { code: 'super_admin' } } } },
              { platformStaff: { is: { status: 'active', role: { code: 'super_admin' } } } },
            ],
          },
        });
        if (activeSuperAdmins <= 1) {
          throw new AppException({
            statusCode: HttpStatus.BAD_REQUEST,
            code: ErrorCode.BAD_REQUEST,
            message: 'Cannot deactivate the last active super_admin account',
          });
        }
      }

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
            revokedReason: 'SELF_DEACTIVATED',
          },
        });
      }

      await tx.user.update({
        where: { id: userId },
        data: { isActive: false },
      });

      return sessionIds;
    });

    await this.authCache?.invalidateUser(rawUserId);
    if (revokedSessionIds.length > 0) {
      await this.authCache?.markSessionsRevoked(revokedSessionIds);
    }
    await this.auditLog?.record({
      actorUserId: userId,
      action: 'USER_SELF_DEACTIVATED',
      entityType: 'user',
      entityId: rawUserId,
    });

    this.logger.log(`User ${rawUserId} deactivated their own account`);
    return {
      success: true,
      message: 'Account deactivated successfully',
    };
  }

  private async validateProfileReferences(input: UpdateProfileInput): Promise<void> {
    if (input.locale !== undefined) {
      const locale = await this.prisma.locale.findUnique({
        where: { code: input.locale },
        select: { code: true, isActive: true },
      });
      if (!locale || !locale.isActive) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: `Invalid or inactive locale: ${input.locale}`,
        });
      }
    }

    const countryCodesToCheck = Array.from(
      new Set(
        [input.country_code, input.phone_country_code].filter(
          (code): code is string => typeof code === 'string' && code.length > 0,
        ),
      ),
    );

    for (const code of countryCodesToCheck) {
      const country = await this.prisma.country.findUnique({
        where: { code },
        select: { code: true, isActive: true },
      });
      if (!country || !country.isActive) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: `Invalid or inactive country code: ${code}`,
        });
      }
    }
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

  async sendVerificationEmail(rawUserId: string, rawActorId: string): Promise<{ message: string }> {
    const userId = this.parseUserId(rawUserId);
    const actorId = BigInt(rawActorId);

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        emailVerifiedAt: true,
        isActive: true,
        deletedAt: true,
      },
    });

    if (!user || user.deletedAt) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'User not found',
      });
    }

    if (!user.email) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'User does not have an email address',
      });
    }

    if (user.emailVerifiedAt) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'User email is already verified',
      });
    }

    if (!this.otpService) {
      throw new AppException({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        code: ErrorCode.INTERNAL_SERVER_ERROR,
        message: 'Email verification service is unavailable',
      });
    }

    await this.otpService.issueAndSendOtp({
      userId: user.id,
      channel: 'email',
      purpose: 'verify_email',
      identifier: user.email,
      ipAddress: null,
    });

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'ADMIN_VERIFICATION_EMAIL_SENT',
      entityType: 'user',
      entityId: rawUserId,
      newValues: { email: user.email },
    });

    this.logger.log(`Sent verification email to user ${rawUserId} by admin ${rawActorId}`);
    return { message: 'Verification email sent successfully' };
  }

  async sendPasswordResetEmail(
    rawUserId: string,
    rawActorId: string,
  ): Promise<{ message: string }> {
    const userId = this.parseUserId(rawUserId);
    const actorId = BigInt(rawActorId);

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        isActive: true,
        deletedAt: true,
      },
    });

    if (!user || user.deletedAt) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'User not found',
      });
    }

    if (!user.isActive) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Cannot send password reset to an inactive account',
      });
    }

    if (!user.email) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'User does not have an email address',
      });
    }

    if (!this.otpService) {
      throw new AppException({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        code: ErrorCode.INTERNAL_SERVER_ERROR,
        message: 'Password reset service is unavailable',
      });
    }

    await this.otpService.issueAndSendOtp({
      userId: user.id,
      channel: 'email',
      purpose: 'password_reset',
      identifier: user.email,
      ipAddress: null,
    });

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'ADMIN_PASSWORD_RESET_EMAIL_SENT',
      entityType: 'user',
      entityId: rawUserId,
      newValues: { email: user.email },
    });

    this.logger.log(`Sent password reset email to user ${rawUserId} by admin ${rawActorId}`);
    return { message: 'Password reset email sent successfully' };
  }
}
