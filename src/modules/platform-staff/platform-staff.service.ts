import { HttpStatus, Injectable, Logger, Optional } from '@nestjs/common';
import { type Prisma } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { type RequestClientContext } from '../../common/http/request-context.util';
import {
  findUserByInviteTarget,
  hashInvitationToken,
  parseNumericId,
  throwIfExistingInviteUser,
} from '../../common/utils/invitation.util';
import { PrismaService } from '../../database/prisma.service';
import { AuthCacheService } from '../../redis/auth-cache.service';
import { AuditLogService } from '../audit/audit-log.service';
import { AuthService } from '../auth/auth.service';
import { EmailService } from '../notifications/email.service';
import { SmsService } from '../notifications/sms.service';
import {
  type CreatePlatformInvitationInput,
  type OnboardPlatformInvitationInput,
  type OnboardPlatformInvitationResponseDto,
  type PlatformInvitationDto,
  type PlatformInvitationPreviewDto,
  type PlatformRoleCode,
  type PlatformStaffActionResponseDto,
  type PlatformStaffMemberDto,
  type UpdatePlatformStaffInput,
} from './dto/platform-staff.dto';

const PLATFORM_ROLE_DEFINITIONS: Record<PlatformRoleCode, { name: string; description: string }> = {
  super_admin: {
    name: 'Super Admin',
    description: 'Full platform administration access',
  },
  platform_admin: {
    name: 'Platform Admin',
    description: 'Platform operations and user management',
  },
};

const platformStaffInclude = {
  user: {
    select: {
      id: true,
      fullName: true,
      email: true,
      phone: true,
    },
  },
  role: {
    select: {
      id: true,
      code: true,
      name: true,
    },
  },
} satisfies Prisma.PlatformStaffInclude;

@Injectable()
export class PlatformStaffService {
  private readonly logger = new Logger(PlatformStaffService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly emailService: EmailService,
    private readonly smsService: SmsService,
    @Optional() private readonly authService?: AuthService,
    @Optional() private readonly authCache?: AuthCacheService,
    @Optional() private readonly auditLog?: AuditLogService,
  ) {}

  async createInvitation(
    rawActorId: string,
    input: CreatePlatformInvitationInput,
  ): Promise<PlatformInvitationDto> {
    const actorId = parseNumericId(rawActorId, 'user ID');
    const rawToken = randomBytes(24).toString('hex');
    const tokenHash = hashInvitationToken(rawToken);
    const expiresAt = new Date(Date.now() + input.expires_in_hours * 3600 * 1000);

    const { invitation, role } = await this.prisma.$transaction(async (tx) => {
      const existingConflict = await findUserByInviteTarget(
        tx,
        input.email ?? null,
        input.phone ?? null,
      );
      throwIfExistingInviteUser(existingConflict, 'Platform staff');

      const targetRole = await this.upsertPlatformRoleTx(tx, input.role_code);

      const createdInvite = await tx.invitation.create({
        data: {
          sellerId: null,
          roleId: targetRole.id,
          roleScope: 'platform',
          email: input.email ?? null,
          phone: input.phone ?? null,
          tokenHash,
          invitedByUserId: actorId,
          expiresAt,
        },
      });

      return { invitation: createdInvite, role: targetRole };
    });

    if (input.email) {
      await this.emailService.sendPlatformInvitationEmail(
        input.email,
        role.name,
        rawToken,
        input.expires_in_hours,
      );
    }

    if (input.phone) {
      await this.smsService.sendPlatformInvitationSms(
        input.phone,
        role.name,
        rawToken,
        input.expires_in_hours,
      );
    }

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'PLATFORM_STAFF_INVITATION_CREATED',
      entityType: 'invitation',
      entityId: invitation.id.toString(),
      newValues: { role_code: role.code },
    });

    return this.toInvitationDto(invitation, role.code);
  }

  async listInvitations(): Promise<PlatformInvitationDto[]> {
    const invitations = await this.prisma.invitation.findMany({
      where: {
        roleScope: 'platform',
        sellerId: null,
      },
      orderBy: { createdAt: 'desc' },
      include: {
        role: { select: { code: true } },
      },
    });

    return invitations.map((inv) => this.toInvitationDto(inv, inv.role.code));
  }

  async revokeInvitation(
    rawInvitationId: string,
    rawActorId: string,
  ): Promise<PlatformStaffActionResponseDto> {
    const invitationId = parseNumericId(rawInvitationId, 'invitation ID');
    const actorId = parseNumericId(rawActorId, 'user ID');

    const invitation = await this.prisma.invitation.findUnique({
      where: { id: invitationId },
      select: { id: true, roleScope: true, sellerId: true, acceptedAt: true, revokedAt: true },
    });

    if (!invitation || invitation.roleScope !== 'platform' || invitation.sellerId !== null) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Platform staff invitation not found',
      });
    }

    if (invitation.acceptedAt) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Invitation has already been accepted',
      });
    }

    if (!invitation.revokedAt) {
      await this.prisma.invitation.update({
        where: { id: invitationId },
        data: { revokedAt: new Date() },
      });
    }

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'PLATFORM_STAFF_INVITATION_REVOKED',
      entityType: 'invitation',
      entityId: rawInvitationId,
    });

    return {
      success: true,
      message: 'Platform staff invitation revoked',
    };
  }

  async previewInvitation(rawToken: string): Promise<PlatformInvitationPreviewDto> {
    const now = new Date();
    const invitation = await this.findValidPlatformInvitationOrThrow(rawToken, now);
    const conflict = await findUserByInviteTarget(this.prisma, invitation.email, invitation.phone);

    return {
      role_code: invitation.role.code,
      role_name: invitation.role.name,
      email: invitation.email,
      phone: invitation.phone,
      account_exists: conflict !== null,
      expires_at: invitation.expiresAt.toISOString(),
    };
  }

  async onboardInvitation(
    input: OnboardPlatformInvitationInput,
    context: RequestClientContext,
  ): Promise<OnboardPlatformInvitationResponseDto> {
    if (!this.authService) {
      throw new AppException({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        code: ErrorCode.SERVICE_UNAVAILABLE,
        message: 'Authentication service is unavailable',
      });
    }

    const now = new Date();
    const invitation = await this.findValidPlatformInvitationOrThrow(input.token, now);

    if (!invitation.email && !invitation.phone) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Invitation is missing a target email or phone',
      });
    }

    const passwordHash = await this.authService.hashPassword(input.password);
    const authService = this.authService;

    const result = await this.prisma.$transaction(async (tx) => {
      const existingConflict = await findUserByInviteTarget(tx, invitation.email, invitation.phone);
      throwIfExistingInviteUser(existingConflict, 'Platform staff');

      const account = await authService.createAccountWithSessionTx(tx, {
        email: invitation.email ? invitation.email.toLowerCase() : null,
        phone: invitation.phone ?? null,
        emailVerifiedAt: invitation.email ? now : null,
        phoneVerifiedAt: invitation.phone ? now : null,
        passwordHash,
        fullName: input.full_name,
        locale: input.locale ?? 'en',
        platformRoleId: invitation.roleId,
        now,
        context,
      });

      const userId = BigInt(account.user.id);

      const claimed = await tx.invitation.updateMany({
        where: {
          id: invitation.id,
          acceptedAt: null,
          revokedAt: null,
          expiresAt: { gt: now },
        },
        data: {
          acceptedAt: now,
          acceptedByUserId: userId,
        },
      });

      if (claimed.count === 0) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: 'Invitation has already been claimed',
        });
      }

      const staff = await tx.platformStaff.findUniqueOrThrow({
        where: { userId },
        include: platformStaffInclude,
      });

      return { account, staff };
    });

    await this.authService.cacheActiveSessionAndUser(
      result.account.sessionId.toString(),
      result.account.user,
      result.account.expiresAt,
    );

    await this.auditLog?.record({
      actorUserId: BigInt(result.account.user.id),
      action: 'PLATFORM_STAFF_INVITATION_ONBOARDED',
      entityType: 'invitation',
      entityId: invitation.id.toString(),
      ipAddress: context.ipAddress,
      userAgent: context.userAgent,
      requestId: context.requestId ?? null,
      newValues: { role_code: invitation.role.code },
    });

    this.logger.log(
      `Onboarded platform staff user ${result.account.user.id} (${invitation.role.code})`,
    );

    return {
      user: result.account.user,
      tokens: result.account.tokens,
      staff: this.toStaffDto(result.staff),
    };
  }

  async listStaff(): Promise<PlatformStaffMemberDto[]> {
    const members = await this.prisma.platformStaff.findMany({
      orderBy: { createdAt: 'desc' },
      include: platformStaffInclude,
    });

    return members.map((member) => this.toStaffDto(member));
  }

  async updateStaff(
    rawUserId: string,
    rawActorId: string,
    input: UpdatePlatformStaffInput,
  ): Promise<PlatformStaffMemberDto> {
    const userId = parseNumericId(rawUserId, 'user ID');
    const actorId = parseNumericId(rawActorId, 'actor ID');

    const { updated, revokedSessionIds } = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.platformStaff.findUnique({
        where: { userId },
        include: {
          role: { select: { code: true } },
        },
      });

      if (!existing) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Platform staff member not found',
        });
      }

      const isCurrentlyActiveSuperAdmin =
        existing.status === 'active' && existing.role.code === 'super_admin';
      const willLoseActiveSuperAdmin =
        (input.status !== undefined && input.status !== 'active') ||
        (input.role_code !== undefined && input.role_code !== 'super_admin');

      if (isCurrentlyActiveSuperAdmin && willLoseActiveSuperAdmin) {
        await this.ensureRemainingActiveSuperAdminTx(tx, userId);
      }

      let nextRoleId = existing.roleId;
      if (input.role_code) {
        const nextRole = await this.upsertPlatformRoleTx(tx, input.role_code);
        nextRoleId = nextRole.id;
      }

      const nextStatus = input.status ?? existing.status;
      let sessionIds: bigint[] = [];
      if (nextStatus !== 'active') {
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
              revokedReason: 'PLATFORM_STAFF_DEACTIVATED',
            },
          });
        }
      }

      const updatedStaff = await tx.platformStaff.update({
        where: { userId },
        data: {
          roleId: nextRoleId,
          ...(input.status !== undefined ? { status: input.status } : {}),
        },
        include: platformStaffInclude,
      });

      return { updated: updatedStaff, revokedSessionIds: sessionIds };
    });

    await this.authCache?.invalidateUser(rawUserId);
    if (revokedSessionIds.length > 0) {
      await this.authCache?.markSessionsRevoked(revokedSessionIds);
    }

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'PLATFORM_STAFF_UPDATED',
      entityType: 'platform_staff',
      entityId: rawUserId,
      newValues: { role_code: updated.role.code, status: updated.status },
    });

    return this.toStaffDto(updated);
  }

  async removeStaff(
    rawUserId: string,
    rawActorId: string,
  ): Promise<PlatformStaffActionResponseDto> {
    const userId = parseNumericId(rawUserId, 'user ID');
    const actorId = parseNumericId(rawActorId, 'actor ID');

    const { revokedSessionIds } = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.platformStaff.findUnique({
        where: { userId },
        include: {
          role: { select: { code: true } },
        },
      });

      if (!existing) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Platform staff member not found',
        });
      }

      if (existing.status === 'active' && existing.role.code === 'super_admin') {
        await this.ensureRemainingActiveSuperAdminTx(tx, userId);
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
            revokedReason: 'PLATFORM_STAFF_REMOVED',
          },
        });
      }

      await tx.platformStaff.delete({
        where: { userId },
      });

      return { revokedSessionIds: sessionIds };
    });

    await this.authCache?.invalidateUser(rawUserId);
    if (revokedSessionIds.length > 0) {
      await this.authCache?.markSessionsRevoked(revokedSessionIds);
    }

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'PLATFORM_STAFF_REMOVED',
      entityType: 'platform_staff',
      entityId: rawUserId,
    });

    return {
      success: true,
      message: 'Platform staff member removed',
    };
  }

  private async findValidPlatformInvitationOrThrow(rawToken: string, now: Date) {
    const tokenHash = hashInvitationToken(rawToken);
    const invitation = await this.prisma.invitation.findUnique({
      where: { tokenHash },
      include: {
        role: { select: { id: true, code: true, name: true } },
      },
    });

    if (
      !invitation ||
      invitation.roleScope !== 'platform' ||
      invitation.sellerId !== null ||
      invitation.revokedAt !== null ||
      invitation.acceptedAt !== null ||
      invitation.expiresAt <= now
    ) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Invalid, revoked, or expired invitation token',
      });
    }

    return invitation;
  }

  private async upsertPlatformRoleTx(tx: Prisma.TransactionClient, roleCode: PlatformRoleCode) {
    const definition = PLATFORM_ROLE_DEFINITIONS[roleCode];
    return tx.role.upsert({
      where: {
        scope_code: {
          scope: 'platform',
          code: roleCode,
        },
      },
      update: {},
      create: {
        scope: 'platform',
        code: roleCode,
        name: definition.name,
        description: definition.description,
        isSystem: true,
      },
    });
  }

  private async ensureRemainingActiveSuperAdminTx(
    tx: Prisma.TransactionClient,
    excludingUserId: bigint,
  ): Promise<void> {
    const remainingSuperAdmins = await tx.platformStaff.count({
      where: {
        userId: { not: excludingUserId },
        status: 'active',
        role: {
          scope: 'platform',
          code: 'super_admin',
        },
      },
    });

    if (remainingSuperAdmins === 0) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Platform must retain at least one active super_admin',
      });
    }
  }

  private toInvitationDto(
    inv: {
      id: bigint;
      email: string | null;
      phone: string | null;
      expiresAt: Date;
      acceptedAt: Date | null;
      revokedAt: Date | null;
      createdAt: Date;
    },
    roleCode: string,
  ): PlatformInvitationDto {
    return {
      id: inv.id.toString(),
      role_code: roleCode,
      email: inv.email,
      phone: inv.phone,
      expires_at: inv.expiresAt.toISOString(),
      accepted_at: inv.acceptedAt ? inv.acceptedAt.toISOString() : null,
      revoked_at: inv.revokedAt ? inv.revokedAt.toISOString() : null,
      created_at: inv.createdAt.toISOString(),
    };
  }

  private toStaffDto(
    staff: Prisma.PlatformStaffGetPayload<{ include: typeof platformStaffInclude }>,
  ): PlatformStaffMemberDto {
    return {
      user_id: staff.userId.toString(),
      full_name: staff.user.fullName,
      email: staff.user.email,
      phone: staff.user.phone,
      role_code: staff.role.code,
      role_name: staff.role.name,
      status: staff.status,
      created_at: staff.createdAt.toISOString(),
      updated_at: staff.updatedAt.toISOString(),
    };
  }
}
