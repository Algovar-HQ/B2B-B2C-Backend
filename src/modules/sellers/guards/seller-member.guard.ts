import { type CanActivate, type ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { type Request } from 'express';
import { AppException } from '../../../common/errors/app.exception';
import { ErrorCode } from '../../../common/errors/error-codes';
import { type AuthenticatedUser } from '../../../common/types/auth-user.type';
import { PrismaService } from '../../../database/prisma.service';
import {
  ALLOW_PLATFORM_ADMIN_SELLER_KEY,
  SELLER_PERMISSIONS_KEY,
  SELLER_ROLES_KEY,
} from '../decorators/seller-access.decorator';

export interface ActiveSellerMember {
  id: string;
  sellerId: string;
  userId: string;
  roleCode: string;
  permissions: string[];
}

interface RequestWithSellerMember extends Request {
  user?: AuthenticatedUser;
  sellerMember?: ActiveSellerMember;
}

@Injectable()
export class SellerMemberGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RequestWithSellerMember>();
    const user = request.user;

    if (!user) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'Authentication required',
      });
    }

    const rawSellerId = request.params?.id;
    if (typeof rawSellerId !== 'string' || !/^\d+$/.test(rawSellerId)) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Invalid seller ID format',
      });
    }

    const allowPlatformAdmin = this.reflector.getAllAndOverride<boolean>(
      ALLOW_PLATFORM_ADMIN_SELLER_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (
      allowPlatformAdmin &&
      (user.roles.includes('super_admin') || user.roles.includes('platform_admin'))
    ) {
      return true;
    }

    const sellerId = BigInt(rawSellerId);
    const userId = BigInt(user.id);

    const member = await this.prisma.sellerMember.findUnique({
      where: {
        sellerId_userId: {
          sellerId,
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
        message: 'You are not an active member of this seller store',
      });
    }

    const memberPermissions = member.role.rolePermissions.map((rp) => rp.permission.code);
    const requiredRoles = this.reflector.getAllAndOverride<string[]>(SELLER_ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (requiredRoles && requiredRoles.length > 0 && !requiredRoles.includes(member.role.code)) {
      throw new AppException({
        statusCode: HttpStatus.FORBIDDEN,
        code: ErrorCode.FORBIDDEN,
        message: 'You do not have the required seller role',
      });
    }

    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(SELLER_PERMISSIONS_KEY, [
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
        message: 'Missing required seller permissions',
      });
    }

    request.sellerMember = {
      id: member.id.toString(),
      sellerId: member.sellerId.toString(),
      userId: member.userId.toString(),
      roleCode: member.role.code,
      permissions: memberPermissions,
    };

    return true;
  }
}
