import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { type Prisma } from '@prisma/client';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { PrismaService } from '../../database/prisma.service';
import {
  type ListUsersQuery,
  type PaginatedUsersResponseDto,
  type UpdateProfileInput,
  type UserProfileDto,
} from './dto/user.dto';

const userWithAccessInclude = {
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
  profile: UserProfileDto;
}

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(private readonly prisma: PrismaService) {}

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
      full_name: user.fullName,
      avatar_url: user.avatarUrl,
      locale: user.locale,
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

    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      passwordHash: user.passwordHash,
      isActive: user.isActive,
      profile: this.toProfileDto(user),
    };
  }

  async findAuthUserById(userId: bigint): Promise<AuthUserRecord | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: userWithAccessInclude,
    });

    if (!user) {
      return null;
    }

    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      passwordHash: user.passwordHash,
      isActive: user.isActive,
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
      select: { id: true },
    });

    if (!existing) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'User not found',
      });
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(input.full_name !== undefined ? { fullName: input.full_name } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.avatar_url !== undefined ? { avatarUrl: input.avatar_url } : {}),
        ...(input.locale !== undefined ? { locale: input.locale } : {}),
        ...(input.marketing_opt_in !== undefined ? { marketingOptIn: input.marketing_opt_in } : {}),
      },
      include: userWithAccessInclude,
    });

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

  async assignRoles(rawUserId: string, roleCodes: string[]): Promise<UserProfileDto> {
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
        where: { code: { in: uniqueCodes } },
      });

      if (foundRoles.length !== uniqueCodes.length) {
        const foundCodes = new Set(foundRoles.map((r) => r.code));
        const missing = uniqueCodes.filter((code) => !foundCodes.has(code));
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: `Unknown role codes: ${missing.join(', ')}`,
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

    this.logger.log(`Assigned roles [${uniqueCodes.join(', ')}] to user ${rawUserId}`);
    return this.toProfileDto(updatedUser);
  }
}
