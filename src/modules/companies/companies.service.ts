import { HttpStatus, Injectable, Logger, Optional } from '@nestjs/common';
import { type Company, type Document, Prisma } from '@prisma/client';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { type AuthenticatedUser } from '../../common/types/auth-user.type';
import { buildPaginationMeta } from '../../common/validation/query.schema';
import { PrismaService } from '../../database/prisma.service';
import { AuditLogService } from '../audit/audit-log.service';
import {
  type CompanyUploadFileFields,
  DocumentsService,
  type PreparedOwnerDocument,
} from '../documents/documents.service';
import { type UploadedDocumentFile } from '../documents/dto/document.dto';
import {
  type CompanyDto,
  type CreateCompanyInput,
  type ListCompaniesQuery,
  type PaginatedCompaniesResponseDto,
  type UpdateCompanyInput,
  type VerifyCompanyInput,
} from './dto/company.dto';

const PLATFORM_ADMIN_ROLES = new Set(['super_admin', 'platform_admin']);

@Injectable()
export class CompaniesService {
  private readonly logger = new Logger(CompaniesService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly auditLog?: AuditLogService,
    @Optional() private readonly documentsService?: DocumentsService,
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

  async createCompany(
    rawUserId: string,
    input: CreateCompanyInput,
    files?: CompanyUploadFileFields,
  ): Promise<CompanyDto> {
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
        message: 'Verify your email or phone number before creating a company',
      });
    }

    const existing = await this.prisma.company.findUnique({
      where: { createdByUserId: userId },
      select: { id: true },
    });

    if (existing) {
      throw new AppException({
        statusCode: HttpStatus.CONFLICT,
        code: ErrorCode.CONFLICT,
        message: 'User already owns a company',
      });
    }

    const preparedDocs: PreparedOwnerDocument[] = this.documentsService
      ? await this.documentsService.prepareOwnerCreationDocuments(
          'company',
          files as Partial<Record<string, UploadedDocumentFile[]>> | undefined,
          input.country_code,
        )
      : [];

    const companyData = {
      legalName: input.legal_name,
      tradingName: input.trading_name ?? null,
      taxId: input.tax_id ?? null,
      vatNumber: input.vat_number ?? null,
      tradeLicenseNumber: input.trade_license_number ?? null,
      email: input.email ?? null,
      phone: input.phone ?? null,
      countryCode: input.country_code,
      defaultCurrencyCode: input.default_currency_code,
      defaultLocale: input.default_locale ?? null,
      timezone: input.timezone ?? null,
      createdByUserId: userId,
    };

    let created: Company;
    let documents: Document[] = [];
    const writtenStorageKeys: string[] = [];

    try {
      if (preparedDocs.length > 0 && this.documentsService) {
        const txResult = await this.prisma.$transaction(async (tx) => {
          const dupCheck = await tx.company.findUnique({
            where: { createdByUserId: userId },
            select: { id: true },
          });
          if (dupCheck) {
            throw new AppException({
              statusCode: HttpStatus.CONFLICT,
              code: ErrorCode.CONFLICT,
              message: 'User already owns a company',
            });
          }

          const companyRow = await tx.company.create({ data: companyData });
          const docRows = await this.documentsService!.persistOwnerCreationDocumentsTx(
            tx,
            'company',
            companyRow.id,
            userId,
            preparedDocs,
            writtenStorageKeys,
          );
          return { companyRow, docRows };
        });
        created = txResult.companyRow;
        documents = txResult.docRows;
      } else {
        created = await this.prisma.company.create({ data: companyData });
      }
    } catch (error) {
      await this.documentsService?.cleanupStorageKeys(writtenStorageKeys);
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: 'User already owns a company',
        });
      }
      throw error;
    }

    await this.auditLog?.record({
      actorUserId: userId,
      action: 'COMPANY_CREATED',
      entityType: 'company',
      entityId: created.id.toString(),
      newValues: {
        legal_name: created.legalName,
        uploaded_documents_count: documents.length,
      },
    });

    this.logger.log(
      `Created company ${created.id.toString()} by user ${rawUserId} (${documents.length} documents)`,
    );
    return this.toCompanyDto(created, documents);
  }

  async listCompanies(query: ListCompaniesQuery): Promise<PaginatedCompaniesResponseDto> {
    const {
      page,
      limit,
      search,
      verification_status: verificationStatus,
      country_code: countryCode,
      is_tax_exempt: isTaxExempt,
    } = query;
    const skip = (page - 1) * limit;

    const conditions: Prisma.CompanyWhereInput[] = [];
    if (search) {
      conditions.push({
        OR: [
          { legalName: { contains: search, mode: 'insensitive' } },
          { tradingName: { contains: search, mode: 'insensitive' } },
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
    if (isTaxExempt !== undefined) {
      conditions.push({ isTaxExempt });
    }

    const where: Prisma.CompanyWhereInput =
      conditions.length === 0 ? {} : conditions.length === 1 ? conditions[0] : { AND: conditions };

    const [companies, total] = await this.prisma.$transaction([
      this.prisma.company.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.company.count({ where }),
    ]);

    return {
      items: companies.map((company) => this.toCompanyDto(company)),
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  async getMyCompany(rawUserId: string): Promise<CompanyDto> {
    const userId = this.parseId(rawUserId, 'user ID');
    const company = await this.prisma.company.findUnique({
      where: { createdByUserId: userId },
    });

    if (!company) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Company not found',
      });
    }

    return this.toCompanyDto(company);
  }

  async getCompany(rawCompanyId: string, actor: AuthenticatedUser): Promise<CompanyDto> {
    const company = await this.findCompanyOrThrow(rawCompanyId);
    this.assertAccess(company, actor, true);
    return this.toCompanyDto(company);
  }

  async updateCompany(
    rawCompanyId: string,
    actor: AuthenticatedUser,
    input: UpdateCompanyInput,
  ): Promise<CompanyDto> {
    const company = await this.findCompanyOrThrow(rawCompanyId);
    this.assertAccess(company, actor, false);

    const actorId = this.parseId(actor.id, 'user ID');
    const updated = await this.prisma.company.update({
      where: { id: company.id },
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
        ...(input.country_code !== undefined ? { countryCode: input.country_code } : {}),
        ...(input.default_currency_code !== undefined
          ? { defaultCurrencyCode: input.default_currency_code }
          : {}),
        ...(input.default_locale !== undefined ? { defaultLocale: input.default_locale } : {}),
        ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
      },
    });

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'COMPANY_UPDATED',
      entityType: 'company',
      entityId: rawCompanyId,
    });

    return this.toCompanyDto(updated);
  }

  async verifyCompany(
    rawCompanyId: string,
    rawAdminId: string,
    input: VerifyCompanyInput,
  ): Promise<CompanyDto> {
    const company = await this.findCompanyOrThrow(rawCompanyId);
    const adminId = this.parseId(rawAdminId, 'user ID');

    const now = new Date();
    const updated = await this.prisma.company.update({
      where: { id: company.id },
      data: {
        verificationStatus: input.decision,
        verifiedByUserId: adminId,
        verifiedAt: input.decision === 'verified' ? now : null,
        rejectionReason: input.decision === 'rejected' ? (input.rejection_reason ?? null) : null,
        ...(input.is_tax_exempt !== undefined ? { isTaxExempt: input.is_tax_exempt } : {}),
        ...(input.tax_exempt_reference !== undefined
          ? { taxExemptReference: input.tax_exempt_reference }
          : {}),
        ...(input.tax_exempt_until !== undefined
          ? {
              taxExemptUntil: input.tax_exempt_until
                ? new Date(`${input.tax_exempt_until}T00:00:00.000Z`)
                : null,
            }
          : {}),
      },
    });

    await this.auditLog?.record({
      actorUserId: adminId,
      action: input.decision === 'verified' ? 'COMPANY_VERIFIED' : 'COMPANY_VERIFICATION_REJECTED',
      entityType: 'company',
      entityId: rawCompanyId,
      newValues: { decision: input.decision },
    });

    this.logger.log(`Company ${rawCompanyId} marked ${input.decision} by admin ${rawAdminId}`);
    return this.toCompanyDto(updated);
  }

  private async findCompanyOrThrow(rawCompanyId: string): Promise<Company> {
    const companyId = this.parseId(rawCompanyId, 'company ID');
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
    });

    if (!company) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Company not found',
      });
    }

    return company;
  }

  private assertAccess(
    company: Company,
    actor: AuthenticatedUser,
    allowPlatformAdmin: boolean,
  ): void {
    const isPlatformAdmin =
      allowPlatformAdmin && actor.roles.some((role) => PLATFORM_ADMIN_ROLES.has(role));
    if (isPlatformAdmin) {
      return;
    }

    const actorId = this.parseId(actor.id, 'user ID');
    if (company.createdByUserId !== actorId) {
      throw new AppException({
        statusCode: HttpStatus.FORBIDDEN,
        code: ErrorCode.FORBIDDEN,
        message: 'You do not have permission to access this company',
      });
    }
  }

  private toCompanyDto(company: Company, documents?: Document[]): CompanyDto {
    return {
      id: company.id.toString(),
      legal_name: company.legalName,
      trading_name: company.tradingName,
      tax_id: company.taxId,
      vat_number: company.vatNumber,
      trade_license_number: company.tradeLicenseNumber,
      email: company.email,
      phone: company.phone,
      country_code: company.countryCode ?? 'BD',
      default_currency_code: company.defaultCurrencyCode ?? 'BDT',
      default_locale: company.defaultLocale ?? null,
      timezone: company.timezone ?? null,
      is_tax_exempt: company.isTaxExempt,
      tax_exempt_reference: company.taxExemptReference ?? null,
      tax_exempt_until: company.taxExemptUntil
        ? company.taxExemptUntil.toISOString().slice(0, 10)
        : null,
      verification_status: company.verificationStatus,
      rejection_reason: company.rejectionReason,
      verified_at: company.verifiedAt ? company.verifiedAt.toISOString() : null,
      created_by_user_id: company.createdByUserId.toString(),
      created_at: company.createdAt.toISOString(),
      updated_at: company.updatedAt.toISOString(),
      ...(documents && documents.length > 0 && this.documentsService
        ? { documents: documents.map((d) => this.documentsService!.toDocumentDto(d)) }
        : {}),
    };
  }
}
