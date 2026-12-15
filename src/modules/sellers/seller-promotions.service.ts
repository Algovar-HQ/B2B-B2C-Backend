import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import type {
  CreateSellerPromotionInput,
  ListSellerPromotionsQuery,
  PaginatedSellerPromotionsDto,
  PromotionTargetResponseDto,
  ReplacePromotionTargetsInput,
  SellerPromotionOptionsDto,
  SellerPromotionResponseDto,
  UpdateSellerPromotionInput,
} from './dto/seller-promotion.dto';

function parseId(value: string, label: string): bigint {
  if (!/^\d+$/.test(value)) {
    throw new BadRequestException(`Invalid ${label}`);
  }
  return BigInt(value);
}

function significantFractionDigits(raw: string): number {
  const parts = raw.trim().split('.');
  if (parts.length < 2) return 0;
  return parts[1].replace(/0+$/, '').length;
}

function formatDecimal(value: Prisma.Decimal | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const str = value.toString();
  if (!str.includes('.')) return str;
  return str.replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '');
}

const promotionInclude = {
  targets: {
    orderBy: { id: 'asc' },
    include: {
      listing: {
        select: { id: true, product: { select: { name: true } } },
      },
      product: {
        select: { id: true, name: true },
      },
      category: {
        select: { id: true, name: true },
      },
    },
  },
} satisfies Prisma.PromotionInclude;

type PromotionWithTargets = Prisma.PromotionGetPayload<{ include: typeof promotionInclude }>;

@Injectable()
export class SellerPromotionsService {
  constructor(private readonly prisma: PrismaService) {}

  async getOptions(sellerIdRaw: string): Promise<SellerPromotionOptionsDto> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');

    const [currencies, countries, listings, submittedProducts] = await Promise.all([
      this.prisma.currency.findMany({
        where: { isActive: true },
        orderBy: { code: 'asc' },
        select: { code: true, name: true, symbol: true, minorUnit: true },
      }),
      this.prisma.country.findMany({
        where: { isActive: true },
        orderBy: { name: 'asc' },
        select: { code: true, name: true },
      }),
      this.prisma.listing.findMany({
        where: { sellerId },
        orderBy: { updatedAt: 'desc' },
        select: {
          id: true,
          status: true,
          product: {
            select: {
              id: true,
              name: true,
              status: true,
              category: { select: { id: true, name: true, isActive: true } },
            },
          },
        },
      }),
      this.prisma.product.findMany({
        where: { submittedBySellerId: sellerId },
        orderBy: { name: 'asc' },
        select: {
          id: true,
          name: true,
          status: true,
          category: { select: { id: true, name: true, isActive: true } },
        },
      }),
    ]);

    const productMap = new Map<string, { id: string; name: string; status: string }>();
    const categoryMap = new Map<string, { id: string; name: string }>();

    for (const listing of listings) {
      productMap.set(listing.product.id.toString(), {
        id: listing.product.id.toString(),
        name: listing.product.name,
        status: listing.product.status,
      });
      if (listing.product.category.isActive) {
        categoryMap.set(listing.product.category.id.toString(), {
          id: listing.product.category.id.toString(),
          name: listing.product.category.name,
        });
      }
    }
    for (const product of submittedProducts) {
      if (!productMap.has(product.id.toString())) {
        productMap.set(product.id.toString(), {
          id: product.id.toString(),
          name: product.name,
          status: product.status,
        });
      }
      if (product.category.isActive) {
        categoryMap.set(product.category.id.toString(), {
          id: product.category.id.toString(),
          name: product.category.name,
        });
      }
    }

    return {
      currencies: currencies.map((c) => ({
        code: c.code,
        name: c.name,
        symbol: c.symbol,
        minor_unit: c.minorUnit,
      })),
      countries,
      listings: listings.map((l) => ({
        id: l.id.toString(),
        product_id: l.product.id.toString(),
        product_name: l.product.name,
        status: l.status,
      })),
      products: Array.from(productMap.values()).sort((a, b) => a.name.localeCompare(b.name)),
      categories: Array.from(categoryMap.values()).sort((a, b) => a.name.localeCompare(b.name)),
    };
  }

  async listPromotions(
    sellerIdRaw: string,
    query: ListSellerPromotionsQuery,
  ): Promise<PaginatedSellerPromotionsDto> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');
    const skip = (query.page - 1) * query.limit;

    const where: Prisma.PromotionWhereInput = { sellerId };
    if (query.type) where.type = query.type;
    if (query.channel) where.channel = query.channel;
    if (query.is_active !== undefined) where.isActive = query.is_active;
    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { code: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const [rows, total] = await Promise.all([
      this.prisma.promotion.findMany({
        where,
        include: promotionInclude,
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.limit,
      }),
      this.prisma.promotion.count({ where }),
    ]);

    return {
      data: rows.map((row) => this.toPromotionDto(row)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        total_pages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async getPromotion(sellerIdRaw: string, promoIdRaw: string): Promise<SellerPromotionResponseDto> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');
    const promoId = parseId(promoIdRaw, 'promotion_id');

    const row = await this.prisma.promotion.findFirst({
      where: { id: promoId, sellerId },
      include: promotionInclude,
    });
    if (!row) {
      throw new NotFoundException('Promotion not found');
    }

    return this.toPromotionDto(row);
  }

  async createPromotion(
    sellerIdRaw: string,
    actorUserIdRaw: string,
    input: CreateSellerPromotionInput,
  ): Promise<SellerPromotionResponseDto> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');
    const actorUserId = parseId(actorUserIdRaw, 'user_id');

    const startsAt = input.starts_at ? new Date(input.starts_at) : new Date();
    const endsAt = input.ends_at ? new Date(input.ends_at) : null;

    await this.validatePromotionBusinessRules({
      type: input.type,
      value: input.value,
      currencyCode: input.currency_code ?? null,
      countryCode: input.country_code ?? null,
      minOrderAmount: input.min_order_amount,
      maxDiscountAmount: input.max_discount_amount ?? null,
      startsAt,
      endsAt,
      code: input.code ?? null,
      excludePromotionId: null,
    });

    const created = await this.prisma.promotion.create({
      data: {
        sellerId,
        createdByUserId: actorUserId,
        name: input.name,
        code: input.code ?? null,
        type: input.type,
        value: new Prisma.Decimal(input.value),
        channel: input.channel,
        currencyCode: input.currency_code ?? null,
        countryCode: input.country_code ?? null,
        minOrderAmount: new Prisma.Decimal(input.min_order_amount),
        maxDiscountAmount:
          input.max_discount_amount != null ? new Prisma.Decimal(input.max_discount_amount) : null,
        usageLimit: input.usage_limit ?? null,
        usageLimitPerUser: input.usage_limit_per_user ?? null,
        isStackable: input.is_stackable,
        startsAt,
        endsAt,
        isActive: input.is_active,
      },
      include: promotionInclude,
    });

    return this.toPromotionDto(created);
  }

  async updatePromotion(
    sellerIdRaw: string,
    promoIdRaw: string,
    input: UpdateSellerPromotionInput,
  ): Promise<SellerPromotionResponseDto> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');
    const promoId = parseId(promoIdRaw, 'promotion_id');

    const existing = await this.prisma.promotion.findFirst({
      where: { id: promoId, sellerId },
    });
    if (!existing) {
      throw new NotFoundException('Promotion not found');
    }

    const mergedType = input.type ?? existing.type;
    const mergedValue = input.value ?? existing.value.toString();
    const mergedCurrency =
      input.currency_code !== undefined ? input.currency_code : existing.currencyCode;
    const mergedCountry =
      input.country_code !== undefined ? input.country_code : existing.countryCode;
    const mergedMinOrder = input.min_order_amount ?? existing.minOrderAmount.toString();
    const mergedMaxDiscount =
      input.max_discount_amount !== undefined
        ? input.max_discount_amount
        : existing.maxDiscountAmount
          ? existing.maxDiscountAmount.toString()
          : null;
    const mergedStartsAt = input.starts_at ? new Date(input.starts_at) : existing.startsAt;
    const mergedEndsAt =
      input.ends_at !== undefined
        ? input.ends_at
          ? new Date(input.ends_at)
          : null
        : existing.endsAt;
    const mergedCode = input.code !== undefined ? input.code : existing.code;

    await this.validatePromotionBusinessRules({
      type: mergedType,
      value: mergedValue,
      currencyCode: mergedCurrency,
      countryCode: mergedCountry,
      minOrderAmount: mergedMinOrder,
      maxDiscountAmount: mergedMaxDiscount,
      startsAt: mergedStartsAt,
      endsAt: mergedEndsAt,
      code: mergedCode,
      excludePromotionId: promoId,
    });

    const updated = await this.prisma.promotion.update({
      where: { id: promoId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.code !== undefined ? { code: input.code } : {}),
        ...(input.type !== undefined ? { type: input.type } : {}),
        ...(input.value !== undefined ? { value: new Prisma.Decimal(input.value) } : {}),
        ...(input.channel !== undefined ? { channel: input.channel } : {}),
        ...(input.currency_code !== undefined ? { currencyCode: input.currency_code } : {}),
        ...(input.country_code !== undefined ? { countryCode: input.country_code } : {}),
        ...(input.min_order_amount !== undefined
          ? { minOrderAmount: new Prisma.Decimal(input.min_order_amount) }
          : {}),
        ...(input.max_discount_amount !== undefined
          ? {
              maxDiscountAmount:
                input.max_discount_amount != null
                  ? new Prisma.Decimal(input.max_discount_amount)
                  : null,
            }
          : {}),
        ...(input.usage_limit !== undefined ? { usageLimit: input.usage_limit } : {}),
        ...(input.usage_limit_per_user !== undefined
          ? { usageLimitPerUser: input.usage_limit_per_user }
          : {}),
        ...(input.is_stackable !== undefined ? { isStackable: input.is_stackable } : {}),
        ...(input.starts_at !== undefined ? { startsAt: mergedStartsAt } : {}),
        ...(input.ends_at !== undefined ? { endsAt: mergedEndsAt } : {}),
        ...(input.is_active !== undefined ? { isActive: input.is_active } : {}),
      },
      include: promotionInclude,
    });

    return this.toPromotionDto(updated);
  }

  async deletePromotion(sellerIdRaw: string, promoIdRaw: string): Promise<{ deleted: true }> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');
    const promoId = parseId(promoIdRaw, 'promotion_id');

    const existing = await this.prisma.promotion.findFirst({
      where: { id: promoId, sellerId },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException('Promotion not found');
    }

    await this.prisma.promotion.delete({ where: { id: promoId } });
    return { deleted: true };
  }

  async getTargets(sellerIdRaw: string, promoIdRaw: string): Promise<PromotionTargetResponseDto[]> {
    const promo = await this.getPromotion(sellerIdRaw, promoIdRaw);
    return promo.targets;
  }

  async replaceTargets(
    sellerIdRaw: string,
    promoIdRaw: string,
    input: ReplacePromotionTargetsInput,
  ): Promise<PromotionTargetResponseDto[]> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');
    const promoId = parseId(promoIdRaw, 'promotion_id');

    const promo = await this.prisma.promotion.findFirst({
      where: { id: promoId, sellerId },
      select: { id: true },
    });
    if (!promo) {
      throw new NotFoundException('Promotion not found');
    }

    const listingIds = new Set<bigint>();
    const productIds = new Set<bigint>();
    const categoryIds = new Set<bigint>();

    for (const target of input.targets) {
      if (target.listing_id) listingIds.add(parseId(target.listing_id, 'listing_id'));
      else if (target.product_id) productIds.add(parseId(target.product_id, 'product_id'));
      else if (target.category_id) categoryIds.add(parseId(target.category_id, 'category_id'));
    }

    const [validListings, validProducts, validCategories] = await Promise.all([
      listingIds.size
        ? this.prisma.listing.findMany({
            where: { id: { in: Array.from(listingIds) }, sellerId },
            select: { id: true },
          })
        : [],
      productIds.size
        ? this.prisma.product.findMany({
            where: {
              id: { in: Array.from(productIds) },
              OR: [{ submittedBySellerId: sellerId }, { listings: { some: { sellerId } } }],
            },
            select: { id: true },
          })
        : [],
      categoryIds.size
        ? this.prisma.category.findMany({
            where: { id: { in: Array.from(categoryIds) }, isActive: true },
            select: { id: true },
          })
        : [],
    ]);

    if (validListings.length !== listingIds.size) {
      throw new BadRequestException('One or more listing targets do not belong to this seller');
    }
    if (validProducts.length !== productIds.size) {
      throw new BadRequestException(
        'One or more product targets are not part of this seller catalog',
      );
    }
    if (validCategories.length !== categoryIds.size) {
      throw new BadRequestException('One or more category targets are invalid or inactive');
    }

    const rowsToCreate: Prisma.PromotionTargetCreateManyInput[] = [];
    for (const id of listingIds) {
      rowsToCreate.push({ promotionId: promoId, listingId: id });
    }
    for (const id of productIds) {
      rowsToCreate.push({ promotionId: promoId, productId: id });
    }
    for (const id of categoryIds) {
      rowsToCreate.push({ promotionId: promoId, categoryId: id });
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.promotionTarget.deleteMany({ where: { promotionId: promoId } });
      if (rowsToCreate.length > 0) {
        await tx.promotionTarget.createMany({ data: rowsToCreate });
      }
    });

    return this.getTargets(sellerIdRaw, promoIdRaw);
  }

  private async validatePromotionBusinessRules(params: {
    type: string;
    value: string;
    currencyCode: string | null;
    countryCode: string | null;
    minOrderAmount: string;
    maxDiscountAmount: string | null;
    startsAt: Date;
    endsAt: Date | null;
    code: string | null;
    excludePromotionId: bigint | null;
  }): Promise<void> {
    if (params.endsAt && params.endsAt <= params.startsAt) {
      throw new BadRequestException('ends_at must be later than starts_at');
    }

    const numericValue = Number(params.value);
    const numericMinOrder = Number(params.minOrderAmount);
    if (params.type === 'percent' && numericValue > 100) {
      throw new BadRequestException('Percent discount value cannot exceed 100');
    }
    if (params.type === 'fixed' && !params.currencyCode) {
      throw new BadRequestException('currency_code is required for fixed promotions');
    }
    if (
      !params.currencyCode &&
      (params.type !== 'percent' || numericMinOrder > 0 || params.maxDiscountAmount != null)
    ) {
      throw new BadRequestException(
        'currency_code is required unless promotion is percent with zero min_order_amount and no max_discount_amount',
      );
    }

    if (params.code) {
      const conflict = await this.prisma.promotion.findFirst({
        where: {
          code: params.code,
          ...(params.excludePromotionId ? { NOT: { id: params.excludePromotionId } } : {}),
        },
        select: { id: true },
      });
      if (conflict) {
        throw new ConflictException(`Promotion code "${params.code}" is already in use`);
      }
    }

    if (params.countryCode) {
      const country = await this.prisma.country.findUnique({
        where: { code: params.countryCode },
        select: { code: true, isActive: true },
      });
      if (!country || !country.isActive) {
        throw new BadRequestException('Selected country_code is invalid or inactive');
      }
    }

    if (params.currencyCode) {
      const currency = await this.prisma.currency.findUnique({
        where: { code: params.currencyCode },
        select: { code: true, minorUnit: true, isActive: true },
      });
      if (!currency || !currency.isActive) {
        throw new BadRequestException('Selected currency_code is invalid or inactive');
      }
      if (params.type === 'fixed' && significantFractionDigits(params.value) > currency.minorUnit) {
        throw new BadRequestException(
          `value exceeds minor-unit scale (${currency.minorUnit}) for ${currency.code}`,
        );
      }
      if (significantFractionDigits(params.minOrderAmount) > currency.minorUnit) {
        throw new BadRequestException(
          `min_order_amount exceeds minor-unit scale (${currency.minorUnit}) for ${currency.code}`,
        );
      }
      if (
        params.maxDiscountAmount != null &&
        significantFractionDigits(params.maxDiscountAmount) > currency.minorUnit
      ) {
        throw new BadRequestException(
          `max_discount_amount exceeds minor-unit scale (${currency.minorUnit}) for ${currency.code}`,
        );
      }
    }
  }

  private toPromotionDto(row: PromotionWithTargets): SellerPromotionResponseDto {
    const targets: PromotionTargetResponseDto[] = row.targets.map((t) => {
      if (t.listingId) {
        return {
          id: t.id.toString(),
          target_type: 'listing',
          listing_id: t.listingId.toString(),
          listing_name: t.listing?.product.name ?? null,
          product_id: null,
          product_name: null,
          category_id: null,
          category_name: null,
          created_at: t.createdAt.toISOString(),
        };
      }
      if (t.productId) {
        return {
          id: t.id.toString(),
          target_type: 'product',
          listing_id: null,
          listing_name: null,
          product_id: t.productId.toString(),
          product_name: t.product?.name ?? null,
          category_id: null,
          category_name: null,
          created_at: t.createdAt.toISOString(),
        };
      }
      return {
        id: t.id.toString(),
        target_type: 'category',
        listing_id: null,
        listing_name: null,
        product_id: null,
        product_name: null,
        category_id: t.categoryId ? t.categoryId.toString() : null,
        category_name: t.category?.name ?? null,
        created_at: t.createdAt.toISOString(),
      };
    });

    return {
      id: row.id.toString(),
      seller_id: row.sellerId ? row.sellerId.toString() : '',
      name: row.name,
      code: row.code,
      type: row.type,
      value: formatDecimal(row.value) ?? '0',
      channel: row.channel,
      currency_code: row.currencyCode,
      country_code: row.countryCode,
      min_order_amount: formatDecimal(row.minOrderAmount) ?? '0',
      max_discount_amount: formatDecimal(row.maxDiscountAmount),
      usage_limit: row.usageLimit,
      usage_limit_per_user: row.usageLimitPerUser,
      is_stackable: row.isStackable,
      starts_at: row.startsAt.toISOString(),
      ends_at: row.endsAt ? row.endsAt.toISOString() : null,
      is_active: row.isActive,
      targets_count: targets.length,
      targets,
      created_at: row.createdAt.toISOString(),
      updated_at: row.updatedAt.toISOString(),
    };
  }
}
