import { HttpStatus, Injectable, Logger, Optional } from '@nestjs/common';
import {
  type Document,
  type Prisma,
  type Seller,
  type SellerPayoutMethod,
  type SellerPolicy,
  type SellerVerification,
  type TaxRegistration,
} from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { AppConfigService } from '../../common/config/app-config.service';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { type RequestClientContext } from '../../common/http/request-context.util';
import {
  findUserByInviteTarget,
  hashInvitationToken,
  parseNumericId,
  throwIfExistingInviteUser,
} from '../../common/utils/invitation.util';
import { buildPaginationMeta } from '../../common/validation/query.schema';
import { PrismaService } from '../../database/prisma.service';
import { AuditLogService } from '../audit/audit-log.service';
import { AuthService } from '../auth/auth.service';
import { encryptSecret } from '../auth/utils/crypto-secret.util';
import {
  DocumentsService,
  type PreparedOwnerDocument,
  type SellerUploadFileFields,
} from '../documents/documents.service';
import { type UploadedDocumentFile } from '../documents/dto/document.dto';
import { EmailService } from '../notifications/email.service';
import { SmsService } from '../notifications/sms.service';
import {
  type CreateSellerInput,
  type CreateSellerInvitationInput,
  type CreateSellerPayoutMethodInput,
  type CreateSellerPolicyInput,
  type CreateSellerTaxRegistrationInput,
  type ListSellersQuery,
  type OnboardSellerInvitationInput,
  type OnboardSellerInvitationResponseDto,
  type PaginatedSellersResponseDto,
  type SellerActionResponseDto,
  type SellerDto,
  type SellerInvitationDto,
  type SellerInvitationPreviewDto,
  type SellerMemberDto,
  type SellerPayoutMethodDto,
  type SellerPolicyDto,
  type SellerTaxRegistrationDto,
  type SellerVerificationDto,
  type SellerWithMembershipDto,
  type UpdateSellerInput,
  type UpdateSellerMemberInput,
  type UpdateSellerPayoutMethodInput,
  type UpdateSellerTaxRegistrationInput,
  type VerifySellerInput,
} from './dto/seller.dto';

const SELLER_ROLE_DEFINITIONS: Record<string, { name: string; description: string }> = {
  seller_owner: {
    name: 'Seller Owner',
    description: 'Seller store owner and administrator',
  },
  seller_manager: {
    name: 'Seller Manager',
    description: 'Seller store manager for catalog and orders',
  },
  seller_staff: {
    name: 'Seller Staff',
    description: 'Seller store operations staff',
  },
};

const sellerMemberInclude = {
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
} satisfies Prisma.SellerMemberInclude;

@Injectable()
export class SellersService {
  private readonly logger = new Logger(SellersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly emailService: EmailService,
    private readonly smsService: SmsService,
    @Optional() private readonly auditLog?: AuditLogService,
    @Optional() private readonly authService?: AuthService,
    @Optional() private readonly documentsService?: DocumentsService,
  ) {}

  parseId(rawId: string, label = 'ID'): bigint {
    return parseNumericId(rawId, label);
  }

  async createSeller(
    rawUserId: string,
    input: CreateSellerInput,
    files?: SellerUploadFileFields,
  ): Promise<SellerDto> {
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
        message: 'Verify your email or phone number before creating a seller store',
      });
    }

    const preparedDocs: PreparedOwnerDocument[] = this.documentsService
      ? await this.documentsService.prepareOwnerCreationDocuments(
          'seller',
          files as Partial<Record<string, UploadedDocumentFile[]>> | undefined,
          input.country_code,
        )
      : [];

    const writtenStorageKeys: string[] = [];
    let createdResult: { seller: Seller; documents: Document[] };
    try {
      createdResult = await this.prisma.$transaction(async (tx) => {
        const [existingMembership, existingOwnedStore] = await Promise.all([
          tx.sellerMember.findUnique({
            where: { userId },
            select: { id: true },
          }),
          tx.seller.findUnique({
            where: { createdByUserId: userId },
            select: { id: true },
          }),
        ]);

        if (existingMembership || existingOwnedStore) {
          throw new AppException({
            statusCode: HttpStatus.CONFLICT,
            code: ErrorCode.CONFLICT,
            message: 'A user can own or belong to only one seller store',
          });
        }

        await this.validateInternationalRefsTx(tx, {
          countryCode: input.country_code,
          currencyCodes: [input.default_currency_code, input.b2b_min_order_currency_code],
          localeCode: input.default_locale,
        });

        await this.assertUniqueCountryTaxIdTx(tx, input.country_code, input.tax_id ?? null);

        const resolvedSlug = await this.resolveUniqueStoreSlugTx(
          tx,
          input.store_name,
          input.store_slug,
        );

        const ownerRole = await this.upsertSellerRoleTx(tx, 'seller_owner');
        const now = new Date();

        const createdSeller = await tx.seller.create({
          data: {
            legalName: input.legal_name,
            storeName: input.store_name,
            storeSlug: resolvedSlug,
            taxId: input.tax_id ?? null,
            vatNumber: input.vat_number ?? null,
            tradeLicenseNumber: input.trade_license_number ?? null,
            email: input.email ?? null,
            phone: input.phone ?? null,
            addressLine1: input.address_line1 ?? null,
            addressLine2: input.address_line2 ?? null,
            city: input.city ?? null,
            region: input.region ?? null,
            postalCode: input.postal_code ?? null,
            countryCode: input.country_code,
            defaultCurrencyCode: input.default_currency_code,
            defaultLocale: input.default_locale ?? null,
            timezone: input.timezone ?? null,
            logoUrl: input.logo_url ?? null,
            bannerUrl: input.banner_url ?? null,
            description: input.description ?? null,
            b2bMinOrderValue: input.b2b_min_order_value,
            b2bMinOrderCurrencyCode: input.b2b_min_order_currency_code,
            termsAcceptedAt: now,
            createdByUserId: userId,
          },
        });

        await tx.sellerMember.create({
          data: {
            sellerId: createdSeller.id,
            userId,
            roleId: ownerRole.id,
            roleScope: 'seller',
            status: 'active',
          },
        });

        const createdDocs =
          preparedDocs.length > 0 && this.documentsService
            ? await this.documentsService.persistOwnerCreationDocumentsTx(
                tx,
                'seller',
                createdSeller.id,
                userId,
                preparedDocs,
                writtenStorageKeys,
              )
            : [];

        await tx.sellerVerification.create({
          data: {
            sellerId: createdSeller.id,
            status: 'pending',
            profileSnapshot: this.buildVerificationSnapshot(createdSeller, createdDocs),
            submittedByUserId: userId,
          },
        });

        return { seller: createdSeller, documents: createdDocs };
      });
    } catch (error) {
      await this.documentsService?.cleanupStorageKeys(writtenStorageKeys);
      throw error;
    }

    const { seller, documents } = createdResult;

    await this.auditLog?.record({
      actorUserId: userId,
      action: 'SELLER_CREATED',
      entityType: 'seller',
      entityId: seller.id.toString(),
      newValues: {
        store_name: seller.storeName,
        store_slug: seller.storeSlug,
        uploaded_documents_count: documents.length,
      },
    });

    this.logger.log(
      `Created seller store ${seller.id.toString()} by user ${rawUserId} (${documents.length} documents)`,
    );
    return this.toSellerDto(seller, documents);
  }

  async listSellers(query: ListSellersQuery): Promise<PaginatedSellersResponseDto> {
    const {
      page,
      limit,
      search,
      verification_status: verificationStatus,
      country_code: countryCode,
      payout_hold: payoutHold,
    } = query;
    const skip = (page - 1) * limit;

    const conditions: Prisma.SellerWhereInput[] = [];
    if (search) {
      conditions.push({
        OR: [
          { storeName: { contains: search, mode: 'insensitive' } },
          { storeSlug: { contains: search, mode: 'insensitive' } },
          { legalName: { contains: search, mode: 'insensitive' } },
          { email: { contains: search, mode: 'insensitive' } },
          { phone: { contains: search, mode: 'insensitive' } },
          { taxId: { contains: search, mode: 'insensitive' } },
          { vatNumber: { contains: search, mode: 'insensitive' } },
          { tradeLicenseNumber: { contains: search, mode: 'insensitive' } },
        ],
      });
    }
    if (verificationStatus !== undefined) {
      conditions.push({ verificationStatus });
    }
    if (countryCode !== undefined) {
      conditions.push({ countryCode });
    }
    if (payoutHold !== undefined) {
      conditions.push({ payoutHold });
    }

    const where: Prisma.SellerWhereInput =
      conditions.length === 0 ? {} : conditions.length === 1 ? conditions[0] : { AND: conditions };

    const [sellers, total] = await this.prisma.$transaction([
      this.prisma.seller.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.seller.count({ where }),
    ]);

    return {
      items: sellers.map((seller) => this.toSellerDto(seller)),
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  async getMySeller(rawUserId: string): Promise<SellerWithMembershipDto> {
    const userId = this.parseId(rawUserId, 'user ID');
    const membership = await this.prisma.sellerMember.findUnique({
      where: { userId },
      include: {
        seller: true,
        role: { select: { code: true } },
      },
    });

    if (!membership) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'No seller store found for this user',
      });
    }

    return {
      ...this.toSellerDto(membership.seller),
      my_role: membership.role.code,
      member_status: membership.status,
    };
  }

  async getSeller(rawSellerId: string): Promise<SellerDto> {
    const sellerId = this.parseId(rawSellerId, 'seller ID');
    const seller = await this.prisma.seller.findUnique({
      where: { id: sellerId },
    });

    if (!seller) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Seller store not found',
      });
    }

    return this.toSellerDto(seller);
  }

  async updateSeller(
    rawSellerId: string,
    rawActorId: string,
    input: UpdateSellerInput,
  ): Promise<SellerDto> {
    const sellerId = this.parseId(rawSellerId, 'seller ID');
    const actorId = this.parseId(rawActorId, 'user ID');

    const existing = await this.prisma.seller.findUnique({
      where: { id: sellerId },
      select: { id: true, storeSlug: true, countryCode: true, taxId: true },
    });

    if (!existing) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Seller store not found',
      });
    }

    await this.validateInternationalRefsTx(this.prisma, {
      countryCode: input.country_code,
      currencyCodes: [input.default_currency_code, input.b2b_min_order_currency_code].filter(
        (code): code is string => Boolean(code),
      ),
      localeCode: input.default_locale,
    });

    const nextCountryCode = input.country_code ?? existing.countryCode;
    const nextTaxId = input.tax_id !== undefined ? input.tax_id : existing.taxId;
    if (nextTaxId && (nextCountryCode !== existing.countryCode || nextTaxId !== existing.taxId)) {
      await this.assertUniqueCountryTaxIdTx(this.prisma, nextCountryCode, nextTaxId, sellerId);
    }

    if (input.store_slug && input.store_slug !== existing.storeSlug) {
      const slugConflict = await this.prisma.seller.findUnique({
        where: { storeSlug: input.store_slug },
        select: { id: true },
      });
      if (slugConflict) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: 'Store slug is already in use',
        });
      }
    }

    const updated = await this.prisma.seller.update({
      where: { id: sellerId },
      data: {
        ...(input.legal_name !== undefined ? { legalName: input.legal_name } : {}),
        ...(input.store_name !== undefined ? { storeName: input.store_name } : {}),
        ...(input.store_slug !== undefined ? { storeSlug: input.store_slug } : {}),
        ...(input.tax_id !== undefined ? { taxId: input.tax_id } : {}),
        ...(input.vat_number !== undefined ? { vatNumber: input.vat_number } : {}),
        ...(input.trade_license_number !== undefined
          ? { tradeLicenseNumber: input.trade_license_number }
          : {}),
        ...(input.email !== undefined ? { email: input.email } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.address_line1 !== undefined ? { addressLine1: input.address_line1 } : {}),
        ...(input.address_line2 !== undefined ? { addressLine2: input.address_line2 } : {}),
        ...(input.city !== undefined ? { city: input.city } : {}),
        ...(input.region !== undefined ? { region: input.region } : {}),
        ...(input.postal_code !== undefined ? { postalCode: input.postal_code } : {}),
        ...(input.country_code !== undefined ? { countryCode: input.country_code } : {}),
        ...(input.default_currency_code !== undefined
          ? { defaultCurrencyCode: input.default_currency_code }
          : {}),
        ...(input.default_locale !== undefined ? { defaultLocale: input.default_locale } : {}),
        ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
        ...(input.logo_url !== undefined ? { logoUrl: input.logo_url } : {}),
        ...(input.banner_url !== undefined ? { bannerUrl: input.banner_url } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.b2b_min_order_value !== undefined
          ? { b2bMinOrderValue: input.b2b_min_order_value }
          : {}),
        ...(input.b2b_min_order_currency_code !== undefined
          ? { b2bMinOrderCurrencyCode: input.b2b_min_order_currency_code }
          : {}),
      },
    });

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'SELLER_UPDATED',
      entityType: 'seller',
      entityId: rawSellerId,
    });

    return this.toSellerDto(updated);
  }

  async submitVerification(
    rawSellerId: string,
    rawActorId: string,
  ): Promise<SellerVerificationDto> {
    const sellerId = this.parseId(rawSellerId, 'seller ID');
    const actorId = this.parseId(rawActorId, 'user ID');

    const verification = await this.prisma.$transaction(async (tx) => {
      const seller = await tx.seller.findUnique({ where: { id: sellerId } });
      if (!seller) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Seller store not found',
        });
      }

      if (seller.verificationStatus === 'approved') {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: 'Seller store is already approved',
        });
      }

      const sellerDocs =
        'document' in tx && tx.document
          ? await tx.document.findMany({
              where: { sellerId, status: { not: 'rejected' } },
              select: { id: true, documentTypeCode: true, status: true, checksumSha256: true },
              orderBy: { createdAt: 'asc' },
            })
          : [];

      await tx.seller.update({
        where: { id: sellerId },
        data: {
          verificationStatus: 'pending',
          rejectionReason: null,
        },
      });

      return tx.sellerVerification.create({
        data: {
          sellerId,
          status: 'pending',
          profileSnapshot: this.buildVerificationSnapshot(seller, sellerDocs),
          submittedByUserId: actorId,
        },
      });
    });

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'SELLER_VERIFICATION_SUBMITTED',
      entityType: 'seller_verification',
      entityId: verification.id.toString(),
      newValues: { seller_id: rawSellerId },
    });

    return this.toVerificationDto(verification);
  }

  async listVerifications(rawSellerId: string): Promise<SellerVerificationDto[]> {
    const sellerId = this.parseId(rawSellerId, 'seller ID');
    const items = await this.prisma.sellerVerification.findMany({
      where: { sellerId },
      orderBy: { submittedAt: 'desc' },
    });
    return items.map((v) => this.toVerificationDto(v));
  }

  async verifySeller(
    rawSellerId: string,
    rawAdminId: string,
    input: VerifySellerInput,
  ): Promise<SellerDto> {
    const sellerId = this.parseId(rawSellerId, 'seller ID');
    const adminId = this.parseId(rawAdminId, 'user ID');
    const now = new Date();

    const updatedSeller = await this.prisma.$transaction(async (tx) => {
      const seller = await tx.seller.findUnique({ where: { id: sellerId } });
      if (!seller) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Seller store not found',
        });
      }

      const latestPending = await tx.sellerVerification.findFirst({
        where: { sellerId, status: 'pending' },
        orderBy: { submittedAt: 'desc' },
      });

      if (latestPending) {
        await tx.sellerVerification.update({
          where: { id: latestPending.id },
          data: {
            status: input.decision,
            reviewedByUserId: adminId,
            reviewedAt: now,
            reviewNote: input.review_note ?? null,
          },
        });
      } else {
        await tx.sellerVerification.create({
          data: {
            sellerId,
            status: input.decision,
            profileSnapshot: this.buildVerificationSnapshot(seller),
            submittedByUserId: seller.createdByUserId,
            reviewedByUserId: adminId,
            reviewedAt: now,
            reviewNote: input.review_note ?? null,
          },
        });
      }

      return tx.seller.update({
        where: { id: sellerId },
        data: {
          verificationStatus: input.decision,
          approvedAt: input.decision === 'approved' ? now : null,
          rejectionReason: input.decision === 'rejected' ? (input.review_note ?? null) : null,
          ...(input.payout_hold !== undefined ? { payoutHold: input.payout_hold } : {}),
        },
      });
    });

    await this.auditLog?.record({
      actorUserId: adminId,
      action: input.decision === 'approved' ? 'SELLER_APPROVED' : 'SELLER_REJECTED',
      entityType: 'seller',
      entityId: rawSellerId,
      newValues: { decision: input.decision },
    });

    this.logger.log(`Seller ${rawSellerId} ${input.decision} by admin ${rawAdminId}`);
    return this.toSellerDto(updatedSeller);
  }

  async listMembers(rawSellerId: string): Promise<SellerMemberDto[]> {
    const sellerId = this.parseId(rawSellerId, 'seller ID');
    const members = await this.prisma.sellerMember.findMany({
      where: { sellerId },
      orderBy: { createdAt: 'asc' },
      include: sellerMemberInclude,
    });
    return members.map((m) => this.toMemberDto(m));
  }

  async updateMember(
    rawSellerId: string,
    rawMemberId: string,
    rawActorId: string,
    input: UpdateSellerMemberInput,
  ): Promise<SellerMemberDto> {
    const sellerId = this.parseId(rawSellerId, 'seller ID');
    const memberId = this.parseId(rawMemberId, 'member ID');
    const actorId = this.parseId(rawActorId, 'user ID');

    const updated = await this.prisma.$transaction(async (tx) => {
      const target = await tx.sellerMember.findUnique({
        where: { id: memberId },
        include: sellerMemberInclude,
      });

      if (!target || target.sellerId !== sellerId) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Seller member not found',
        });
      }

      const willLoseOwner =
        target.role.code === 'seller_owner' &&
        target.status === 'active' &&
        ((input.role_code !== undefined && input.role_code !== 'seller_owner') ||
          (input.status !== undefined && input.status !== 'active'));

      if (willLoseOwner) {
        await this.ensureNotLastSellerOwnerTx(tx, sellerId, target.id);
      }

      let nextRoleId: bigint | undefined;
      if (input.role_code) {
        const role = await this.upsertSellerRoleTx(tx, input.role_code);
        nextRoleId = role.id;
      }

      return tx.sellerMember.update({
        where: { id: memberId },
        data: {
          ...(nextRoleId !== undefined ? { roleId: nextRoleId } : {}),
          ...(input.status !== undefined ? { status: input.status } : {}),
        },
        include: sellerMemberInclude,
      });
    });

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'SELLER_MEMBER_UPDATED',
      entityType: 'seller_member',
      entityId: rawMemberId,
      newValues: { seller_id: rawSellerId, role_code: updated.role.code, status: updated.status },
    });

    return this.toMemberDto(updated);
  }

  async removeMember(
    rawSellerId: string,
    rawMemberId: string,
    rawActorId: string,
  ): Promise<SellerActionResponseDto> {
    const sellerId = this.parseId(rawSellerId, 'seller ID');
    const memberId = this.parseId(rawMemberId, 'member ID');
    const actorId = this.parseId(rawActorId, 'user ID');

    await this.prisma.$transaction(async (tx) => {
      const target = await tx.sellerMember.findUnique({
        where: { id: memberId },
        include: {
          role: { select: { code: true } },
        },
      });

      if (!target || target.sellerId !== sellerId) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Seller member not found',
        });
      }

      if (target.role.code === 'seller_owner' && target.status === 'active') {
        await this.ensureNotLastSellerOwnerTx(tx, sellerId, target.id);
      }

      await tx.sellerMember.delete({
        where: { id: memberId },
      });
    });

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'SELLER_MEMBER_REMOVED',
      entityType: 'seller_member',
      entityId: rawMemberId,
      newValues: { seller_id: rawSellerId },
    });

    return {
      success: true,
      message: 'Member removed from seller store',
    };
  }

  async createInvitation(
    rawSellerId: string,
    rawActorId: string,
    input: CreateSellerInvitationInput,
  ): Promise<SellerInvitationDto> {
    const sellerId = this.parseId(rawSellerId, 'seller ID');
    const actorId = this.parseId(rawActorId, 'user ID');

    const rawToken = randomBytes(24).toString('hex');
    const tokenHash = this.hashToken(rawToken);
    const expiresAt = new Date(Date.now() + input.expires_in_hours * 3600 * 1000);

    const { seller, invitation, role } = await this.prisma.$transaction(async (tx) => {
      const store = await tx.seller.findUnique({
        where: { id: sellerId },
        select: { id: true, storeName: true },
      });

      if (!store) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Seller store not found',
        });
      }

      const existingConflict = await findUserByInviteTarget(
        tx,
        input.email ?? null,
        input.phone ?? null,
      );
      throwIfExistingInviteUser(existingConflict, 'Seller staff');

      const targetRole = await this.upsertSellerRoleTx(tx, input.role_code);

      const createdInvite = await tx.invitation.create({
        data: {
          sellerId,
          roleId: targetRole.id,
          roleScope: 'seller',
          email: input.email ?? null,
          phone: input.phone ?? null,
          tokenHash,
          invitedByUserId: actorId,
          expiresAt,
        },
      });

      return { seller: store, invitation: createdInvite, role: targetRole };
    });

    if (input.email) {
      await this.emailService.sendSellerInvitationEmail(
        input.email,
        seller.storeName,
        rawToken,
        input.expires_in_hours,
      );
    }

    if (input.phone) {
      await this.smsService.sendSellerInvitationSms(
        input.phone,
        seller.storeName,
        rawToken,
        input.expires_in_hours,
      );
    }

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'SELLER_INVITATION_CREATED',
      entityType: 'invitation',
      entityId: invitation.id.toString(),
      newValues: { seller_id: rawSellerId, role_code: role.code },
    });

    return this.toInvitationDto(invitation, role.code);
  }

  async listInvitations(rawSellerId: string): Promise<SellerInvitationDto[]> {
    const sellerId = this.parseId(rawSellerId, 'seller ID');
    const invitations = await this.prisma.invitation.findMany({
      where: { sellerId },
      orderBy: { createdAt: 'desc' },
      include: {
        role: { select: { code: true } },
      },
    });

    return invitations.map((inv) => this.toInvitationDto(inv, inv.role.code));
  }

  async revokeInvitation(
    rawSellerId: string,
    rawInvitationId: string,
    rawActorId: string,
  ): Promise<SellerActionResponseDto> {
    const sellerId = this.parseId(rawSellerId, 'seller ID');
    const invitationId = this.parseId(rawInvitationId, 'invitation ID');
    const actorId = this.parseId(rawActorId, 'user ID');

    const invitation = await this.prisma.invitation.findUnique({
      where: { id: invitationId },
      select: { id: true, sellerId: true, acceptedAt: true, revokedAt: true },
    });

    if (!invitation || invitation.sellerId !== sellerId) {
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
      action: 'SELLER_INVITATION_REVOKED',
      entityType: 'invitation',
      entityId: rawInvitationId,
      newValues: { seller_id: rawSellerId },
    });

    return {
      success: true,
      message: 'Seller invitation revoked',
    };
  }

  async previewInvitation(rawToken: string): Promise<SellerInvitationPreviewDto> {
    const now = new Date();
    const invitation = await this.findValidSellerInvitationOrThrow(rawToken, now);
    const conflict = await findUserByInviteTarget(this.prisma, invitation.email, invitation.phone);

    return {
      store_name: invitation.seller.storeName,
      store_slug: invitation.seller.storeSlug,
      role_code: invitation.role.code,
      role_name: invitation.role.name,
      email: invitation.email,
      phone: invitation.phone,
      account_exists: conflict !== null,
      expires_at: invitation.expiresAt.toISOString(),
    };
  }

  async onboardInvitation(
    input: OnboardSellerInvitationInput,
    context: RequestClientContext,
  ): Promise<OnboardSellerInvitationResponseDto> {
    if (!this.authService) {
      throw new AppException({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        code: ErrorCode.SERVICE_UNAVAILABLE,
        message: 'Authentication service is unavailable',
      });
    }

    const now = new Date();
    const invitation = await this.findValidSellerInvitationOrThrow(input.token, now);

    if (!invitation.email && !invitation.phone) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Invitation is missing a target email or phone',
      });
    }

    const passwordHash = await this.authService.hashPassword(input.password);
    const authService = this.authService;
    const sellerId = invitation.sellerId;

    const result = await this.prisma.$transaction(async (tx) => {
      const existingConflict = await findUserByInviteTarget(tx, invitation.email, invitation.phone);
      throwIfExistingInviteUser(existingConflict, 'Seller staff');

      const account = await authService.createAccountWithSessionTx(tx, {
        email: invitation.email ? invitation.email.toLowerCase() : null,
        phone: invitation.phone ?? null,
        emailVerifiedAt: invitation.email ? now : null,
        phoneVerifiedAt: invitation.phone ? now : null,
        passwordHash,
        fullName: input.full_name,
        locale: input.locale ?? 'en',
        accountType: 'seller',
        now,
        context,
      });

      const member = await this.claimInvitationAndCreateMemberTx(
        tx,
        invitation,
        BigInt(account.user.id),
        now,
      );

      return { account, member };
    });

    await this.authService.cacheActiveSessionAndUser(
      result.account.sessionId.toString(),
      result.account.user,
      result.account.expiresAt,
    );

    await this.auditLog?.record({
      actorUserId: BigInt(result.account.user.id),
      action: 'SELLER_INVITATION_ONBOARDED',
      entityType: 'invitation',
      entityId: invitation.id.toString(),
      ipAddress: context.ipAddress,
      userAgent: context.userAgent,
      requestId: context.requestId ?? null,
      newValues: { seller_id: sellerId.toString(), role_code: invitation.role.code },
    });

    this.logger.log(
      `Onboarded user ${result.account.user.id} into seller store ${sellerId.toString()} (${invitation.role.code})`,
    );

    return {
      user: result.account.user,
      tokens: result.account.tokens,
      seller: this.toSellerDto(invitation.seller),
      member: this.toMemberDto(result.member),
    };
  }

  private async findValidSellerInvitationOrThrow(rawToken: string, now: Date) {
    const tokenHash = this.hashToken(rawToken);
    const invitation = await this.prisma.invitation.findUnique({
      where: { tokenHash },
      include: {
        seller: true,
        role: { select: { id: true, code: true, name: true } },
      },
    });

    if (
      !invitation ||
      !invitation.sellerId ||
      !invitation.seller ||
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

    return {
      ...invitation,
      sellerId: invitation.sellerId,
      seller: invitation.seller,
    };
  }

  private async claimInvitationAndCreateMemberTx(
    tx: Prisma.TransactionClient,
    invitation: { id: bigint; sellerId: bigint; roleId: bigint },
    userId: bigint,
    now: Date,
  ) {
    const existingStoreMembership = await tx.sellerMember.findUnique({
      where: { userId },
      select: { id: true },
    });

    if (existingStoreMembership) {
      throw new AppException({
        statusCode: HttpStatus.CONFLICT,
        code: ErrorCode.CONFLICT,
        message: 'A user can own or belong to only one seller store',
      });
    }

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

    return tx.sellerMember.create({
      data: {
        sellerId: invitation.sellerId,
        userId,
        roleId: invitation.roleId,
        roleScope: 'seller',
        status: 'active',
      },
      include: sellerMemberInclude,
    });
  }

  async listPayoutMethods(rawSellerId: string): Promise<SellerPayoutMethodDto[]> {
    const sellerId = this.parseId(rawSellerId, 'seller ID');
    const items = await this.prisma.sellerPayoutMethod.findMany({
      where: { sellerId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    });
    return items.map((item) => this.toPayoutMethodDto(item));
  }

  async addPayoutMethod(
    rawSellerId: string,
    rawActorId: string,
    input: CreateSellerPayoutMethodInput,
  ): Promise<SellerPayoutMethodDto> {
    const sellerId = this.parseId(rawSellerId, 'seller ID');
    const actorId = this.parseId(rawActorId, 'user ID');

    const encrypted = encryptSecret(input.account_number, this.config.mfaEncryptionKey);
    const last4 = input.account_number.slice(-4);

    const created = await this.prisma.$transaction(async (tx) => {
      await this.validateInternationalRefsTx(tx, {
        countryCode: input.bank_country_code,
        currencyCodes: [input.account_currency_code],
      });

      if (input.is_default) {
        await tx.sellerPayoutMethod.updateMany({
          where: { sellerId, isDefault: true },
          data: { isDefault: false },
        });
      }

      return tx.sellerPayoutMethod.create({
        data: {
          sellerId,
          type: input.type,
          providerName: input.provider_name,
          accountHolderName: input.account_holder_name,
          accountNumberEncrypted: encrypted,
          accountLast4: last4,
          branchName: input.branch_name ?? null,
          bankName: input.bank_name ?? null,
          iban: input.iban ?? null,
          swiftBic: input.swift_bic ?? null,
          bankCountryCode: input.bank_country_code ?? null,
          accountCurrencyCode: input.account_currency_code,
          isDefault: input.is_default,
        },
      });
    });

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'SELLER_PAYOUT_METHOD_ADDED',
      entityType: 'seller_payout_method',
      entityId: created.id.toString(),
      newValues: {
        seller_id: rawSellerId,
        type: created.type,
        account_last4: created.accountLast4,
      },
    });

    return this.toPayoutMethodDto(created);
  }

  async updatePayoutMethod(
    rawSellerId: string,
    rawMethodId: string,
    rawActorId: string,
    input: UpdateSellerPayoutMethodInput,
  ): Promise<SellerPayoutMethodDto> {
    const sellerId = this.parseId(rawSellerId, 'seller ID');
    const methodId = this.parseId(rawMethodId, 'payout method ID');
    const actorId = this.parseId(rawActorId, 'user ID');

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.sellerPayoutMethod.findFirst({
        where: { id: methodId, sellerId },
      });
      if (!existing) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Payout method not found',
        });
      }

      await this.validateInternationalRefsTx(tx, {
        countryCode: input.bank_country_code ?? undefined,
        currencyCodes: input.account_currency_code ? [input.account_currency_code] : [],
      });

      if (input.is_default) {
        await tx.sellerPayoutMethod.updateMany({
          where: { sellerId, isDefault: true, id: { not: methodId } },
          data: { isDefault: false },
        });
      }

      const encryptedUpdate = input.account_number
        ? {
            accountNumberEncrypted: encryptSecret(
              input.account_number,
              this.config.mfaEncryptionKey,
            ),
            accountLast4: input.account_number.slice(-4),
          }
        : {};

      return tx.sellerPayoutMethod.update({
        where: { id: methodId },
        data: {
          ...(input.type !== undefined ? { type: input.type } : {}),
          ...(input.provider_name !== undefined ? { providerName: input.provider_name } : {}),
          ...(input.account_holder_name !== undefined
            ? { accountHolderName: input.account_holder_name }
            : {}),
          ...encryptedUpdate,
          ...(input.branch_name !== undefined ? { branchName: input.branch_name } : {}),
          ...(input.bank_name !== undefined ? { bankName: input.bank_name } : {}),
          ...(input.iban !== undefined ? { iban: input.iban } : {}),
          ...(input.swift_bic !== undefined ? { swiftBic: input.swift_bic } : {}),
          ...(input.bank_country_code !== undefined
            ? { bankCountryCode: input.bank_country_code }
            : {}),
          ...(input.account_currency_code !== undefined
            ? { accountCurrencyCode: input.account_currency_code }
            : {}),
          ...(input.is_default !== undefined ? { isDefault: input.is_default } : {}),
        },
      });
    });

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'SELLER_PAYOUT_METHOD_UPDATED',
      entityType: 'seller_payout_method',
      entityId: updated.id.toString(),
      newValues: { seller_id: rawSellerId, is_default: updated.isDefault },
    });

    return this.toPayoutMethodDto(updated);
  }

  async setDefaultPayoutMethod(
    rawSellerId: string,
    rawMethodId: string,
    rawActorId: string,
  ): Promise<SellerPayoutMethodDto> {
    const sellerId = this.parseId(rawSellerId, 'seller ID');
    const methodId = this.parseId(rawMethodId, 'payout method ID');
    const actorId = this.parseId(rawActorId, 'user ID');

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.sellerPayoutMethod.findFirst({
        where: { id: methodId, sellerId },
      });
      if (!existing) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Payout method not found',
        });
      }

      await tx.sellerPayoutMethod.updateMany({
        where: { sellerId, isDefault: true, id: { not: methodId } },
        data: { isDefault: false },
      });

      return tx.sellerPayoutMethod.update({
        where: { id: methodId },
        data: { isDefault: true },
      });
    });

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'SELLER_PAYOUT_METHOD_SET_DEFAULT',
      entityType: 'seller_payout_method',
      entityId: updated.id.toString(),
      newValues: { seller_id: rawSellerId },
    });

    return this.toPayoutMethodDto(updated);
  }

  async deletePayoutMethod(
    rawSellerId: string,
    rawMethodId: string,
    rawActorId: string,
  ): Promise<SellerActionResponseDto> {
    const sellerId = this.parseId(rawSellerId, 'seller ID');
    const methodId = this.parseId(rawMethodId, 'payout method ID');
    const actorId = this.parseId(rawActorId, 'user ID');

    const existing = await this.prisma.sellerPayoutMethod.findFirst({
      where: { id: methodId, sellerId },
      select: { id: true },
    });
    if (!existing) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Payout method not found',
      });
    }

    await this.prisma.sellerPayoutMethod.delete({ where: { id: methodId } });

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'SELLER_PAYOUT_METHOD_DELETED',
      entityType: 'seller_payout_method',
      entityId: rawMethodId,
      oldValues: { seller_id: rawSellerId },
    });

    return { success: true, message: 'Payout method deleted' };
  }

  async listTaxRegistrations(rawSellerId: string): Promise<SellerTaxRegistrationDto[]> {
    const sellerId = this.parseId(rawSellerId, 'seller ID');
    const items = await this.prisma.taxRegistration.findMany({
      where: { sellerId },
      orderBy: [{ isPrimary: 'desc' }, { createdAt: 'desc' }],
    });
    return items.map((item) => this.toTaxRegistrationDto(item));
  }

  async createTaxRegistration(
    rawSellerId: string,
    rawActorId: string,
    input: CreateSellerTaxRegistrationInput,
  ): Promise<SellerTaxRegistrationDto> {
    const sellerId = this.parseId(rawSellerId, 'seller ID');
    const actorId = this.parseId(rawActorId, 'user ID');

    const created = await this.prisma.$transaction(async (tx) => {
      await this.validateInternationalRefsTx(tx, {
        countryCode: input.country_code,
      });

      const conflict = await tx.taxRegistration.findFirst({
        where: {
          countryCode: input.country_code,
          taxType: input.tax_type,
          taxId: input.tax_id,
        },
        select: { id: true },
      });
      if (conflict) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: 'This tax registration is already registered in the selected country',
        });
      }

      if (input.is_primary) {
        await tx.taxRegistration.updateMany({
          where: { sellerId, isPrimary: true },
          data: { isPrimary: false },
        });
      }

      return tx.taxRegistration.create({
        data: {
          sellerId,
          countryCode: input.country_code,
          taxType: input.tax_type,
          taxId: input.tax_id,
          isPrimary: input.is_primary,
          expiresOn: input.expires_on ? new Date(`${input.expires_on}T00:00:00.000Z`) : null,
        },
      });
    });

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'SELLER_TAX_REGISTRATION_CREATED',
      entityType: 'tax_registration',
      entityId: created.id.toString(),
      newValues: {
        seller_id: rawSellerId,
        country_code: created.countryCode,
        tax_type: created.taxType,
      },
    });

    return this.toTaxRegistrationDto(created);
  }

  async updateTaxRegistration(
    rawSellerId: string,
    rawRegistrationId: string,
    rawActorId: string,
    input: UpdateSellerTaxRegistrationInput,
  ): Promise<SellerTaxRegistrationDto> {
    const sellerId = this.parseId(rawSellerId, 'seller ID');
    const registrationId = this.parseId(rawRegistrationId, 'tax registration ID');
    const actorId = this.parseId(rawActorId, 'user ID');

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.taxRegistration.findFirst({
        where: { id: registrationId, sellerId },
      });
      if (!existing) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Tax registration not found',
        });
      }

      const nextCountry = input.country_code ?? existing.countryCode;
      const nextTaxType = input.tax_type ?? existing.taxType;
      const nextTaxId = input.tax_id ?? existing.taxId;
      const identityChanged =
        nextCountry !== existing.countryCode ||
        nextTaxType !== existing.taxType ||
        nextTaxId !== existing.taxId;

      if (input.country_code) {
        await this.validateInternationalRefsTx(tx, {
          countryCode: input.country_code,
        });
      }

      if (identityChanged) {
        const conflict = await tx.taxRegistration.findFirst({
          where: {
            countryCode: nextCountry,
            taxType: nextTaxType,
            taxId: nextTaxId,
            id: { not: registrationId },
          },
          select: { id: true },
        });
        if (conflict) {
          throw new AppException({
            statusCode: HttpStatus.CONFLICT,
            code: ErrorCode.CONFLICT,
            message: 'This tax registration is already registered in the selected country',
          });
        }
      }

      if (input.is_primary) {
        await tx.taxRegistration.updateMany({
          where: { sellerId, isPrimary: true, id: { not: registrationId } },
          data: { isPrimary: false },
        });
      }

      return tx.taxRegistration.update({
        where: { id: registrationId },
        data: {
          ...(input.country_code !== undefined ? { countryCode: input.country_code } : {}),
          ...(input.tax_type !== undefined ? { taxType: input.tax_type } : {}),
          ...(input.tax_id !== undefined ? { taxId: input.tax_id } : {}),
          ...(input.is_primary !== undefined ? { isPrimary: input.is_primary } : {}),
          ...(input.expires_on !== undefined
            ? {
                expiresOn: input.expires_on ? new Date(`${input.expires_on}T00:00:00.000Z`) : null,
              }
            : {}),
          ...(identityChanged
            ? {
                status: 'pending',
                rejectionReason: null,
                verifiedAt: null,
                verifiedByUserId: null,
              }
            : {}),
        },
      });
    });

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'SELLER_TAX_REGISTRATION_UPDATED',
      entityType: 'tax_registration',
      entityId: updated.id.toString(),
      newValues: { seller_id: rawSellerId, status: updated.status },
    });

    return this.toTaxRegistrationDto(updated);
  }

  async deleteTaxRegistration(
    rawSellerId: string,
    rawRegistrationId: string,
    rawActorId: string,
  ): Promise<SellerActionResponseDto> {
    const sellerId = this.parseId(rawSellerId, 'seller ID');
    const registrationId = this.parseId(rawRegistrationId, 'tax registration ID');
    const actorId = this.parseId(rawActorId, 'user ID');

    const existing = await this.prisma.taxRegistration.findFirst({
      where: { id: registrationId, sellerId },
      select: { id: true },
    });
    if (!existing) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Tax registration not found',
      });
    }

    await this.prisma.taxRegistration.delete({ where: { id: registrationId } });

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'SELLER_TAX_REGISTRATION_DELETED',
      entityType: 'tax_registration',
      entityId: rawRegistrationId,
      oldValues: { seller_id: rawSellerId },
    });

    return { success: true, message: 'Tax registration deleted' };
  }

  async listPolicies(rawSellerId: string): Promise<SellerPolicyDto[]> {
    const sellerId = this.parseId(rawSellerId, 'seller ID');
    const policies = await this.prisma.sellerPolicy.findMany({
      where: { sellerId },
      orderBy: [{ type: 'asc' }, { version: 'desc' }],
    });
    return policies.map((p) => this.toPolicyDto(p));
  }

  async createPolicy(
    rawSellerId: string,
    rawActorId: string,
    input: CreateSellerPolicyInput,
  ): Promise<SellerPolicyDto> {
    const sellerId = this.parseId(rawSellerId, 'seller ID');
    const actorId = this.parseId(rawActorId, 'user ID');

    const created = await this.prisma.$transaction(async (tx) => {
      const latest = await tx.sellerPolicy.findFirst({
        where: { sellerId, type: input.type },
        orderBy: { version: 'desc' },
        select: { version: true },
      });

      const nextVersion = (latest?.version ?? 0) + 1;

      return tx.sellerPolicy.create({
        data: {
          sellerId,
          type: input.type,
          version: nextVersion,
          content: input.content,
          returnWindowDays: input.return_window_days ?? null,
          createdByUserId: actorId,
        },
      });
    });

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'SELLER_POLICY_CREATED',
      entityType: 'seller_policy',
      entityId: created.id.toString(),
      newValues: { seller_id: rawSellerId, type: created.type, version: created.version },
    });

    return this.toPolicyDto(created);
  }

  private async upsertSellerRoleTx(
    tx: Prisma.TransactionClient,
    code: string,
  ): Promise<{ id: bigint; code: string; name: string }> {
    const def = SELLER_ROLE_DEFINITIONS[code] ?? {
      name: code,
      description: `Seller ${code} role`,
    };
    return tx.role.upsert({
      where: {
        scope_code: {
          scope: 'seller',
          code,
        },
      },
      update: {},
      create: {
        scope: 'seller',
        code,
        name: def.name,
        description: def.description,
        isSystem: true,
      },
      select: { id: true, code: true, name: true },
    });
  }

  private async ensureNotLastSellerOwnerTx(
    tx: Prisma.TransactionClient,
    sellerId: bigint,
    excludingMemberId: bigint,
  ): Promise<void> {
    const remainingOwners = await tx.sellerMember.count({
      where: {
        sellerId,
        id: { not: excludingMemberId },
        status: 'active',
        role: {
          scope: 'seller',
          code: 'seller_owner',
        },
      },
    });

    if (remainingOwners === 0) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Seller store must retain at least one active seller_owner',
      });
    }
  }

  private buildVerificationSnapshot(
    seller: Seller,
    docs?: Array<{
      id: bigint;
      documentTypeCode: string;
      status: string;
      checksumSha256: string;
    }>,
  ): Prisma.InputJsonObject {
    const base: Record<string, Prisma.InputJsonValue | null> = {
      legal_name: seller.legalName,
      store_name: seller.storeName,
      store_slug: seller.storeSlug,
      tax_id: seller.taxId,
      vat_number: seller.vatNumber,
      trade_license_number: seller.tradeLicenseNumber,
      email: seller.email,
      phone: seller.phone,
      country_code: seller.countryCode,
    };

    if (docs && docs.length > 0) {
      base.documents = docs.map((d) => ({
        id: d.id.toString(),
        document_type_code: d.documentTypeCode,
        status: d.status,
        checksum_sha256: d.checksumSha256,
      }));
    }

    return base;
  }

  private slugifyStoreName(storeName: string): string {
    const normalized = storeName
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 68)
      .replace(/-+$/g, '');
    return normalized.length >= 3 ? normalized : 'store';
  }

  private async validateInternationalRefsTx(
    db: Prisma.TransactionClient | PrismaService,
    refs: {
      countryCode?: string;
      currencyCodes?: string[];
      localeCode?: string | null;
    },
  ): Promise<void> {
    if (refs.countryCode && 'country' in db && db.country) {
      const country = await db.country.findUnique({
        where: { code: refs.countryCode },
        select: { code: true, isActive: true },
      });
      if (!country || !country.isActive) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.VALIDATION_ERROR,
          message: `Unsupported or inactive country_code: ${refs.countryCode}`,
        });
      }
    }

    if (refs.currencyCodes && refs.currencyCodes.length > 0 && 'currency' in db && db.currency) {
      const uniqueCodes = Array.from(new Set(refs.currencyCodes));
      const currencies = await db.currency.findMany({
        where: { code: { in: uniqueCodes }, isActive: true },
        select: { code: true },
      });
      const activeSet = new Set(currencies.map((c) => c.code));
      const missing = uniqueCodes.find((code) => !activeSet.has(code));
      if (missing) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.VALIDATION_ERROR,
          message: `Unsupported or inactive currency_code: ${missing}`,
        });
      }
    }

    if (refs.localeCode && 'locale' in db && db.locale) {
      const locale = await db.locale.findUnique({
        where: { code: refs.localeCode },
        select: { code: true, isActive: true },
      });
      if (!locale || !locale.isActive) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.VALIDATION_ERROR,
          message: `Unsupported or inactive default_locale: ${refs.localeCode}`,
        });
      }
    }
  }

  private async assertUniqueCountryTaxIdTx(
    db: Prisma.TransactionClient | PrismaService,
    countryCode: string,
    taxId: string | null,
    excludeSellerId?: bigint,
  ): Promise<void> {
    if (!taxId) {
      return;
    }

    const existing = await db.seller.findFirst({
      where: {
        countryCode,
        taxId,
        ...(excludeSellerId !== undefined ? { id: { not: excludeSellerId } } : {}),
      },
      select: { id: true },
    });

    if (existing) {
      throw new AppException({
        statusCode: HttpStatus.CONFLICT,
        code: ErrorCode.CONFLICT,
        message: 'Tax ID is already registered in this country',
      });
    }
  }

  private async resolveUniqueStoreSlugTx(
    tx: Prisma.TransactionClient,
    storeName: string,
    requestedSlug?: string,
  ): Promise<string> {
    if (requestedSlug) {
      const conflict = await tx.seller.findUnique({
        where: { storeSlug: requestedSlug },
        select: { id: true },
      });
      if (conflict) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: 'Store slug is already in use',
        });
      }
      return requestedSlug;
    }

    const baseSlug = this.slugifyStoreName(storeName);
    const baseTaken = await tx.seller.findUnique({
      where: { storeSlug: baseSlug },
      select: { id: true },
    });
    if (!baseTaken) {
      return baseSlug;
    }

    for (let attempt = 0; attempt < 5; attempt++) {
      const candidate = `${baseSlug}-${randomBytes(3).toString('hex')}`;
      const taken = await tx.seller.findUnique({
        where: { storeSlug: candidate },
        select: { id: true },
      });
      if (!taken) {
        return candidate;
      }
    }

    return `${baseSlug}-${Date.now().toString(36)}`;
  }

  private hashToken(rawToken: string): string {
    return hashInvitationToken(rawToken);
  }

  private toSellerDto(seller: Seller, documents?: Document[]): SellerDto {
    return {
      id: seller.id.toString(),
      legal_name: seller.legalName,
      store_name: seller.storeName,
      store_slug: seller.storeSlug,
      tax_id: seller.taxId,
      vat_number: seller.vatNumber,
      trade_license_number: seller.tradeLicenseNumber,
      email: seller.email,
      phone: seller.phone,
      address_line1: seller.addressLine1,
      address_line2: seller.addressLine2,
      city: seller.city,
      region: seller.region,
      postal_code: seller.postalCode,
      country_code: seller.countryCode,
      default_currency_code: seller.defaultCurrencyCode,
      default_locale: seller.defaultLocale ?? null,
      timezone: seller.timezone ?? null,
      logo_url: seller.logoUrl,
      banner_url: seller.bannerUrl,
      description: seller.description,
      b2b_min_order_value: seller.b2bMinOrderValue.toString(),
      b2b_min_order_currency_code: seller.b2bMinOrderCurrencyCode,
      payout_hold: seller.payoutHold,
      verification_status: seller.verificationStatus,
      rejection_reason: seller.rejectionReason,
      approved_at: seller.approvedAt ? seller.approvedAt.toISOString() : null,
      created_by_user_id: seller.createdByUserId.toString(),
      created_at: seller.createdAt.toISOString(),
      updated_at: seller.updatedAt.toISOString(),
      ...(documents && documents.length > 0 && this.documentsService
        ? { documents: documents.map((d) => this.documentsService!.toDocumentDto(d)) }
        : {}),
    };
  }

  private toVerificationDto(v: SellerVerification): SellerVerificationDto {
    return {
      id: v.id.toString(),
      seller_id: v.sellerId.toString(),
      status: v.status,
      submitted_at: v.submittedAt.toISOString(),
      reviewed_at: v.reviewedAt ? v.reviewedAt.toISOString() : null,
      review_note: v.reviewNote,
    };
  }

  private toMemberDto(
    member: Prisma.SellerMemberGetPayload<{ include: typeof sellerMemberInclude }>,
  ): SellerMemberDto {
    return {
      id: member.id.toString(),
      seller_id: member.sellerId.toString(),
      user_id: member.userId.toString(),
      full_name: member.user.fullName,
      email: member.user.email,
      phone: member.user.phone,
      role_code: member.role.code,
      role_name: member.role.name,
      status: member.status,
      created_at: member.createdAt.toISOString(),
    };
  }

  private toInvitationDto(
    inv: {
      id: bigint;
      sellerId: bigint | null;
      email: string | null;
      phone: string | null;
      expiresAt: Date;
      acceptedAt: Date | null;
      revokedAt: Date | null;
      createdAt: Date;
    },
    roleCode: string,
  ): SellerInvitationDto {
    return {
      id: inv.id.toString(),
      seller_id: inv.sellerId ? inv.sellerId.toString() : '',
      role_code: roleCode,
      email: inv.email,
      phone: inv.phone,
      expires_at: inv.expiresAt.toISOString(),
      accepted_at: inv.acceptedAt ? inv.acceptedAt.toISOString() : null,
      revoked_at: inv.revokedAt ? inv.revokedAt.toISOString() : null,
      created_at: inv.createdAt.toISOString(),
    };
  }

  private toPayoutMethodDto(item: SellerPayoutMethod): SellerPayoutMethodDto {
    return {
      id: item.id.toString(),
      seller_id: item.sellerId.toString(),
      type: item.type,
      provider_name: item.providerName,
      account_holder_name: item.accountHolderName,
      account_last4: item.accountLast4,
      branch_name: item.branchName,
      bank_name: item.bankName ?? null,
      iban: item.iban ?? null,
      swift_bic: item.swiftBic ?? null,
      bank_country_code: item.bankCountryCode ?? null,
      account_currency_code: item.accountCurrencyCode,
      is_default: item.isDefault,
      verified_at: item.verifiedAt ? item.verifiedAt.toISOString() : null,
      created_at: item.createdAt.toISOString(),
    };
  }

  private toPolicyDto(policy: SellerPolicy): SellerPolicyDto {
    return {
      id: policy.id.toString(),
      seller_id: policy.sellerId.toString(),
      type: policy.type,
      version: policy.version,
      content: policy.content,
      return_window_days: policy.returnWindowDays,
      effective_from: policy.effectiveFrom.toISOString(),
      created_at: policy.createdAt.toISOString(),
    };
  }

  private toTaxRegistrationDto(item: TaxRegistration): SellerTaxRegistrationDto {
    return {
      id: item.id.toString(),
      seller_id: item.sellerId ? item.sellerId.toString() : '',
      country_code: item.countryCode,
      tax_type: item.taxType,
      tax_id: item.taxId,
      is_primary: item.isPrimary,
      status: item.status,
      rejection_reason: item.rejectionReason ?? null,
      verified_at: item.verifiedAt ? item.verifiedAt.toISOString() : null,
      expires_on: item.expiresOn ? item.expiresOn.toISOString().slice(0, 10) : null,
      created_at: item.createdAt.toISOString(),
      updated_at: item.updatedAt.toISOString(),
    };
  }
}
