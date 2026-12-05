import { HttpStatus, Injectable, Logger, Optional } from '@nestjs/common';
import { type Organization, type OrganizationBranch, type Prisma } from '@prisma/client';
import { createHash, randomBytes } from 'node:crypto';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { PrismaService } from '../../database/prisma.service';
import { AuditLogService } from '../audit/audit-log.service';
import { EmailService } from '../notifications/email.service';
import { SmsService } from '../notifications/sms.service';
import {
  type AcceptInvitationResponseDto,
  type CreateBranchInput,
  type CreateInvitationInput,
  type CreateOrganizationInput,
  type InvitationDto,
  type OrganizationActionResponseDto,
  type OrganizationBranchDto,
  type OrganizationDto,
  type OrganizationMemberDto,
  type OrganizationSummaryDto,
  type UpdateBranchInput,
  type UpdateMemberInput,
  type UpdateOrganizationInput,
  type VerifyOrganizationInput,
} from './dto/organization.dto';

const ORG_ROLE_DEFINITIONS: Record<string, { name: string; description: string }> = {
  org_admin: {
    name: 'Organization Admin',
    description: 'B2B organization owner and administrator',
  },
  b2b_approver: {
    name: 'B2B Approver',
    description: 'B2B organization purchase order approver',
  },
  b2b_buyer: {
    name: 'B2B Buyer',
    description: 'Default B2B organization buyer role',
  },
};

const memberInclude = {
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
} satisfies Prisma.OrganizationMemberInclude;

@Injectable()
export class OrganizationsService {
  private readonly logger = new Logger(OrganizationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly emailService: EmailService,
    private readonly smsService: SmsService,
    @Optional() private readonly auditLog?: AuditLogService,
  ) {}

  parseId(rawId: string, label = 'ID'): bigint {
    if (!/^\d+$/.test(rawId)) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: `Invalid ${label} format`,
      });
    }
    return BigInt(rawId);
  }

  async createOrganization(
    rawUserId: string,
    input: CreateOrganizationInput,
  ): Promise<OrganizationDto> {
    const userId = this.parseId(rawUserId, 'user ID');

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        emailVerifiedAt: true,
        phoneVerifiedAt: true,
        isActive: true,
      },
    });

    if (!user || !user.isActive) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'User account is unavailable',
      });
    }

    if (!user.emailVerifiedAt && !user.phoneVerifiedAt) {
      throw new AppException({
        statusCode: HttpStatus.FORBIDDEN,
        code: ErrorCode.FORBIDDEN,
        message: 'Verify your email or phone number before creating an organization',
      });
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const orgAdminRole = await this.upsertOrgRoleTx(tx, 'org_admin');

      const org = await tx.organization.create({
        data: {
          legalName: input.legal_name,
          tradingName: input.trading_name ?? null,
          taxId: input.tax_id ?? null,
          vatNumber: input.vat_number ?? null,
          tradeLicenseNumber: input.trade_license_number ?? null,
          email: input.email ?? null,
          phone: input.phone ?? null,
          createdByUserId: userId,
        },
      });

      let branchId: bigint | null = null;
      if (input.branch_name) {
        const branch = await tx.organizationBranch.create({
          data: {
            organizationId: org.id,
            name: input.branch_name,
          },
        });
        branchId = branch.id;
      }

      await tx.organizationMember.create({
        data: {
          organizationId: org.id,
          userId,
          roleId: orgAdminRole.id,
          roleScope: 'organization',
          branchId,
          status: 'active',
        },
      });

      return org;
    });

    await this.auditLog?.record({
      actorUserId: userId,
      action: 'ORGANIZATION_CREATED',
      entityType: 'organization',
      entityId: created.id.toString(),
      newValues: { legal_name: created.legalName },
    });

    this.logger.log(`Created organization ${created.id.toString()} by user ${rawUserId}`);
    return this.toOrganizationDto(created);
  }

  async listMyOrganizations(rawUserId: string): Promise<OrganizationSummaryDto[]> {
    const userId = this.parseId(rawUserId, 'user ID');
    const memberships = await this.prisma.organizationMember.findMany({
      where: {
        userId,
        status: 'active',
      },
      orderBy: { createdAt: 'desc' },
      include: {
        organization: true,
        role: {
          select: { code: true },
        },
      },
    });

    return memberships.map((m) => ({
      ...this.toOrganizationDto(m.organization),
      my_role: m.role.code,
      member_status: m.status,
      my_branch_id: m.branchId ? m.branchId.toString() : null,
      my_spending_limit: m.spendingLimit ? m.spendingLimit.toString() : null,
    }));
  }

  async getOrganization(rawOrgId: string): Promise<OrganizationDto> {
    const orgId = this.parseId(rawOrgId, 'organization ID');
    const org = await this.prisma.organization.findUnique({
      where: { id: orgId },
    });

    if (!org) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Organization not found',
      });
    }

    return this.toOrganizationDto(org);
  }

  async updateOrganization(
    rawOrgId: string,
    rawActorId: string,
    input: UpdateOrganizationInput,
  ): Promise<OrganizationDto> {
    const orgId = this.parseId(rawOrgId, 'organization ID');
    const actorId = this.parseId(rawActorId, 'user ID');

    const existing = await this.prisma.organization.findUnique({
      where: { id: orgId },
      select: { id: true },
    });

    if (!existing) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Organization not found',
      });
    }

    const updated = await this.prisma.organization.update({
      where: { id: orgId },
      data: {
        ...(input.legal_name !== undefined ? { legalName: input.legal_name } : {}),
        ...(input.trading_name !== undefined ? { tradingName: input.trading_name } : {}),
        ...(input.tax_id !== undefined ? { taxId: input.tax_id } : {}),
        ...(input.vat_number !== undefined ? { vatNumber: input.vat_number } : {}),
        ...(input.trade_license_number !== undefined
          ? { tradeLicenseNumber: input.trade_license_number }
          : {}),
        ...(input.email !== undefined ? { email: input.email } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
      },
    });

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'ORGANIZATION_UPDATED',
      entityType: 'organization',
      entityId: rawOrgId,
    });

    return this.toOrganizationDto(updated);
  }

  async verifyOrganization(
    rawOrgId: string,
    rawAdminId: string,
    input: VerifyOrganizationInput,
  ): Promise<OrganizationDto> {
    const orgId = this.parseId(rawOrgId, 'organization ID');
    const adminId = this.parseId(rawAdminId, 'user ID');

    const existing = await this.prisma.organization.findUnique({
      where: { id: orgId },
      select: { id: true },
    });

    if (!existing) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Organization not found',
      });
    }

    const now = new Date();
    const updated = await this.prisma.organization.update({
      where: { id: orgId },
      data: {
        verificationStatus: input.decision,
        verifiedByUserId: adminId,
        verifiedAt: input.decision === 'verified' ? now : null,
        rejectionReason: input.decision === 'rejected' ? (input.rejection_reason ?? null) : null,
        ...(input.is_tax_exempt !== undefined ? { isTaxExempt: input.is_tax_exempt } : {}),
      },
    });

    await this.auditLog?.record({
      actorUserId: adminId,
      action:
        input.decision === 'verified'
          ? 'ORGANIZATION_VERIFIED'
          : 'ORGANIZATION_VERIFICATION_REJECTED',
      entityType: 'organization',
      entityId: rawOrgId,
      newValues: { decision: input.decision },
    });

    this.logger.log(`Organization ${rawOrgId} marked ${input.decision} by admin ${rawAdminId}`);
    return this.toOrganizationDto(updated);
  }

  async listBranches(rawOrgId: string): Promise<OrganizationBranchDto[]> {
    const orgId = this.parseId(rawOrgId, 'organization ID');
    const branches = await this.prisma.organizationBranch.findMany({
      where: { organizationId: orgId },
      orderBy: { createdAt: 'asc' },
    });
    return branches.map((b) => this.toBranchDto(b));
  }

  async createBranch(
    rawOrgId: string,
    rawActorId: string,
    input: CreateBranchInput,
  ): Promise<OrganizationBranchDto> {
    const orgId = this.parseId(rawOrgId, 'organization ID');
    const actorId = this.parseId(rawActorId, 'user ID');

    const existing = await this.prisma.organizationBranch.findUnique({
      where: {
        organizationId_name: {
          organizationId: orgId,
          name: input.name,
        },
      },
      select: { id: true },
    });

    if (existing) {
      throw new AppException({
        statusCode: HttpStatus.CONFLICT,
        code: ErrorCode.CONFLICT,
        message: 'A branch with this name already exists in the organization',
      });
    }

    const branch = await this.prisma.organizationBranch.create({
      data: {
        organizationId: orgId,
        name: input.name,
      },
    });

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'ORGANIZATION_BRANCH_CREATED',
      entityType: 'organization_branch',
      entityId: branch.id.toString(),
      newValues: { organization_id: rawOrgId, name: branch.name },
    });

    return this.toBranchDto(branch);
  }

  async updateBranch(
    rawOrgId: string,
    rawBranchId: string,
    rawActorId: string,
    input: UpdateBranchInput,
  ): Promise<OrganizationBranchDto> {
    const orgId = this.parseId(rawOrgId, 'organization ID');
    const branchId = this.parseId(rawBranchId, 'branch ID');
    const actorId = this.parseId(rawActorId, 'user ID');

    const existing = await this.prisma.organizationBranch.findUnique({
      where: { id: branchId },
    });

    if (!existing || existing.organizationId !== orgId) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Branch not found',
      });
    }

    if (input.name && input.name !== existing.name) {
      const conflict = await this.prisma.organizationBranch.findUnique({
        where: {
          organizationId_name: {
            organizationId: orgId,
            name: input.name,
          },
        },
        select: { id: true },
      });
      if (conflict) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: 'A branch with this name already exists in the organization',
        });
      }
    }

    const updated = await this.prisma.organizationBranch.update({
      where: { id: branchId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.is_active !== undefined ? { isActive: input.is_active } : {}),
      },
    });

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'ORGANIZATION_BRANCH_UPDATED',
      entityType: 'organization_branch',
      entityId: rawBranchId,
    });

    return this.toBranchDto(updated);
  }

  async listMembers(rawOrgId: string): Promise<OrganizationMemberDto[]> {
    const orgId = this.parseId(rawOrgId, 'organization ID');
    const members = await this.prisma.organizationMember.findMany({
      where: {
        organizationId: orgId,
        status: { not: 'removed' },
      },
      orderBy: { createdAt: 'asc' },
      include: memberInclude,
    });

    return members.map((m) => this.toMemberDto(m));
  }

  async updateMember(
    rawOrgId: string,
    rawMemberId: string,
    rawActorId: string,
    input: UpdateMemberInput,
  ): Promise<OrganizationMemberDto> {
    const orgId = this.parseId(rawOrgId, 'organization ID');
    const memberId = this.parseId(rawMemberId, 'member ID');
    const actorId = this.parseId(rawActorId, 'user ID');

    const updated = await this.prisma.$transaction(async (tx) => {
      const target = await tx.organizationMember.findUnique({
        where: { id: memberId },
        include: memberInclude,
      });

      if (!target || target.organizationId !== orgId || target.status === 'removed') {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Organization member not found',
        });
      }

      const willLoseAdmin =
        target.role.code === 'org_admin' &&
        target.status === 'active' &&
        ((input.role_code !== undefined && input.role_code !== 'org_admin') ||
          (input.status !== undefined && input.status !== 'active'));

      if (willLoseAdmin) {
        await this.ensureNotLastOrgAdminTx(tx, orgId, target.id);
      }

      let nextRoleId: bigint | undefined;
      if (input.role_code) {
        const role = await this.upsertOrgRoleTx(tx, input.role_code);
        nextRoleId = role.id;
      }

      let nextBranchId: bigint | null | undefined;
      if (input.branch_id !== undefined) {
        if (input.branch_id === null) {
          nextBranchId = null;
        } else {
          const branchId = this.parseId(input.branch_id, 'branch ID');
          await this.ensureBranchBelongsToOrgTx(tx, orgId, branchId);
          nextBranchId = branchId;
        }
      }

      return tx.organizationMember.update({
        where: { id: memberId },
        data: {
          ...(nextRoleId !== undefined ? { roleId: nextRoleId } : {}),
          ...(nextBranchId !== undefined ? { branchId: nextBranchId } : {}),
          ...(input.spending_limit !== undefined ? { spendingLimit: input.spending_limit } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
        },
        include: memberInclude,
      });
    });

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'ORGANIZATION_MEMBER_UPDATED',
      entityType: 'organization_member',
      entityId: rawMemberId,
      newValues: {
        organization_id: rawOrgId,
        role_code: updated.role.code,
        status: updated.status,
      },
    });

    return this.toMemberDto(updated);
  }

  async removeMember(
    rawOrgId: string,
    rawMemberId: string,
    rawActorId: string,
  ): Promise<OrganizationActionResponseDto> {
    const orgId = this.parseId(rawOrgId, 'organization ID');
    const memberId = this.parseId(rawMemberId, 'member ID');
    const actorId = this.parseId(rawActorId, 'user ID');

    await this.prisma.$transaction(async (tx) => {
      const target = await tx.organizationMember.findUnique({
        where: { id: memberId },
        include: {
          role: { select: { code: true } },
        },
      });

      if (!target || target.organizationId !== orgId || target.status === 'removed') {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Organization member not found',
        });
      }

      if (target.role.code === 'org_admin' && target.status === 'active') {
        await this.ensureNotLastOrgAdminTx(tx, orgId, target.id);
      }

      await tx.organizationMember.update({
        where: { id: memberId },
        data: {
          status: 'removed',
          removedAt: new Date(),
        },
      });
    });

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'ORGANIZATION_MEMBER_REMOVED',
      entityType: 'organization_member',
      entityId: rawMemberId,
      newValues: { organization_id: rawOrgId },
    });

    return {
      success: true,
      message: 'Member removed from organization',
    };
  }

  async createInvitation(
    rawOrgId: string,
    rawActorId: string,
    input: CreateInvitationInput,
  ): Promise<InvitationDto> {
    const orgId = this.parseId(rawOrgId, 'organization ID');
    const actorId = this.parseId(rawActorId, 'user ID');

    const rawToken = randomBytes(24).toString('hex');
    const tokenHash = this.hashToken(rawToken);
    const expiresAt = new Date(Date.now() + input.expires_in_hours * 3600 * 1000);

    const { org, invitation, role } = await this.prisma.$transaction(async (tx) => {
      const organization = await tx.organization.findUnique({
        where: { id: orgId },
        select: { id: true, legalName: true },
      });

      if (!organization) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Organization not found',
        });
      }

      let branchId: bigint | null = null;
      if (input.branch_id) {
        branchId = this.parseId(input.branch_id, 'branch ID');
        await this.ensureBranchBelongsToOrgTx(tx, orgId, branchId);
      }

      const targetRole = await this.upsertOrgRoleTx(tx, input.role_code);

      const createdInvite = await tx.invitation.create({
        data: {
          organizationId: orgId,
          branchId,
          roleId: targetRole.id,
          roleScope: 'organization',
          email: input.email ?? null,
          phone: input.phone ?? null,
          spendingLimit: input.spending_limit ?? null,
          tokenHash,
          invitedByUserId: actorId,
          expiresAt,
        },
      });

      return { org: organization, invitation: createdInvite, role: targetRole };
    });

    if (input.email) {
      await this.emailService.sendOrganizationInvitationEmail(
        input.email,
        org.legalName,
        rawToken,
        input.expires_in_hours,
      );
    }

    if (input.phone) {
      await this.smsService.sendOrganizationInvitationSms(
        input.phone,
        org.legalName,
        rawToken,
        input.expires_in_hours,
      );
    }

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'ORGANIZATION_INVITATION_CREATED',
      entityType: 'invitation',
      entityId: invitation.id.toString(),
      newValues: { organization_id: rawOrgId, role_code: role.code },
    });

    return this.toInvitationDto(invitation, role.code);
  }

  async listInvitations(rawOrgId: string): Promise<InvitationDto[]> {
    const orgId = this.parseId(rawOrgId, 'organization ID');
    const invitations = await this.prisma.invitation.findMany({
      where: { organizationId: orgId },
      orderBy: { createdAt: 'desc' },
      include: {
        role: { select: { code: true } },
      },
    });

    return invitations.map((inv) => this.toInvitationDto(inv, inv.role.code));
  }

  async revokeInvitation(
    rawOrgId: string,
    rawInvitationId: string,
    rawActorId: string,
  ): Promise<OrganizationActionResponseDto> {
    const orgId = this.parseId(rawOrgId, 'organization ID');
    const invitationId = this.parseId(rawInvitationId, 'invitation ID');
    const actorId = this.parseId(rawActorId, 'user ID');

    const invitation = await this.prisma.invitation.findUnique({
      where: { id: invitationId },
      select: { id: true, organizationId: true, acceptedAt: true, revokedAt: true },
    });

    if (!invitation || invitation.organizationId !== orgId) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Invitation not found',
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
      action: 'ORGANIZATION_INVITATION_REVOKED',
      entityType: 'invitation',
      entityId: rawInvitationId,
      newValues: { organization_id: rawOrgId },
    });

    return {
      success: true,
      message: 'Invitation revoked',
    };
  }

  async acceptInvitation(
    rawUserId: string,
    rawToken: string,
  ): Promise<AcceptInvitationResponseDto> {
    const userId = this.parseId(rawUserId, 'user ID');
    const tokenHash = this.hashToken(rawToken);
    const now = new Date();

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        phone: true,
        emailVerifiedAt: true,
        phoneVerifiedAt: true,
        isActive: true,
      },
    });

    if (!user || !user.isActive) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'User account is unavailable',
      });
    }

    const invitation = await this.prisma.invitation.findUnique({
      where: { tokenHash },
      include: {
        organization: true,
        role: { select: { id: true, code: true, name: true } },
      },
    });

    if (
      !invitation ||
      !invitation.organizationId ||
      !invitation.organization ||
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

    if (invitation.email) {
      if (user.email?.toLowerCase() !== invitation.email.toLowerCase() || !user.emailVerifiedAt) {
        throw new AppException({
          statusCode: HttpStatus.FORBIDDEN,
          code: ErrorCode.FORBIDDEN,
          message: 'A verified email matching this invitation is required to accept',
        });
      }
    }

    if (invitation.phone) {
      if (user.phone !== invitation.phone || !user.phoneVerifiedAt) {
        throw new AppException({
          statusCode: HttpStatus.FORBIDDEN,
          code: ErrorCode.FORBIDDEN,
          message: 'A verified phone number matching this invitation is required to accept',
        });
      }
    }

    const orgId = invitation.organizationId;

    const member = await this.prisma.$transaction(async (tx) => {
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

      const existingMembership = await tx.organizationMember.findUnique({
        where: {
          organizationId_userId: {
            organizationId: orgId,
            userId,
          },
        },
      });

      if (existingMembership && existingMembership.status === 'active') {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: 'You are already an active member of this organization',
        });
      }

      if (existingMembership) {
        return tx.organizationMember.update({
          where: { id: existingMembership.id },
          data: {
            roleId: invitation.roleId,
            branchId: invitation.branchId,
            spendingLimit: invitation.spendingLimit,
            status: 'active',
            joinedAt: now,
            removedAt: null,
          },
          include: memberInclude,
        });
      }

      return tx.organizationMember.create({
        data: {
          organizationId: orgId,
          userId,
          roleId: invitation.roleId,
          roleScope: 'organization',
          branchId: invitation.branchId,
          spendingLimit: invitation.spendingLimit,
          status: 'active',
          joinedAt: now,
        },
        include: memberInclude,
      });
    });

    await this.auditLog?.record({
      actorUserId: userId,
      action: 'ORGANIZATION_INVITATION_ACCEPTED',
      entityType: 'invitation',
      entityId: invitation.id.toString(),
      newValues: { organization_id: orgId.toString(), role_code: invitation.role.code },
    });

    return {
      organization: this.toOrganizationDto(invitation.organization),
      member: this.toMemberDto(member),
    };
  }

  private async upsertOrgRoleTx(
    tx: Prisma.TransactionClient,
    code: string,
  ): Promise<{ id: bigint; code: string; name: string }> {
    const def = ORG_ROLE_DEFINITIONS[code] ?? {
      name: code,
      description: `Organization ${code} role`,
    };
    return tx.role.upsert({
      where: {
        scope_code: {
          scope: 'organization',
          code,
        },
      },
      update: {},
      create: {
        scope: 'organization',
        code,
        name: def.name,
        description: def.description,
        isSystem: true,
      },
      select: { id: true, code: true, name: true },
    });
  }

  private async ensureBranchBelongsToOrgTx(
    tx: Prisma.TransactionClient,
    organizationId: bigint,
    branchId: bigint,
  ): Promise<void> {
    const branch = await tx.organizationBranch.findUnique({
      where: { id: branchId },
      select: { id: true, organizationId: true },
    });

    if (!branch || branch.organizationId !== organizationId) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Branch does not belong to this organization',
      });
    }
  }

  private async ensureNotLastOrgAdminTx(
    tx: Prisma.TransactionClient,
    organizationId: bigint,
    excludingMemberId: bigint,
  ): Promise<void> {
    const remainingAdmins = await tx.organizationMember.count({
      where: {
        organizationId,
        id: { not: excludingMemberId },
        status: 'active',
        role: {
          scope: 'organization',
          code: 'org_admin',
        },
      },
    });

    if (remainingAdmins === 0) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Organization must retain at least one active org_admin',
      });
    }
  }

  private hashToken(rawToken: string): string {
    return createHash('sha256').update(rawToken.trim()).digest('hex');
  }

  private toOrganizationDto(org: Organization): OrganizationDto {
    return {
      id: org.id.toString(),
      legal_name: org.legalName,
      trading_name: org.tradingName,
      tax_id: org.taxId,
      vat_number: org.vatNumber,
      trade_license_number: org.tradeLicenseNumber,
      email: org.email,
      phone: org.phone,
      is_tax_exempt: org.isTaxExempt,
      verification_status: org.verificationStatus,
      rejection_reason: org.rejectionReason,
      verified_at: org.verifiedAt ? org.verifiedAt.toISOString() : null,
      created_by_user_id: org.createdByUserId.toString(),
      created_at: org.createdAt.toISOString(),
      updated_at: org.updatedAt.toISOString(),
    };
  }

  private toBranchDto(branch: OrganizationBranch): OrganizationBranchDto {
    return {
      id: branch.id.toString(),
      organization_id: branch.organizationId.toString(),
      name: branch.name,
      is_active: branch.isActive,
      created_at: branch.createdAt.toISOString(),
      updated_at: branch.updatedAt.toISOString(),
    };
  }

  private toMemberDto(
    member: Prisma.OrganizationMemberGetPayload<{ include: typeof memberInclude }>,
  ): OrganizationMemberDto {
    return {
      id: member.id.toString(),
      organization_id: member.organizationId.toString(),
      user_id: member.userId.toString(),
      full_name: member.user.fullName,
      email: member.user.email,
      phone: member.user.phone,
      role_code: member.role.code,
      role_name: member.role.name,
      branch_id: member.branchId ? member.branchId.toString() : null,
      spending_limit: member.spendingLimit ? member.spendingLimit.toString() : null,
      status: member.status,
      joined_at: member.joinedAt.toISOString(),
    };
  }

  private toInvitationDto(
    inv: {
      id: bigint;
      organizationId: bigint | null;
      branchId: bigint | null;
      email: string | null;
      phone: string | null;
      spendingLimit: Prisma.Decimal | null;
      expiresAt: Date;
      acceptedAt: Date | null;
      revokedAt: Date | null;
      createdAt: Date;
    },
    roleCode: string,
  ): InvitationDto {
    return {
      id: inv.id.toString(),
      organization_id: inv.organizationId ? inv.organizationId.toString() : '',
      branch_id: inv.branchId ? inv.branchId.toString() : null,
      role_code: roleCode,
      email: inv.email,
      phone: inv.phone,
      spending_limit: inv.spendingLimit ? inv.spendingLimit.toString() : null,
      expires_at: inv.expiresAt.toISOString(),
      accepted_at: inv.acceptedAt ? inv.acceptedAt.toISOString() : null,
      revoked_at: inv.revokedAt ? inv.revokedAt.toISOString() : null,
      created_at: inv.createdAt.toISOString(),
    };
  }
}
