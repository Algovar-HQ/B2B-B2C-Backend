import { HttpStatus, Injectable, Logger, Optional } from '@nestjs/common';
import { Prisma, type Product, type Warehouse } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { AppConfigService } from '../../common/config/app-config.service';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { parseNumericId } from '../../common/utils/invitation.util';
import { buildPaginationMeta } from '../../common/validation/query.schema';
import { PrismaService } from '../../database/prisma.service';
import { AuditLogService } from '../audit/audit-log.service';
import { type UploadedDocumentFile } from '../documents/dto/document.dto';
import { StorageService } from '../documents/storage/storage.interface';
import { inspectUploadedImage } from '../documents/utils/file-validation.util';
import { type PriceTierRangeDto } from '../pricing/dto/pricing.dto';
import {
  computePriceTierRanges,
  formatScaled,
  parseDecimalToScaled,
} from '../pricing/pricing.calculator';
import {
  type CreateSellerListingInput,
  type CreateSellerListingVariantInput,
  type CreateSellerProductInput,
  type CreateWarehouseInput,
  type ListAdminListingsQuery,
  type ListAdminProductsQuery,
  type ListSellerListingsQuery,
  type PaginatedListingsResponseDto,
  type PaginatedProductsResponseDto,
  type PriceTierInput,
  type ProductMediaDto,
  type ProductSummaryDto,
  type ReviewListingInput,
  type ReviewProductInput,
  type SellerListingDto,
  type SellerListingVariantDto,
  type SellerProductCreatedDto,
  type UpdateSellerListingInput,
  type UpdateSellerListingVariantInput,
  type UpdateVariantStockInput,
  type UploadProductMediaInput,
  type WarehouseDto,
} from './dto/listing.dto';

const listingDetailInclude = {
  product: {
    select: {
      id: true,
      name: true,
      slug: true,
      status: true,
    },
  },
  variants: {
    orderBy: { id: 'asc' },
    include: {
      productVariant: { select: { id: true, name: true } },
      unit: { select: { code: true, allowsFraction: true } },
      currency: { select: { code: true, minorUnit: true } },
      priceTiers: { orderBy: { minQty: 'asc' } },
      inventoryLevels: {
        include: {
          warehouse: { select: { id: true, name: true } },
        },
      },
    },
  },
} satisfies Prisma.ListingInclude;

type ListingWithDetail = Prisma.ListingGetPayload<{ include: typeof listingDetailInclude }>;

@Injectable()
export class ListingsService {
  private readonly logger = new Logger(ListingsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    @Optional() private readonly storage?: StorageService,
    @Optional() private readonly auditLog?: AuditLogService,
  ) {}

  async listWarehouses(rawSellerId: string): Promise<WarehouseDto[]> {
    const sellerId = parseNumericId(rawSellerId, 'seller ID');
    const rows = await this.prisma.warehouse.findMany({
      where: { sellerId },
      orderBy: [{ isDefault: 'desc' }, { id: 'asc' }],
    });
    return rows.map((w) => this.toWarehouseDto(w));
  }

  async createWarehouse(
    rawSellerId: string,
    rawActorId: string,
    input: CreateWarehouseInput,
  ): Promise<WarehouseDto> {
    const sellerId = parseNumericId(rawSellerId, 'seller ID');
    const actorId = parseNumericId(rawActorId, 'user ID');

    const country = await this.prisma.country.findUnique({
      where: { code: input.country_code },
      select: { code: true },
    });
    if (!country) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: `Unsupported country_code: ${input.country_code}`,
      });
    }

    let created: Warehouse;
    try {
      created = await this.prisma.$transaction(async (tx) => {
        const existingCount = await tx.warehouse.count({ where: { sellerId } });
        const makeDefault = input.is_default || existingCount === 0;
        if (makeDefault) {
          await tx.warehouse.updateMany({
            where: { sellerId, isDefault: true },
            data: { isDefault: false },
          });
        }
        return tx.warehouse.create({
          data: {
            sellerId,
            name: input.name,
            code: input.code,
            phone: input.phone ?? null,
            line1: input.line1,
            line2: input.line2 ?? null,
            city: input.city,
            region: input.region ?? null,
            postalCode: input.postal_code ?? null,
            countryCode: input.country_code,
            isDefault: makeDefault,
          },
        });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: 'Warehouse code or name already exists for this seller',
        });
      }
      throw error;
    }

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'WAREHOUSE_CREATED',
      entityType: 'warehouse',
      entityId: created.id.toString(),
      newValues: { seller_id: rawSellerId },
    });

    return this.toWarehouseDto(created);
  }

  async createSellerProduct(
    rawSellerId: string,
    rawActorId: string,
    input: CreateSellerProductInput,
  ): Promise<SellerProductCreatedDto> {
    const sellerId = parseNumericId(rawSellerId, 'seller ID');
    const actorId = parseNumericId(rawActorId, 'user ID');
    const seller = await this.assertSellerCanCreate(sellerId, input.submit_for_review);

    const categoryId = parseNumericId(input.category_id, 'category_id');
    const category = await this.prisma.category.findUnique({
      where: { id: categoryId },
      include: { categoryAttributes: true },
    });
    if (!category || !category.isActive) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Active category_id is required',
      });
    }

    let brandId: bigint | null = null;
    if (input.brand_id) {
      brandId = parseNumericId(input.brand_id, 'brand_id');
      const brand = await this.prisma.brand.findUnique({
        where: { id: brandId },
        select: { id: true, isActive: true },
      });
      if (!brand || !brand.isActive) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: 'Active brand_id not found',
        });
      }
    }

    const taxCategory = await this.prisma.taxCategory.findUnique({
      where: { code: input.tax_category_code },
      select: { id: true, isActive: true },
    });
    if (!taxCategory || !taxCategory.isActive) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: `Unsupported tax_category_code: ${input.tax_category_code}`,
      });
    }

    const { unitMap, currencySet } = await this.loadAndValidateVariantRefs(input.variants);

    this.validateAllVariantRules(input.variants, unitMap, currencySet, {
      sellsB2c: input.sells_b2c,
      sellsB2b: input.sells_b2b,
      requireChannelPrices: input.submit_for_review,
    });

    await this.validateProductAttributes(
      category.categoryAttributes,
      input.attributes,
      input.variants.flatMap((v) => v.attributes),
    );

    const slug = await this.resolveUniqueProductSlug(input.slug ?? input.name);
    const initialStatus = input.submit_for_review ? 'pending_review' : 'draft';

    const result = await this.prisma.$transaction(async (tx) => {
      const product = await tx.product.create({
        data: {
          categoryId,
          brandId,
          taxCategoryId: taxCategory.id,
          name: input.name,
          slug,
          description: input.description ?? null,
          status: initialStatus,
          submittedBySellerId: sellerId,
        },
      });

      if (input.attributes.length > 0) {
        await tx.productAttributeValue.createMany({
          data: input.attributes.map((attr) => ({
            productId: product.id,
            attributeId: parseNumericId(attr.attribute_id, 'attribute_id'),
            optionId: attr.option_id ? parseNumericId(attr.option_id, 'option_id') : null,
            valueText: attr.value_text ?? null,
          })),
        });
      }

      const createdProductVariants = [];
      for (let i = 0; i < input.variants.length; i += 1) {
        const v = input.variants[i];
        const pv = await tx.productVariant.create({
          data: {
            productId: product.id,
            name: v.name,
            barcode: v.barcode ?? null,
            weightGrams: v.weight_grams ?? null,
            sortOrder: i,
            hsCode: v.hs_code ?? null,
            countryOfOriginCode: v.country_of_origin_code ?? null,
            customsValue: v.customs_value ? new Prisma.Decimal(v.customs_value) : null,
            customsCurrencyCode: v.customs_currency_code ?? null,
          },
        });

        if (v.attributes.length > 0) {
          await tx.productAttributeValue.createMany({
            data: v.attributes.map((attr) => ({
              productId: product.id,
              variantId: pv.id,
              attributeId: parseNumericId(attr.attribute_id, 'attribute_id'),
              optionId: attr.option_id ? parseNumericId(attr.option_id, 'option_id') : null,
              valueText: attr.value_text ?? null,
            })),
          });
        }
        createdProductVariants.push(pv);
      }

      const listing = await tx.listing.create({
        data: {
          sellerId,
          productId: product.id,
          sellsB2c: input.sells_b2c,
          sellsB2b: input.sells_b2b,
          visibility: input.visibility,
          status: initialStatus,
          originCountry: input.origin_country ?? seller.countryCode,
          warrantyMonths: input.warranty_months ?? null,
          dispatchDays: input.dispatch_days,
          sellerNote: input.seller_note ?? null,
        },
      });

      const needsWarehouse = input.variants.some((v) => v.initial_stock !== undefined);
      const defaultWarehouse = needsWarehouse
        ? await this.ensureDefaultWarehouseTx(tx, seller)
        : null;

      for (let i = 0; i < input.variants.length; i += 1) {
        const v = input.variants[i];
        const pv = createdProductVariants[i];
        const lv = await this.createListingVariantTx(tx, listing.id, sellerId, pv.id, v);

        if (defaultWarehouse && v.initial_stock !== undefined) {
          await tx.inventoryLevel.create({
            data: {
              sellerId,
              warehouseId: defaultWarehouse.id,
              listingVariantId: lv.id,
              onHand: new Prisma.Decimal(v.initial_stock),
              reserved: new Prisma.Decimal(0),
              reorderPoint: v.reorder_point ? new Prisma.Decimal(v.reorder_point) : null,
            },
          });
        }
      }

      const fullListing = await tx.listing.findUniqueOrThrow({
        where: { id: listing.id },
        include: listingDetailInclude,
      });

      return {
        product: this.toProductSummaryDto(product, createdProductVariants),
        listing: this.toSellerListingDto(fullListing),
      };
    });

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'SELLER_PRODUCT_CREATED',
      entityType: 'product',
      entityId: result.product.id,
      newValues: {
        seller_id: rawSellerId,
        listing_id: result.listing.id,
        status: initialStatus,
        variant_count: result.listing.variants.length,
      },
    });

    this.logger.log(
      `Seller ${rawSellerId} created product ${result.product.id} + listing ${result.listing.id} (${initialStatus})`,
    );
    return result;
  }

  async listSellerListings(
    rawSellerId: string,
    query: ListSellerListingsQuery,
  ): Promise<PaginatedListingsResponseDto> {
    const sellerId = parseNumericId(rawSellerId, 'seller ID');
    const { page, limit, status, sells_b2c: sellsB2c, sells_b2b: sellsB2b, search } = query;
    const skip = (page - 1) * limit;

    const conditions: Prisma.ListingWhereInput[] = [{ sellerId }];
    if (status) conditions.push({ status });
    if (sellsB2c !== undefined) conditions.push({ sellsB2c });
    if (sellsB2b !== undefined) conditions.push({ sellsB2b });
    if (search) {
      conditions.push({
        OR: [
          { product: { name: { contains: search, mode: 'insensitive' } } },
          { variants: { some: { sku: { contains: search, mode: 'insensitive' } } } },
        ],
      });
    }

    const where: Prisma.ListingWhereInput =
      conditions.length === 1 ? conditions[0] : { AND: conditions };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.listing.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: listingDetailInclude,
      }),
      this.prisma.listing.count({ where }),
    ]);

    return {
      items: rows.map((row) => this.toSellerListingDto(row)),
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  async getSellerListing(rawSellerId: string, rawListingId: string): Promise<SellerListingDto> {
    const sellerId = parseNumericId(rawSellerId, 'seller ID');
    const listingId = parseNumericId(rawListingId, 'listing ID');

    const listing = await this.prisma.listing.findFirst({
      where: { id: listingId, sellerId },
      include: listingDetailInclude,
    });

    if (!listing) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Seller listing not found',
      });
    }

    return this.toSellerListingDto(listing);
  }

  async createSellerListing(
    rawSellerId: string,
    rawActorId: string,
    input: CreateSellerListingInput,
  ): Promise<SellerListingDto> {
    const sellerId = parseNumericId(rawSellerId, 'seller ID');
    const actorId = parseNumericId(rawActorId, 'user ID');
    const productId = parseNumericId(input.product_id, 'product_id');
    const seller = await this.assertSellerCanCreate(sellerId, input.submit_for_review);

    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      include: { variants: { where: { isActive: true }, select: { id: true } } },
    });

    if (!product || product.status !== 'approved') {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Master product must exist and be approved before attaching a listing',
      });
    }

    const existingListing = await this.prisma.listing.findUnique({
      where: { sellerId_productId: { sellerId, productId } },
      select: { id: true },
    });
    if (existingListing) {
      throw new AppException({
        statusCode: HttpStatus.CONFLICT,
        code: ErrorCode.CONFLICT,
        message: 'Seller already has a listing for this product',
      });
    }

    const validVariantIds = new Set(product.variants.map((v) => v.id.toString()));
    for (const v of input.variants) {
      if (!validVariantIds.has(v.product_variant_id)) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: `Product variant ${v.product_variant_id} does not belong to product ${input.product_id}`,
        });
      }
    }

    const { unitMap, currencySet } = await this.loadAndValidateVariantRefs(input.variants);
    this.validateAllVariantRules(input.variants, unitMap, currencySet, {
      sellsB2c: input.sells_b2c,
      sellsB2b: input.sells_b2b,
      requireChannelPrices: input.submit_for_review,
    });

    const initialStatus = input.submit_for_review ? 'pending_review' : 'draft';

    const created = await this.prisma.$transaction(async (tx) => {
      const listing = await tx.listing.create({
        data: {
          sellerId,
          productId,
          sellsB2c: input.sells_b2c,
          sellsB2b: input.sells_b2b,
          visibility: input.visibility,
          status: initialStatus,
          originCountry: input.origin_country ?? seller.countryCode,
          warrantyMonths: input.warranty_months ?? null,
          dispatchDays: input.dispatch_days,
          sellerNote: input.seller_note ?? null,
        },
      });

      const needsWarehouse = input.variants.some((v) => v.initial_stock !== undefined);
      const defaultWarehouse = needsWarehouse
        ? await this.ensureDefaultWarehouseTx(tx, seller)
        : null;

      for (const v of input.variants) {
        const pvId = parseNumericId(v.product_variant_id, 'product_variant_id');
        const lv = await this.createListingVariantTx(tx, listing.id, sellerId, pvId, v);
        if (defaultWarehouse && v.initial_stock !== undefined) {
          await tx.inventoryLevel.create({
            data: {
              sellerId,
              warehouseId: defaultWarehouse.id,
              listingVariantId: lv.id,
              onHand: new Prisma.Decimal(v.initial_stock),
              reserved: new Prisma.Decimal(0),
              reorderPoint: v.reorder_point ? new Prisma.Decimal(v.reorder_point) : null,
            },
          });
        }
      }

      return tx.listing.findUniqueOrThrow({
        where: { id: listing.id },
        include: listingDetailInclude,
      });
    });

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'LISTING_CREATED',
      entityType: 'listing',
      entityId: created.id.toString(),
      newValues: { seller_id: rawSellerId, product_id: input.product_id, status: initialStatus },
    });

    return this.toSellerListingDto(created);
  }

  async updateSellerListing(
    rawSellerId: string,
    rawListingId: string,
    rawActorId: string,
    input: UpdateSellerListingInput,
  ): Promise<SellerListingDto> {
    const sellerId = parseNumericId(rawSellerId, 'seller ID');
    const listingId = parseNumericId(rawListingId, 'listing ID');
    const actorId = parseNumericId(rawActorId, 'user ID');

    const listing = await this.prisma.listing.findFirst({
      where: { id: listingId, sellerId },
      include: {
        seller: { select: { verificationStatus: true } },
        product: { select: { status: true } },
      },
    });
    if (!listing) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Seller listing not found',
      });
    }

    const nextSellsB2c = input.sells_b2c ?? listing.sellsB2c;
    const nextSellsB2b = input.sells_b2b ?? listing.sellsB2b;
    if (!nextSellsB2c && !nextSellsB2b) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'At least one of sells_b2c or sells_b2b must remain enabled',
      });
    }

    if (input.status) {
      if (input.status === 'pending_review' && listing.seller.verificationStatus !== 'approved') {
        throw new AppException({
          statusCode: HttpStatus.FORBIDDEN,
          code: ErrorCode.FORBIDDEN,
          message: 'Approved seller store required to submit listing for review',
        });
      }
      if (input.status === 'active') {
        if (listing.status !== 'paused' && listing.status !== 'active') {
          throw new AppException({
            statusCode: HttpStatus.BAD_REQUEST,
            code: ErrorCode.BAD_REQUEST,
            message: 'Listings must pass admin review before becoming active',
          });
        }
        if (
          listing.product.status !== 'approved' ||
          listing.seller.verificationStatus !== 'approved'
        ) {
          throw new AppException({
            statusCode: HttpStatus.BAD_REQUEST,
            code: ErrorCode.BAD_REQUEST,
            message: 'Both seller store and master product must be approved to activate listing',
          });
        }
      }
    }

    const updated = await this.prisma.listing.update({
      where: { id: listing.id },
      data: {
        ...(input.sells_b2c !== undefined ? { sellsB2c: input.sells_b2c } : {}),
        ...(input.sells_b2b !== undefined ? { sellsB2b: input.sells_b2b } : {}),
        ...(input.visibility !== undefined ? { visibility: input.visibility } : {}),
        ...(input.origin_country !== undefined ? { originCountry: input.origin_country } : {}),
        ...(input.warranty_months !== undefined ? { warrantyMonths: input.warranty_months } : {}),
        ...(input.dispatch_days !== undefined ? { dispatchDays: input.dispatch_days } : {}),
        ...(input.seller_note !== undefined ? { sellerNote: input.seller_note } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
      },
      include: listingDetailInclude,
    });

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'LISTING_UPDATED',
      entityType: 'listing',
      entityId: rawListingId,
      newValues: { seller_id: rawSellerId },
    });

    return this.toSellerListingDto(updated);
  }

  async addSellerListingVariant(
    rawSellerId: string,
    rawListingId: string,
    rawActorId: string,
    input: CreateSellerListingVariantInput,
  ): Promise<SellerListingVariantDto> {
    const sellerId = parseNumericId(rawSellerId, 'seller ID');
    const listingId = parseNumericId(rawListingId, 'listing ID');
    const actorId = parseNumericId(rawActorId, 'user ID');

    const listing = await this.prisma.listing.findFirst({
      where: { id: listingId, sellerId },
      include: { seller: true },
    });
    if (!listing) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Seller listing not found',
      });
    }

    const pvId = parseNumericId(input.product_variant_id, 'product_variant_id');
    const pv = await this.prisma.productVariant.findFirst({
      where: { id: pvId, productId: listing.productId, isActive: true },
      select: { id: true },
    });
    if (!pv) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Product variant does not belong to this listing product',
      });
    }

    const { unitMap, currencySet } = await this.loadAndValidateVariantRefs([input]);
    this.validateAllVariantRules([input], unitMap, currencySet, {
      sellsB2c: listing.sellsB2c,
      sellsB2b: listing.sellsB2b,
      requireChannelPrices: listing.status === 'active' || listing.status === 'pending_review',
    });

    const created = await this.prisma.$transaction(async (tx) => {
      const lv = await this.createListingVariantTx(tx, listing.id, sellerId, pvId, input);
      if (input.initial_stock !== undefined) {
        const warehouse = await this.ensureDefaultWarehouseTx(tx, listing.seller);
        await tx.inventoryLevel.create({
          data: {
            sellerId,
            warehouseId: warehouse.id,
            listingVariantId: lv.id,
            onHand: new Prisma.Decimal(input.initial_stock),
            reserved: new Prisma.Decimal(0),
            reorderPoint: input.reorder_point ? new Prisma.Decimal(input.reorder_point) : null,
          },
        });
      }

      return tx.listingVariant.findUniqueOrThrow({
        where: { id: lv.id },
        include: listingDetailInclude.variants.include,
      });
    });

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'LISTING_VARIANT_ADDED',
      entityType: 'listing_variant',
      entityId: created.id.toString(),
      newValues: { seller_id: rawSellerId },
    });

    return this.toSellerListingVariantDto(created);
  }

  async updateSellerListingVariant(
    rawSellerId: string,
    rawListingId: string,
    rawVariantId: string,
    rawActorId: string,
    input: UpdateSellerListingVariantInput,
  ): Promise<SellerListingVariantDto> {
    const sellerId = parseNumericId(rawSellerId, 'seller ID');
    const listingId = parseNumericId(rawListingId, 'listing ID');
    const variantId = parseNumericId(rawVariantId, 'variant ID');
    const actorId = parseNumericId(rawActorId, 'user ID');

    const existing = await this.prisma.listingVariant.findFirst({
      where: { id: variantId, listingId, sellerId },
      include: { unit: true },
    });
    if (!existing) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Listing variant not found',
      });
    }

    let unitAllowsFraction = existing.unit.allowsFraction;
    if (input.unit_code && input.unit_code !== existing.unitCode) {
      const unit = await this.prisma.unit.findUnique({ where: { code: input.unit_code } });
      if (!unit || !unit.isActive) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: `Unsupported unit_code: ${input.unit_code}`,
        });
      }
      unitAllowsFraction = unit.allowsFraction;
    }

    if (input.currency_code && input.currency_code !== existing.currencyCode) {
      const curr = await this.prisma.currency.findUnique({ where: { code: input.currency_code } });
      if (!curr || !curr.isActive) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: `Unsupported currency_code: ${input.currency_code}`,
        });
      }
    }

    const nextB2cMin = input.b2c_min_order_qty ?? existing.b2cMinOrderQty.toString();
    const nextB2cMax =
      input.b2c_max_order_qty !== undefined
        ? input.b2c_max_order_qty
        : (existing.b2cMaxOrderQty?.toString() ?? null);
    const nextB2cInc = input.b2c_order_increment ?? existing.b2cOrderIncrement.toString();

    const nextB2bMin = input.b2b_min_order_qty ?? existing.b2bMinOrderQty.toString();
    const nextB2bMax =
      input.b2b_max_order_qty !== undefined
        ? input.b2b_max_order_qty
        : (existing.b2bMaxOrderQty?.toString() ?? null);
    const nextB2bInc = input.b2b_order_increment ?? existing.b2bOrderIncrement.toString();

    this.validateOrderBounds(nextB2cMin, nextB2cMax, nextB2cInc, unitAllowsFraction, 'b2c');
    this.validateOrderBounds(nextB2bMin, nextB2bMax, nextB2bInc, unitAllowsFraction, 'b2b');

    const updated = await this.prisma.$transaction(async (tx) => {
      const nextCurrency = input.currency_code ?? existing.currencyCode;
      if (nextCurrency !== existing.currencyCode) {
        await tx.priceTier.updateMany({
          where: { listingVariantId: variantId },
          data: { currencyCode: nextCurrency },
        });
      }

      return tx.listingVariant.update({
        where: { id: variantId },
        data: {
          ...(input.sku !== undefined ? { sku: input.sku } : {}),
          ...(input.unit_code !== undefined ? { unitCode: input.unit_code } : {}),
          ...(input.currency_code !== undefined ? { currencyCode: input.currency_code } : {}),
          ...(input.retail_price !== undefined
            ? { retailPrice: input.retail_price ? new Prisma.Decimal(input.retail_price) : null }
            : {}),
          ...(input.compare_at_price !== undefined
            ? {
                compareAtPrice: input.compare_at_price
                  ? new Prisma.Decimal(input.compare_at_price)
                  : null,
              }
            : {}),
          ...(input.wholesale_price !== undefined
            ? {
                wholesalePrice: input.wholesale_price
                  ? new Prisma.Decimal(input.wholesale_price)
                  : null,
              }
            : {}),
          ...(input.tax_inclusive !== undefined ? { taxInclusive: input.tax_inclusive } : {}),
          ...(input.b2c_min_order_qty !== undefined
            ? { b2cMinOrderQty: new Prisma.Decimal(input.b2c_min_order_qty) }
            : {}),
          ...(input.b2c_max_order_qty !== undefined
            ? {
                b2cMaxOrderQty: input.b2c_max_order_qty
                  ? new Prisma.Decimal(input.b2c_max_order_qty)
                  : null,
              }
            : {}),
          ...(input.b2c_order_increment !== undefined
            ? { b2cOrderIncrement: new Prisma.Decimal(input.b2c_order_increment) }
            : {}),
          ...(input.b2b_min_order_qty !== undefined
            ? { b2bMinOrderQty: new Prisma.Decimal(input.b2b_min_order_qty) }
            : {}),
          ...(input.b2b_max_order_qty !== undefined
            ? {
                b2bMaxOrderQty: input.b2b_max_order_qty
                  ? new Prisma.Decimal(input.b2b_max_order_qty)
                  : null,
              }
            : {}),
          ...(input.b2b_order_increment !== undefined
            ? { b2bOrderIncrement: new Prisma.Decimal(input.b2b_order_increment) }
            : {}),
          ...(input.track_inventory !== undefined ? { trackInventory: input.track_inventory } : {}),
          ...(input.is_active !== undefined ? { isActive: input.is_active } : {}),
        },
        include: listingDetailInclude.variants.include,
      });
    });

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'LISTING_VARIANT_UPDATED',
      entityType: 'listing_variant',
      entityId: rawVariantId,
      newValues: { seller_id: rawSellerId },
    });

    return this.toSellerListingVariantDto(updated);
  }

  async replaceVariantPriceTiers(
    rawSellerId: string,
    rawListingId: string,
    rawVariantId: string,
    rawActorId: string,
    tiers: PriceTierInput[],
  ): Promise<PriceTierRangeDto[]> {
    const sellerId = parseNumericId(rawSellerId, 'seller ID');
    const listingId = parseNumericId(rawListingId, 'listing ID');
    const variantId = parseNumericId(rawVariantId, 'variant ID');
    const actorId = parseNumericId(rawActorId, 'user ID');

    const variant = await this.prisma.listingVariant.findFirst({
      where: { id: variantId, listingId, sellerId },
      include: {
        unit: { select: { allowsFraction: true } },
        currency: { select: { minorUnit: true } },
      },
    });
    if (!variant) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Listing variant not found',
      });
    }

    const sorted = this.validatePriceTiers(
      tiers,
      variant.unit.allowsFraction,
      variant.b2bMinOrderQty.toString(),
    );

    const saved = await this.prisma.$transaction(async (tx) => {
      await tx.priceTier.deleteMany({ where: { listingVariantId: variantId } });
      if (sorted.length > 0) {
        await tx.priceTier.createMany({
          data: sorted.map((t) => ({
            listingVariantId: variantId,
            currencyCode: variant.currencyCode,
            minQty: new Prisma.Decimal(t.min_qty),
            unitPrice: new Prisma.Decimal(t.unit_price),
          })),
        });
      }
      return tx.priceTier.findMany({
        where: { listingVariantId: variantId },
        orderBy: { minQty: 'asc' },
      });
    });

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'PRICE_TIERS_REPLACED',
      entityType: 'listing_variant',
      entityId: rawVariantId,
      newValues: { seller_id: rawSellerId, tier_count: saved.length },
    });

    return computePriceTierRanges(
      saved.map((t) => ({
        minQty: t.minQty.toString(),
        unitPrice: t.unitPrice.toString(),
        currencyCode: t.currencyCode,
      })),
      variant.unit.allowsFraction,
      variant.currency.minorUnit,
    );
  }

  async updateVariantStock(
    rawSellerId: string,
    rawListingId: string,
    rawVariantId: string,
    rawActorId: string,
    input: UpdateVariantStockInput,
  ): Promise<{ warehouse_id: string; on_hand: string; reserved: string; available: string }> {
    const sellerId = parseNumericId(rawSellerId, 'seller ID');
    const listingId = parseNumericId(rawListingId, 'listing ID');
    const variantId = parseNumericId(rawVariantId, 'variant ID');
    const actorId = parseNumericId(rawActorId, 'user ID');

    const variant = await this.prisma.listingVariant.findFirst({
      where: { id: variantId, listingId, sellerId },
      include: {
        listing: { include: { seller: true } },
        unit: { select: { allowsFraction: true } },
      },
    });
    if (!variant) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Listing variant not found',
      });
    }

    const onHandScaled = parseDecimalToScaled(input.on_hand, 3);
    if (!variant.unit.allowsFraction && onHandScaled % 1000n !== 0n) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Stock quantity must be a whole number for this unit',
      });
    }

    const saved = await this.prisma.$transaction(async (tx) => {
      let warehouse: Warehouse;
      if (input.warehouse_id) {
        const wId = parseNumericId(input.warehouse_id, 'warehouse_id');
        const found = await tx.warehouse.findFirst({ where: { id: wId, sellerId } });
        if (!found) {
          throw new AppException({
            statusCode: HttpStatus.BAD_REQUEST,
            code: ErrorCode.BAD_REQUEST,
            message: 'Warehouse does not belong to this seller',
          });
        }
        warehouse = found;
      } else {
        warehouse = await this.ensureDefaultWarehouseTx(tx, variant.listing.seller);
      }

      const existing = await tx.inventoryLevel.findUnique({
        where: {
          warehouseId_listingVariantId: {
            warehouseId: warehouse.id,
            listingVariantId: variantId,
          },
        },
      });

      const reservedScaled = existing ? parseDecimalToScaled(existing.reserved.toString(), 3) : 0n;
      if (onHandScaled < reservedScaled) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: `on_hand cannot be less than currently reserved quantity (${formatScaled(reservedScaled, 3, true)})`,
        });
      }

      const level = await tx.inventoryLevel.upsert({
        where: {
          warehouseId_listingVariantId: {
            warehouseId: warehouse.id,
            listingVariantId: variantId,
          },
        },
        update: {
          onHand: new Prisma.Decimal(input.on_hand),
          ...(input.reorder_point !== undefined
            ? { reorderPoint: input.reorder_point ? new Prisma.Decimal(input.reorder_point) : null }
            : {}),
        },
        create: {
          sellerId,
          warehouseId: warehouse.id,
          listingVariantId: variantId,
          onHand: new Prisma.Decimal(input.on_hand),
          reserved: new Prisma.Decimal(0),
          reorderPoint: input.reorder_point ? new Prisma.Decimal(input.reorder_point) : null,
        },
      });

      const availableScaled =
        parseDecimalToScaled(level.onHand.toString(), 3) -
        parseDecimalToScaled(level.reserved.toString(), 3);

      return {
        warehouse_id: warehouse.id.toString(),
        on_hand: formatScaled(parseDecimalToScaled(level.onHand.toString(), 3), 3, true),
        reserved: formatScaled(parseDecimalToScaled(level.reserved.toString(), 3), 3, true),
        available: formatScaled(availableScaled > 0n ? availableScaled : 0n, 3, true),
      };
    });

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'INVENTORY_UPDATED',
      entityType: 'listing_variant',
      entityId: rawVariantId,
      newValues: { seller_id: rawSellerId, ...saved },
    });

    return saved;
  }

  async uploadProductMedia(
    rawSellerId: string,
    rawProductId: string,
    rawActorId: string,
    file: UploadedDocumentFile | undefined,
    body: UploadProductMediaInput,
  ): Promise<ProductMediaDto> {
    const sellerId = parseNumericId(rawSellerId, 'seller ID');
    const productId = parseNumericId(rawProductId, 'product ID');
    const actorId = parseNumericId(rawActorId, 'user ID');

    if (!this.storage) {
      throw new AppException({
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        code: ErrorCode.INTERNAL_SERVER_ERROR,
        message: 'Media storage is unavailable',
      });
    }

    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: { id: true, submittedBySellerId: true },
    });
    if (!product || product.submittedBySellerId !== sellerId) {
      throw new AppException({
        statusCode: HttpStatus.FORBIDDEN,
        code: ErrorCode.FORBIDDEN,
        message: 'You may only upload media for products submitted by your seller store',
      });
    }

    let variantId: bigint | null = null;
    if (body.variant_id) {
      variantId = parseNumericId(body.variant_id, 'variant_id');
      const variant = await this.prisma.productVariant.findFirst({
        where: { id: variantId, productId },
        select: { id: true },
      });
      if (!variant) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: 'variant_id does not belong to this product',
        });
      }
    }

    const validated = inspectUploadedImage(file, this.config.documentMaxFileBytes);
    const fileName = `${randomUUID()}${validated.extension}`;
    const storageKey = `catalog/products/${productId.toString()}/${fileName}`;
    await this.storage.putObject(storageKey, validated.buffer);

    let created;
    try {
      created = await this.prisma.productMedia.create({
        data: {
          productId,
          variantId,
          mediaType: 'image',
          url: `/${this.config.apiPrefix}/catalog/media/${productId.toString()}/${fileName}`,
          storageKey,
          altText: body.alt_text ?? null,
          sortOrder: body.sort_order,
        },
      });
    } catch (error) {
      await this.storage.deleteObject(storageKey).catch(() => undefined);
      throw error;
    }

    await this.auditLog?.record({
      actorUserId: actorId,
      action: 'PRODUCT_MEDIA_UPLOADED',
      entityType: 'product_media',
      entityId: created.id.toString(),
      newValues: { seller_id: rawSellerId },
    });

    return {
      id: created.id.toString(),
      variant_id: created.variantId ? created.variantId.toString() : null,
      media_type: created.mediaType,
      url: created.url,
      alt_text: created.altText,
      sort_order: created.sortOrder,
    };
  }

  async listAdminProducts(query: ListAdminProductsQuery): Promise<PaginatedProductsResponseDto> {
    const {
      page,
      limit,
      status,
      category_id: rawCategoryId,
      brand_id: rawBrandId,
      submitted_by_seller_id: rawSellerId,
      search,
    } = query;
    const skip = (page - 1) * limit;

    const conditions: Prisma.ProductWhereInput[] = [];
    if (status) conditions.push({ status });
    if (rawCategoryId)
      conditions.push({ categoryId: parseNumericId(rawCategoryId, 'category_id') });
    if (rawBrandId) conditions.push({ brandId: parseNumericId(rawBrandId, 'brand_id') });
    if (rawSellerId) {
      conditions.push({
        submittedBySellerId: parseNumericId(rawSellerId, 'submitted_by_seller_id'),
      });
    }
    if (search) {
      conditions.push({
        OR: [
          { name: { contains: search, mode: 'insensitive' } },
          { slug: { contains: search, mode: 'insensitive' } },
        ],
      });
    }

    const where: Prisma.ProductWhereInput =
      conditions.length === 0 ? {} : conditions.length === 1 ? conditions[0] : { AND: conditions };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.product.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          variants: { orderBy: { sortOrder: 'asc' } },
          media: { orderBy: { sortOrder: 'asc' } },
        },
      }),
      this.prisma.product.count({ where }),
    ]);

    return {
      items: rows.map((row) => this.toProductSummaryDto(row, row.variants, row.media)),
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  async reviewProduct(
    rawProductId: string,
    rawAdminId: string,
    input: ReviewProductInput,
  ): Promise<ProductSummaryDto> {
    const productId = parseNumericId(rawProductId, 'product ID');
    const adminId = parseNumericId(rawAdminId, 'user ID');

    const existing = await this.prisma.product.findUnique({ where: { id: productId } });
    if (!existing) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Product not found',
      });
    }

    const updated = await this.prisma.product.update({
      where: { id: productId },
      data: {
        status: input.decision,
        reviewedByUserId: adminId,
        reviewedAt: new Date(),
        reviewNote: input.review_note ?? null,
      },
      include: {
        variants: { orderBy: { sortOrder: 'asc' } },
        media: { orderBy: { sortOrder: 'asc' } },
      },
    });

    await this.auditLog?.record({
      actorUserId: adminId,
      action: input.decision === 'approved' ? 'PRODUCT_APPROVED' : 'PRODUCT_REJECTED',
      entityType: 'product',
      entityId: rawProductId,
    });

    return this.toProductSummaryDto(updated, updated.variants, updated.media);
  }

  async listAdminListings(query: ListAdminListingsQuery): Promise<PaginatedListingsResponseDto> {
    const {
      page,
      limit,
      status,
      seller_id: rawSellerId,
      product_id: rawProductId,
      sells_b2c: sellsB2c,
      sells_b2b: sellsB2b,
      search,
    } = query;
    const skip = (page - 1) * limit;

    const conditions: Prisma.ListingWhereInput[] = [];
    if (status) conditions.push({ status });
    if (rawSellerId) conditions.push({ sellerId: parseNumericId(rawSellerId, 'seller_id') });
    if (rawProductId) conditions.push({ productId: parseNumericId(rawProductId, 'product_id') });
    if (sellsB2c !== undefined) conditions.push({ sellsB2c });
    if (sellsB2b !== undefined) conditions.push({ sellsB2b });
    if (search) {
      conditions.push({
        OR: [
          { product: { name: { contains: search, mode: 'insensitive' } } },
          { variants: { some: { sku: { contains: search, mode: 'insensitive' } } } },
        ],
      });
    }

    const where: Prisma.ListingWhereInput =
      conditions.length === 0 ? {} : conditions.length === 1 ? conditions[0] : { AND: conditions };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.listing.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: listingDetailInclude,
      }),
      this.prisma.listing.count({ where }),
    ]);

    return {
      items: rows.map((row) => this.toSellerListingDto(row)),
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  async reviewListing(
    rawListingId: string,
    rawAdminId: string,
    input: ReviewListingInput,
  ): Promise<SellerListingDto> {
    const listingId = parseNumericId(rawListingId, 'listing ID');
    const adminId = parseNumericId(rawAdminId, 'user ID');

    const existing = await this.prisma.listing.findUnique({
      where: { id: listingId },
      include: {
        seller: { select: { verificationStatus: true } },
        product: { select: { status: true } },
      },
    });
    if (!existing) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Listing not found',
      });
    }

    if (input.decision === 'active') {
      if (existing.seller.verificationStatus !== 'approved') {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: 'Seller store must be approved before activating a listing',
        });
      }
      if (existing.product.status !== 'approved') {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: 'Master product must be approved before activating a listing',
        });
      }
    }

    const updated = await this.prisma.listing.update({
      where: { id: listingId },
      data: {
        status: input.decision,
        reviewedByUserId: adminId,
        reviewedAt: new Date(),
        reviewNote: input.review_note ?? null,
      },
      include: listingDetailInclude,
    });

    await this.auditLog?.record({
      actorUserId: adminId,
      action: input.decision === 'active' ? 'LISTING_APPROVED' : 'LISTING_REJECTED',
      entityType: 'listing',
      entityId: rawListingId,
      newValues: { seller_id: existing.sellerId.toString() },
    });

    return this.toSellerListingDto(updated);
  }

  private async assertSellerCanCreate(sellerId: bigint, submitForReview: boolean) {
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
    if (submitForReview && seller.verificationStatus !== 'approved') {
      throw new AppException({
        statusCode: HttpStatus.FORBIDDEN,
        code: ErrorCode.FORBIDDEN,
        message: 'Seller store must be approved before submitting products or listings for review',
      });
    }
    return seller;
  }

  private async loadAndValidateVariantRefs(
    variants: Array<{ unit_code: string; currency_code: string }>,
  ): Promise<{
    unitMap: Map<string, { code: string; allowsFraction: boolean }>;
    currencySet: Set<string>;
  }> {
    const unitCodes = Array.from(new Set(variants.map((v) => v.unit_code)));
    const currencyCodes = Array.from(new Set(variants.map((v) => v.currency_code)));

    const [units, currencies] = await Promise.all([
      this.prisma.unit.findMany({
        where: { code: { in: unitCodes }, isActive: true },
        select: { code: true, allowsFraction: true },
      }),
      this.prisma.currency.findMany({
        where: { code: { in: currencyCodes }, isActive: true },
        select: { code: true },
      }),
    ]);

    const unitMap = new Map(units.map((u) => [u.code, u]));
    for (const code of unitCodes) {
      if (!unitMap.has(code)) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: `Unsupported or inactive unit_code: ${code}`,
        });
      }
    }

    const currencySet = new Set(currencies.map((c) => c.code));
    for (const code of currencyCodes) {
      if (!currencySet.has(code)) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: `Unsupported or inactive currency_code: ${code}`,
        });
      }
    }

    return { unitMap, currencySet };
  }

  private validateAllVariantRules(
    variants: Array<{
      sku: string;
      unit_code: string;
      currency_code: string;
      retail_price?: string | null;
      wholesale_price?: string | null;
      b2c_min_order_qty: string;
      b2c_max_order_qty?: string | null;
      b2c_order_increment: string;
      b2b_min_order_qty: string;
      b2b_max_order_qty?: string | null;
      b2b_order_increment: string;
      price_tiers: PriceTierInput[];
    }>,
    unitMap: Map<string, { code: string; allowsFraction: boolean }>,
    _currencySet: Set<string>,
    opts: { sellsB2c: boolean; sellsB2b: boolean; requireChannelPrices: boolean },
  ): void {
    const seenSkus = new Set<string>();

    for (const v of variants) {
      if (seenSkus.has(v.sku)) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: `Duplicate SKU in request: ${v.sku}`,
        });
      }
      seenSkus.add(v.sku);

      const unit = unitMap.get(v.unit_code)!;
      this.validateOrderBounds(
        v.b2c_min_order_qty,
        v.b2c_max_order_qty ?? null,
        v.b2c_order_increment,
        unit.allowsFraction,
        'b2c',
      );
      this.validateOrderBounds(
        v.b2b_min_order_qty,
        v.b2b_max_order_qty ?? null,
        v.b2b_order_increment,
        unit.allowsFraction,
        'b2b',
      );

      this.validatePriceTiers(v.price_tiers, unit.allowsFraction, v.b2b_min_order_qty);

      if (opts.requireChannelPrices) {
        if (opts.sellsB2c && (v.retail_price === undefined || v.retail_price === null)) {
          throw new AppException({
            statusCode: HttpStatus.BAD_REQUEST,
            code: ErrorCode.BAD_REQUEST,
            message: `retail_price is required for SKU ${v.sku} when sells_b2c is enabled`,
          });
        }
        if (
          opts.sellsB2b &&
          (v.wholesale_price === undefined || v.wholesale_price === null) &&
          v.price_tiers.length === 0
        ) {
          throw new AppException({
            statusCode: HttpStatus.BAD_REQUEST,
            code: ErrorCode.BAD_REQUEST,
            message: `wholesale_price or price_tiers is required for SKU ${v.sku} when sells_b2b is enabled`,
          });
        }
      }
    }
  }

  private validateOrderBounds(
    minQtyRaw: string,
    maxQtyRaw: string | null,
    incrementRaw: string,
    allowsFraction: boolean,
    channelLabel: 'b2c' | 'b2b',
  ): void {
    const minScaled = parseDecimalToScaled(minQtyRaw, 3);
    const incScaled = parseDecimalToScaled(incrementRaw, 3);
    const maxScaled = maxQtyRaw ? parseDecimalToScaled(maxQtyRaw, 3) : null;

    if (minScaled <= 0n || incScaled <= 0n) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: `${channelLabel}_min_order_qty and ${channelLabel}_order_increment must be positive`,
      });
    }

    if (!allowsFraction && (minScaled % 1000n !== 0n || incScaled % 1000n !== 0n)) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: `${channelLabel} quantity bounds must be whole numbers for integer units`,
      });
    }

    if (maxScaled !== null && maxScaled < minScaled) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: `${channelLabel}_max_order_qty must be greater than or equal to ${channelLabel}_min_order_qty`,
      });
    }
  }

  private validatePriceTiers(
    tiers: PriceTierInput[],
    allowsFraction: boolean,
    b2bMinOrderQtyRaw: string,
  ): PriceTierInput[] {
    if (tiers.length === 0) return [];

    const b2bMinScaled = parseDecimalToScaled(b2bMinOrderQtyRaw, 3);
    const sorted = [...tiers].sort((a, b) => {
      const diff = parseDecimalToScaled(a.min_qty, 3) - parseDecimalToScaled(b.min_qty, 3);
      return diff < 0n ? -1 : diff > 0n ? 1 : 0;
    });

    let prevMinScaled: bigint | null = null;
    for (const tier of sorted) {
      const minScaled = parseDecimalToScaled(tier.min_qty, 3);
      if (!allowsFraction && minScaled % 1000n !== 0n) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: 'Price tier min_qty must be a whole number for this unit',
        });
      }
      if (minScaled < b2bMinScaled) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: `Price tier min_qty (${tier.min_qty}) cannot be below b2b_min_order_qty (${b2bMinOrderQtyRaw})`,
        });
      }
      if (prevMinScaled !== null && minScaled === prevMinScaled) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: `Duplicate price tier min_qty: ${tier.min_qty}`,
        });
      }
      prevMinScaled = minScaled;
    }

    return sorted;
  }

  private async validateProductAttributes(
    categoryAttributes: Array<{ attributeId: bigint; isRequired: boolean }>,
    productAttrs: Array<{ attribute_id: string; option_id?: string; value_text?: string }>,
    variantAttrs: Array<{ attribute_id: string; option_id?: string; value_text?: string }>,
  ): Promise<void> {
    const allAttrs = [...productAttrs, ...variantAttrs];
    const providedAttrIds = new Set(allAttrs.map((a) => a.attribute_id));

    for (const ca of categoryAttributes) {
      if (ca.isRequired && !providedAttrIds.has(ca.attributeId.toString())) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: `Required category attribute ${ca.attributeId.toString()} is missing`,
        });
      }
    }

    const optionIds = Array.from(
      new Set(
        allAttrs
          .filter((a) => Boolean(a.option_id))
          .map((a) => parseNumericId(a.option_id!, 'option_id')),
      ),
    );
    if (optionIds.length > 0) {
      const options = await this.prisma.attributeOption.findMany({
        where: { id: { in: optionIds } },
        select: { id: true, attributeId: true },
      });
      const optMap = new Map(options.map((o) => [o.id.toString(), o.attributeId.toString()]));
      for (const item of allAttrs) {
        if (item.option_id) {
          const ownerAttrId = optMap.get(item.option_id);
          if (!ownerAttrId || ownerAttrId !== item.attribute_id) {
            throw new AppException({
              statusCode: HttpStatus.BAD_REQUEST,
              code: ErrorCode.BAD_REQUEST,
              message: `option_id ${item.option_id} does not belong to attribute_id ${item.attribute_id}`,
            });
          }
        }
      }
    }
  }

  private async createListingVariantTx(
    tx: Prisma.TransactionClient,
    listingId: bigint,
    sellerId: bigint,
    productVariantId: bigint,
    input: Omit<CreateSellerListingVariantInput, 'product_variant_id'>,
  ) {
    try {
      const lv = await tx.listingVariant.create({
        data: {
          listingId,
          sellerId,
          productVariantId,
          sku: input.sku,
          unitCode: input.unit_code,
          currencyCode: input.currency_code,
          retailPrice: input.retail_price != null ? new Prisma.Decimal(input.retail_price) : null,
          compareAtPrice:
            input.compare_at_price != null ? new Prisma.Decimal(input.compare_at_price) : null,
          wholesalePrice:
            input.wholesale_price != null ? new Prisma.Decimal(input.wholesale_price) : null,
          taxInclusive: input.tax_inclusive,
          b2cMinOrderQty: new Prisma.Decimal(input.b2c_min_order_qty),
          b2cMaxOrderQty:
            input.b2c_max_order_qty != null ? new Prisma.Decimal(input.b2c_max_order_qty) : null,
          b2cOrderIncrement: new Prisma.Decimal(input.b2c_order_increment),
          b2bMinOrderQty: new Prisma.Decimal(input.b2b_min_order_qty),
          b2bMaxOrderQty:
            input.b2b_max_order_qty != null ? new Prisma.Decimal(input.b2b_max_order_qty) : null,
          b2bOrderIncrement: new Prisma.Decimal(input.b2b_order_increment),
          trackInventory: input.track_inventory,
          isActive: input.is_active,
        },
      });

      if (input.price_tiers.length > 0) {
        await tx.priceTier.createMany({
          data: input.price_tiers.map((t) => ({
            listingVariantId: lv.id,
            currencyCode: input.currency_code,
            minQty: new Prisma.Decimal(t.min_qty),
            unitPrice: new Prisma.Decimal(t.unit_price),
          })),
        });
      }

      return lv;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: `SKU "${input.sku}" is already in use by this seller`,
        });
      }
      throw error;
    }
  }

  private async ensureDefaultWarehouseTx(
    tx: Prisma.TransactionClient,
    seller: {
      id: bigint;
      addressLine1: string | null;
      city: string | null;
      countryCode: string;
      phone: string | null;
    },
  ): Promise<Warehouse> {
    const existing = await tx.warehouse.findFirst({
      where: { sellerId: seller.id, isDefault: true },
    });
    if (existing) return existing;

    const anyWarehouse = await tx.warehouse.findFirst({
      where: { sellerId: seller.id },
      orderBy: { id: 'asc' },
    });
    if (anyWarehouse) return anyWarehouse;

    return tx.warehouse.create({
      data: {
        sellerId: seller.id,
        name: 'Primary Warehouse',
        code: 'MAIN',
        phone: seller.phone,
        line1: seller.addressLine1 ?? 'Primary Store Address',
        city: seller.city ?? 'Dhaka',
        countryCode: seller.countryCode,
        isDefault: true,
      },
    });
  }

  private async resolveUniqueProductSlug(raw: string): Promise<string> {
    const base =
      raw
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || `product-${Date.now()}`;

    const existing = await this.prisma.product.findUnique({
      where: { slug: base },
      select: { id: true },
    });
    if (!existing) return base;

    return `${base}-${randomUUID().slice(0, 6)}`;
  }

  private toWarehouseDto(w: Warehouse): WarehouseDto {
    return {
      id: w.id.toString(),
      seller_id: w.sellerId.toString(),
      name: w.name,
      code: w.code,
      line1: w.line1,
      line2: w.line2,
      city: w.city,
      region: w.region,
      postal_code: w.postalCode,
      country_code: w.countryCode,
      is_default: w.isDefault,
      is_active: w.isActive,
    };
  }

  private toProductSummaryDto(
    product: Product,
    variants?: Array<{ id: bigint; name: string; barcode: string | null; isActive: boolean }>,
    media?: Array<{
      id: bigint;
      variantId: bigint | null;
      mediaType: string;
      url: string;
      altText: string | null;
      sortOrder: number;
    }>,
  ): ProductSummaryDto {
    return {
      id: product.id.toString(),
      category_id: product.categoryId.toString(),
      brand_id: product.brandId ? product.brandId.toString() : null,
      tax_category_id: product.taxCategoryId.toString(),
      name: product.name,
      slug: product.slug,
      description: product.description,
      status: product.status,
      submitted_by_seller_id: product.submittedBySellerId
        ? product.submittedBySellerId.toString()
        : null,
      reviewed_at: product.reviewedAt ? product.reviewedAt.toISOString() : null,
      review_note: product.reviewNote,
      created_at: product.createdAt.toISOString(),
      updated_at: product.updatedAt.toISOString(),
      ...(variants
        ? {
            variants: variants.map((v) => ({
              id: v.id.toString(),
              name: v.name,
              barcode: v.barcode,
              is_active: v.isActive,
            })),
          }
        : {}),
      ...(media
        ? {
            media: media.map((m) => ({
              id: m.id.toString(),
              variant_id: m.variantId ? m.variantId.toString() : null,
              media_type: m.mediaType,
              url: m.url,
              alt_text: m.altText,
              sort_order: m.sortOrder,
            })),
          }
        : {}),
    };
  }

  private toSellerListingVariantDto(
    lv: ListingWithDetail['variants'][number],
  ): SellerListingVariantDto {
    const priceTiers = computePriceTierRanges(
      lv.priceTiers.map((t) => ({
        minQty: t.minQty.toString(),
        unitPrice: t.unitPrice.toString(),
        currencyCode: t.currencyCode,
      })),
      lv.unit.allowsFraction,
      lv.currency.minorUnit,
    );

    return {
      id: lv.id.toString(),
      product_variant_id: lv.productVariantId.toString(),
      product_variant_name: lv.productVariant.name,
      sku: lv.sku,
      unit_code: lv.unitCode,
      currency_code: lv.currencyCode,
      retail_price: lv.retailPrice ? lv.retailPrice.toString() : null,
      compare_at_price: lv.compareAtPrice ? lv.compareAtPrice.toString() : null,
      wholesale_price: lv.wholesalePrice ? lv.wholesalePrice.toString() : null,
      tax_inclusive: lv.taxInclusive,
      b2c_min_order_qty: formatScaled(
        parseDecimalToScaled(lv.b2cMinOrderQty.toString(), 3),
        3,
        true,
      ),
      b2c_max_order_qty: lv.b2cMaxOrderQty
        ? formatScaled(parseDecimalToScaled(lv.b2cMaxOrderQty.toString(), 3), 3, true)
        : null,
      b2c_order_increment: formatScaled(
        parseDecimalToScaled(lv.b2cOrderIncrement.toString(), 3),
        3,
        true,
      ),
      b2b_min_order_qty: formatScaled(
        parseDecimalToScaled(lv.b2bMinOrderQty.toString(), 3),
        3,
        true,
      ),
      b2b_max_order_qty: lv.b2bMaxOrderQty
        ? formatScaled(parseDecimalToScaled(lv.b2bMaxOrderQty.toString(), 3), 3, true)
        : null,
      b2b_order_increment: formatScaled(
        parseDecimalToScaled(lv.b2bOrderIncrement.toString(), 3),
        3,
        true,
      ),
      track_inventory: lv.trackInventory,
      is_active: lv.isActive,
      price_tiers: priceTiers,
      inventory: lv.inventoryLevels.map((inv) => {
        const onHand = parseDecimalToScaled(inv.onHand.toString(), 3);
        const reserved = parseDecimalToScaled(inv.reserved.toString(), 3);
        const avail = onHand > reserved ? onHand - reserved : 0n;
        return {
          warehouse_id: inv.warehouseId.toString(),
          warehouse_name: inv.warehouse.name,
          on_hand: formatScaled(onHand, 3, true),
          reserved: formatScaled(reserved, 3, true),
          available: formatScaled(avail, 3, true),
          reorder_point: inv.reorderPoint
            ? formatScaled(parseDecimalToScaled(inv.reorderPoint.toString(), 3), 3, true)
            : null,
        };
      }),
    };
  }

  private toSellerListingDto(listing: ListingWithDetail): SellerListingDto {
    return {
      id: listing.id.toString(),
      seller_id: listing.sellerId.toString(),
      product_id: listing.productId.toString(),
      product_name: listing.product.name,
      product_slug: listing.product.slug,
      product_status: listing.product.status,
      sells_b2c: listing.sellsB2c,
      sells_b2b: listing.sellsB2b,
      visibility: listing.visibility,
      status: listing.status,
      origin_country: listing.originCountry,
      warranty_months: listing.warrantyMonths,
      dispatch_days: listing.dispatchDays,
      seller_note: listing.sellerNote,
      reviewed_at: listing.reviewedAt ? listing.reviewedAt.toISOString() : null,
      review_note: listing.reviewNote,
      created_at: listing.createdAt.toISOString(),
      updated_at: listing.updatedAt.toISOString(),
      variants: listing.variants.map((v) => this.toSellerListingVariantDto(v)),
    };
  }
}
