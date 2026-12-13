import { HttpStatus, Injectable, Logger, Optional } from '@nestjs/common';
import { type Document, type DocumentType, Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { type Readable } from 'node:stream';
import { AppConfigService } from '../../common/config/app-config.service';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { type AuthenticatedUser } from '../../common/types/auth-user.type';
import { PrismaService } from '../../database/prisma.service';
import { AuditLogService } from '../audit/audit-log.service';
import {
  type DocumentDto,
  type DocumentTypeDto,
  type ListDocumentsQuery,
  type ListDocumentTypesQuery,
  type PaginatedDocumentsResponseDto,
  type ReviewDocumentInput,
  type UploadDocumentInput,
  type UploadedDocumentFile,
} from './dto/document.dto';
import { StorageService } from './storage/storage.interface';
import { prepareUploadedDocument, type ValidatedDocumentFile } from './utils/file-validation.util';

const PLATFORM_ADMIN_ROLES = new Set(['super_admin', 'platform_admin']);
const SELLER_DOCUMENT_ROLES = new Set(['seller_owner', 'seller_manager']);

export interface SellerUploadFileFields {
  trade_license?: UploadedDocumentFile[];
  tax_certificate?: UploadedDocumentFile[];
  owner_id?: UploadedDocumentFile[];
  bank_proof?: UploadedDocumentFile[];
}

export interface CompanyUploadFileFields {
  trade_license?: UploadedDocumentFile[];
  tax_certificate?: UploadedDocumentFile[];
  vat_certificate?: UploadedDocumentFile[];
  tax_exemption_certificate?: UploadedDocumentFile[];
}

export type OwnerDocumentScope = 'seller' | 'company';

export interface PreparedOwnerDocument {
  documentTypeCode: string;
  validated: ValidatedDocumentFile;
}

const OWNER_DOCUMENT_FIELD_MAPS: Record<
  OwnerDocumentScope,
  ReadonlyArray<readonly [string, string]>
> = {
  seller: [
    ['trade_license', 'seller_trade_license'],
    ['tax_certificate', 'seller_tax_certificate'],
    ['owner_id', 'seller_owner_id'],
    ['bank_proof', 'seller_bank_proof'],
  ],
  company: [
    ['trade_license', 'company_trade_license'],
    ['tax_certificate', 'company_tax_certificate'],
    ['vat_certificate', 'company_vat_certificate'],
    ['tax_exemption_certificate', 'company_tax_exemption_certificate'],
  ],
};

@Injectable()
export class DocumentsService {
  private readonly logger = new Logger(DocumentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly config: AppConfigService,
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

  async listDocumentTypes(query: ListDocumentTypesQuery): Promise<DocumentTypeDto[]> {
    const where: Prisma.DocumentTypeWhereInput = {
      ...(query.applies_to ? { appliesTo: query.applies_to } : {}),
      ...(!query.include_inactive ? { isActive: true } : {}),
      ...(query.country_code
        ? { OR: [{ countryCode: null }, { countryCode: query.country_code }] }
        : {}),
    };

    const items = await this.prisma.documentType.findMany({
      where,
      orderBy: [{ appliesTo: 'asc' }, { isRequired: 'desc' }, { code: 'asc' }],
    });

    return items.map((dt) => this.toDocumentTypeDto(dt));
  }

  async uploadDocument(
    actor: AuthenticatedUser,
    file: UploadedDocumentFile | undefined,
    input: UploadDocumentInput,
  ): Promise<DocumentDto> {
    const actorId = this.parseId(actor.id, 'user ID');
    const actorRow = await this.prisma.user.findUnique({
      where: { id: actorId },
      select: {
        id: true,
        isActive: true,
        emailVerifiedAt: true,
        phoneVerifiedAt: true,
        countryCode: true,
      },
    });

    if (!actorRow || !actorRow.isActive) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        code: ErrorCode.UNAUTHORIZED,
        message: 'User account is unavailable',
      });
    }

    if (!actorRow.emailVerifiedAt && !actorRow.phoneVerifiedAt) {
      throw new AppException({
        statusCode: HttpStatus.FORBIDDEN,
        code: ErrorCode.FORBIDDEN,
        message: 'Verify your email or phone number before uploading documents',
      });
    }

    const docType = await this.prisma.documentType.findUnique({
      where: { code: input.document_type_code },
    });

    if (!docType || !docType.isActive) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Invalid or inactive document_type_code',
      });
    }

    const target = await this.resolveAndAuthorizeOwnerTarget(
      actor,
      actorRow.countryCode,
      docType,
      input,
    );

    if (input.replaces_document_id) {
      await this.validateReplacementDocument(
        this.parseId(input.replaces_document_id, 'replacement document ID'),
        docType.code,
        target,
      );
    }

    const validatedFile = await prepareUploadedDocument(file, this.config.documentMaxFileBytes);
    const storageKey = `documents/${docType.appliesTo}/${target.ownerScopeId}/${randomUUID()}${validatedFile.extension}`;

    await this.storage.putObject(storageKey, validatedFile.buffer);

    let created: Document;
    try {
      created = await this.prisma.document.create({
        data: {
          documentTypeCode: docType.code,
          userId: target.userId,
          sellerId: target.sellerId,
          companyId: target.companyId,
          productId: target.productId,
          status: 'pending',
          referenceNumber: input.reference_number ?? null,
          fileName: validatedFile.fileName,
          storageKey,
          mimeType: validatedFile.mimeType,
          sizeBytes: BigInt(validatedFile.sizeBytes),
          checksumSha256: validatedFile.checksumSha256,
          issuedOn: input.issued_on ? new Date(`${input.issued_on}T00:00:00.000Z`) : null,
          expiresOn: input.expires_on ? new Date(`${input.expires_on}T00:00:00.000Z`) : null,
          replacesDocumentId: input.replaces_document_id
            ? this.parseId(input.replaces_document_id, 'replacement document ID')
            : null,
          uploadedByUserId: actorId,
        },
      });
    } catch (error) {
      await this.storage.deleteObject(storageKey).catch(() => undefined);
      throw error;
    }

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'DOCUMENT_UPLOADED',
      entityType: 'document',
      entityId: created.id.toString(),
      newValues: {
        document_type_code: docType.code,
        seller_id: target.sellerId?.toString() ?? null,
        company_id: target.companyId?.toString() ?? null,
        user_id: target.userId?.toString() ?? null,
        product_id: target.productId?.toString() ?? null,
      },
    });

    this.logger.log(
      `Uploaded document ${created.id.toString()} (${docType.code}) by user ${actor.id}`,
    );
    return this.toDocumentDto(created);
  }

  async listDocuments(
    actor: AuthenticatedUser,
    query: ListDocumentsQuery,
  ): Promise<PaginatedDocumentsResponseDto> {
    const isAdmin = this.isPlatformAdmin(actor);
    const where: Prisma.DocumentWhereInput = {
      ...(query.document_type_code ? { documentTypeCode: query.document_type_code } : {}),
      ...(query.status ? { status: query.status } : {}),
    };

    if (query.seller_id) {
      const sellerId = this.parseId(query.seller_id, 'seller ID');
      await this.assertCanAccessSeller(sellerId, actor);
      where.sellerId = sellerId;
    } else if (query.company_id) {
      const companyId = this.parseId(query.company_id, 'company ID');
      await this.assertCanAccessCompany(companyId, actor);
      where.companyId = companyId;
    } else if (query.user_id) {
      const userId = this.parseId(query.user_id, 'user ID');
      this.assertCanAccessUserDoc(userId, actor);
      where.userId = userId;
    } else if (query.product_id) {
      const productId = this.parseId(query.product_id, 'product ID');
      await this.assertCanAccessProduct(productId, actor);
      where.productId = productId;
    } else if (!isAdmin) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message:
          'Provide seller_id, company_id, user_id, or product_id filter when listing documents',
      });
    }

    const skip = (query.page - 1) * query.limit;
    const [items, total] = await Promise.all([
      this.prisma.document.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.limit,
      }),
      this.prisma.document.count({ where }),
    ]);

    return {
      items: items.map((doc) => this.toDocumentDto(doc)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        total_pages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async getDocument(rawDocumentId: string, actor: AuthenticatedUser): Promise<DocumentDto> {
    const doc = await this.findAndAuthorizeDocument(rawDocumentId, actor);
    return this.toDocumentDto(doc);
  }

  async downloadDocument(
    rawDocumentId: string,
    actor: AuthenticatedUser,
  ): Promise<{
    stream: Readable;
    fileName: string;
    mimeType: string;
    sizeBytes: string;
  }> {
    const doc = await this.findAndAuthorizeDocument(rawDocumentId, actor);
    const stream = await this.storage.getObjectStream(doc.storageKey);

    return {
      stream,
      fileName: doc.fileName,
      mimeType: doc.mimeType,
      sizeBytes: doc.sizeBytes.toString(),
    };
  }

  async reviewDocument(
    rawDocumentId: string,
    rawAdminId: string,
    input: ReviewDocumentInput,
  ): Promise<DocumentDto> {
    const documentId = this.parseId(rawDocumentId, 'document ID');
    const adminId = this.parseId(rawAdminId, 'user ID');

    const existing = await this.prisma.document.findUnique({ where: { id: documentId } });
    if (!existing) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Document not found',
      });
    }

    const updated = await this.prisma.document.update({
      where: { id: documentId },
      data: {
        status: input.decision,
        reviewedByUserId: adminId,
        reviewedAt: new Date(),
        reviewNote: input.review_note ?? null,
      },
    });

    await this.auditLog?.record({
      actorUserId: adminId,
      action: input.decision === 'approved' ? 'DOCUMENT_APPROVED' : 'DOCUMENT_REJECTED',
      entityType: 'document',
      entityId: rawDocumentId,
      newValues: {
        decision: input.decision,
        document_type_code: updated.documentTypeCode,
      },
    });

    this.logger.log(`Document ${rawDocumentId} marked ${input.decision} by admin ${rawAdminId}`);
    return this.toDocumentDto(updated);
  }

  private async resolveAndAuthorizeOwnerTarget(
    actor: AuthenticatedUser,
    actorCountryCode: string | null,
    docType: DocumentType,
    input: UploadDocumentInput,
  ): Promise<{
    userId: bigint | null;
    sellerId: bigint | null;
    companyId: bigint | null;
    productId: bigint | null;
    ownerScopeId: string;
  }> {
    if (docType.appliesTo === 'product') {
      if (!input.product_id || input.seller_id || input.company_id || input.user_id) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: `Document type "${docType.code}" applies to a product and requires product_id`,
        });
      }
      const productId = this.parseId(input.product_id, 'product ID');
      const productCountry = await this.assertCanAccessProduct(productId, actor);
      this.assertDocumentCountryCompatible(docType, productCountry);
      return {
        userId: null,
        sellerId: null,
        companyId: null,
        productId,
        ownerScopeId: productId.toString(),
      };
    }

    if (docType.appliesTo === 'seller') {
      if (!input.seller_id || input.company_id || input.user_id || input.product_id) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: `Document type "${docType.code}" applies to a seller and requires seller_id`,
        });
      }
      const sellerId = this.parseId(input.seller_id, 'seller ID');
      const sellerCountry = await this.assertCanAccessSeller(sellerId, actor);
      this.assertDocumentCountryCompatible(docType, sellerCountry);
      return {
        userId: null,
        sellerId,
        companyId: null,
        productId: null,
        ownerScopeId: sellerId.toString(),
      };
    }

    if (docType.appliesTo === 'company') {
      if (!input.company_id || input.seller_id || input.user_id || input.product_id) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: `Document type "${docType.code}" applies to a company and requires company_id`,
        });
      }
      const companyId = this.parseId(input.company_id, 'company ID');
      const companyCountry = await this.assertCanAccessCompany(companyId, actor);
      this.assertDocumentCountryCompatible(docType, companyCountry);
      return {
        userId: null,
        sellerId: null,
        companyId,
        productId: null,
        ownerScopeId: companyId.toString(),
      };
    }

    // appliesTo === 'user'
    if (input.seller_id || input.company_id || input.product_id) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: `Document type "${docType.code}" applies to a user, not a seller, company, or product`,
      });
    }
    const userId = this.parseId(input.user_id ?? actor.id, 'user ID');
    this.assertCanAccessUserDoc(userId, actor);
    this.assertDocumentCountryCompatible(docType, actorCountryCode);
    return {
      userId,
      sellerId: null,
      companyId: null,
      productId: null,
      ownerScopeId: userId.toString(),
    };
  }

  private assertDocumentCountryCompatible(
    docType: DocumentType,
    ownerCountry: string | null,
  ): void {
    if (docType.countryCode && ownerCountry !== docType.countryCode) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: `Document type "${docType.code}" is restricted to country "${docType.countryCode}"`,
      });
    }
  }

  private async validateReplacementDocument(
    replacesId: bigint,
    documentTypeCode: string,
    target: {
      userId: bigint | null;
      sellerId: bigint | null;
      companyId: bigint | null;
      productId: bigint | null;
    },
  ): Promise<void> {
    const previous = await this.prisma.document.findUnique({ where: { id: replacesId } });
    if (!previous) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Referenced replaces_document_id does not exist',
      });
    }

    if (
      previous.documentTypeCode !== documentTypeCode ||
      previous.sellerId !== target.sellerId ||
      previous.companyId !== target.companyId ||
      previous.userId !== target.userId ||
      previous.productId !== target.productId
    ) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Replacement document must belong to the same owner and document type',
      });
    }
  }

  private async findAndAuthorizeDocument(
    rawDocumentId: string,
    actor: AuthenticatedUser,
  ): Promise<Document> {
    const documentId = this.parseId(rawDocumentId, 'document ID');
    const doc = await this.prisma.document.findUnique({ where: { id: documentId } });
    if (!doc) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Document not found',
      });
    }

    if (doc.sellerId !== null) {
      await this.assertCanAccessSeller(doc.sellerId, actor);
    } else if (doc.companyId !== null) {
      await this.assertCanAccessCompany(doc.companyId, actor);
    } else if (doc.productId !== null) {
      await this.assertCanAccessProduct(doc.productId, actor);
    } else if (doc.userId !== null) {
      this.assertCanAccessUserDoc(doc.userId, actor);
    }

    return doc;
  }

  private async assertCanAccessSeller(sellerId: bigint, actor: AuthenticatedUser): Promise<string> {
    const seller = await this.prisma.seller.findUnique({
      where: { id: sellerId },
      select: { id: true, countryCode: true },
    });
    if (!seller) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Seller store not found',
      });
    }

    if (this.isPlatformAdmin(actor)) {
      return seller.countryCode;
    }

    const membership = await this.prisma.sellerMember.findUnique({
      where: {
        sellerId_userId: {
          sellerId,
          userId: this.parseId(actor.id, 'user ID'),
        },
      },
      include: { role: true },
    });

    if (
      !membership ||
      membership.status !== 'active' ||
      !SELLER_DOCUMENT_ROLES.has(membership.role.code)
    ) {
      throw new AppException({
        statusCode: HttpStatus.FORBIDDEN,
        code: ErrorCode.FORBIDDEN,
        message:
          'Only store owners, store managers, or platform admins can access seller documents',
      });
    }

    return seller.countryCode;
  }

  private async assertCanAccessCompany(
    companyId: bigint,
    actor: AuthenticatedUser,
  ): Promise<string> {
    const company = await this.prisma.company.findUnique({
      where: { id: companyId },
      select: { id: true, createdByUserId: true, countryCode: true },
    });
    if (!company) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Company not found',
      });
    }

    if (!this.isPlatformAdmin(actor) && company.createdByUserId.toString() !== actor.id) {
      throw new AppException({
        statusCode: HttpStatus.FORBIDDEN,
        code: ErrorCode.FORBIDDEN,
        message: 'You do not have permission to access this company’s documents',
      });
    }

    return company.countryCode;
  }

  private assertCanAccessUserDoc(userId: bigint, actor: AuthenticatedUser): void {
    if (!this.isPlatformAdmin(actor) && userId.toString() !== actor.id) {
      throw new AppException({
        statusCode: HttpStatus.FORBIDDEN,
        code: ErrorCode.FORBIDDEN,
        message: 'You do not have permission to access another user’s documents',
      });
    }
  }

  private async assertCanAccessProduct(
    productId: bigint,
    actor: AuthenticatedUser,
  ): Promise<string | null> {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: {
        id: true,
        submittedBySellerId: true,
        submittedBySeller: { select: { countryCode: true } },
      },
    });
    if (!product) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Product not found',
      });
    }

    if (this.isPlatformAdmin(actor)) {
      return product.submittedBySeller?.countryCode ?? null;
    }

    if (!product.submittedBySellerId) {
      throw new AppException({
        statusCode: HttpStatus.FORBIDDEN,
        code: ErrorCode.FORBIDDEN,
        message: 'You do not have permission to access this product’s documents',
      });
    }

    return this.assertCanAccessSeller(product.submittedBySellerId, actor);
  }

  async prepareOwnerCreationDocuments(
    ownerType: OwnerDocumentScope,
    files: Partial<Record<string, UploadedDocumentFile[]>> | undefined,
    ownerCountryCode: string,
  ): Promise<PreparedOwnerDocument[]> {
    const fieldMap = OWNER_DOCUMENT_FIELD_MAPS[ownerType];
    const entries: Array<{ code: string; file: UploadedDocumentFile }> = [];
    for (const [field, docTypeCode] of fieldMap) {
      const file = files?.[field]?.[0];
      if (file) {
        entries.push({ code: docTypeCode, file });
      }
    }

    if (entries.length === 0) {
      return [];
    }

    const prepared: PreparedOwnerDocument[] = await Promise.all(
      entries.map(async (entry) => ({
        documentTypeCode: entry.code,
        validated: await prepareUploadedDocument(entry.file, this.config.documentMaxFileBytes),
      })),
    );

    const docTypes = await this.prisma.documentType.findMany({
      where: {
        code: { in: entries.map((e) => e.code) },
      },
    });
    const typeMap = new Map(docTypes.map((dt) => [dt.code, dt]));

    for (const item of prepared) {
      const docType = typeMap.get(item.documentTypeCode);
      if (!docType || !docType.isActive || docType.appliesTo !== ownerType) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: `Invalid or inactive ${ownerType} document type "${item.documentTypeCode}"`,
        });
      }
      this.assertDocumentCountryCompatible(docType, ownerCountryCode);
    }

    return prepared;
  }

  async persistOwnerCreationDocumentsTx(
    tx: Prisma.TransactionClient,
    ownerType: OwnerDocumentScope,
    ownerId: bigint,
    actorId: bigint,
    prepared: PreparedOwnerDocument[],
    writtenStorageKeys: string[],
  ): Promise<Document[]> {
    const created: Document[] = [];
    for (const item of prepared) {
      const storageKey = `documents/${ownerType}/${ownerId.toString()}/${randomUUID()}${item.validated.extension}`;
      await this.storage.putObject(storageKey, item.validated.buffer);
      writtenStorageKeys.push(storageKey);

      const doc = await tx.document.create({
        data: {
          documentTypeCode: item.documentTypeCode,
          userId: null,
          sellerId: ownerType === 'seller' ? ownerId : null,
          companyId: ownerType === 'company' ? ownerId : null,
          status: 'pending',
          fileName: item.validated.fileName,
          storageKey,
          mimeType: item.validated.mimeType,
          sizeBytes: BigInt(item.validated.sizeBytes),
          checksumSha256: item.validated.checksumSha256,
          uploadedByUserId: actorId,
        },
      });
      created.push(doc);
    }
    return created;
  }

  async cleanupStorageKeys(storageKeys: string[]): Promise<void> {
    await Promise.all(
      storageKeys.map((key) => this.storage.deleteObject(key).catch(() => undefined)),
    );
  }

  private isPlatformAdmin(actor: AuthenticatedUser): boolean {
    return actor.roles.some((role) => PLATFORM_ADMIN_ROLES.has(role));
  }

  private toDocumentTypeDto(dt: DocumentType): DocumentTypeDto {
    return {
      code: dt.code,
      name: dt.name,
      applies_to: dt.appliesTo,
      country_code: dt.countryCode,
      is_required: dt.isRequired,
      has_expiry: dt.hasExpiry,
      is_active: dt.isActive,
    };
  }

  toDocumentDto(doc: Document): DocumentDto {
    return {
      id: doc.id.toString(),
      document_type_code: doc.documentTypeCode,
      seller_id: doc.sellerId ? doc.sellerId.toString() : null,
      company_id: doc.companyId ? doc.companyId.toString() : null,
      user_id: doc.userId ? doc.userId.toString() : null,
      product_id: doc.productId ? doc.productId.toString() : null,
      status: doc.status,
      reference_number: doc.referenceNumber,
      file_name: doc.fileName,
      mime_type: doc.mimeType,
      size_bytes: doc.sizeBytes.toString(),
      checksum_sha256: doc.checksumSha256,
      issued_on: doc.issuedOn ? doc.issuedOn.toISOString().slice(0, 10) : null,
      expires_on: doc.expiresOn ? doc.expiresOn.toISOString().slice(0, 10) : null,
      reviewed_by_user_id: doc.reviewedByUserId ? doc.reviewedByUserId.toString() : null,
      reviewed_at: doc.reviewedAt ? doc.reviewedAt.toISOString() : null,
      review_note: doc.reviewNote,
      replaces_document_id: doc.replacesDocumentId ? doc.replacesDocumentId.toString() : null,
      uploaded_by_user_id: doc.uploadedByUserId.toString(),
      download_path: `/${this.config.apiPrefix}/documents/${doc.id.toString()}/download`,
      created_at: doc.createdAt.toISOString(),
      updated_at: doc.updatedAt.toISOString(),
    };
  }
}
