import { HttpStatus, Injectable, Logger, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { type Readable } from 'node:stream';
import { AppConfigService } from '../../common/config/app-config.service';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { StorageService } from '../documents/storage/storage.interface';
import { PrismaService } from '../../database/prisma.service';
import { AuditLogService } from '../audit/audit-log.service';
import { type UploadedDocumentFile } from '../documents/dto/document.dto';
import {
  GLOBAL_IMAGE_MAX_FILE_BYTES,
  prepareUploadedImage,
} from '../documents/utils/file-validation.util';
import {
  type CreateSellerProductInput,
  type ListSellerProductsQuery,
  type PaginatedSellerProductsDto,
  type ReorderSellerProductMediaInput,
  type SellerCatalogOptionsDto,
  type SellerProductDto,
  type SellerProductMediaDto,
  type SellerProductVariantInput,
  type UpdateSellerProductInput,
  type UpdateSellerProductMediaInput,
} from './dto/seller-product.dto';

const PRODUCT_IMAGE_KEY_REGEX = /^[a-f0-9-]+\.webp$/i;

const PRODUCT_INCLUDE = {
  category: { select: { id: true, name: true } },
  brand: { select: { id: true, name: true } },
  taxCategory: { select: { id: true, name: true } },
  variants: { orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] },
  attributeValues: {
    include: {
      attribute: { select: { id: true, name: true, code: true } },
      option: { select: { id: true, value: true } },
    },
    orderBy: { id: 'asc' },
  },
  media: { orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] },
  _count: { select: { documents: true } },
} satisfies Prisma.ProductInclude;

type ProductWithRelations = Prisma.ProductGetPayload<{ include: typeof PRODUCT_INCLUDE }>;

@Injectable()
export class SellerProductsService {
  private readonly logger = new Logger(SellerProductsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly config: AppConfigService,
    @Optional() private readonly auditLog?: AuditLogService,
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

  private slugify(value: string): string {
    return value
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 200);
  }

  async getCatalogOptions(): Promise<SellerCatalogOptionsDto> {
    const [categories, brands, taxCategories, countries, currencies] = await Promise.all([
      this.prisma.category.findMany({
        where: { isActive: true },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        include: {
          categoryAttributes: {
            orderBy: [{ sortOrder: 'asc' }, { attributeId: 'asc' }],
            include: {
              attribute: {
                include: {
                  options: { orderBy: [{ sortOrder: 'asc' }, { value: 'asc' }] },
                },
              },
            },
          },
        },
      }),
      this.prisma.brand.findMany({
        where: { isActive: true },
        orderBy: { name: 'asc' },
        select: { id: true, name: true, slug: true },
      }),
      this.prisma.taxCategory.findMany({
        orderBy: { name: 'asc' },
        select: { id: true, code: true, name: true },
      }),
      this.prisma.country.findMany({
        where: { isActive: true },
        orderBy: { name: 'asc' },
        select: { code: true, name: true },
      }),
      this.prisma.currency.findMany({
        where: { isActive: true },
        orderBy: { code: 'asc' },
        select: { code: true, name: true, symbol: true },
      }),
    ]);

    return {
      categories: categories.map((cat) => ({
        id: cat.id.toString(),
        name: cat.name,
        slug: cat.slug,
        parent_id: cat.parentId ? cat.parentId.toString() : null,
        attributes: cat.categoryAttributes.map((ca) => ({
          attribute_id: ca.attributeId.toString(),
          code: ca.attribute.code,
          name: ca.attribute.name,
          data_type: ca.attribute.inputType,
          is_required: ca.isRequired,
          is_variant_axis: ca.isVariantAxis,
          options: ca.attribute.options.map((opt) => ({
            id: opt.id.toString(),
            value: opt.value,
            label: opt.value,
          })),
        })),
      })),
      brands: brands.map((b) => ({
        id: b.id.toString(),
        name: b.name,
        slug: b.slug,
      })),
      tax_categories: taxCategories.map((tc) => ({
        id: tc.id.toString(),
        code: tc.code,
        name: tc.name,
      })),
      countries: countries.map((c) => ({ code: c.code, name: c.name })),
      currencies: currencies.map((c) => ({ code: c.code, name: c.name, symbol: c.symbol })),
    };
  }

  async listProducts(
    rawSellerId: string,
    query: ListSellerProductsQuery,
  ): Promise<PaginatedSellerProductsDto> {
    const sellerId = this.parseId(rawSellerId, 'seller ID');
    const where: Prisma.ProductWhereInput = {
      submittedBySellerId: sellerId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              { slug: { contains: query.search, mode: 'insensitive' } },
              { variants: { some: { barcode: { contains: query.search, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    };

    const skip = (query.page - 1) * query.limit;
    const [items, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        include: PRODUCT_INCLUDE,
        orderBy: { createdAt: 'desc' },
        skip,
        take: query.limit,
      }),
      this.prisma.product.count({ where }),
    ]);

    return {
      items: items.map((item) => this.toProductDto(item)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        total_pages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async getProduct(rawSellerId: string, rawProductId: string): Promise<SellerProductDto> {
    const sellerId = this.parseId(rawSellerId, 'seller ID');
    const productId = this.parseId(rawProductId, 'product ID');

    const product = await this.prisma.product.findFirst({
      where: { id: productId, submittedBySellerId: sellerId },
      include: PRODUCT_INCLUDE,
    });
    if (!product) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Product not found',
      });
    }

    return this.toProductDto(product);
  }

  async createProduct(
    rawSellerId: string,
    rawActorUserId: string,
    input: CreateSellerProductInput,
  ): Promise<SellerProductDto> {
    const sellerId = this.parseId(rawSellerId, 'seller ID');
    const actorUserId = this.parseId(rawActorUserId, 'user ID');

    await this.assertSellerExists(sellerId);

    const categoryId = this.parseId(input.category_id, 'category ID');
    const brandId = input.brand_id ? this.parseId(input.brand_id, 'brand ID') : null;
    const taxCategoryId = this.parseId(input.tax_category_id, 'tax category ID');
    const baseSlug = input.slug?.trim() || this.slugify(input.name);

    if (baseSlug.length < 2) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Unable to derive a valid slug from product name',
      });
    }

    let slug = baseSlug;
    if (!input.slug?.trim()) {
      const existingSlug = await this.prisma.product.findUnique?.({
        where: { slug: baseSlug },
        select: { id: true },
      });
      if (existingSlug) {
        slug = `${baseSlug}-${randomUUID().slice(0, 6)}`;
      }
    }

    await this.validateCatalogRefs(categoryId, brandId, taxCategoryId);
    await this.validateVariantsInput(input.variants);
    await this.validateAttributesInput(categoryId, input.attribute_values);

    let created: ProductWithRelations;
    try {
      created = await this.prisma.$transaction(async (tx) => {
        const product = await tx.product.create({
          data: {
            categoryId,
            brandId,
            taxCategoryId,
            name: input.name,
            slug,
            description: input.description ?? null,
            status: 'pending',
            submittedBySellerId: sellerId,
          },
        });

        const variantIdByName = new Map<string, bigint>();
        for (let idx = 0; idx < input.variants.length; idx++) {
          const v = input.variants[idx];
          const createdVariant = await tx.productVariant.create({
            data: {
              productId: product.id,
              name: v.name,
              barcode: v.barcode ?? null,
              weightGrams: v.weight_grams ?? null,
              sortOrder: v.sort_order ?? idx,
              isActive: v.is_active ?? true,
              hsCode: v.hs_code ?? null,
              countryOfOriginCode: v.country_of_origin_code ?? null,
              customsValue: v.customs_value ? new Prisma.Decimal(v.customs_value) : null,
              customsCurrencyCode: v.customs_currency_code ?? null,
            },
          });
          variantIdByName.set(v.name.toLowerCase(), createdVariant.id);
        }

        if (input.attribute_values.length > 0) {
          await tx.productAttributeValue.createMany({
            data: input.attribute_values.map((av) => ({
              productId: product.id,
              variantId: av.variant_name
                ? (variantIdByName.get(av.variant_name.toLowerCase()) ?? null)
                : null,
              attributeId: this.parseId(av.attribute_id, 'attribute ID'),
              optionId: av.option_id ? this.parseId(av.option_id, 'option ID') : null,
              valueText: av.value_text ?? null,
            })),
          });
        }

        if (input.media.length > 0) {
          await tx.productMedia.createMany({
            data: input.media.map((m, idx) => ({
              productId: product.id,
              variantId: m.variant_name
                ? (variantIdByName.get(m.variant_name.toLowerCase()) ?? null)
                : null,
              mediaType: m.media_type ?? 'image',
              url: m.url,
              altText: m.alt_text ?? null,
              sortOrder: m.sort_order ?? idx,
            })),
          });
        }

        return tx.product.findUniqueOrThrow({
          where: { id: product.id },
          include: PRODUCT_INCLUDE,
        });
      });
    } catch (error) {
      this.handlePrismaUniqueError(error, 'Product slug or variant barcode already exists');
      throw error;
    }

    await this.auditLog?.record({
      actorUserId,
      action: 'SELLER_PRODUCT_SUBMITTED',
      entityType: 'product',
      entityId: created.id.toString(),
      newValues: {
        seller_id: sellerId.toString(),
        name: created.name,
        slug: created.slug,
        status: created.status,
      },
    });

    this.logger.log(
      `Seller ${sellerId.toString()} submitted product ${created.id.toString()} (${created.slug})`,
    );
    return this.toProductDto(created);
  }

  async updateProduct(
    rawSellerId: string,
    rawProductId: string,
    rawActorUserId: string,
    input: UpdateSellerProductInput,
  ): Promise<SellerProductDto> {
    const sellerId = this.parseId(rawSellerId, 'seller ID');
    const productId = this.parseId(rawProductId, 'product ID');
    const actorUserId = this.parseId(rawActorUserId, 'user ID');

    const existing = await this.prisma.product.findFirst({
      where: { id: productId, submittedBySellerId: sellerId },
      include: { variants: true },
    });
    if (!existing) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Product not found',
      });
    }

    if (existing.status === 'approved') {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Approved products cannot be edited directly by the seller',
      });
    }

    const nextCategoryId = input.category_id
      ? this.parseId(input.category_id, 'category ID')
      : existing.categoryId;
    const nextBrandId =
      input.brand_id === undefined
        ? existing.brandId
        : input.brand_id
          ? this.parseId(input.brand_id, 'brand ID')
          : null;
    const nextTaxCategoryId = input.tax_category_id
      ? this.parseId(input.tax_category_id, 'tax category ID')
      : existing.taxCategoryId;

    await this.validateCatalogRefs(nextCategoryId, nextBrandId, nextTaxCategoryId);

    if (input.variants) {
      await this.validateVariantsInput(input.variants, productId);
    }

    if (input.attribute_values) {
      await this.validateAttributesInput(nextCategoryId, input.attribute_values);
    }

    const resubmitting = existing.status === 'rejected';

    let updated: ProductWithRelations;
    try {
      updated = await this.prisma.$transaction(async (tx) => {
        await tx.product.update({
          where: { id: productId },
          data: {
            categoryId: nextCategoryId,
            brandId: nextBrandId,
            taxCategoryId: nextTaxCategoryId,
            ...(input.name !== undefined ? { name: input.name } : {}),
            ...(input.description !== undefined ? { description: input.description } : {}),
            ...(resubmitting
              ? {
                  status: 'pending',
                  reviewedByUserId: null,
                  reviewedAt: null,
                  reviewNote: null,
                }
              : {}),
          },
        });

        const variantIdByName = new Map<string, bigint>();
        if (input.variants) {
          const existingById = new Map(existing.variants.map((v) => [v.id.toString(), v]));
          const keepIds = new Set<string>();

          for (let idx = 0; idx < input.variants.length; idx++) {
            const v = input.variants[idx];
            if (v.id && existingById.has(v.id)) {
              const updatedVariant = await tx.productVariant.update({
                where: { id: BigInt(v.id) },
                data: {
                  name: v.name,
                  barcode: v.barcode ?? null,
                  weightGrams: v.weight_grams ?? null,
                  sortOrder: v.sort_order ?? idx,
                  isActive: v.is_active ?? true,
                  hsCode: v.hs_code ?? null,
                  countryOfOriginCode: v.country_of_origin_code ?? null,
                  customsValue: v.customs_value ? new Prisma.Decimal(v.customs_value) : null,
                  customsCurrencyCode: v.customs_currency_code ?? null,
                },
              });
              keepIds.add(v.id);
              variantIdByName.set(v.name.toLowerCase(), updatedVariant.id);
            } else {
              const createdVariant = await tx.productVariant.create({
                data: {
                  productId,
                  name: v.name,
                  barcode: v.barcode ?? null,
                  weightGrams: v.weight_grams ?? null,
                  sortOrder: v.sort_order ?? idx,
                  isActive: v.is_active ?? true,
                  hsCode: v.hs_code ?? null,
                  countryOfOriginCode: v.country_of_origin_code ?? null,
                  customsValue: v.customs_value ? new Prisma.Decimal(v.customs_value) : null,
                  customsCurrencyCode: v.customs_currency_code ?? null,
                },
              });
              keepIds.add(createdVariant.id.toString());
              variantIdByName.set(v.name.toLowerCase(), createdVariant.id);
            }
          }

          const toDelete = existing.variants
            .filter((v) => !keepIds.has(v.id.toString()))
            .map((v) => v.id);
          if (toDelete.length > 0) {
            await tx.productVariant.deleteMany({
              where: { id: { in: toDelete }, productId },
            });
          }
        } else {
          for (const v of existing.variants) {
            variantIdByName.set(v.name.toLowerCase(), v.id);
          }
        }

        if (input.attribute_values) {
          await tx.productAttributeValue.deleteMany({ where: { productId } });
          if (input.attribute_values.length > 0) {
            await tx.productAttributeValue.createMany({
              data: input.attribute_values.map((av) => ({
                productId,
                variantId: av.variant_name
                  ? (variantIdByName.get(av.variant_name.toLowerCase()) ?? null)
                  : null,
                attributeId: this.parseId(av.attribute_id, 'attribute ID'),
                optionId: av.option_id ? this.parseId(av.option_id, 'option ID') : null,
                valueText: av.value_text ?? null,
              })),
            });
          }
        }

        if (input.media) {
          await tx.productMedia.deleteMany({ where: { productId } });
          if (input.media.length > 0) {
            await tx.productMedia.createMany({
              data: input.media.map((m, idx) => ({
                productId,
                variantId: m.variant_name
                  ? (variantIdByName.get(m.variant_name.toLowerCase()) ?? null)
                  : null,
                mediaType: m.media_type ?? 'image',
                url: m.url,
                altText: m.alt_text ?? null,
                sortOrder: m.sort_order ?? idx,
              })),
            });
          }
        }

        return tx.product.findUniqueOrThrow({
          where: { id: productId },
          include: PRODUCT_INCLUDE,
        });
      });
    } catch (error) {
      this.handlePrismaUniqueError(error, 'Product slug or variant barcode already exists');
      throw error;
    }

    await this.auditLog?.record({
      actorUserId,
      action: resubmitting ? 'SELLER_PRODUCT_RESUBMITTED' : 'SELLER_PRODUCT_UPDATED',
      entityType: 'product',
      entityId: productId.toString(),
      newValues: {
        seller_id: sellerId.toString(),
        status: updated.status,
      },
    });

    return this.toProductDto(updated);
  }

  async uploadProductMedia(
    rawSellerId: string,
    rawProductId: string,
    rawActorUserId: string,
    file: UploadedDocumentFile | undefined,
    options?: {
      altText?: string;
      variantId?: string;
      isThumbnail?: boolean;
    },
  ): Promise<SellerProductMediaDto> {
    const sellerId = this.parseId(rawSellerId, 'seller ID');
    const productId = this.parseId(rawProductId, 'product ID');
    const actorUserId = this.parseId(rawActorUserId, 'user ID');

    const product = await this.prisma.product.findFirst({
      where: { id: productId, submittedBySellerId: sellerId },
      select: { id: true, status: true },
    });
    if (!product) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Product not found',
      });
    }

    if (product.status === 'approved') {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Cannot upload media to an already approved product',
      });
    }

    let variantId: bigint | null = null;
    if (options?.variantId && options.variantId.trim() !== '') {
      variantId = this.parseId(options.variantId.trim(), 'variant ID');
      const variant = await this.prisma.productVariant.findFirst({
        where: { id: variantId, productId },
        select: { id: true },
      });
      if (!variant) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: 'Variant does not belong to this product',
        });
      }
    }

    const validated = await prepareUploadedImage(file, GLOBAL_IMAGE_MAX_FILE_BYTES);
    const fileName = `${randomUUID()}.webp`;
    const storageKey = `catalog/products/${productId.toString()}/${fileName}`;
    await this.storage.putObject(storageKey, validated.buffer);

    const url = `/${this.config.apiPrefix}/catalog/products/images/${productId.toString()}/${fileName}`;

    let created;
    try {
      created = await this.prisma.$transaction(async (tx) => {
        let sortOrder: number;
        if (options?.isThumbnail && !variantId) {
          await tx.productMedia.updateMany({
            where: { productId, variantId: null },
            data: { sortOrder: { increment: 1 } },
          });
          sortOrder = 0;
        } else {
          const maxRow = await tx.productMedia.aggregate({
            where: { productId, variantId },
            _max: { sortOrder: true },
          });
          sortOrder = (maxRow._max.sortOrder ?? -1) + 1;
        }

        return tx.productMedia.create({
          data: {
            productId,
            variantId,
            mediaType: 'image',
            url,
            altText: options?.altText?.trim() || null,
            sortOrder,
          },
        });
      });
    } catch (error) {
      await this.storage.deleteObject(storageKey).catch(() => undefined);
      throw error;
    }

    await this.auditLog?.record({
      actorUserId,
      action: 'SELLER_PRODUCT_MEDIA_UPLOADED',
      entityType: 'product',
      entityId: productId.toString(),
      newValues: {
        media_id: created.id.toString(),
        variant_id: created.variantId ? created.variantId.toString() : null,
        is_thumbnail: Boolean(options?.isThumbnail && !variantId),
        url,
      },
    });

    return {
      id: created.id.toString(),
      variant_id: created.variantId ? created.variantId.toString() : null,
      media_type: created.mediaType,
      url: created.url,
      alt_text: created.altText,
      sort_order: created.sortOrder,
      created_at: created.createdAt.toISOString(),
    };
  }

  async updateProductMedia(
    rawSellerId: string,
    rawProductId: string,
    rawMediaId: string,
    rawActorUserId: string,
    input: UpdateSellerProductMediaInput,
  ): Promise<SellerProductMediaDto> {
    const sellerId = this.parseId(rawSellerId, 'seller ID');
    const productId = this.parseId(rawProductId, 'product ID');
    const mediaId = this.parseId(rawMediaId, 'media ID');
    const actorUserId = this.parseId(rawActorUserId, 'user ID');

    const product = await this.prisma.product.findFirst({
      where: { id: productId, submittedBySellerId: sellerId },
      select: { id: true, status: true },
    });
    if (!product) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Product not found',
      });
    }
    if (product.status === 'approved') {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Cannot modify media of an approved product',
      });
    }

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

    let nextVariantId = existing.variantId;
    if (input.variant_id !== undefined) {
      if (input.variant_id === null) {
        nextVariantId = null;
      } else {
        const parsedVarId = this.parseId(input.variant_id, 'variant ID');
        const variant = await this.prisma.productVariant.findFirst({
          where: { id: parsedVarId, productId },
          select: { id: true },
        });
        if (!variant) {
          throw new AppException({
            statusCode: HttpStatus.BAD_REQUEST,
            code: ErrorCode.BAD_REQUEST,
            message: 'Variant does not belong to this product',
          });
        }
        nextVariantId = parsedVarId;
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      if (input.is_thumbnail) {
        await tx.productMedia.updateMany({
          where: { productId, variantId: null, id: { not: mediaId } },
          data: { sortOrder: { increment: 1 } },
        });
        return tx.productMedia.update({
          where: { id: mediaId },
          data: {
            variantId: null,
            sortOrder: 0,
            ...(input.alt_text !== undefined ? { altText: input.alt_text } : {}),
          },
        });
      }

      return tx.productMedia.update({
        where: { id: mediaId },
        data: {
          ...(input.variant_id !== undefined ? { variantId: nextVariantId } : {}),
          ...(input.alt_text !== undefined ? { altText: input.alt_text } : {}),
          ...(input.sort_order !== undefined ? { sortOrder: input.sort_order } : {}),
        },
      });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'SELLER_PRODUCT_MEDIA_UPDATED',
      entityType: 'product',
      entityId: productId.toString(),
      newValues: { media_id: mediaId.toString(), is_thumbnail: Boolean(input.is_thumbnail) },
    });

    return {
      id: updated.id.toString(),
      variant_id: updated.variantId ? updated.variantId.toString() : null,
      media_type: updated.mediaType,
      url: updated.url,
      alt_text: updated.altText,
      sort_order: updated.sortOrder,
      created_at: updated.createdAt.toISOString(),
    };
  }

  async reorderProductMedia(
    rawSellerId: string,
    rawProductId: string,
    rawActorUserId: string,
    input: ReorderSellerProductMediaInput,
  ): Promise<SellerProductMediaDto[]> {
    const sellerId = this.parseId(rawSellerId, 'seller ID');
    const productId = this.parseId(rawProductId, 'product ID');
    const actorUserId = this.parseId(rawActorUserId, 'user ID');

    const product = await this.prisma.product.findFirst({
      where: { id: productId, submittedBySellerId: sellerId },
      select: { id: true, status: true },
    });
    if (!product) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Product not found',
      });
    }
    if (product.status === 'approved') {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Cannot reorder media of an approved product',
      });
    }

    await this.prisma.$transaction(async (tx) => {
      for (let idx = 0; idx < input.media_ids.length; idx++) {
        const mediaId = this.parseId(input.media_ids[idx], 'media ID');
        await tx.productMedia.updateMany({
          where: { id: mediaId, productId },
          data: { sortOrder: idx },
        });
      }
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'SELLER_PRODUCT_MEDIA_REORDERED',
      entityType: 'product',
      entityId: productId.toString(),
      newValues: { media_ids: input.media_ids },
    });

    const items = await this.prisma.productMedia.findMany({
      where: { productId },
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
    });

    return items.map((m) => ({
      id: m.id.toString(),
      variant_id: m.variantId ? m.variantId.toString() : null,
      media_type: m.mediaType,
      url: m.url,
      alt_text: m.altText,
      sort_order: m.sortOrder,
      created_at: m.createdAt.toISOString(),
    }));
  }

  async deleteProductMedia(
    rawSellerId: string,
    rawProductId: string,
    rawMediaId: string,
    rawActorUserId: string,
  ): Promise<{ message: string }> {
    const sellerId = this.parseId(rawSellerId, 'seller ID');
    const productId = this.parseId(rawProductId, 'product ID');
    const mediaId = this.parseId(rawMediaId, 'media ID');
    const actorUserId = this.parseId(rawActorUserId, 'user ID');

    const product = await this.prisma.product.findFirst({
      where: { id: productId, submittedBySellerId: sellerId },
      select: { id: true, status: true },
    });
    if (!product) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Product not found',
      });
    }
    if (product.status === 'approved') {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Cannot delete media of an approved product',
      });
    }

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

    const localPrefix = `/${this.config.apiPrefix}/catalog/products/images/${productId.toString()}/`;
    if (existing.url.startsWith(localPrefix)) {
      const fileName = existing.url.slice(localPrefix.length);
      if (PRODUCT_IMAGE_KEY_REGEX.test(fileName)) {
        await Promise.all([
          this.storage
            .deleteObject(`catalog/products/${productId.toString()}/${fileName}`)
            .catch(() => undefined),
          this.storage
            .deleteObject(`catalog/product/${productId.toString()}/${fileName}`)
            .catch(() => undefined),
        ]);
      }
    }

    await this.auditLog?.record({
      actorUserId,
      action: 'SELLER_PRODUCT_MEDIA_DELETED',
      entityType: 'product',
      entityId: productId.toString(),
      newValues: { media_id: mediaId.toString() },
    });

    return { message: 'Product media deleted' };
  }

  async deleteProduct(
    rawSellerId: string,
    rawProductId: string,
    rawActorUserId: string,
  ): Promise<{ message: string }> {
    const sellerId = this.parseId(rawSellerId, 'seller ID');
    const productId = this.parseId(rawProductId, 'product ID');
    const actorUserId = this.parseId(rawActorUserId, 'user ID');

    const existing = await this.prisma.product.findFirst({
      where: { id: productId, submittedBySellerId: sellerId },
      include: {
        media: { select: { url: true } },
        _count: { select: { listings: true } },
      },
    });
    if (!existing) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Product not found',
      });
    }
    if (existing.status === 'approved') {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Approved products cannot be deleted by the seller',
      });
    }
    if (existing._count.listings > 0) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Cannot delete a product that already has storefront listings',
      });
    }

    await this.prisma.product.delete({ where: { id: productId } });

    const localPrefix = `/${this.config.apiPrefix}/catalog/products/images/${productId.toString()}/`;
    await Promise.all(
      existing.media.flatMap((m) => {
        if (!m.url.startsWith(localPrefix)) return [];
        const fileName = m.url.slice(localPrefix.length);
        if (!PRODUCT_IMAGE_KEY_REGEX.test(fileName)) return [];
        return [
          this.storage
            .deleteObject(`catalog/products/${productId.toString()}/${fileName}`)
            .catch(() => undefined),
          this.storage
            .deleteObject(`catalog/product/${productId.toString()}/${fileName}`)
            .catch(() => undefined),
        ];
      }),
    );

    await this.auditLog?.record({
      actorUserId,
      action: 'SELLER_PRODUCT_DELETED',
      entityType: 'product',
      entityId: productId.toString(),
      newValues: { seller_id: sellerId.toString(), slug: existing.slug },
    });

    return { message: 'Product submission deleted' };
  }

  async getProductImageFile(
    rawProductId: string,
    fileName: string,
  ): Promise<{ stream: Readable; mimeType: string }> {
    if (!/^\d+$/.test(rawProductId) || !PRODUCT_IMAGE_KEY_REGEX.test(fileName)) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Image not found',
      });
    }
    try {
      const stream = await this.storage.getObjectStream(
        `catalog/products/${rawProductId}/${fileName}`,
      );
      return { stream, mimeType: 'image/webp' };
    } catch {
      const stream = await this.storage.getObjectStream(
        `catalog/product/${rawProductId}/${fileName}`,
      );
      return { stream, mimeType: 'image/webp' };
    }
  }

  private async assertSellerExists(sellerId: bigint): Promise<void> {
    const seller = await this.prisma.seller.findUnique({
      where: { id: sellerId },
      select: { id: true },
    });
    if (!seller) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Seller not found',
      });
    }
  }

  private async validateCatalogRefs(
    categoryId: bigint,
    brandId: bigint | null,
    taxCategoryId: bigint,
  ): Promise<void> {
    const [category, taxCategory, brand] = await Promise.all([
      this.prisma.category.findUnique({
        where: { id: categoryId },
        select: { id: true, isActive: true },
      }),
      this.prisma.taxCategory.findUnique({
        where: { id: taxCategoryId },
        select: { id: true },
      }),
      brandId
        ? this.prisma.brand.findUnique({
            where: { id: brandId },
            select: { id: true, isActive: true },
          })
        : Promise.resolve(null),
    ]);

    if (!category || !category.isActive) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Invalid or inactive category_id',
      });
    }

    if (!taxCategory) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Invalid tax_category_id',
      });
    }

    if (brandId && (!brand || !brand.isActive)) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Invalid or inactive brand_id',
      });
    }
  }

  private async validateVariantsInput(
    variants: SellerProductVariantInput[],
    currentProductId?: bigint,
  ): Promise<void> {
    const seenNames = new Set<string>();
    const seenBarcodes = new Set<string>();
    const countryCodes = new Set<string>();
    const currencyCodes = new Set<string>();

    for (const v of variants) {
      const lowerName = v.name.toLowerCase();
      if (seenNames.has(lowerName)) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: `Duplicate variant name "${v.name}"`,
        });
      }
      seenNames.add(lowerName);

      if (v.barcode) {
        if (seenBarcodes.has(v.barcode)) {
          throw new AppException({
            statusCode: HttpStatus.BAD_REQUEST,
            code: ErrorCode.BAD_REQUEST,
            message: `Duplicate variant barcode "${v.barcode}"`,
          });
        }
        seenBarcodes.add(v.barcode);
      }

      if (v.country_of_origin_code) {
        countryCodes.add(v.country_of_origin_code);
      }
      if (v.customs_currency_code) {
        currencyCodes.add(v.customs_currency_code);
      }
      if (v.customs_value && !v.customs_currency_code) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: `Variant "${v.name}" requires customs_currency_code when customs_value is provided`,
        });
      }
    }

    if (seenBarcodes.size > 0) {
      const conflict = await this.prisma.productVariant.findFirst({
        where: {
          barcode: { in: Array.from(seenBarcodes) },
          ...(currentProductId ? { productId: { not: currentProductId } } : {}),
        },
        select: { barcode: true },
      });
      if (conflict) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: `Barcode "${conflict.barcode}" is already in use`,
        });
      }
    }

    if (countryCodes.size > 0) {
      const activeCountries = await this.prisma.country.findMany({
        where: { code: { in: Array.from(countryCodes) }, isActive: true },
        select: { code: true },
      });
      if (activeCountries.length !== countryCodes.size) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: 'One or more variant country_of_origin_code values are invalid or inactive',
        });
      }
    }

    if (currencyCodes.size > 0) {
      const activeCurrencies = await this.prisma.currency.findMany({
        where: { code: { in: Array.from(currencyCodes) }, isActive: true },
        select: { code: true },
      });
      if (activeCurrencies.length !== currencyCodes.size) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: 'One or more variant customs_currency_code values are invalid or inactive',
        });
      }
    }
  }

  private async validateAttributesInput(
    categoryId: bigint,
    attributeValues: CreateSellerProductInput['attribute_values'],
  ): Promise<void> {
    const categoryAttrs = await this.prisma.categoryAttribute.findMany({
      where: { categoryId },
      include: { attribute: { select: { id: true, name: true } } },
    });

    const providedAttrIds = new Set(attributeValues.map((av) => av.attribute_id));
    for (const ca of categoryAttrs) {
      if (ca.isRequired && !providedAttrIds.has(ca.attributeId.toString())) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: `Required category attribute "${ca.attribute.name}" is missing`,
        });
      }
    }

    const optionChecks = attributeValues.filter((av) => Boolean(av.option_id));
    if (optionChecks.length > 0) {
      const options = await this.prisma.attributeOption.findMany({
        where: {
          id: { in: optionChecks.map((av) => BigInt(av.option_id!)) },
        },
        select: { id: true, attributeId: true },
      });
      const optionMap = new Map(options.map((o) => [o.id.toString(), o.attributeId.toString()]));

      for (const av of optionChecks) {
        const ownerAttrId = optionMap.get(av.option_id!);
        if (!ownerAttrId || ownerAttrId !== av.attribute_id) {
          throw new AppException({
            statusCode: HttpStatus.BAD_REQUEST,
            code: ErrorCode.BAD_REQUEST,
            message: `Attribute option "${av.option_id}" does not belong to attribute "${av.attribute_id}"`,
          });
        }
      }
    }
  }

  private handlePrismaUniqueError(error: unknown, message: string): void {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new AppException({
        statusCode: HttpStatus.CONFLICT,
        code: ErrorCode.CONFLICT,
        message,
      });
    }
  }

  private toProductDto(p: ProductWithRelations): SellerProductDto {
    return {
      id: p.id.toString(),
      category_id: p.categoryId.toString(),
      category_name: p.category.name,
      brand_id: p.brandId ? p.brandId.toString() : null,
      brand_name: p.brand?.name ?? null,
      tax_category_id: p.taxCategoryId.toString(),
      tax_category_name: p.taxCategory.name,
      name: p.name,
      slug: p.slug,
      description: p.description,
      status: p.status,
      submitted_by_seller_id: p.submittedBySellerId ? p.submittedBySellerId.toString() : null,
      reviewed_at: p.reviewedAt ? p.reviewedAt.toISOString() : null,
      review_note: p.reviewNote,
      variants: p.variants.map((v) => ({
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
      })),
      attribute_values: p.attributeValues.map((av) => ({
        id: av.id.toString(),
        attribute_id: av.attributeId.toString(),
        attribute_name: av.attribute.name,
        attribute_code: av.attribute.code,
        variant_id: av.variantId ? av.variantId.toString() : null,
        option_id: av.optionId ? av.optionId.toString() : null,
        option_label: av.option?.value ?? null,
        value_text: av.valueText,
      })),
      media: p.media.map((m) => ({
        id: m.id.toString(),
        variant_id: m.variantId ? m.variantId.toString() : null,
        media_type: m.mediaType,
        url: m.url,
        alt_text: m.altText,
        sort_order: m.sortOrder,
        created_at: m.createdAt.toISOString(),
      })),
      documents_count: p._count.documents,
      created_at: p.createdAt.toISOString(),
      updated_at: p.updatedAt.toISOString(),
    };
  }
}
