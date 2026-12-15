import {
  type CanActivate,
  type ExecutionContext,
  HttpStatus,
  Injectable,
  Optional,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { type Request } from 'express';
import { AppConfigService } from '../../../common/config/app-config.service';
import { IS_OPTIONAL_AUTH_KEY } from '../../../common/decorators/optional-auth.decorator';
import { IS_PUBLIC_KEY } from '../../../common/decorators/public.decorator';
import { AppException } from '../../../common/errors/app.exception';
import { ErrorCode } from '../../../common/errors/error-codes';
import {
  type AuthenticatedUser,
  type JwtAccessPayload,
} from '../../../common/types/auth-user.type';
import { PrismaService } from '../../../database/prisma.service';
import { AuthCacheService, type CachedUserSnapshot } from '../../../redis/auth-cache.service';
import { UsersService } from '../../users/users.service';

interface RequestWithUser extends Request {
  user?: AuthenticatedUser;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    private readonly config: AppConfigService,
    private readonly prisma: PrismaService,
    private readonly usersService: UsersService,
    @Optional() private readonly authCache?: AuthCacheService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const isOptionalAuth = this.reflector.getAllAndOverride<boolean>(IS_OPTIONAL_AUTH_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic && !isOptionalAuth) {
      return true;
    }

    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const token = this.extractBearerToken(request);

    if (!token) {
      if (isOptionalAuth) {
        return true;
      }
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'Authentication required',
      });
    }

    try {
      const payload = await this.jwtService.verifyAsync<JwtAccessPayload>(token, {
        secret: this.config.jwtAccessSecret,
        issuer: this.config.jwtIssuer,
        audience: this.config.jwtAudience,
      });

      if (payload.type !== 'access' || !payload.sub || !payload.sessionId) {
        throw new AppException({
          statusCode: HttpStatus.UNAUTHORIZED,
          code: ErrorCode.UNAUTHORIZED,
          message: 'Invalid access token',
        });
      }

      if (!/^\d+$/.test(payload.sessionId) || !/^\d+$/.test(payload.sub)) {
        throw new AppException({
          statusCode: HttpStatus.UNAUTHORIZED,
          code: ErrorCode.UNAUTHORIZED,
          message: 'Invalid access token',
        });
      }

      await this.ensureActiveSession(payload.sessionId, payload.sub);
      const userSnapshot = await this.resolveActiveUser(payload.sub);

      request.user = {
        id: payload.sub,
        email: payload.email,
        fullName: userSnapshot.fullName,
        sessionId: payload.sessionId,
        roles: userSnapshot.roles,
        permissions: userSnapshot.permissions,
      };

      return true;
    } catch (error) {
      if (isOptionalAuth) {
        request.user = undefined;
        return true;
      }

      if (error instanceof AppException) {
        throw error;
      }

      const isExpired = error instanceof Error && error.name === 'TokenExpiredError';
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: isExpired ? ErrorCode.TOKEN_EXPIRED : ErrorCode.UNAUTHORIZED,
        message: isExpired ? 'Access token expired' : 'Invalid access token',
      });
    }
  }

  private async ensureActiveSession(sessionId: string, userId: string): Promise<void> {
    const cached = await this.authCache?.getSession(sessionId);
    if (cached) {
      if (!cached.active || cached.userId !== userId || cached.expiresAtMs <= Date.now()) {
        throw new AppException({
          statusCode: HttpStatus.UNAUTHORIZED,
          code: ErrorCode.UNAUTHORIZED,
          message: 'Session has been revoked or expired',
        });
      }
      return;
    }

    const session = await this.prisma.userSession.findUnique({
      where: { id: BigInt(sessionId) },
      select: {
        userId: true,
        revokedAt: true,
        expiresAt: true,
      },
    });

    if (
      !session ||
      session.userId.toString() !== userId ||
      session.revokedAt !== null ||
      session.expiresAt <= new Date()
    ) {
      await this.authCache?.markSessionRevoked(sessionId);
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'Session has been revoked or expired',
      });
    }

    await this.authCache?.setSessionActive(sessionId, userId, session.expiresAt);
  }

  private async resolveActiveUser(userId: string): Promise<CachedUserSnapshot> {
    const cached = await this.authCache?.getUser(userId);
    if (cached) {
      if (!cached.isActive) {
        throw new AppException({
          statusCode: HttpStatus.UNAUTHORIZED,
          code: ErrorCode.UNAUTHORIZED,
          message: 'User account is disabled',
        });
      }
      return cached;
    }

    const authUser = await this.usersService.findAuthUserById(BigInt(userId));
    if (!authUser) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'User account is unavailable',
      });
    }

    const snapshot: CachedUserSnapshot = {
      isActive: authUser.isActive,
      fullName: authUser.fullName,
      roles: authUser.profile.roles,
      permissions: authUser.profile.permissions,
    };

    await this.authCache?.setUser(userId, snapshot);

    if (!snapshot.isActive) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'User account is disabled',
      });
    }

    return snapshot;
  }

  private extractBearerToken(request: Request): string | null {
    const header = request.headers.authorization;
    if (!header) {
      return null;
    }
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) {
      return null;
    }
    return token.trim();
  }
}
