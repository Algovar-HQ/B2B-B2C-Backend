import { type CanActivate, type ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { type Request } from 'express';
import { AppException } from '../../../common/errors/app.exception';
import { ErrorCode } from '../../../common/errors/error-codes';
import { type AuthenticatedUser } from '../../../common/types/auth-user.type';
import { PrismaService } from '../../../database/prisma.service';
import {
  ALLOW_PLATFORM_ADMIN_KEY,
  ORG_PERMISSIONS_KEY,
  ORG_ROLES_KEY,
} from '../decorators/org-access.decorator';

export interface ActiveOrganizationMember {
  id: string;
  organizationId: string;
  userId: string;
  roleCode: string;
  permissions: string[];
  branchId: string | null;
}

interface RequestWithOrgMember extends Request {
  user?: AuthenticatedUser;
  organizationMember?: ActiveOrganizationMember;
}

@Injectable()
export class OrganizationMemberGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RequestWithOrgMember>();
    const user = request.user;

    if (!user) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'Authentication required',
      });
    }

    const rawOrgId = request.params?.id;
    if (typeof rawOrgId !== 'string' || !/^\d+$/.test(rawOrgId)) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Invalid organization ID format',
      });
    }

    const allowPlatformAdmin = this.reflector.getAllAndOverride<boolean>(ALLOW_PLATFORM_ADMIN_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (
      allowPlatformAdmin &&
      (user.roles.includes('super_admin') || user.roles.includes('platform_admin'))
    ) {
      return true;
    }

    const organizationId = BigInt(rawOrgId);
    const userId = BigInt(user.id);

    const member = await this.prisma.organizationMember.findUnique({
      where: {
        organizationId_userId: {
          organizationId,
          userId,
        },
      },
      include: {
        role: {
          include: {
            rolePermissions: {
              include: { permission: true },
            },
          },
        },
      },
    });

    if (!member || member.status !== 'active') {
      throw new AppException({
        statusCode: HttpStatus.FORBIDDEN,
        code: ErrorCode.FORBIDDEN,
        message: 'You are not an active member of this organization',
      });
    }

    const memberPermissions = member.role.rolePermissions.map((rp) => rp.permission.code);
    const requiredRoles = this.reflector.getAllAndOverride<string[]>(ORG_ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (requiredRoles && requiredRoles.length > 0 && !requiredRoles.includes(member.role.code)) {
      throw new AppException({
        statusCode: HttpStatus.FORBIDDEN,
        code: ErrorCode.FORBIDDEN,
        message: 'You do not have the required organization role',
      });
    }

    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(ORG_PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (
      requiredPermissions &&
      requiredPermissions.length > 0 &&
      !requiredPermissions.every((perm) => memberPermissions.includes(perm))
    ) {
      throw new AppException({
        statusCode: HttpStatus.FORBIDDEN,
        code: ErrorCode.FORBIDDEN,
        message: 'Missing required organization permissions',
      });
    }

    request.organizationMember = {
      id: member.id.toString(),
      organizationId: member.organizationId.toString(),
      userId: member.userId.toString(),
      roleCode: member.role.code,
      permissions: memberPermissions,
      branchId: member.branchId ? member.branchId.toString() : null,
    };

    return true;
  }
}
