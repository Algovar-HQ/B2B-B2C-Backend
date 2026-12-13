import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import type {
  AssignPriceListCompanyInput,
  CreatePriceListInput,
  ListPriceListsQuery,
  PaginatedPriceListsDto,
  PriceListCompanyResponseDto,
  PriceListItemResponseDto,
  PriceListResponseDto,
  PriceTierResponseDto,
  ReplacePriceListItemsInput,
  ReplacePriceTiersInput,
  SellerPricingOptionsDto,
  UpdatePriceListInput,
} from './dto/seller-pricing.dto';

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

function formatPriceByMinorUnit(value: Prisma.Decimal, minorUnit: number): string {
  const numStr = formatDecimal(value) ?? '0';
  if (minorUnit <= 0) {
    return numStr.split('.')[0];
  }
  const [intPart, fracPart = ''] = numStr.split('.');
  if (fracPart.length >= minorUnit) {
    return `${intPart}.${fracPart}`;
  }
  return `${intPart}.${fracPart.padEnd(minorUnit, '0')}`;
}

const priceListInclude = {
  currency: { select: { code: true, minorUnit: true } },
  companies: {
    orderBy: { createdAt: 'asc' },
    include: {
      company: {
        select: {
          id: true,
          legalName: true,
          tradingName: true,
          countryCode: true,
          verificationStatus: true,
        },
      },
    },
  },
  itemsBySeller: {
    orderBy: [{ listingVariantId: 'asc' }, { minQty: 'asc' }],
    include: {
      listingVariant: {
        select: {
          id: true,
          sku: true,
          unitCode: true,
          product: { select: { name: true } },
          productVariant: { select: { name: true } },
        },
      },
    },
  },
} satisfies Prisma.PriceListInclude;

type PriceListWithRelations = Prisma.PriceListGetPayload<{
  include: typeof priceListInclude;
}>;

@Injectable()
export class SellerPricingService {
  constructor(private readonly prisma: PrismaService) {}

  async getPricingOptions(sellerIdRaw: string): Promise<SellerPricingOptionsDto> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');

    const [currencies, countries, companies, listingVariants] = await Promise.all([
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
      this.prisma.company.findMany({
        orderBy: { legalName: 'asc' },
        select: {
          id: true,
          legalName: true,
          tradingName: true,
          countryCode: true,
          verificationStatus: true,
        },
      }),
      this.prisma.listingVariant.findMany({
        where: { sellerId, isActive: true },
        orderBy: [{ sku: 'asc' }],
        select: {
          id: true,
          sku: true,
          currencyCode: true,
          unitCode: true,
          wholesalePrice: true,
          retailPrice: true,
          product: { select: { name: true } },
          productVariant: { select: { name: true } },
          unit: { select: { allowsFraction: true } },
        },
      }),
    ]);

    return {
      currencies: currencies.map((c) => ({
        code: c.code,
        name: c.name,
        symbol: c.symbol,
        minor_unit: c.minorUnit,
      })),
      countries,
      companies: companies.map((c) => ({
        id: c.id.toString(),
        name: c.tradingName || c.legalName,
        country_code: c.countryCode,
        verification_status: c.verificationStatus,
      })),
      listing_variants: listingVariants.map((lv) => ({
        id: lv.id.toString(),
        sku: lv.sku,
        product_name: lv.product.name,
        variant_name: lv.productVariant.name,
        currency_code: lv.currencyCode,
        unit_code: lv.unitCode,
        unit_allows_fraction: lv.unit.allowsFraction,
        wholesale_price: formatDecimal(lv.wholesalePrice),
        retail_price: formatDecimal(lv.retailPrice),
      })),
    };
  }

  // ---------------------------------------------------------------------------
  // SL-09: Quantity-Break Price Tiers
  // ---------------------------------------------------------------------------

  async getPriceTiers(sellerIdRaw: string, variantIdRaw: string): Promise<PriceTierResponseDto[]> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');
    const variantId = parseId(variantIdRaw, 'variant_id');

    const variant = await this.prisma.listingVariant.findFirst({
      where: { id: variantId, sellerId },
      select: {
        id: true,
        currency: { select: { minorUnit: true } },
      },
    });
    if (!variant) {
      throw new NotFoundException('Listing variant not found');
    }

    const tiers = await this.prisma.priceTier.findMany({
      where: { listingVariantId: variantId },
      orderBy: { minQty: 'asc' },
    });

    return tiers.map((t) => ({
      id: t.id.toString(),
      listing_variant_id: t.listingVariantId.toString(),
      currency_code: t.currencyCode,
      currency_minor_unit: variant.currency.minorUnit,
      min_qty: formatDecimal(t.minQty) ?? '1',
      unit_price: formatPriceByMinorUnit(t.unitPrice, variant.currency.minorUnit),
      created_at: t.createdAt.toISOString(),
    }));
  }

  async replacePriceTiers(
    sellerIdRaw: string,
    variantIdRaw: string,
    input: ReplacePriceTiersInput,
  ): Promise<PriceTierResponseDto[]> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');
    const variantId = parseId(variantIdRaw, 'variant_id');

    const variant = await this.prisma.listingVariant.findFirst({
      where: { id: variantId, sellerId },
      select: {
        id: true,
        currencyCode: true,
        currency: { select: { code: true, minorUnit: true } },
        unit: { select: { code: true, allowsFraction: true } },
      },
    });
    if (!variant) {
      throw new NotFoundException('Listing variant not found');
    }

    let previousQty: number | null = null;
    for (const tier of input.tiers) {
      if (tier.currency_code && tier.currency_code !== variant.currencyCode) {
        throw new BadRequestException(
          `Tier currency "${tier.currency_code}" must match variant currency "${variant.currencyCode}"`,
        );
      }
      this.assertPriceScale(
        tier.unit_price,
        variant.currency.minorUnit,
        'unit_price',
        variant.currencyCode,
      );
      this.assertUnitFraction(
        tier.min_qty,
        variant.unit.allowsFraction,
        'min_qty',
        variant.unit.code,
      );
      const qtyNum = Number(tier.min_qty);
      if (previousQty !== null && qtyNum <= previousQty) {
        throw new BadRequestException(
          'Price tiers must be provided in strictly ascending min_qty order with no duplicates',
        );
      }
      previousQty = qtyNum;
    }

    const saved = await this.prisma.$transaction(async (tx) => {
      await tx.priceTier.deleteMany({
        where: { listingVariantId: variantId },
      });

      if (input.tiers.length > 0) {
        await tx.priceTier.createMany({
          data: input.tiers.map((tier) => ({
            listingVariantId: variantId,
            currencyCode: variant.currencyCode,
            minQty: new Prisma.Decimal(tier.min_qty),
            unitPrice: new Prisma.Decimal(tier.unit_price),
          })),
        });
      }

      return tx.priceTier.findMany({
        where: { listingVariantId: variantId },
        orderBy: { minQty: 'asc' },
      });
    });

    return saved.map((t) => ({
      id: t.id.toString(),
      listing_variant_id: t.listingVariantId.toString(),
      currency_code: t.currencyCode,
      currency_minor_unit: variant.currency.minorUnit,
      min_qty: formatDecimal(t.minQty) ?? '1',
      unit_price: formatPriceByMinorUnit(t.unitPrice, variant.currency.minorUnit),
      created_at: t.createdAt.toISOString(),
    }));
  }

  // ---------------------------------------------------------------------------
  // SL-10: B2B Contract Price Lists
  // ---------------------------------------------------------------------------

  async listPriceLists(
    sellerIdRaw: string,
    query: ListPriceListsQuery,
  ): Promise<PaginatedPriceListsDto> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');
    const skip = (query.page - 1) * query.limit;

    const where: Prisma.PriceListWhereInput = { sellerId };
    if (query.is_active !== undefined) {
      where.isActive = query.is_active;
    }
    if (query.search) {
      where.name = { contains: query.search, mode: 'insensitive' };
    }

    const [rows, total] = await Promise.all([
      this.prisma.priceList.findMany({
        where,
        include: priceListInclude,
        orderBy: [{ priority: 'desc' }, { updatedAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.limit,
      }),
      this.prisma.priceList.count({ where }),
    ]);

    return {
      data: rows.map((row) => this.toPriceListDto(row)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        total_pages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async getPriceList(sellerIdRaw: string, listIdRaw: string): Promise<PriceListResponseDto> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');
    const listId = parseId(listIdRaw, 'price_list_id');

    const row = await this.prisma.priceList.findFirst({
      where: { id: listId, sellerId },
      include: priceListInclude,
    });
    if (!row) {
      throw new NotFoundException('Price list not found');
    }

    return this.toPriceListDto(row);
  }

  async createPriceList(
    sellerIdRaw: string,
    input: CreatePriceListInput,
  ): Promise<PriceListResponseDto> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');

    const [existing, currency] = await Promise.all([
      this.prisma.priceList.findUnique({
        where: { sellerId_name: { sellerId, name: input.name } },
        select: { id: true },
      }),
      this.prisma.currency.findUnique({
        where: { code: input.currency_code },
        select: { code: true, isActive: true },
      }),
    ]);
    if (existing) {
      throw new ConflictException(`A price list named "${input.name}" already exists`);
    }
    if (!currency || !currency.isActive) {
      throw new BadRequestException(`Currency "${input.currency_code}" is invalid or inactive`);
    }
    if (input.country_code) {
      await this.assertActiveCountry(input.country_code);
    }

    const created = await this.prisma.priceList.create({
      data: {
        sellerId,
        name: input.name,
        currencyCode: currency.code,
        countryCode: input.country_code ?? null,
        priority: input.priority,
        startsAt: input.starts_at ? new Date(input.starts_at) : null,
        endsAt: input.ends_at ? new Date(input.ends_at) : null,
        isActive: input.is_active,
      },
      include: priceListInclude,
    });

    return this.toPriceListDto(created);
  }

  async updatePriceList(
    sellerIdRaw: string,
    listIdRaw: string,
    input: UpdatePriceListInput,
  ): Promise<PriceListResponseDto> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');
    const listId = parseId(listIdRaw, 'price_list_id');

    const existing = await this.prisma.priceList.findFirst({
      where: { id: listId, sellerId },
      select: { id: true, name: true, startsAt: true, endsAt: true },
    });
    if (!existing) {
      throw new NotFoundException('Price list not found');
    }

    if (input.name !== undefined && input.name !== existing.name) {
      const conflict = await this.prisma.priceList.findUnique({
        where: { sellerId_name: { sellerId, name: input.name } },
        select: { id: true },
      });
      if (conflict && conflict.id !== existing.id) {
        throw new ConflictException(`A price list named "${input.name}" already exists`);
      }
    }

    if (input.country_code) {
      await this.assertActiveCountry(input.country_code);
    }

    const nextStart =
      input.starts_at !== undefined
        ? input.starts_at
          ? new Date(input.starts_at)
          : null
        : existing.startsAt;
    const nextEnd =
      input.ends_at !== undefined
        ? input.ends_at
          ? new Date(input.ends_at)
          : null
        : existing.endsAt;
    if (nextStart && nextEnd && nextEnd <= nextStart) {
      throw new BadRequestException('ends_at must be after starts_at');
    }

    const updated = await this.prisma.priceList.update({
      where: { id: listId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.country_code !== undefined
          ? {
              country:
                input.country_code === null
                  ? { disconnect: true }
                  : { connect: { code: input.country_code } },
            }
          : {}),
        ...(input.priority !== undefined ? { priority: input.priority } : {}),
        ...(input.starts_at !== undefined ? { startsAt: nextStart } : {}),
        ...(input.ends_at !== undefined ? { endsAt: nextEnd } : {}),
        ...(input.is_active !== undefined ? { isActive: input.is_active } : {}),
      },
      include: priceListInclude,
    });

    return this.toPriceListDto(updated);
  }

  async deletePriceList(
    sellerIdRaw: string,
    listIdRaw: string,
  ): Promise<{ deleted: true; id: string }> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');
    const listId = parseId(listIdRaw, 'price_list_id');

    const existing = await this.prisma.priceList.findFirst({
      where: { id: listId, sellerId },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException('Price list not found');
    }

    await this.prisma.priceList.delete({ where: { id: listId } });
    return { deleted: true, id: listId.toString() };
  }

  async assignCompany(
    sellerIdRaw: string,
    listIdRaw: string,
    input: AssignPriceListCompanyInput,
  ): Promise<PriceListCompanyResponseDto> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');
    const listId = parseId(listIdRaw, 'price_list_id');
    const companyId = parseId(input.company_id, 'company_id');

    const [priceList, company] = await Promise.all([
      this.prisma.priceList.findFirst({
        where: { id: listId, sellerId },
        select: { id: true },
      }),
      this.prisma.company.findUnique({
        where: { id: companyId },
        select: {
          id: true,
          legalName: true,
          tradingName: true,
          countryCode: true,
          verificationStatus: true,
        },
      }),
    ]);

    if (!priceList) {
      throw new NotFoundException('Price list not found');
    }
    if (!company) {
      throw new NotFoundException('B2B company not found');
    }

    const row = await this.prisma.priceListCompany.upsert({
      where: { priceListId_companyId: { priceListId: listId, companyId } },
      create: { priceListId: listId, companyId },
      update: {},
    });

    return {
      company_id: company.id.toString(),
      company_name: company.tradingName || company.legalName,
      country_code: company.countryCode,
      verification_status: company.verificationStatus,
      created_at: row.createdAt.toISOString(),
    };
  }

  async unassignCompany(
    sellerIdRaw: string,
    listIdRaw: string,
    companyIdRaw: string,
  ): Promise<{ deleted: true; company_id: string }> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');
    const listId = parseId(listIdRaw, 'price_list_id');
    const companyId = parseId(companyIdRaw, 'company_id');

    const priceList = await this.prisma.priceList.findFirst({
      where: { id: listId, sellerId },
      select: { id: true },
    });
    if (!priceList) {
      throw new NotFoundException('Price list not found');
    }

    await this.prisma.priceListCompany.deleteMany({
      where: { priceListId: listId, companyId },
    });

    return { deleted: true, company_id: companyId.toString() };
  }

  async getPriceListItems(
    sellerIdRaw: string,
    listIdRaw: string,
  ): Promise<PriceListItemResponseDto[]> {
    const list = await this.getPriceList(sellerIdRaw, listIdRaw);
    return list.items;
  }

  async replacePriceListItems(
    sellerIdRaw: string,
    listIdRaw: string,
    input: ReplacePriceListItemsInput,
  ): Promise<PriceListItemResponseDto[]> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');
    const listId = parseId(listIdRaw, 'price_list_id');

    const priceList = await this.prisma.priceList.findFirst({
      where: { id: listId, sellerId },
      select: {
        id: true,
        currencyCode: true,
        currency: { select: { minorUnit: true } },
      },
    });
    if (!priceList) {
      throw new NotFoundException('Price list not found');
    }

    const variantIds = Array.from(
      new Set(input.items.map((item) => parseId(item.listing_variant_id, 'listing_variant_id'))),
    );
    const variants = variantIds.length
      ? await this.prisma.listingVariant.findMany({
          where: { id: { in: variantIds }, sellerId },
          select: {
            id: true,
            sku: true,
            unitCode: true,
            unit: { select: { allowsFraction: true } },
          },
        })
      : [];

    const variantMap = new Map(variants.map((v) => [v.id.toString(), v]));
    const seenKeys = new Set<string>();

    for (const item of input.items) {
      const variant = variantMap.get(item.listing_variant_id);
      if (!variant) {
        throw new BadRequestException(
          `Listing variant "${item.listing_variant_id}" does not belong to this seller`,
        );
      }
      if (item.currency_code && item.currency_code !== priceList.currencyCode) {
        throw new BadRequestException(
          `Item currency "${item.currency_code}" must match price list currency "${priceList.currencyCode}"`,
        );
      }
      this.assertPriceScale(
        item.unit_price,
        priceList.currency.minorUnit,
        'unit_price',
        priceList.currencyCode,
      );
      this.assertUnitFraction(
        item.min_qty,
        variant.unit.allowsFraction,
        'min_qty',
        variant.unitCode,
      );

      const dedupeKey = `${item.listing_variant_id}:${Number(item.min_qty)}`;
      if (seenKeys.has(dedupeKey)) {
        throw new BadRequestException(
          `Duplicate entry for listing_variant_id ${item.listing_variant_id} at min_qty ${item.min_qty}`,
        );
      }
      seenKeys.add(dedupeKey);
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.priceListItem.deleteMany({
        where: { priceListId: listId, sellerId },
      });

      if (input.items.length > 0) {
        await tx.priceListItem.createMany({
          data: input.items.map((item) => ({
            priceListId: listId,
            sellerId,
            listingVariantId: parseId(item.listing_variant_id, 'listing_variant_id'),
            currencyCode: priceList.currencyCode,
            minQty: new Prisma.Decimal(item.min_qty),
            unitPrice: new Prisma.Decimal(item.unit_price),
          })),
        });
      }
    });

    return this.getPriceListItems(sellerIdRaw, listIdRaw);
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
    price: string,
    minorUnit: number,
    fieldName: string,
    currencyCode: string,
  ): void {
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
    qty: string,
    allowsFraction: boolean,
    fieldName: string,
    unitCode: string,
  ): void {
    if (!allowsFraction && significantFractionDigits(qty) > 0) {
      throw new BadRequestException(
        `${fieldName} cannot contain fractional quantities for unit "${unitCode}"`,
      );
    }
  }

  private toPriceListDto(row: PriceListWithRelations): PriceListResponseDto {
    const minorUnit = row.currency.minorUnit;
    return {
      id: row.id.toString(),
      seller_id: row.sellerId.toString(),
      name: row.name,
      currency_code: row.currencyCode,
      currency_minor_unit: minorUnit,
      country_code: row.countryCode,
      priority: row.priority,
      starts_at: row.startsAt ? row.startsAt.toISOString() : null,
      ends_at: row.endsAt ? row.endsAt.toISOString() : null,
      is_active: row.isActive,
      companies_count: row.companies.length,
      items_count: row.itemsBySeller.length,
      companies: row.companies.map((c) => ({
        company_id: c.company.id.toString(),
        company_name: c.company.tradingName || c.company.legalName,
        country_code: c.company.countryCode,
        verification_status: c.company.verificationStatus,
        created_at: c.createdAt.toISOString(),
      })),
      items: row.itemsBySeller.map((item) => ({
        id: item.id.toString(),
        price_list_id: item.priceListId.toString(),
        listing_variant_id: item.listingVariantId.toString(),
        sku: item.listingVariant.sku,
        product_name: item.listingVariant.product.name,
        variant_name: item.listingVariant.productVariant.name,
        unit_code: item.listingVariant.unitCode,
        currency_code: item.currencyCode,
        min_qty: formatDecimal(item.minQty) ?? '1',
        unit_price: formatPriceByMinorUnit(item.unitPrice, minorUnit),
        created_at: item.createdAt.toISOString(),
      })),
      created_at: row.createdAt.toISOString(),
      updated_at: row.updatedAt.toISOString(),
    };
  }
}
