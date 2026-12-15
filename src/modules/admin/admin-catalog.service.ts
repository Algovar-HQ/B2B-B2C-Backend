import { HttpStatus, Injectable, Logger, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { AppConfigService } from '../../common/config/app-config.service';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { PrismaService } from '../../database/prisma.service';
import { AuditLogService } from '../audit/audit-log.service';
import { type UploadedDocumentFile } from '../documents/dto/document.dto';
import { StorageService } from '../documents/storage/storage.interface';
import {
  GLOBAL_IMAGE_MAX_FILE_BYTES,
  prepareUploadedImage,
} from '../documents/utils/file-validation.util';
import {
  type AdminListingDto,
  type AdminListingsPageDto,
  type AdminProductAttributeValueDto,
  type AdminProductDetailDto,
  type AdminProductMediaDto,
  type AdminProductsPageDto,
  type AdminProductSummaryDto,
  type AdminProductVariantDto,
  type AdminQuestionDto,
  type AdminQuestionsPageDto,
  type AdminReviewDto,
  type AdminReviewsPageDto,
  type CreateAdminProductInput,
  type CreateProductMediaInput,
  type CreateProductVariantInput,
  type ListAdminListingsQuery,
  type ListAdminProductsQuery,
  type ListAdminQuestionsQuery,
  type ListAdminReviewsQuery,
  type ModerateQuestionInput,
  type ModerateReviewInput,
  type PutProductAttributesInput,
  type ReviewListingInput,
  type ReviewProductInput,
  type UpdateAdminProductInput,
  type UpdateProductVariantInput,
} from './dto/admin-catalog.dto';

const productSummaryInclude = {
  category: { select: { name: true } },
  brand: { select: { name: true } },
  taxCategory: { select: { name: true } },
  submittedBySeller: { select: { storeName: true } },
  media: {
    where: { mediaType: 'image' },
    orderBy: [{ sortOrder: 'asc' as const }, { id: 'asc' as const }],
    take: 1,
    select: { url: true },
  },
  _count: { select: { variants: true, listings: true } },
} satisfies Prisma.ProductInclude;

type ProductSummaryRow = Prisma.ProductGetPayload<{ include: typeof productSummaryInclude }>;

const productDetailInclude = {
  ...productSummaryInclude,
  variants: { orderBy: [{ sortOrder: 'asc' as const }, { id: 'asc' as const }] },
  attributeValues: {
    orderBy: { id: 'asc' as const },
    include: {
      attribute: { select: { code: true, name: true } },
      option: { select: { value: true } },
    },
  },
  media: { orderBy: [{ sortOrder: 'asc' as const }, { id: 'asc' as const }] },
} satisfies Prisma.ProductInclude;

type ProductDetailRow = Prisma.ProductGetPayload<{ include: typeof productDetailInclude }>;

@Injectable()
export class AdminCatalogService {
  private readonly logger = new Logger(AdminCatalogService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly auditLog?: AuditLogService,
    @Optional() private readonly storage?: StorageService,
    @Optional() private readonly config?: AppConfigService,
  ) {}

  private parseId(rawId: string, label = 'ID'): bigint {
    if (!/^\d+$/.test(rawId)) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: `Invalid ${label} format`,
      });
    }
    return BigInt(rawId);
  }

  private toSummaryDto(row: ProductSummaryRow): AdminProductSummaryDto {
    return {
      id: row.id.toString(),
      category_id: row.categoryId.toString(),
      category_name: row.category.name,
      brand_id: row.brandId ? row.brandId.toString() : null,
      brand_name: row.brand ? row.brand.name : null,
      tax_category_id: row.taxCategoryId.toString(),
      tax_category_name: row.taxCategory.name,
      name: row.name,
      slug: row.slug,
      description: row.description,
      status: row.status,
      submitted_by_seller_id: row.submittedBySellerId ? row.submittedBySellerId.toString() : null,
      submitted_by_seller_name: row.submittedBySeller ? row.submittedBySeller.storeName : null,
      reviewed_by_user_id: row.reviewedByUserId ? row.reviewedByUserId.toString() : null,
      reviewed_at: row.reviewedAt ? row.reviewedAt.toISOString() : null,
      review_note: row.reviewNote,
      variants_count: row._count.variants,
      listings_count: row._count.listings,
      primary_image_url: row.media[0]?.url ?? null,
      created_at: row.createdAt.toISOString(),
      updated_at: row.updatedAt.toISOString(),
    };
  }

  private toVariantDto(v: {
    id: bigint;
    productId: bigint;
    name: string;
    barcode: string | null;
    weightGrams: number | null;
    sortOrder: number;
    isActive: boolean;
    hsCode: string | null;
    countryOfOriginCode: string | null;
    customsValue: Prisma.Decimal | null;
    customsCurrencyCode: string | null;
    createdAt: Date;
    updatedAt: Date;
  }): AdminProductVariantDto {
    return {
      id: v.id.toString(),
      product_id: v.productId.toString(),
      name: v.name,
      barcode: v.barcode,
      weight_grams: v.weightGrams,
      sort_order: v.sortOrder,
      is_active: v.isActive,
      hs_code: v.hsCode,
      country_of_origin_code: v.countryOfOriginCode,
      customs_value: v.customsValue ? v.customsValue.toString() : null,
      customs_currency_code: v.customsCurrencyCode,
      created_at: v.createdAt.toISOString(),
      updated_at: v.updatedAt.toISOString(),
    };
  }

  private toAttributeValueDto(av: {
    id: bigint;
    productId: bigint;
    variantId: bigint | null;
    attributeId: bigint;
    optionId: bigint | null;
    valueText: string | null;
    attribute: { code: string; name: string };
    option: { value: string } | null;
  }): AdminProductAttributeValueDto {
    return {
      id: av.id.toString(),
      product_id: av.productId.toString(),
      variant_id: av.variantId ? av.variantId.toString() : null,
      attribute_id: av.attributeId.toString(),
      attribute_code: av.attribute.code,
      attribute_name: av.attribute.name,
      option_id: av.optionId ? av.optionId.toString() : null,
      option_value: av.option ? av.option.value : null,
      value_text: av.valueText,
    };
  }

  private toMediaDto(m: {
    id: bigint;
    productId: bigint;
    variantId: bigint | null;
    mediaType: string;
    url: string;
    altText: string | null;
    sortOrder: number;
    createdAt: Date;
  }): AdminProductMediaDto {
    return {
      id: m.id.toString(),
      product_id: m.productId.toString(),
      variant_id: m.variantId ? m.variantId.toString() : null,
      media_type: m.mediaType,
      url: m.url,
      alt_text: m.altText,
      sort_order: m.sortOrder,
      created_at: m.createdAt.toISOString(),
    };
  }

  private toDetailDto(row: ProductDetailRow): AdminProductDetailDto {
    return {
      ...this.toSummaryDto(row),
      variants: row.variants.map((v) => this.toVariantDto(v)),
      attribute_values: row.attributeValues.map((av) => this.toAttributeValueDto(av)),
      media: row.media.map((m) => this.toMediaDto(m)),
    };
  }

  private buildPublicImageUrl(productId: string, fileName: string): string {
    const prefix = this.config?.apiPrefix ?? 'api/v1';
    return `/${prefix}/catalog/images/products/${productId}/${fileName}`;
  }

  // ======================== PRODUCTS ========================

  async listProducts(query: ListAdminProductsQuery): Promise<AdminProductsPageDto> {
    const q = query.search?.trim();
    const where: Prisma.ProductWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.category_id ? { categoryId: BigInt(query.category_id) } : {}),
      ...(query.brand_id ? { brandId: BigInt(query.brand_id) } : {}),
      ...(query.seller_id ? { submittedBySellerId: BigInt(query.seller_id) } : {}),
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { slug: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const skip = (query.page - 1) * query.page_size;
    const [total, rows] = await Promise.all([
      this.prisma.product.count({ where }),
      this.prisma.product.findMany({
        where,
        skip,
        take: query.page_size,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: productSummaryInclude,
      }),
    ]);

    return {
      items: rows.map((r) => this.toSummaryDto(r)),
      total,
      page: query.page,
      page_size: query.page_size,
    };
  }

  async getProduct(rawId: string): Promise<AdminProductDetailDto> {
    const id = this.parseId(rawId, 'product ID');
    const row = await this.prisma.product.findUnique({
      where: { id },
      include: productDetailInclude,
    });
    if (!row) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Product not found',
      });
    }
    return this.toDetailDto(row);
  }

  async createProduct(
    rawActorId: string,
    input: CreateAdminProductInput,
  ): Promise<AdminProductDetailDto> {
    const actorUserId = BigInt(rawActorId);
    const categoryId = BigInt(input.category_id);
    const brandId = input.brand_id ? BigInt(input.brand_id) : null;
    const taxCategoryId = BigInt(input.tax_category_id);

    const created = await this.prisma.$transaction(async (tx) => {
      const [category, taxCategory, brand, dupSlug] = await Promise.all([
        tx.category.findUnique({ where: { id: categoryId } }),
        tx.taxCategory.findUnique({ where: { id: taxCategoryId } }),
        brandId ? tx.brand.findUnique({ where: { id: brandId } }) : Promise.resolve(null),
        tx.product.findUnique({ where: { slug: input.slug } }),
      ]);

      if (!category) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: 'Category not found',
        });
      }
      if (!taxCategory) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: 'Tax category not found',
        });
      }
      if (brandId && !brand) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: 'Brand not found',
        });
      }
      if (dupSlug) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: `Product slug "${input.slug}" already exists`,
        });
      }

      return tx.product.create({
        data: {
          categoryId,
          brandId,
          taxCategoryId,
          name: input.name,
          slug: input.slug,
          description: input.description ?? null,
          status: input.status ?? 'approved',
          reviewedByUserId: input.status === 'approved' ? actorUserId : null,
          reviewedAt: input.status === 'approved' ? new Date() : null,
        },
        include: productDetailInclude,
      });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'PRODUCT_CREATED',
      entityType: 'product',
      entityId: created.id.toString(),
      newValues: { name: created.name, slug: created.slug, status: created.status },
    });

    this.logger.log(
      `Created product ${created.id.toString()} (${created.slug}) by admin ${rawActorId}`,
    );
    return this.toDetailDto(created);
  }

  async updateProduct(
    rawId: string,
    rawActorId: string,
    input: UpdateAdminProductInput,
  ): Promise<AdminProductDetailDto> {
    const id = this.parseId(rawId, 'product ID');
    const actorUserId = BigInt(rawActorId);

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.product.findUnique({ where: { id } });
      if (!existing) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Product not found',
        });
      }

      if (input.category_id) {
        const cat = await tx.category.findUnique({ where: { id: BigInt(input.category_id) } });
        if (!cat) {
          throw new AppException({
            statusCode: HttpStatus.BAD_REQUEST,
            code: ErrorCode.BAD_REQUEST,
            message: 'Category not found',
          });
        }
      }
      if (input.tax_category_id) {
        const tc = await tx.taxCategory.findUnique({
          where: { id: BigInt(input.tax_category_id) },
        });
        if (!tc) {
          throw new AppException({
            statusCode: HttpStatus.BAD_REQUEST,
            code: ErrorCode.BAD_REQUEST,
            message: 'Tax category not found',
          });
        }
      }
      if (input.brand_id) {
        const b = await tx.brand.findUnique({ where: { id: BigInt(input.brand_id) } });
        if (!b) {
          throw new AppException({
            statusCode: HttpStatus.BAD_REQUEST,
            code: ErrorCode.BAD_REQUEST,
            message: 'Brand not found',
          });
        }
      }
      if (input.slug && input.slug !== existing.slug) {
        const dup = await tx.product.findUnique({ where: { slug: input.slug } });
        if (dup) {
          throw new AppException({
            statusCode: HttpStatus.CONFLICT,
            code: ErrorCode.CONFLICT,
            message: `Product slug "${input.slug}" already exists`,
          });
        }
      }

      return tx.product.update({
        where: { id },
        data: {
          ...(input.category_id ? { categoryId: BigInt(input.category_id) } : {}),
          ...(input.brand_id !== undefined
            ? { brandId: input.brand_id ? BigInt(input.brand_id) : null }
            : {}),
          ...(input.tax_category_id ? { taxCategoryId: BigInt(input.tax_category_id) } : {}),
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.slug !== undefined ? { slug: input.slug } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
        },
        include: productDetailInclude,
      });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'PRODUCT_UPDATED',
      entityType: 'product',
      entityId: id.toString(),
      newValues: { ...input },
    });

    return this.toDetailDto(updated);
  }

  async deleteProduct(rawId: string, rawActorId: string): Promise<{ message: string }> {
    const id = this.parseId(rawId, 'product ID');
    const actorUserId = BigInt(rawActorId);

    const existing = await this.prisma.product.findUnique({
      where: { id },
      include: { _count: { select: { listings: true, reviews: true, documents: true } } },
    });
    if (!existing) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Product not found',
      });
    }

    if (
      existing._count.listings > 0 ||
      existing._count.reviews > 0 ||
      existing._count.documents > 0
    ) {
      throw new AppException({
        statusCode: HttpStatus.CONFLICT,
        code: ErrorCode.CONFLICT,
        message:
          'Cannot delete product with existing seller listings, reviews, or attached documents',
      });
    }

    await this.prisma.product.delete({ where: { id } });

    await this.auditLog?.record({
      actorUserId,
      action: 'PRODUCT_DELETED',
      entityType: 'product',
      entityId: id.toString(),
      oldValues: { name: existing.name, slug: existing.slug },
    });

    return { message: 'Product deleted' };
  }

  async reviewProduct(
    rawId: string,
    rawActorId: string,
    input: ReviewProductInput,
  ): Promise<AdminProductDetailDto> {
    const id = this.parseId(rawId, 'product ID');
    const actorUserId = BigInt(rawActorId);

    const existing = await this.prisma.product.findUnique({ where: { id } });
    if (!existing) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Product not found',
      });
    }

    const updated = await this.prisma.product.update({
      where: { id },
      data: {
        status: input.decision,
        reviewedByUserId: actorUserId,
        reviewedAt: new Date(),
        reviewNote: input.review_note ?? null,
      },
      include: productDetailInclude,
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'PRODUCT_REVIEWED',
      entityType: 'product',
      entityId: id.toString(),
      oldValues: { status: existing.status },
      newValues: { status: updated.status, review_note: updated.reviewNote },
    });

    this.logger.log(`Product ${id.toString()} marked "${input.decision}" by admin ${rawActorId}`);
    return this.toDetailDto(updated);
  }

  // ======================== VARIANTS ========================

  async createVariant(
    rawProductId: string,
    rawActorId: string,
    input: CreateProductVariantInput,
  ): Promise<AdminProductVariantDto> {
    const productId = this.parseId(rawProductId, 'product ID');
    const actorUserId = BigInt(rawActorId);

    const created = await this.prisma.$transaction(async (tx) => {
      const product = await tx.product.findUnique({ where: { id: productId } });
      if (!product) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Product not found',
        });
      }

      const dupName = await tx.productVariant.findUnique({
        where: { productId_name: { productId, name: input.name } },
      });
      if (dupName) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: `Variant "${input.name}" already exists on this product`,
        });
      }

      if (input.barcode) {
        const dupBarcode = await tx.productVariant.findUnique({
          where: { barcode: input.barcode },
        });
        if (dupBarcode) {
          throw new AppException({
            statusCode: HttpStatus.CONFLICT,
            code: ErrorCode.CONFLICT,
            message: `Barcode "${input.barcode}" is already in use`,
          });
        }
      }

      return tx.productVariant.create({
        data: {
          productId,
          name: input.name,
          barcode: input.barcode ?? null,
          weightGrams: input.weight_grams ?? null,
          sortOrder: input.sort_order,
          isActive: input.is_active,
          hsCode: input.hs_code ?? null,
          countryOfOriginCode: input.country_of_origin_code ?? null,
          customsValue:
            input.customs_value !== undefined && input.customs_value !== null
              ? new Prisma.Decimal(input.customs_value)
              : null,
          customsCurrencyCode: input.customs_currency_code ?? null,
        },
      });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'PRODUCT_VARIANT_CREATED',
      entityType: 'product_variant',
      entityId: created.id.toString(),
      newValues: { product_id: productId.toString(), name: created.name },
    });

    return this.toVariantDto(created);
  }

  async updateVariant(
    rawProductId: string,
    rawVariantId: string,
    rawActorId: string,
    input: UpdateProductVariantInput,
  ): Promise<AdminProductVariantDto> {
    const productId = this.parseId(rawProductId, 'product ID');
    const variantId = this.parseId(rawVariantId, 'variant ID');
    const actorUserId = BigInt(rawActorId);

    const existing = await this.prisma.productVariant.findFirst({
      where: { id: variantId, productId },
    });
    if (!existing) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Product variant not found',
      });
    }

    if (input.name && input.name !== existing.name) {
      const dupName = await this.prisma.productVariant.findUnique({
        where: { productId_name: { productId, name: input.name } },
      });
      if (dupName) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: `Variant "${input.name}" already exists on this product`,
        });
      }
    }

    if (input.barcode && input.barcode !== existing.barcode) {
      const dupBarcode = await this.prisma.productVariant.findUnique({
        where: { barcode: input.barcode },
      });
      if (dupBarcode) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: `Barcode "${input.barcode}" is already in use`,
        });
      }
    }

    const updated = await this.prisma.productVariant.update({
      where: { id: variantId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.barcode !== undefined ? { barcode: input.barcode } : {}),
        ...(input.weight_grams !== undefined ? { weightGrams: input.weight_grams } : {}),
        ...(input.sort_order !== undefined ? { sortOrder: input.sort_order } : {}),
        ...(input.is_active !== undefined ? { isActive: input.is_active } : {}),
        ...(input.hs_code !== undefined ? { hsCode: input.hs_code } : {}),
        ...(input.country_of_origin_code !== undefined
          ? { countryOfOriginCode: input.country_of_origin_code }
          : {}),
        ...(input.customs_value !== undefined
          ? {
              customsValue:
                input.customs_value !== null ? new Prisma.Decimal(input.customs_value) : null,
            }
          : {}),
        ...(input.customs_currency_code !== undefined
          ? { customsCurrencyCode: input.customs_currency_code }
          : {}),
      },
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'PRODUCT_VARIANT_UPDATED',
      entityType: 'product_variant',
      entityId: variantId.toString(),
      newValues: { ...input },
    });

    return this.toVariantDto(updated);
  }

  async deleteVariant(
    rawProductId: string,
    rawVariantId: string,
    rawActorId: string,
  ): Promise<{ message: string }> {
    const productId = this.parseId(rawProductId, 'product ID');
    const variantId = this.parseId(rawVariantId, 'variant ID');
    const actorUserId = BigInt(rawActorId);

    const existing = await this.prisma.productVariant.findFirst({
      where: { id: variantId, productId },
    });
    if (!existing) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Product variant not found',
      });
    }

    await this.prisma.productVariant.delete({ where: { id: variantId } });

    await this.auditLog?.record({
      actorUserId,
      action: 'PRODUCT_VARIANT_DELETED',
      entityType: 'product_variant',
      entityId: variantId.toString(),
      oldValues: { product_id: productId.toString(), name: existing.name },
    });

    return { message: 'Product variant deleted' };
  }

  // ======================== ATTRIBUTE VALUES ========================

  async putProductAttributes(
    rawProductId: string,
    rawActorId: string,
    input: PutProductAttributesInput,
  ): Promise<AdminProductAttributeValueDto[]> {
    const productId = this.parseId(rawProductId, 'product ID');
    const actorUserId = BigInt(rawActorId);

    const saved = await this.prisma.$transaction(async (tx) => {
      const product = await tx.product.findUnique({ where: { id: productId } });
      if (!product) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Product not found',
        });
      }

      await tx.productAttributeValue.deleteMany({ where: { productId } });

      if (input.items.length > 0) {
        await tx.productAttributeValue.createMany({
          data: input.items.map((item) => ({
            productId,
            variantId: item.variant_id ? BigInt(item.variant_id) : null,
            attributeId: BigInt(item.attribute_id),
            optionId: item.option_id ? BigInt(item.option_id) : null,
            valueText: item.value_text ?? null,
          })),
        });
      }

      return tx.productAttributeValue.findMany({
        where: { productId },
        orderBy: { id: 'asc' },
        include: {
          attribute: { select: { code: true, name: true } },
          option: { select: { value: true } },
        },
      });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'PRODUCT_ATTRIBUTES_UPDATED',
      entityType: 'product',
      entityId: productId.toString(),
      newValues: { count: saved.length },
    });

    return saved.map((av) => this.toAttributeValueDto(av));
  }

  // ======================== MEDIA ========================

  async addProductMedia(
    rawProductId: string,
    rawActorId: string,
    input: CreateProductMediaInput,
  ): Promise<AdminProductMediaDto> {
    const productId = this.parseId(rawProductId, 'product ID');
    const actorUserId = BigInt(rawActorId);

    const product = await this.prisma.product.findUnique({ where: { id: productId } });
    if (!product) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Product not found',
      });
    }

    const created = await this.prisma.productMedia.create({
      data: {
        productId,
        variantId: input.variant_id ? BigInt(input.variant_id) : null,
        mediaType: input.media_type,
        url: input.url,
        altText: input.alt_text ?? null,
        sortOrder: input.sort_order,
      },
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'PRODUCT_MEDIA_ADDED',
      entityType: 'product_media',
      entityId: created.id.toString(),
      newValues: { product_id: productId.toString(), url: created.url },
    });

    return this.toMediaDto(created);
  }

  async uploadProductMedia(
    rawProductId: string,
    rawActorId: string,
    file: UploadedDocumentFile | undefined,
    variantId?: string,
    altText?: string,
  ): Promise<AdminProductMediaDto> {
    const productId = this.parseId(rawProductId, 'product ID');
    const actorUserId = BigInt(rawActorId);

    if (!this.storage) {
      throw new AppException({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        code: ErrorCode.SERVICE_UNAVAILABLE,
        message: 'Image storage service is unavailable',
      });
    }

    const product = await this.prisma.product.findUnique({ where: { id: productId } });
    if (!product) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Product not found',
      });
    }

    const prepared = await prepareUploadedImage(file, GLOBAL_IMAGE_MAX_FILE_BYTES, {
      maxWidth: 1600,
      maxHeight: 1600,
      quality: 84,
    });

    const fileName = `${randomUUID()}${prepared.extension}`;
    const storageKey = `catalog/products/${productId.toString()}/${fileName}`;
    await this.storage.putObject(storageKey, prepared.buffer);

    const publicUrl = this.buildPublicImageUrl(productId.toString(), fileName);
    const created = await this.prisma.productMedia.create({
      data: {
        productId,
        variantId: variantId && /^\d+$/.test(variantId) ? BigInt(variantId) : null,
        mediaType: 'image',
        url: publicUrl,
        altText: altText?.trim() || product.name,
        sortOrder: 0,
      },
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'PRODUCT_MEDIA_ADDED',
      entityType: 'product_media',
      entityId: created.id.toString(),
      newValues: { product_id: productId.toString(), url: created.url },
    });

    return this.toMediaDto(created);
  }

  async deleteProductMedia(
    rawProductId: string,
    rawMediaId: string,
    rawActorId: string,
  ): Promise<{ message: string }> {
    const productId = this.parseId(rawProductId, 'product ID');
    const mediaId = this.parseId(rawMediaId, 'media ID');
    const actorUserId = BigInt(rawActorId);

    const existing = await this.prisma.productMedia.findFirst({
      where: { id: mediaId, productId },
    });
    if (!existing) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Product media not found',
      });
    }

    await this.prisma.productMedia.delete({ where: { id: mediaId } });

    await this.auditLog?.record({
      actorUserId,
      action: 'PRODUCT_MEDIA_DELETED',
      entityType: 'product_media',
      entityId: mediaId.toString(),
      oldValues: { product_id: productId.toString(), url: existing.url },
    });

    return { message: 'Product media deleted' };
  }

  // ======================== LISTINGS MODERATION ========================

  async listListings(query: ListAdminListingsQuery): Promise<AdminListingsPageDto> {
    const q = query.search?.trim();
    const where: Prisma.ListingWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.seller_id ? { sellerId: BigInt(query.seller_id) } : {}),
      ...(q
        ? {
            OR: [
              { product: { name: { contains: q, mode: 'insensitive' } } },
              { product: { slug: { contains: q, mode: 'insensitive' } } },
              { seller: { storeName: { contains: q, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const skip = (query.page - 1) * query.page_size;
    const [total, rows] = await Promise.all([
      this.prisma.listing.count({ where }),
      this.prisma.listing.findMany({
        where,
        skip,
        take: query.page_size,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: {
          seller: { select: { storeName: true } },
          product: { select: { name: true, slug: true } },
        },
      }),
    ]);

    return {
      items: rows.map((l): AdminListingDto => ({
        id: l.id.toString(),
        seller_id: l.sellerId.toString(),
        seller_name: l.seller.storeName,
        product_id: l.productId.toString(),
        product_name: l.product.name,
        product_slug: l.product.slug,
        sells_b2c: l.sellsB2c,
        sells_b2b: l.sellsB2b,
        visibility: l.visibility,
        status: l.status,
        seller_note: l.sellerNote,
        origin_country: l.originCountry,
        warranty_months: l.warrantyMonths,
        dispatch_days: l.dispatchDays,
        reviewed_by_user_id: l.reviewedByUserId ? l.reviewedByUserId.toString() : null,
        reviewed_at: l.reviewedAt ? l.reviewedAt.toISOString() : null,
        review_note: l.reviewNote,
        created_at: l.createdAt.toISOString(),
        updated_at: l.updatedAt.toISOString(),
      })),
      total,
      page: query.page,
      page_size: query.page_size,
    };
  }

  async reviewListing(
    rawId: string,
    rawActorId: string,
    input: ReviewListingInput,
  ): Promise<AdminListingDto> {
    const id = this.parseId(rawId, 'listing ID');
    const actorUserId = BigInt(rawActorId);

    const existing = await this.prisma.listing.findUnique({ where: { id } });
    if (!existing) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Listing not found',
      });
    }

    const updated = await this.prisma.listing.update({
      where: { id },
      data: {
        status: input.decision,
        reviewedByUserId: actorUserId,
        reviewedAt: new Date(),
        reviewNote: input.review_note ?? null,
      },
      include: {
        seller: { select: { storeName: true } },
        product: { select: { name: true, slug: true } },
      },
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'LISTING_REVIEWED',
      entityType: 'listing',
      entityId: id.toString(),
      sellerId: updated.sellerId,
      oldValues: { status: existing.status },
      newValues: { status: updated.status, review_note: updated.reviewNote },
    });

    return {
      id: updated.id.toString(),
      seller_id: updated.sellerId.toString(),
      seller_name: updated.seller.storeName,
      product_id: updated.productId.toString(),
      product_name: updated.product.name,
      product_slug: updated.product.slug,
      sells_b2c: updated.sellsB2c,
      sells_b2b: updated.sellsB2b,
      visibility: updated.visibility,
      status: updated.status,
      seller_note: updated.sellerNote,
      origin_country: updated.originCountry,
      warranty_months: updated.warrantyMonths,
      dispatch_days: updated.dispatchDays,
      reviewed_by_user_id: updated.reviewedByUserId ? updated.reviewedByUserId.toString() : null,
      reviewed_at: updated.reviewedAt ? updated.reviewedAt.toISOString() : null,
      review_note: updated.reviewNote,
      created_at: updated.createdAt.toISOString(),
      updated_at: updated.updatedAt.toISOString(),
    };
  }

  // ======================== Q&A MODERATION ========================

  async listQuestions(query: ListAdminQuestionsQuery): Promise<AdminQuestionsPageDto> {
    const q = query.search?.trim();
    const where: Prisma.ProductQuestionWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(q
        ? {
            OR: [
              { question: { contains: q, mode: 'insensitive' } },
              { answer: { contains: q, mode: 'insensitive' } },
              { listing: { product: { name: { contains: q, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    };

    const skip = (query.page - 1) * query.page_size;
    const [total, rows] = await Promise.all([
      this.prisma.productQuestion.count({ where }),
      this.prisma.productQuestion.findMany({
        where,
        skip,
        take: query.page_size,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: {
          user: { select: { fullName: true } },
          listing: {
            select: {
              productId: true,
              product: { select: { name: true } },
              seller: { select: { storeName: true } },
            },
          },
        },
      }),
    ]);

    return {
      items: rows.map((row): AdminQuestionDto => ({
        id: row.id.toString(),
        listing_id: row.listingId.toString(),
        product_id: row.listing.productId.toString(),
        product_name: row.listing.product.name,
        seller_name: row.listing.seller.storeName,
        user_id: row.userId.toString(),
        user_name: row.user.fullName,
        question: row.question,
        answer: row.answer,
        answered_by_user_id: row.answeredByUserId ? row.answeredByUserId.toString() : null,
        answered_at: row.answeredAt ? row.answeredAt.toISOString() : null,
        status: row.status,
        created_at: row.createdAt.toISOString(),
        updated_at: row.updatedAt.toISOString(),
      })),
      total,
      page: query.page,
      page_size: query.page_size,
    };
  }

  async moderateQuestion(
    rawId: string,
    rawActorId: string,
    input: ModerateQuestionInput,
  ): Promise<AdminQuestionDto> {
    const id = this.parseId(rawId, 'question ID');
    const actorUserId = BigInt(rawActorId);

    const existing = await this.prisma.productQuestion.findUnique({ where: { id } });
    if (!existing) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Product question not found',
      });
    }

    const updated = await this.prisma.productQuestion.update({
      where: { id },
      data: {
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.answer !== undefined
          ? {
              answer: input.answer,
              answeredByUserId: input.answer ? actorUserId : null,
              answeredAt: input.answer ? new Date() : null,
            }
          : {}),
      },
      include: {
        user: { select: { fullName: true } },
        listing: {
          select: {
            productId: true,
            product: { select: { name: true } },
            seller: { select: { storeName: true } },
          },
        },
      },
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'PRODUCT_QUESTION_MODERATED',
      entityType: 'product_question',
      entityId: id.toString(),
      oldValues: { status: existing.status, answer: existing.answer },
      newValues: { status: updated.status, answer: updated.answer },
    });

    return {
      id: updated.id.toString(),
      listing_id: updated.listingId.toString(),
      product_id: updated.listing.productId.toString(),
      product_name: updated.listing.product.name,
      seller_name: updated.listing.seller.storeName,
      user_id: updated.userId.toString(),
      user_name: updated.user.fullName,
      question: updated.question,
      answer: updated.answer,
      answered_by_user_id: updated.answeredByUserId ? updated.answeredByUserId.toString() : null,
      answered_at: updated.answeredAt ? updated.answeredAt.toISOString() : null,
      status: updated.status,
      created_at: updated.createdAt.toISOString(),
      updated_at: updated.updatedAt.toISOString(),
    };
  }

  // ======================== REVIEWS MODERATION ========================

  async listReviews(query: ListAdminReviewsQuery): Promise<AdminReviewsPageDto> {
    const q = query.search?.trim();
    const where: Prisma.ReviewWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.rating ? { rating: query.rating } : {}),
      ...(q
        ? {
            OR: [
              { title: { contains: q, mode: 'insensitive' } },
              { body: { contains: q, mode: 'insensitive' } },
              { product: { name: { contains: q, mode: 'insensitive' } } },
              { seller: { storeName: { contains: q, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const skip = (query.page - 1) * query.page_size;
    const [total, rows] = await Promise.all([
      this.prisma.review.count({ where }),
      this.prisma.review.findMany({
        where,
        skip,
        take: query.page_size,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: {
          user: { select: { fullName: true } },
          product: { select: { name: true } },
          seller: { select: { storeName: true } },
        },
      }),
    ]);

    return {
      items: rows.map((row): AdminReviewDto => ({
        id: row.id.toString(),
        order_item_id: row.orderItemId.toString(),
        user_id: row.userId.toString(),
        user_name: row.user.fullName,
        product_id: row.productId.toString(),
        product_name: row.product.name,
        seller_id: row.sellerId.toString(),
        seller_name: row.seller.storeName,
        rating: row.rating,
        seller_rating: row.sellerRating,
        title: row.title,
        body: row.body,
        status: row.status,
        seller_reply: row.sellerReply,
        seller_replied_at: row.sellerRepliedAt ? row.sellerRepliedAt.toISOString() : null,
        created_at: row.createdAt.toISOString(),
        updated_at: row.updatedAt.toISOString(),
      })),
      total,
      page: query.page,
      page_size: query.page_size,
    };
  }

  async moderateReview(
    rawId: string,
    rawActorId: string,
    input: ModerateReviewInput,
  ): Promise<AdminReviewDto> {
    const id = this.parseId(rawId, 'review ID');
    const actorUserId = BigInt(rawActorId);

    const existing = await this.prisma.review.findUnique({ where: { id } });
    if (!existing) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Review not found',
      });
    }

    const updated = await this.prisma.review.update({
      where: { id },
      data: { status: input.status },
      include: {
        user: { select: { fullName: true } },
        product: { select: { name: true } },
        seller: { select: { storeName: true } },
      },
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'REVIEW_MODERATED',
      entityType: 'review',
      entityId: id.toString(),
      sellerId: updated.sellerId,
      oldValues: { status: existing.status },
      newValues: { status: updated.status },
    });

    return {
      id: updated.id.toString(),
      order_item_id: updated.orderItemId.toString(),
      user_id: updated.userId.toString(),
      user_name: updated.user.fullName,
      product_id: updated.productId.toString(),
      product_name: updated.product.name,
      seller_id: updated.sellerId.toString(),
      seller_name: updated.seller.storeName,
      rating: updated.rating,
      seller_rating: updated.sellerRating,
      title: updated.title,
      body: updated.body,
      status: updated.status,
      seller_reply: updated.sellerReply,
      seller_replied_at: updated.sellerRepliedAt ? updated.sellerRepliedAt.toISOString() : null,
      created_at: updated.createdAt.toISOString(),
      updated_at: updated.updatedAt.toISOString(),
    };
  }
}
