import { type CanActivate, type ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { type Request } from 'express';
import { AppException } from '../../../common/errors/app.exception';
import { ErrorCode } from '../../../common/errors/error-codes';
import { type AuthenticatedUser } from '../../../common/types/auth-user.type';
import { PrismaService } from '../../../database/prisma.service';
import {
  type ActivePlatformStaff,
  REQUIRE_STAFF_MFA_KEY,
} from '../decorators/require-staff-mfa.decorator';

interface RequestWithPlatformStaff extends Request {
  user?: AuthenticatedUser;
  platformStaff?: ActivePlatformStaff;
}

@Injectable()
export class PlatformStaffGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RequestWithPlatformStaff>();
    const user = request.user;

    if (!user) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'Authentication required',
      });
    }

    if (!/^\d+$/.test(user.id)) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'Invalid authenticated user',
      });
    }

    const staff = await this.prisma.platformStaff.findUnique({
      where: { userId: BigInt(user.id) },
      include: {
        role: {
          include: {
            rolePermissions: {
              include: { permission: true },
            },
          },
        },
        user: {
          select: {
            isActive: true,
            mfaEnabled: true,
          },
        },
      },
    });

    if (!staff || staff.status !== 'active' || !staff.user.isActive) {
      throw new AppException({
        statusCode: HttpStatus.FORBIDDEN,
        code: ErrorCode.FORBIDDEN,
        message: 'Active platform staff membership is required',
      });
    }

    const requireMfa = this.reflector.getAllAndOverride<boolean>(REQUIRE_STAFF_MFA_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (requireMfa && !staff.user.mfaEnabled) {
      throw new AppException({
        statusCode: HttpStatus.FORBIDDEN,
        code: ErrorCode.FORBIDDEN,
        message: 'MFA must be enabled for platform staff to access this resource',
      });
    }

    request.platformStaff = {
      userId: staff.userId.toString(),
      roleCode: staff.role.code,
      roleName: staff.role.name,
      roleScope: staff.roleScope,
      status: staff.status,
      mfaEnabled: staff.user.mfaEnabled,
      permissions: staff.role.rolePermissions.map((rp) => rp.permission.code),
    };

    return true;
  }
}
