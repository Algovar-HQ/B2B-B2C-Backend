import { HttpStatus, Injectable, Logger, Optional } from '@nestjs/common';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { PrismaService } from '../../database/prisma.service';
import { AuditLogService } from '../audit/audit-log.service';
import { type UploadedDocumentFile } from '../documents/dto/document.dto';
import { type UserProfileDto } from '../users/dto/user.dto';
import { UsersService } from '../users/users.service';
import {
  type AdminProfileDto,
  type AdminSecurityStatusDto,
  type UpdateAdminProfileInput,
} from './dto/admin-profile.dto';

@Injectable()
export class AdminProfileService {
  private readonly logger = new Logger(AdminProfileService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly usersService: UsersService,
    @Optional() private readonly auditLog?: AuditLogService,
  ) {}

  async getProfile(rawUserId: string): Promise<AdminProfileDto> {
    const profile = await this.usersService.getProfile(rawUserId);
    return this.attachStaffMetadata(rawUserId, profile);
  }

  async updateProfile(rawUserId: string, input: UpdateAdminProfileInput): Promise<AdminProfileDto> {
    const updatedProfile = await this.usersService.updateProfile(rawUserId, input);

    await this.auditLog?.record({
      actorUserId: this.usersService.parseUserId(rawUserId),
      action: 'ADMIN_PROFILE_UPDATED',
      entityType: 'user',
      entityId: rawUserId,
      newValues: input,
    });

    this.logger.log(`Admin profile updated for user ${rawUserId}`);
    return this.attachStaffMetadata(rawUserId, updatedProfile);
  }

  async uploadAvatar(
    rawUserId: string,
    file: UploadedDocumentFile | undefined,
  ): Promise<AdminProfileDto> {
    const updatedProfile = await this.usersService.uploadAvatar(rawUserId, file);
    return this.attachStaffMetadata(rawUserId, updatedProfile);
  }

  async deleteAvatar(rawUserId: string): Promise<AdminProfileDto> {
    const updatedProfile = await this.usersService.deleteAvatar(rawUserId);
    return this.attachStaffMetadata(rawUserId, updatedProfile);
  }

  async getSecurityStatus(rawUserId: string): Promise<AdminSecurityStatusDto> {
    const userId = this.usersService.parseUserId(rawUserId);

    const [staff, user, activeSessionsCount] = await Promise.all([
      this.prisma.platformStaff.findUnique({
        where: { userId },
        include: { role: true },
      }),
      this.prisma.user.findUnique({
        where: { id: userId },
        select: {
          mfaEnabled: true,
          passwordChangedAt: true,
          lastLoginAt: true,
        },
      }),
      this.prisma.userSession.count({
        where: {
          userId,
          revokedAt: null,
          expiresAt: { gt: new Date() },
        },
      }),
    ]);

    if (!staff || !user) {
      throw new AppException({
        statusCode: HttpStatus.FORBIDDEN,
        code: ErrorCode.FORBIDDEN,
        message: 'Active platform staff membership is required',
      });
    }

    return {
      user_id: rawUserId,
      staff_role_code: staff.role.code,
      staff_status: staff.status,
      mfa_enabled: user.mfaEnabled,
      active_sessions_count: activeSessionsCount,
      password_changed_at: user.passwordChangedAt ? user.passwordChangedAt.toISOString() : null,
      last_login_at: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
    };
  }

  private async attachStaffMetadata(
    rawUserId: string,
    profile: UserProfileDto,
  ): Promise<AdminProfileDto> {
    const userId = this.usersService.parseUserId(rawUserId);
    const staff = await this.prisma.platformStaff.findUnique({
      where: { userId },
      include: { role: true },
    });

    if (!staff) {
      throw new AppException({
        statusCode: HttpStatus.FORBIDDEN,
        code: ErrorCode.FORBIDDEN,
        message: 'Active platform staff membership is required',
      });
    }

    return {
      ...profile,
      staff_role_code: staff.role.code,
      staff_role_name: staff.role.name,
      staff_status: staff.status,
      staff_created_at: staff.createdAt.toISOString(),
      staff_updated_at: staff.updatedAt.toISOString(),
    };
  }
}
