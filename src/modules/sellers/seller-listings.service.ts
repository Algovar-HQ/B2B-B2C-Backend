import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import {
  type CreateListingVariantInput,
  type CreateSellerListingInput,
  type ListSellerListingsQuery,
  type ListingVariantResponseDto,
  type PaginatedSellerListingsDto,
  type SellerListingCatalogOptionsDto,
  type SellerListingResponseDto,
  type UpdateListingVariantInput,
  type UpdateSellerListingInput,
} from './dto/seller-listing.dto';

function parseId(value: string, label: string): bigint {
  if (!/^\d+$/.test(value)) {
    throw new BadRequestException(`Invalid ${label}`);
  }
  return BigInt(value);
}

function significantFractionDigits(raw: string): number {
  const parts = raw.trim().split('.');
  if (parts.length < 2) return 0;
  const trimmed = parts[1].replace(/0+$/, '');
  return trimmed.length;
}

function formatDecimal(value: Prisma.Decimal | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const str = value.toString();
  if (!str.includes('.')) return str;
  return str.replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '');
}

function formatPriceByMinorUnit(
  value: Prisma.Decimal | null | undefined,
  minorUnit: number,
): string | null {
  if (value === null || value === undefined) return null;
  const numStr = formatDecimal(value);
  if (numStr === null) return null;
  if (minorUnit <= 0) {
    return numStr.split('.')[0];
  }
  const [intPart, fracPart = ''] = numStr.split('.');
  if (fracPart.length >= minorUnit) {
    return `${intPart}.${fracPart}`;
  }
  return `${intPart}.${fracPart.padEnd(minorUnit, '0')}`;
}

const listingInclude = {
  product: {
    select: {
      id: true,
      name: true,
      slug: true,
      status: true,
      category: { select: { name: true } },
      brand: { select: { name: true } },
      media: {
        where: { mediaType: 'image', variantId: null },
        orderBy: { sortOrder: 'asc' },
        take: 1,
        select: { url: true },
      },
      variants: {
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          name: true,
          barcode: true,
          weightGrams: true,
          isActive: true,
        },
      },
    },
  },
  variants: {
    orderBy: [{ id: 'asc' }],
    include: {
      productVariant: {
        select: {
          id: true,
          name: true,
          barcode: true,
        },
      },
      unit: {
        select: {
          code: true,
          allowsFraction: true,
        },
      },
      currency: {
        select: {
          code: true,
          minorUnit: true,
        },
      },
    },
  },
} satisfies Prisma.ListingInclude;

type ListingWithRelations = Prisma.ListingGetPayload<{
  include: typeof listingInclude;
}>;

type ListingVariantWithRelations = ListingWithRelations['variants'][number];

@Injectable()
export class SellerListingsService {
  constructor(private readonly prisma: PrismaService) {}

  async getCatalogOptions(sellerIdRaw: string): Promise<SellerListingCatalogOptionsDto> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');

    const [products, existingListings, currencies, units, countries] = await Promise.all([
      this.prisma.product.findMany({
        where: { status: 'approved' },
        orderBy: { name: 'asc' },
        select: {
          id: true,
          name: true,
          slug: true,
          category: { select: { name: true } },
          brand: { select: { name: true } },
          media: {
            where: { mediaType: 'image', variantId: null },
            orderBy: { sortOrder: 'asc' },
            take: 1,
            select: { url: true },
          },
          variants: {
            where: { isActive: true },
            orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
            select: {
              id: true,
              name: true,
              barcode: true,
              weightGrams: true,
              isActive: true,
            },
          },
        },
      }),
      this.prisma.listing.findMany({
        where: { sellerId },
        select: { productId: true },
      }),
      this.prisma.currency.findMany({
        where: { isActive: true },
        orderBy: { code: 'asc' },
        select: { code: true, name: true, symbol: true, minorUnit: true },
      }),
      this.prisma.unit.findMany({
        orderBy: { code: 'asc' },
        select: { code: true, name: true, allowsFraction: true },
      }),
      this.prisma.country.findMany({
        where: { isActive: true },
        orderBy: { name: 'asc' },
        select: { code: true, name: true },
      }),
    ]);

    const listedSet = new Set(existingListings.map((l) => l.productId.toString()));

    return {
      products: products.map((p) => ({
        id: p.id.toString(),
        name: p.name,
        slug: p.slug,
        category_name: p.category?.name ?? null,
        brand_name: p.brand?.name ?? null,
        thumbnail_url: p.media[0]?.url ?? null,
        already_listed: listedSet.has(p.id.toString()),
        variants: p.variants.map((v) => ({
          id: v.id.toString(),
          name: v.name,
          barcode: v.barcode,
          weight_grams: v.weightGrams,
          is_active: v.isActive,
        })),
      })),
      currencies: currencies.map((c) => ({
        code: c.code,
        name: c.name,
        symbol: c.symbol,
        minor_unit: c.minorUnit,
      })),
      units: units.map((u) => ({
        code: u.code,
        name: u.name,
        allows_fraction: u.allowsFraction,
      })),
      countries,
    };
  }

  async listListings(
    sellerIdRaw: string,
    query: ListSellerListingsQuery,
  ): Promise<PaginatedSellerListingsDto> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');
    const skip = (query.page - 1) * query.limit;

    const where: Prisma.ListingWhereInput = { sellerId };
    if (query.status) {
      where.status = query.status;
    }
    if (query.search) {
      where.OR = [
        { product: { name: { contains: query.search, mode: 'insensitive' } } },
        { product: { slug: { contains: query.search, mode: 'insensitive' } } },
        { variants: { some: { sku: { contains: query.search, mode: 'insensitive' } } } },
      ];
    }

    const [rows, total] = await Promise.all([
      this.prisma.listing.findMany({
        where,
        include: listingInclude,
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.limit,
      }),
      this.prisma.listing.count({ where }),
    ]);

    return {
      data: rows.map((row) => this.toListingDto(row)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        total_pages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async getListing(sellerIdRaw: string, listingIdRaw: string): Promise<SellerListingResponseDto> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');
    const listingId = parseId(listingIdRaw, 'listing_id');

    const listing = await this.prisma.listing.findFirst({
      where: { id: listingId, sellerId },
      include: listingInclude,
    });
    if (!listing) {
      throw new NotFoundException('Listing not found');
    }

    return this.toListingDto(listing);
  }

  async createListing(
    sellerIdRaw: string,
    input: CreateSellerListingInput,
  ): Promise<SellerListingResponseDto> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');
    const productId = parseId(input.product_id, 'product_id');

    const [product, existing] = await Promise.all([
      this.prisma.product.findUnique({
        where: { id: productId },
        select: { id: true, status: true },
      }),
      this.prisma.listing.findUnique({
        where: { sellerId_productId: { sellerId, productId } },
        select: { id: true },
      }),
    ]);

    if (!product) {
      throw new NotFoundException('Master product not found');
    }
    if (product.status !== 'approved') {
      throw new BadRequestException('Listings can only be created for approved master products');
    }
    if (existing) {
      throw new ConflictException('A listing for this product already exists for this seller');
    }

    if (input.origin_country) {
      await this.assertActiveCountry(input.origin_country);
    }

    const created = await this.prisma.listing.create({
      data: {
        sellerId,
        productId,
        sellsB2c: input.sells_b2c,
        sellsB2b: input.sells_b2b,
        visibility: input.visibility,
        status: 'pending',
        originCountry: input.origin_country ?? null,
        warrantyMonths: input.warranty_months ?? null,
        dispatchDays: input.dispatch_days,
        sellerNote: input.seller_note ?? null,
      },
      include: listingInclude,
    });

    return this.toListingDto(created);
  }

  async updateListing(
    sellerIdRaw: string,
    listingIdRaw: string,
    input: UpdateSellerListingInput,
  ): Promise<SellerListingResponseDto> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');
    const listingId = parseId(listingIdRaw, 'listing_id');

    const existing = await this.prisma.listing.findFirst({
      where: { id: listingId, sellerId },
      select: {
        id: true,
        sellsB2c: true,
        sellsB2b: true,
        status: true,
      },
    });
    if (!existing) {
      throw new NotFoundException('Listing not found');
    }

    const nextB2c = input.sells_b2c ?? existing.sellsB2c;
    const nextB2b = input.sells_b2b ?? existing.sellsB2b;
    if (!nextB2c && !nextB2b) {
      throw new BadRequestException(
        'At least one sales channel (sells_b2c or sells_b2b) must be enabled',
      );
    }

    if (input.origin_country) {
      await this.assertActiveCountry(input.origin_country);
    }

    const data: Prisma.ListingUpdateInput = {};
    if (input.sells_b2c !== undefined) data.sellsB2c = input.sells_b2c;
    if (input.sells_b2b !== undefined) data.sellsB2b = input.sells_b2b;
    if (input.visibility !== undefined) data.visibility = input.visibility;
    if (input.origin_country !== undefined) {
      data.originCountryRef =
        input.origin_country === null
          ? { disconnect: true }
          : { connect: { code: input.origin_country } };
    }
    if (input.warranty_months !== undefined) data.warrantyMonths = input.warranty_months;
    if (input.dispatch_days !== undefined) data.dispatchDays = input.dispatch_days;
    if (input.seller_note !== undefined) data.sellerNote = input.seller_note;

    if (existing.status === 'rejected') {
      data.status = 'pending';
      data.reviewNote = null;
      data.reviewedAt = null;
      data.reviewedBy = { disconnect: true };
    }

    const updated = await this.prisma.listing.update({
      where: { id: listingId },
      data,
      include: listingInclude,
    });

    return this.toListingDto(updated);
  }

  async listVariants(
    sellerIdRaw: string,
    listingIdRaw: string,
  ): Promise<ListingVariantResponseDto[]> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');
    const listingId = parseId(listingIdRaw, 'listing_id');

    const listing = await this.prisma.listing.findFirst({
      where: { id: listingId, sellerId },
      select: { id: true },
    });
    if (!listing) {
      throw new NotFoundException('Listing not found');
    }

    const variants = await this.prisma.listingVariant.findMany({
      where: { listingId, sellerId },
      orderBy: [{ id: 'asc' }],
      include: {
        productVariant: { select: { id: true, name: true, barcode: true } },
        unit: { select: { code: true, allowsFraction: true } },
        currency: { select: { code: true, minorUnit: true } },
      },
    });

    return variants.map((v) => this.toVariantDto(v));
  }

  async createVariant(
    sellerIdRaw: string,
    listingIdRaw: string,
    input: CreateListingVariantInput,
  ): Promise<ListingVariantResponseDto> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');
    const listingId = parseId(listingIdRaw, 'listing_id');
    const productVariantId = parseId(input.product_variant_id, 'product_variant_id');

    const listing = await this.prisma.listing.findFirst({
      where: { id: listingId, sellerId },
      select: { id: true, productId: true },
    });
    if (!listing) {
      throw new NotFoundException('Listing not found');
    }

    const [productVariant, existingLink, existingSku, currency, unit] = await Promise.all([
      this.prisma.productVariant.findFirst({
        where: { id: productVariantId, productId: listing.productId },
        select: { id: true, isActive: true },
      }),
      this.prisma.listingVariant.findUnique({
        where: {
          listingId_productVariantId: { listingId, productVariantId },
        },
        select: { id: true },
      }),
      this.prisma.listingVariant.findUnique({
        where: {
          sellerId_sku: { sellerId, sku: input.sku },
        },
        select: { id: true },
      }),
      this.prisma.currency.findUnique({
        where: { code: input.currency_code },
        select: { code: true, minorUnit: true, isActive: true },
      }),
      this.prisma.unit.findUnique({
        where: { code: input.unit_code },
        select: { code: true, allowsFraction: true },
      }),
    ]);

    if (!productVariant) {
      throw new BadRequestException('product_variant_id does not belong to this listing product');
    }
    if (existingLink) {
      throw new ConflictException('This product variant is already added to the listing');
    }
    if (existingSku) {
      throw new ConflictException(`SKU "${input.sku}" is already used in your store`);
    }
    if (!currency || !currency.isActive) {
      throw new BadRequestException(`Currency "${input.currency_code}" is invalid or inactive`);
    }
    if (!unit) {
      throw new BadRequestException(`Unit "${input.unit_code}" does not exist`);
    }

    this.assertPriceScale(input.retail_price, currency.minorUnit, 'retail_price', currency.code);
    this.assertPriceScale(
      input.wholesale_price,
      currency.minorUnit,
      'wholesale_price',
      currency.code,
    );
    this.assertPriceScale(
      input.compare_at_price,
      currency.minorUnit,
      'compare_at_price',
      currency.code,
    );

    this.assertUnitFraction(input.min_order_qty, unit.allowsFraction, 'min_order_qty', unit.code);
    this.assertUnitFraction(input.max_order_qty, unit.allowsFraction, 'max_order_qty', unit.code);
    this.assertUnitFraction(
      input.order_increment,
      unit.allowsFraction,
      'order_increment',
      unit.code,
    );

    const created = await this.prisma.listingVariant.create({
      data: {
        listingId,
        sellerId,
        productId: listing.productId,
        productVariantId,
        sku: input.sku,
        unitCode: unit.code,
        currencyCode: currency.code,
        retailPrice: input.retail_price != null ? new Prisma.Decimal(input.retail_price) : null,
        wholesalePrice:
          input.wholesale_price != null ? new Prisma.Decimal(input.wholesale_price) : null,
        compareAtPrice:
          input.compare_at_price != null ? new Prisma.Decimal(input.compare_at_price) : null,
        minOrderQty: new Prisma.Decimal(input.min_order_qty),
        maxOrderQty: input.max_order_qty != null ? new Prisma.Decimal(input.max_order_qty) : null,
        orderIncrement: new Prisma.Decimal(input.order_increment),
        taxInclusive: input.tax_inclusive,
        trackInventory: input.track_inventory,
        isActive: input.is_active,
      },
      include: {
        productVariant: { select: { id: true, name: true, barcode: true } },
        unit: { select: { code: true, allowsFraction: true } },
        currency: { select: { code: true, minorUnit: true } },
      },
    });

    return this.toVariantDto(created);
  }

  async updateVariant(
    sellerIdRaw: string,
    listingIdRaw: string,
    variantIdRaw: string,
    input: UpdateListingVariantInput,
  ): Promise<ListingVariantResponseDto> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');
    const listingId = parseId(listingIdRaw, 'listing_id');
    const variantId = parseId(variantIdRaw, 'variant_id');

    const existing = await this.prisma.listingVariant.findFirst({
      where: { id: variantId, listingId, sellerId },
      include: {
        currency: { select: { code: true, minorUnit: true, isActive: true } },
        unit: { select: { code: true, allowsFraction: true } },
      },
    });
    if (!existing) {
      throw new NotFoundException('Listing variant not found');
    }

    if (input.sku !== undefined && input.sku !== existing.sku) {
      const conflict = await this.prisma.listingVariant.findUnique({
        where: { sellerId_sku: { sellerId, sku: input.sku } },
        select: { id: true },
      });
      if (conflict && conflict.id !== existing.id) {
        throw new ConflictException(`SKU "${input.sku}" is already used in your store`);
      }
    }

    const currency =
      input.currency_code !== undefined
        ? await this.prisma.currency.findUnique({
            where: { code: input.currency_code },
            select: { code: true, minorUnit: true, isActive: true },
          })
        : existing.currency;
    if (!currency || !currency.isActive) {
      throw new BadRequestException(
        `Currency "${input.currency_code ?? existing.currencyCode}" is invalid or inactive`,
      );
    }

    const unit =
      input.unit_code !== undefined
        ? await this.prisma.unit.findUnique({
            where: { code: input.unit_code },
            select: { code: true, allowsFraction: true },
          })
        : existing.unit;
    if (!unit) {
      throw new BadRequestException(
        `Unit "${input.unit_code ?? existing.unitCode}" does not exist`,
      );
    }

    const nextRetail =
      input.retail_price !== undefined ? input.retail_price : formatDecimal(existing.retailPrice);
    const nextWholesale =
      input.wholesale_price !== undefined
        ? input.wholesale_price
        : formatDecimal(existing.wholesalePrice);
    const nextCompareAt =
      input.compare_at_price !== undefined
        ? input.compare_at_price
        : formatDecimal(existing.compareAtPrice);

    if (nextRetail == null && nextWholesale == null) {
      throw new BadRequestException(
        'At least one of retail_price or wholesale_price must be provided',
      );
    }

    this.assertPriceScale(nextRetail, currency.minorUnit, 'retail_price', currency.code);
    this.assertPriceScale(nextWholesale, currency.minorUnit, 'wholesale_price', currency.code);
    this.assertPriceScale(nextCompareAt, currency.minorUnit, 'compare_at_price', currency.code);

    const nextMinQty =
      input.min_order_qty !== undefined
        ? input.min_order_qty
        : (formatDecimal(existing.minOrderQty) ?? '1');
    const nextMaxQty =
      input.max_order_qty !== undefined ? input.max_order_qty : formatDecimal(existing.maxOrderQty);
    const nextIncrement =
      input.order_increment !== undefined
        ? input.order_increment
        : (formatDecimal(existing.orderIncrement) ?? '1');

    if (nextMaxQty != null && Number(nextMaxQty) < Number(nextMinQty)) {
      throw new BadRequestException('max_order_qty must be greater than or equal to min_order_qty');
    }

    this.assertUnitFraction(nextMinQty, unit.allowsFraction, 'min_order_qty', unit.code);
    this.assertUnitFraction(nextMaxQty, unit.allowsFraction, 'max_order_qty', unit.code);
    this.assertUnitFraction(nextIncrement, unit.allowsFraction, 'order_increment', unit.code);

    const updated = await this.prisma.listingVariant.update({
      where: { id: variantId },
      data: {
        ...(input.sku !== undefined ? { sku: input.sku } : {}),
        ...(input.unit_code !== undefined ? { unitCode: unit.code } : {}),
        ...(input.currency_code !== undefined ? { currencyCode: currency.code } : {}),
        ...(input.retail_price !== undefined
          ? {
              retailPrice:
                input.retail_price != null ? new Prisma.Decimal(input.retail_price) : null,
            }
          : {}),
        ...(input.wholesale_price !== undefined
          ? {
              wholesalePrice:
                input.wholesale_price != null ? new Prisma.Decimal(input.wholesale_price) : null,
            }
          : {}),
        ...(input.compare_at_price !== undefined
          ? {
              compareAtPrice:
                input.compare_at_price != null ? new Prisma.Decimal(input.compare_at_price) : null,
            }
          : {}),
        ...(input.min_order_qty !== undefined
          ? { minOrderQty: new Prisma.Decimal(input.min_order_qty) }
          : {}),
        ...(input.max_order_qty !== undefined
          ? {
              maxOrderQty:
                input.max_order_qty != null ? new Prisma.Decimal(input.max_order_qty) : null,
            }
          : {}),
        ...(input.order_increment !== undefined
          ? { orderIncrement: new Prisma.Decimal(input.order_increment) }
          : {}),
        ...(input.tax_inclusive !== undefined ? { taxInclusive: input.tax_inclusive } : {}),
        ...(input.track_inventory !== undefined ? { trackInventory: input.track_inventory } : {}),
        ...(input.is_active !== undefined ? { isActive: input.is_active } : {}),
      },
      include: {
        productVariant: { select: { id: true, name: true, barcode: true } },
        unit: { select: { code: true, allowsFraction: true } },
        currency: { select: { code: true, minorUnit: true } },
      },
    });

    return this.toVariantDto(updated);
  }

  async deleteVariant(
    sellerIdRaw: string,
    listingIdRaw: string,
    variantIdRaw: string,
  ): Promise<{ deleted: true; id: string }> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');
    const listingId = parseId(listingIdRaw, 'listing_id');
    const variantId = parseId(variantIdRaw, 'variant_id');

    const existing = await this.prisma.listingVariant.findFirst({
      where: { id: variantId, listingId, sellerId },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException('Listing variant not found');
    }

    await this.prisma.listingVariant.delete({
      where: { id: variantId },
    });

    return { deleted: true, id: variantId.toString() };
  }

  private async assertActiveCountry(code: string): Promise<void> {
    const country = await this.prisma.country.findUnique({
      where: { code },
      select: { code: true, isActive: true },
    });
    if (!country || !country.isActive) {
      throw new BadRequestException(`Country "${code}" is invalid or inactive`);
    }
  }

  private assertPriceScale(
    price: string | null | undefined,
    minorUnit: number,
    fieldName: string,
    currencyCode: string,
  ): void {
    if (price === null || price === undefined) return;
    if (Number(price) < 0) {
      throw new BadRequestException(`${fieldName} must be non-negative`);
    }
    const fracDigits = significantFractionDigits(price);
    if (fracDigits > minorUnit) {
      throw new BadRequestException(
        `${fieldName} exceeds the allowed minor-unit scale (${minorUnit} decimal place${minorUnit === 1 ? '' : 's'}) for currency ${currencyCode}`,
      );
    }
  }

  private assertUnitFraction(
    qty: string | null | undefined,
    allowsFraction: boolean,
    fieldName: string,
    unitCode: string,
  ): void {
    if (qty === null || qty === undefined) return;
    if (!allowsFraction && significantFractionDigits(qty) > 0) {
      throw new BadRequestException(
        `${fieldName} cannot contain fractional quantities for unit "${unitCode}"`,
      );
    }
  }

  private toVariantDto(v: ListingVariantWithRelations): ListingVariantResponseDto {
    const minorUnit = v.currency.minorUnit;
    return {
      id: v.id.toString(),
      listing_id: v.listingId.toString(),
      seller_id: v.sellerId.toString(),
      product_id: v.productId.toString(),
      product_variant_id: v.productVariantId.toString(),
      product_variant_name: v.productVariant.name,
      product_variant_barcode: v.productVariant.barcode,
      sku: v.sku,
      unit_code: v.unitCode,
      unit_allows_fraction: v.unit.allowsFraction,
      currency_code: v.currencyCode,
      currency_minor_unit: minorUnit,
      retail_price: formatPriceByMinorUnit(v.retailPrice, minorUnit),
      wholesale_price: formatPriceByMinorUnit(v.wholesalePrice, minorUnit),
      compare_at_price: formatPriceByMinorUnit(v.compareAtPrice, minorUnit),
      min_order_qty: formatDecimal(v.minOrderQty) ?? '1',
      max_order_qty: formatDecimal(v.maxOrderQty),
      order_increment: formatDecimal(v.orderIncrement) ?? '1',
      tax_inclusive: v.taxInclusive,
      track_inventory: v.trackInventory,
      is_active: v.isActive,
      created_at: v.createdAt.toISOString(),
      updated_at: v.updatedAt.toISOString(),
    };
  }

  private toListingDto(l: ListingWithRelations): SellerListingResponseDto {
    return {
      id: l.id.toString(),
      seller_id: l.sellerId.toString(),
      product_id: l.productId.toString(),
      sells_b2c: l.sellsB2c,
      sells_b2b: l.sellsB2b,
      visibility: l.visibility,
      status: l.status,
      origin_country: l.originCountry,
      warranty_months: l.warrantyMonths,
      dispatch_days: l.dispatchDays,
      seller_note: l.sellerNote,
      review_note: l.reviewNote,
      reviewed_at: l.reviewedAt ? l.reviewedAt.toISOString() : null,
      variants_count: l.variants.length,
      product: {
        id: l.product.id.toString(),
        name: l.product.name,
        slug: l.product.slug,
        status: l.product.status,
        category_name: l.product.category?.name ?? null,
        brand_name: l.product.brand?.name ?? null,
        thumbnail_url: l.product.media[0]?.url ?? null,
        variants_count: l.product.variants.length,
      },
      variants: l.variants.map((v) => this.toVariantDto(v)),
      available_product_variants: l.product.variants.map((v) => ({
        id: v.id.toString(),
        name: v.name,
        barcode: v.barcode,
        weight_grams: v.weightGrams,
        is_active: v.isActive,
      })),
      created_at: l.createdAt.toISOString(),
      updated_at: l.updatedAt.toISOString(),
    };
  }
}
