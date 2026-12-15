import { HttpStatus, Injectable, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { type Readable } from 'node:stream';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { type AuthenticatedUser } from '../../common/types/auth-user.type';
import { buildPaginationMeta } from '../../common/validation/query.schema';
import { PrismaService } from '../../database/prisma.service';
import { StorageService } from '../documents/storage/storage.interface';
import { type ResolvedVariantPriceDto } from '../pricing/dto/pricing.dto';
import { formatScaled, parseDecimalToScaled } from '../pricing/pricing.calculator';
import { PricingService } from '../pricing/pricing.service';
import {
  type GetCatalogProductQuery,
  type ListCatalogProductsQuery,
  type PaginatedStorefrontProductsDto,
  type PublicSellerProfileDto,
  type StorefrontOfferDto,
  type StorefrontProductAttributeDto,
  type StorefrontProductCardDto,
  type StorefrontProductDetailDto,
} from './dto/storefront-catalog.dto';

const MIME_BY_EXT: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

const storefrontProductInclude = {
  category: { select: { id: true, name: true, slug: true } },
  brand: { select: { id: true, name: true, slug: true } },
  taxCategory: { select: { code: true, name: true } },
  media: { orderBy: { sortOrder: 'asc' } },
  attributeValues: {
    include: {
      attribute: { select: { code: true, name: true } },
      option: { select: { value: true } },
    },
  },
  variants: {
    where: { isActive: true },
    orderBy: { sortOrder: 'asc' },
    include: {
      attributeValues: {
        include: {
          attribute: { select: { code: true, name: true } },
          option: { select: { value: true } },
        },
      },
      listingVariants: {
        where: {
          isActive: true,
          listing: {
            status: { in: ['approved', 'active'] },
            visibility: { notIn: ['hidden', 'private'] },
            seller: { verificationStatus: 'approved' },
          },
        },
        include: {
          listing: {
            include: {
              seller: {
                select: {
                  id: true,
                  storeName: true,
                  storeSlug: true,
                  countryCode: true,
                },
              },
            },
          },
          inventoryLevels: {
            select: { onHand: true, reserved: true },
          },
        },
      },
    },
  },
} satisfies Prisma.ProductInclude;

type StorefrontProductRow = Prisma.ProductGetPayload<{ include: typeof storefrontProductInclude }>;

@Injectable()
export class StorefrontCatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pricingService: PricingService,
    @Optional() private readonly storage?: StorageService,
  ) {}

  async listProducts(
    query: ListCatalogProductsQuery,
    actor?: AuthenticatedUser,
    fixedSellerId?: bigint,
  ): Promise<PaginatedStorefrontProductsDto> {
    const categoryIds = query.category
      ? await this.resolveCategorySubtreeIds(query.category)
      : undefined;

    if (query.category && (!categoryIds || categoryIds.length === 0)) {
      return { items: [], meta: buildPaginationMeta(query.page, query.limit, 0) };
    }

    const activeListingFilter: Prisma.ListingWhereInput = {
      status: { in: ['approved', 'active'] },
      visibility: { notIn: ['hidden', 'private'] },
      seller: {
        verificationStatus: 'approved',
        ...(query.country ? { countryCode: query.country } : {}),
      },
      ...(fixedSellerId ? { sellerId: fixedSellerId } : {}),
      ...(query.channel === 'b2c' ? { sellsB2c: true, visibility: { not: 'b2b_only' } } : {}),
      ...(query.channel === 'b2b' ? { sellsB2b: true } : {}),
    };

    const conditions: Prisma.ProductWhereInput[] = [
      { status: 'approved' },
      { listings: { some: activeListingFilter } },
    ];

    if (categoryIds) {
      conditions.push({ categoryId: { in: categoryIds } });
    }
    if (query.brand) {
      conditions.push({ brand: { slug: query.brand, isActive: true } });
    }
    if (query.q) {
      conditions.push({
        OR: [
          { name: { contains: query.q, mode: 'insensitive' } },
          { slug: { contains: query.q, mode: 'insensitive' } },
          { description: { contains: query.q, mode: 'insensitive' } },
          { brand: { name: { contains: query.q, mode: 'insensitive' } } },
          {
            listings: {
              some: {
                ...activeListingFilter,
                variants: { some: { sku: { contains: query.q, mode: 'insensitive' } } },
              },
            },
          },
        ],
      });
    }

    const rows = await this.prisma.product.findMany({
      where: { AND: conditions },
      orderBy: { createdAt: 'desc' },
      include: storefrontProductInclude,
    });

    const allLvIds: Array<{ listing_variant_id: string; quantity: string }> = [];
    for (const product of rows) {
      for (const variant of product.variants) {
        for (const lv of variant.listingVariants) {
          if (fixedSellerId && lv.sellerId !== fixedSellerId) continue;
          const minQty = lv.minOrderQty.toString();
          allLvIds.push({ listing_variant_id: lv.id.toString(), quantity: minQty });
        }
      }
    }

    const resolvedMap = new Map<string, ResolvedVariantPriceDto>();
    for (let i = 0; i < allLvIds.length; i += 100) {
      const batch = allLvIds.slice(i, i + 100);
      const res = await this.pricingService.resolvePrices(
        {
          items: batch,
          channel: query.channel,
          target_currency_code: query.target_currency_code,
        },
        actor,
      );
      for (const item of res.items) {
        resolvedMap.set(item.listing_variant_id, item);
      }
    }

    const cards: Array<{ card: StorefrontProductCardDto; createdAt: Date }> = [];

    for (const product of rows) {
      const card = this.buildProductCard(product, resolvedMap, fixedSellerId);
      if (!card) continue;

      if (query.in_stock && !card.in_stock) continue;
      if (query.min_price !== undefined) {
        const unit = card.lead_price?.unit_price ? Number(card.lead_price.unit_price) : null;
        if (unit === null || unit < query.min_price) continue;
      }
      if (query.max_price !== undefined) {
        const unit = card.lead_price?.unit_price ? Number(card.lead_price.unit_price) : null;
        if (unit === null || unit > query.max_price) continue;
      }
      if (query.max_moq !== undefined) {
        const moq = card.lead_price?.min_order_qty ? Number(card.lead_price.min_order_qty) : null;
        if (moq === null || moq > query.max_moq) continue;
      }

      cards.push({ card, createdAt: product.createdAt });
    }

    cards.sort((a, b) => {
      switch (query.sort) {
        case 'price_asc':
          return (
            Number(a.card.lead_price?.unit_price ?? Number.MAX_SAFE_INTEGER) -
            Number(b.card.lead_price?.unit_price ?? Number.MAX_SAFE_INTEGER)
          );
        case 'price_desc':
          return (
            Number(b.card.lead_price?.unit_price ?? 0) - Number(a.card.lead_price?.unit_price ?? 0)
          );
        case 'moq':
          return (
            Number(a.card.lead_price?.min_order_qty ?? Number.MAX_SAFE_INTEGER) -
            Number(b.card.lead_price?.min_order_qty ?? Number.MAX_SAFE_INTEGER)
          );
        case 'newest':
        case 'best':
        default:
          return b.createdAt.getTime() - a.createdAt.getTime();
      }
    });

    const total = cards.length;
    const skip = (query.page - 1) * query.limit;
    const paged = cards.slice(skip, skip + query.limit).map((c) => c.card);

    return {
      items: paged,
      meta: buildPaginationMeta(query.page, query.limit, total),
    };
  }

  async getProductBySlug(
    rawSlug: string,
    query: GetCatalogProductQuery,
    actor?: AuthenticatedUser,
  ): Promise<StorefrontProductDetailDto> {
    const slug = rawSlug.trim().toLowerCase();
    const product = await this.prisma.product.findUnique({
      where: { slug },
      include: storefrontProductInclude,
    });

    if (!product || product.status !== 'approved') {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Product not found',
      });
    }

    const resolveRequests: Array<{ listing_variant_id: string; quantity: string }> = [];
    for (const variant of product.variants) {
      for (const lv of variant.listingVariants) {
        const minQty = lv.minOrderQty.toString();
        resolveRequests.push({ listing_variant_id: lv.id.toString(), quantity: minQty });
      }
    }

    const resolvedMap = new Map<string, ResolvedVariantPriceDto>();
    for (let i = 0; i < resolveRequests.length; i += 100) {
      const res = await this.pricingService.resolvePrices(
        {
          items: resolveRequests.slice(i, i + 100),
          channel: query.channel,
          target_currency_code: query.target_currency_code,
        },
        actor,
      );
      for (const item of res.items) {
        resolvedMap.set(item.listing_variant_id, item);
      }
    }

    const variants = product.variants.map((variant) => {
      const offers: StorefrontOfferDto[] = [];
      for (const lv of variant.listingVariants) {
        const resolved = resolvedMap.get(lv.id.toString());
        if (!resolved || !resolved.price_visible) continue;

        const { availableScaled, inStock } = this.computeVariantAvailability(
          lv.trackInventory,
          lv.inventoryLevels,
        );

        offers.push({
          listing_id: lv.listingId.toString(),
          listing_variant_id: lv.id.toString(),
          sku: lv.sku,
          seller: {
            id: lv.listing.seller.id.toString(),
            store_name: lv.listing.seller.storeName,
            store_slug: lv.listing.seller.storeSlug,
            country_code: lv.listing.seller.countryCode,
          },
          sells_b2c: lv.listing.sellsB2c,
          sells_b2b: lv.listing.sellsB2b,
          dispatch_days: lv.listing.dispatchDays,
          warranty_months: lv.listing.warrantyMonths,
          in_stock: inStock,
          available_qty: formatScaled(availableScaled, 3, true),
          resolved_price: resolved,
        });
      }

      return {
        id: variant.id.toString(),
        name: variant.name,
        barcode: variant.barcode,
        weight_grams: variant.weightGrams,
        attributes: this.mapAttributeValues(variant.attributeValues),
        offers,
      };
    });

    return {
      id: product.id.toString(),
      slug: product.slug,
      name: product.name,
      description: product.description,
      category: {
        id: product.category.id.toString(),
        name: product.category.name,
        slug: product.category.slug,
      },
      brand: product.brand
        ? {
            id: product.brand.id.toString(),
            name: product.brand.name,
            slug: product.brand.slug,
          }
        : null,
      tax_category: {
        code: product.taxCategory.code,
        name: product.taxCategory.name,
      },
      media: product.media.map((m) => ({
        id: m.id.toString(),
        variant_id: m.variantId ? m.variantId.toString() : null,
        media_type: m.mediaType,
        url: m.url,
        alt_text: m.altText,
        sort_order: m.sortOrder,
      })),
      attributes: this.mapAttributeValues(
        product.attributeValues.filter((a) => a.variantId === null),
      ),
      variants,
    };
  }

  async getPublicSellerBySlug(
    rawSlug: string,
    query: ListCatalogProductsQuery,
    actor?: AuthenticatedUser,
  ): Promise<PublicSellerProfileDto> {
    const slug = rawSlug.trim().toLowerCase();
    const seller = await this.prisma.seller.findUnique({
      where: { storeSlug: slug },
    });

    if (!seller || seller.verificationStatus !== 'approved') {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Seller store not found',
      });
    }

    const products = await this.listProducts(query, actor, seller.id);

    return {
      id: seller.id.toString(),
      store_name: seller.storeName,
      store_slug: seller.storeSlug,
      country_code: seller.countryCode,
      default_currency_code: seller.defaultCurrencyCode,
      logo_url: seller.logoUrl,
      banner_url: seller.bannerUrl,
      description: seller.description,
      b2b_min_order_value: seller.b2bMinOrderValue.toString(),
      b2b_min_order_currency_code: seller.b2bMinOrderCurrencyCode,
      approved_at: seller.approvedAt ? seller.approvedAt.toISOString() : null,
      products,
    };
  }

  async getProductMediaFile(
    rawProductId: string,
    fileName: string,
  ): Promise<{ stream: Readable; mimeType: string }> {
    if (!this.storage) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Media storage is unavailable',
      });
    }

    if (!/^\d+$/.test(rawProductId) || !/^[a-f0-9-]+\.(?:jpg|jpeg|png|webp)$/i.test(fileName)) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Media file not found',
      });
    }

    const ext = fileName.slice(fileName.lastIndexOf('.')).toLowerCase();
    const mimeType = MIME_BY_EXT[ext] ?? 'application/octet-stream';

    try {
      const stream = await this.storage.getObjectStream(
        `catalog/products/${rawProductId}/${fileName}`,
      );
      return { stream, mimeType };
    } catch {
      try {
        const stream = await this.storage.getObjectStream(
          `catalog/product/${rawProductId}/${fileName}`,
        );
        return { stream, mimeType };
      } catch {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Media file not found',
        });
      }
    }
  }

  private buildProductCard(
    product: StorefrontProductRow,
    resolvedMap: Map<string, ResolvedVariantPriceDto>,
    fixedSellerId?: bigint,
  ): StorefrontProductCardDto | null {
    let leadPrice: ResolvedVariantPriceDto | null = null;
    let leadSeller: StorefrontProductCardDto['lead_seller'] = null;
    let totalAvailableScaled = 0n;
    let anyInStock = false;
    let visibleOfferCount = 0;

    for (const variant of product.variants) {
      for (const lv of variant.listingVariants) {
        if (fixedSellerId && lv.sellerId !== fixedSellerId) continue;
        const resolved = resolvedMap.get(lv.id.toString());
        if (!resolved || !resolved.price_visible) continue;

        visibleOfferCount += 1;
        const { availableScaled, inStock } = this.computeVariantAvailability(
          lv.trackInventory,
          lv.inventoryLevels,
        );
        totalAvailableScaled += availableScaled;
        if (inStock) anyInStock = true;

        const candidateUnit = resolved.unit_price ? Number(resolved.unit_price) : Number.MAX_VALUE;
        const currentUnit = leadPrice?.unit_price ? Number(leadPrice.unit_price) : Number.MAX_VALUE;

        if (!leadPrice || candidateUnit < currentUnit) {
          leadPrice = resolved;
          leadSeller = {
            id: lv.listing.seller.id.toString(),
            store_name: lv.listing.seller.storeName,
            store_slug: lv.listing.seller.storeSlug,
            country_code: lv.listing.seller.countryCode,
          };
        }
      }
    }

    if (visibleOfferCount === 0) {
      return null;
    }

    const firstMedia = product.media[0];
    return {
      id: product.id.toString(),
      slug: product.slug,
      name: product.name,
      category: {
        id: product.category.id.toString(),
        name: product.category.name,
        slug: product.category.slug,
      },
      brand: product.brand
        ? {
            id: product.brand.id.toString(),
            name: product.brand.name,
            slug: product.brand.slug,
          }
        : null,
      primary_image: firstMedia
        ? {
            id: firstMedia.id.toString(),
            variant_id: firstMedia.variantId ? firstMedia.variantId.toString() : null,
            media_type: firstMedia.mediaType,
            url: firstMedia.url,
            alt_text: firstMedia.altText,
            sort_order: firstMedia.sortOrder,
          }
        : null,
      offer_count: visibleOfferCount,
      in_stock: anyInStock,
      available_qty: formatScaled(totalAvailableScaled, 3, true),
      lead_price: leadPrice,
      lead_seller: leadSeller,
    };
  }

  private computeVariantAvailability(
    trackInventory: boolean,
    levels: Array<{ onHand: Prisma.Decimal; reserved: Prisma.Decimal }>,
  ): { availableScaled: bigint; inStock: boolean } {
    if (!trackInventory) {
      return { availableScaled: 0n, inStock: true };
    }
    let availableScaled = 0n;
    for (const lvl of levels) {
      const onHand = parseDecimalToScaled(lvl.onHand.toString(), 3);
      const reserved = parseDecimalToScaled(lvl.reserved.toString(), 3);
      if (onHand > reserved) {
        availableScaled += onHand - reserved;
      }
    }
    return { availableScaled, inStock: availableScaled > 0n };
  }

  private mapAttributeValues(
    rows: Array<{
      attribute: { code: string; name: string };
      option: { value: string } | null;
      valueText: string | null;
    }>,
  ): StorefrontProductAttributeDto[] {
    return rows
      .map((row) => ({
        code: row.attribute.code,
        name: row.attribute.name,
        value: row.option?.value ?? row.valueText ?? '',
      }))
      .filter((row) => row.value !== '');
  }

  private async resolveCategorySubtreeIds(slug: string): Promise<bigint[]> {
    const all = await this.prisma.category.findMany({
      where: { isActive: true },
      select: { id: true, parentId: true, slug: true },
    });
    const root = all.find((c) => c.slug === slug.trim().toLowerCase());
    if (!root) return [];

    const result = [root.id];
    const queue = [root.id];
    while (queue.length > 0) {
      const parentId = queue.shift()!;
      for (const cat of all) {
        if (cat.parentId === parentId) {
          result.push(cat.id);
          queue.push(cat.id);
        }
      }
    }
    return result;
  }
}
