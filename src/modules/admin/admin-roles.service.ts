import { HttpStatus, Injectable, Logger, Optional } from '@nestjs/common';
import { type Prisma } from '@prisma/client';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { PrismaService } from '../../database/prisma.service';
import { AuthCacheService } from '../../redis/auth-cache.service';
import { AuditLogService } from '../audit/audit-log.service';
import {
  type AdminPermissionDto,
  type AdminRoleDto,
  type CreateAdminRoleInput,
  type DeleteRoleResponseDto,
  type ListAdminPermissionsQuery,
  type ListAdminRolesQuery,
  type UpdateAdminRoleInput,
} from './dto/admin-roles.dto';

const roleWithPermissionsInclude = {
  rolePermissions: {
    include: {
      permission: true,
    },
  },
} satisfies Prisma.RoleInclude;

type RoleWithPermissions = Prisma.RoleGetPayload<{
  include: typeof roleWithPermissionsInclude;
}>;

@Injectable()
export class AdminRolesService {
  private readonly logger = new Logger(AdminRolesService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly authCache?: AuthCacheService,
    @Optional() private readonly auditLog?: AuditLogService,
  ) {}

  parseRoleId(rawId: string): bigint {
    if (!/^\d+$/.test(rawId)) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Invalid role ID format',
      });
    }
    return BigInt(rawId);
  }

  private toRoleDto(role: RoleWithPermissions): AdminRoleDto {
    return {
      id: role.id.toString(),
      scope: role.scope,
      code: role.code,
      name: role.name,
      description: role.description ?? null,
      is_system: role.isSystem,
      permissions: role.rolePermissions.map((rp) => rp.permission.code).sort(),
      created_at: role.createdAt.toISOString(),
      updated_at: role.updatedAt.toISOString(),
    };
  }

  async listPermissions(query: ListAdminPermissionsQuery): Promise<AdminPermissionDto[]> {
    const scope = query.scope ?? 'platform';
    const where: Prisma.PermissionWhereInput = {
      allowedScopes: { has: scope },
      ...(query.search
        ? {
            OR: [
              { code: { contains: query.search, mode: 'insensitive' } },
              { description: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const permissions = await this.prisma.permission.findMany({
      where,
      orderBy: { code: 'asc' },
    });

    return permissions.map((perm) => ({
      id: perm.id.toString(),
      code: perm.code,
      description: perm.description,
      allowed_scopes: perm.allowedScopes,
      created_at: perm.createdAt.toISOString(),
    }));
  }

  async listRoles(query: ListAdminRolesQuery): Promise<AdminRoleDto[]> {
    const conditions: Prisma.RoleWhereInput[] = [{ scope: query.scope ?? 'platform' }];
    if (query.search) {
      conditions.push({
        OR: [
          { code: { contains: query.search, mode: 'insensitive' } },
          { name: { contains: query.search, mode: 'insensitive' } },
        ],
      });
    }

    const where: Prisma.RoleWhereInput =
      conditions.length === 0 ? {} : conditions.length === 1 ? conditions[0] : { AND: conditions };

    const roles = await this.prisma.role.findMany({
      where,
      include: roleWithPermissionsInclude,
      orderBy: [{ scope: 'asc' }, { code: 'asc' }],
    });

    return roles.map((role) => this.toRoleDto(role));
  }

  async getRole(rawId: string): Promise<AdminRoleDto> {
    const roleId = this.parseRoleId(rawId);
    const role = await this.prisma.role.findUnique({
      where: { id: roleId },
      include: roleWithPermissionsInclude,
    });

    if (!role) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Role not found',
      });
    }

    return this.toRoleDto(role);
  }

  async createRole(rawActorId: string, input: CreateAdminRoleInput): Promise<AdminRoleDto> {
    const actorUserId = BigInt(rawActorId);
    const scope = input.scope ?? 'platform';
    const uniquePermCodes = Array.from(new Set(input.permission_codes ?? []));

    const created = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.role.findUnique({
        where: { scope_code: { scope, code: input.code } },
      });

      if (existing) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: `Role "${input.code}" already exists in scope "${scope}"`,
        });
      }

      const permissions = await this.resolvePermissionsOrThrow(tx, uniquePermCodes, scope);

      const role = await tx.role.create({
        data: {
          scope,
          code: input.code,
          name: input.name,
          description: input.description ?? null,
          isSystem: false,
        },
      });

      if (permissions.length > 0) {
        await tx.rolePermission.createMany({
          data: permissions.map((perm) => ({
            roleId: role.id,
            permissionId: perm.id,
          })),
        });
      }

      return tx.role.findUniqueOrThrow({
        where: { id: role.id },
        include: roleWithPermissionsInclude,
      });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_ROLE_CREATED',
      entityType: 'role',
      entityId: created.id.toString(),
      newValues: {
        scope: created.scope,
        code: created.code,
        name: created.name,
        permissions: uniquePermCodes,
      },
    });

    this.logger.log(`Created role ${created.scope}:${created.code} by user ${rawActorId}`);
    return this.toRoleDto(created);
  }

  async updateRole(
    rawRoleId: string,
    rawActorId: string,
    input: UpdateAdminRoleInput,
  ): Promise<AdminRoleDto> {
    const roleId = this.parseRoleId(rawRoleId);
    const actorUserId = BigInt(rawActorId);

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.role.findUnique({
        where: { id: roleId },
      });

      if (!existing) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Role not found',
        });
      }

      return tx.role.update({
        where: { id: roleId },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
        },
        include: roleWithPermissionsInclude,
      });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_ROLE_UPDATED',
      entityType: 'role',
      entityId: rawRoleId,
      newValues: input,
    });

    this.logger.log(`Updated role ${rawRoleId} by user ${rawActorId}`);
    return this.toRoleDto(updated);
  }

  async replaceRolePermissions(
    rawRoleId: string,
    rawActorId: string,
    permissionCodes: string[],
  ): Promise<AdminRoleDto> {
    const roleId = this.parseRoleId(rawRoleId);
    const actorUserId = BigInt(rawActorId);
    const uniquePermCodes = Array.from(new Set(permissionCodes));

    const { updatedRole, affectedUserIds } = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.role.findUnique({
        where: { id: roleId },
      });

      if (!existing) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Role not found',
        });
      }

      if (
        existing.scope === 'platform' &&
        existing.code === 'super_admin' &&
        (!uniquePermCodes.includes('roles:read') || !uniquePermCodes.includes('roles:write'))
      ) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: 'super_admin must retain roles:read and roles:write permissions',
        });
      }

      const permissions = await this.resolvePermissionsOrThrow(tx, uniquePermCodes, existing.scope);

      await tx.rolePermission.deleteMany({ where: { roleId } });
      if (permissions.length > 0) {
        await tx.rolePermission.createMany({
          data: permissions.map((perm) => ({
            roleId,
            permissionId: perm.id,
          })),
        });
      }

      const [roleWithPerms, userRoles, staffRows] = await Promise.all([
        tx.role.findUniqueOrThrow({
          where: { id: roleId },
          include: roleWithPermissionsInclude,
        }),
        tx.userRole.findMany({
          where: { roleId },
          select: { userId: true },
        }),
        tx.platformStaff.findMany({
          where: { roleId },
          select: { userId: true },
        }),
      ]);

      const userIds = Array.from(
        new Set([
          ...userRoles.map((ur) => ur.userId.toString()),
          ...staffRows.map((s) => s.userId.toString()),
        ]),
      );

      return { updatedRole: roleWithPerms, affectedUserIds: userIds };
    });

    if (this.authCache) {
      const authCache = this.authCache;
      await Promise.all(affectedUserIds.map((id) => authCache.invalidateUser(id)));
    }

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_ROLE_PERMISSIONS_UPDATED',
      entityType: 'role',
      entityId: rawRoleId,
      newValues: { permission_codes: uniquePermCodes },
    });

    this.logger.log(`Updated permissions for role ${rawRoleId} by user ${rawActorId}`);
    return this.toRoleDto(updatedRole);
  }

  async deleteRole(rawRoleId: string, rawActorId: string): Promise<DeleteRoleResponseDto> {
    const roleId = this.parseRoleId(rawRoleId);
    const actorUserId = BigInt(rawActorId);

    const deleted = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.role.findUnique({
        where: { id: roleId },
      });

      if (!existing) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Role not found',
        });
      }

      if (existing.isSystem) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: 'System roles cannot be deleted',
        });
      }

      const [userRoleCount, staffCount, sellerMemberCount, invitationCount] = await Promise.all([
        tx.userRole.count({ where: { roleId } }),
        tx.platformStaff.count({ where: { roleId } }),
        tx.sellerMember.count({ where: { roleId } }),
        tx.invitation.count({ where: { roleId } }),
      ]);

      if (userRoleCount + staffCount + sellerMemberCount + invitationCount > 0) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: 'Cannot delete role while it is assigned to users, staff, or invitations',
        });
      }

      await tx.role.delete({ where: { id: roleId } });
      return existing;
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_ROLE_DELETED',
      entityType: 'role',
      entityId: rawRoleId,
      oldValues: { scope: deleted.scope, code: deleted.code, name: deleted.name },
    });

    this.logger.log(`Deleted role ${deleted.scope}:${deleted.code} by user ${rawActorId}`);
    return { message: 'Role deleted successfully' };
  }

  private async resolvePermissionsOrThrow(
    tx: Prisma.TransactionClient,
    uniquePermCodes: string[],
    scope: string,
  ) {
    if (uniquePermCodes.length === 0) {
      return [];
    }

    const found = await tx.permission.findMany({
      where: { code: { in: uniquePermCodes } },
    });

    const foundSet = new Set(found.map((p) => p.code));
    if (foundSet.size !== uniquePermCodes.length) {
      const missing = uniquePermCodes.filter((code) => !foundSet.has(code));
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: `Unknown permission codes: ${missing.join(', ')}`,
      });
    }

    const disallowed = found.filter((p) => !p.allowedScopes.includes(scope));
    if (disallowed.length > 0) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: `Permissions not allowed for '${scope}' scope: ${disallowed.map((p) => p.code).join(', ')}`,
      });
    }

    return found;
  }
}
