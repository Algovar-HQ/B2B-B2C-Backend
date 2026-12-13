import { HttpStatus, Injectable, Logger, Optional } from '@nestjs/common';
import { type Prisma } from '@prisma/client';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { PrismaService } from '../../database/prisma.service';
import { AuditLogService } from '../audit/audit-log.service';
import {
  type AdminCompaniesPageDto,
  type AdminCompaniesQuery,
  type AdminSellersPageDto,
  type AdminSellersQuery,
  type AdminTaxRegistrationDto,
  type AdminTaxRegistrationsPageDto,
  type AdminTaxRegistrationsQuery,
  type VerifyTaxRegistrationInput,
} from './dto/admin-verifications.dto';

@Injectable()
export class AdminVerificationsService {
  private readonly logger = new Logger(AdminVerificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly auditLog?: AuditLogService,
  ) {}

  private parseId(raw: string, entity: string): bigint {
    if (!/^\d+$/.test(raw)) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: `Invalid ${entity} id "${raw}"`,
      });
    }
    return BigInt(raw);
  }

  async listCompanies(query: AdminCompaniesQuery): Promise<AdminCompaniesPageDto> {
    const where: Prisma.CompanyWhereInput = {};
    if (query.verification_status) {
      where.verificationStatus = query.verification_status;
    }
    if (query.country_code) {
      where.countryCode = query.country_code;
    }
    if (query.search) {
      const q = query.search;
      where.OR = [
        { legalName: { contains: q, mode: 'insensitive' } },
        { tradingName: { contains: q, mode: 'insensitive' } },
        { tradeLicenseNumber: { contains: q, mode: 'insensitive' } },
        { taxId: { contains: q, mode: 'insensitive' } },
        { email: { contains: q, mode: 'insensitive' } },
      ];
    }

    const skip = (query.page - 1) * query.page_size;
    const [total, rows] = await Promise.all([
      this.prisma.company.count({ where }),
      this.prisma.company.findMany({
        where,
        skip,
        take: query.page_size,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: {
          createdBy: { select: { id: true, fullName: true, email: true } },
          _count: { select: { documents: true, taxRegistrations: true } },
        },
      }),
    ]);

    return {
      items: rows.map((c) => ({
        id: c.id.toString(),
        legal_name: c.legalName,
        trading_name: c.tradingName,
        trade_license_number: c.tradeLicenseNumber,
        tax_id: c.taxId,
        vat_number: c.vatNumber,
        email: c.email,
        phone: c.phone,
        country_code: c.countryCode,
        default_currency_code: c.defaultCurrencyCode,
        is_tax_exempt: c.isTaxExempt,
        verification_status: c.verificationStatus,
        rejection_reason: c.rejectionReason,
        verified_at: c.verifiedAt ? c.verifiedAt.toISOString() : null,
        documents_count: c._count.documents,
        tax_registrations_count: c._count.taxRegistrations,
        created_by: {
          id: c.createdBy.id.toString(),
          full_name: c.createdBy.fullName,
          email: c.createdBy.email,
        },
        created_at: c.createdAt.toISOString(),
        updated_at: c.updatedAt.toISOString(),
      })),
      total,
      page: query.page,
      page_size: query.page_size,
    };
  }

  async listSellers(query: AdminSellersQuery): Promise<AdminSellersPageDto> {
    const where: Prisma.SellerWhereInput = {};
    if (query.verification_status) {
      where.verificationStatus = query.verification_status;
    }
    if (query.country_code) {
      where.countryCode = query.country_code;
    }
    if (query.search) {
      const q = query.search;
      where.OR = [
        { storeName: { contains: q, mode: 'insensitive' } },
        { storeSlug: { contains: q, mode: 'insensitive' } },
        { legalName: { contains: q, mode: 'insensitive' } },
        { taxId: { contains: q, mode: 'insensitive' } },
        { email: { contains: q, mode: 'insensitive' } },
      ];
    }

    const skip = (query.page - 1) * query.page_size;
    const [total, rows] = await Promise.all([
      this.prisma.seller.count({ where }),
      this.prisma.seller.findMany({
        where,
        skip,
        take: query.page_size,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: {
          createdBy: { select: { id: true, fullName: true, email: true } },
          _count: {
            select: { documents: true, verifications: true, taxRegistrations: true },
          },
        },
      }),
    ]);

    return {
      items: rows.map((s) => ({
        id: s.id.toString(),
        store_name: s.storeName,
        store_slug: s.storeSlug,
        legal_name: s.legalName,
        tax_id: s.taxId,
        vat_number: s.vatNumber,
        trade_license_number: s.tradeLicenseNumber,
        email: s.email,
        phone: s.phone,
        country_code: s.countryCode,
        default_currency_code: s.defaultCurrencyCode,
        payout_hold: s.payoutHold,
        verification_status: s.verificationStatus,
        rejection_reason: s.rejectionReason,
        approved_at: s.approvedAt ? s.approvedAt.toISOString() : null,
        documents_count: s._count.documents,
        verifications_count: s._count.verifications,
        tax_registrations_count: s._count.taxRegistrations,
        created_by: {
          id: s.createdBy.id.toString(),
          full_name: s.createdBy.fullName,
          email: s.createdBy.email,
        },
        created_at: s.createdAt.toISOString(),
        updated_at: s.updatedAt.toISOString(),
      })),
      total,
      page: query.page,
      page_size: query.page_size,
    };
  }

  private toTaxRegistrationDto(row: {
    id: bigint;
    companyId: bigint | null;
    sellerId: bigint | null;
    countryCode: string;
    taxType: string;
    taxId: string;
    isPrimary: boolean;
    status: string;
    rejectionReason: string | null;
    verifiedAt: Date | null;
    expiresOn: Date | null;
    createdAt: Date;
    updatedAt: Date;
    country: { name: string };
    company: { legalName: string } | null;
    seller: { storeName: string; legalName: string } | null;
  }): AdminTaxRegistrationDto {
    const ownerType = row.companyId ? 'company' : 'seller';
    const ownerName = row.company
      ? row.company.legalName
      : (row.seller?.storeName ?? row.seller?.legalName ?? 'Unknown');

    return {
      id: row.id.toString(),
      owner_type: ownerType,
      company_id: row.companyId ? row.companyId.toString() : null,
      seller_id: row.sellerId ? row.sellerId.toString() : null,
      owner_name: ownerName,
      country_code: row.countryCode,
      country_name: row.country.name,
      tax_type: row.taxType,
      tax_id: row.taxId,
      is_primary: row.isPrimary,
      status: row.status,
      rejection_reason: row.rejectionReason,
      verified_at: row.verifiedAt ? row.verifiedAt.toISOString() : null,
      expires_on: row.expiresOn ? row.expiresOn.toISOString().slice(0, 10) : null,
      created_at: row.createdAt.toISOString(),
      updated_at: row.updatedAt.toISOString(),
    };
  }

  async listTaxRegistrations(
    query: AdminTaxRegistrationsQuery,
  ): Promise<AdminTaxRegistrationsPageDto> {
    const where: Prisma.TaxRegistrationWhereInput = {};
    if (query.status) {
      where.status = query.status;
    }
    if (query.owner_type === 'company') {
      where.companyId = { not: null };
    } else if (query.owner_type === 'seller') {
      where.sellerId = { not: null };
    }
    if (query.country_code) {
      where.countryCode = query.country_code;
    }
    if (query.tax_type) {
      where.taxType = query.tax_type;
    }
    if (query.search) {
      const q = query.search;
      where.OR = [
        { taxId: { contains: q, mode: 'insensitive' } },
        { company: { legalName: { contains: q, mode: 'insensitive' } } },
        { seller: { storeName: { contains: q, mode: 'insensitive' } } },
        { seller: { legalName: { contains: q, mode: 'insensitive' } } },
      ];
    }

    const skip = (query.page - 1) * query.page_size;
    const [total, rows] = await Promise.all([
      this.prisma.taxRegistration.count({ where }),
      this.prisma.taxRegistration.findMany({
        where,
        skip,
        take: query.page_size,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: {
          country: { select: { name: true } },
          company: { select: { legalName: true } },
          seller: { select: { storeName: true, legalName: true } },
        },
      }),
    ]);

    return {
      items: rows.map((r) => this.toTaxRegistrationDto(r)),
      total,
      page: query.page,
      page_size: query.page_size,
    };
  }

  async verifyTaxRegistration(
    rawId: string,
    rawActorId: string,
    input: VerifyTaxRegistrationInput,
  ): Promise<AdminTaxRegistrationDto> {
    const id = this.parseId(rawId, 'tax registration');
    const actorUserId = BigInt(rawActorId);

    const { existing, updated } = await this.prisma.$transaction(async (tx) => {
      const found = await tx.taxRegistration.findUnique({ where: { id } });
      if (!found) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Tax registration not found',
        });
      }

      const isVerified = input.status === 'verified';
      const saved = await tx.taxRegistration.update({
        where: { id },
        data: {
          status: input.status,
          verifiedAt: isVerified ? new Date() : null,
          verifiedByUserId: actorUserId,
          rejectionReason: isVerified ? null : (input.rejection_reason ?? null),
        },
        include: {
          country: { select: { name: true } },
          company: { select: { legalName: true } },
          seller: { select: { storeName: true, legalName: true } },
        },
      });

      return { existing: found, updated: saved };
    });

    await this.auditLog?.record({
      actorUserId,
      companyId: existing.companyId ?? undefined,
      sellerId: existing.sellerId ?? undefined,
      action:
        input.status === 'verified'
          ? 'ADMIN_TAX_REGISTRATION_VERIFIED'
          : 'ADMIN_TAX_REGISTRATION_REJECTED',
      entityType: 'tax_registration',
      entityId: id.toString(),
      oldValues: { status: existing.status, rejection_reason: existing.rejectionReason },
      newValues: { status: updated.status, rejection_reason: updated.rejectionReason },
    });

    this.logger.log(
      `Tax registration ${id.toString()} marked "${updated.status}" by admin ${rawActorId}`,
    );

    return this.toTaxRegistrationDto(updated);
  }
}
