import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import type {
  CreateSellerShippingMethodInput,
  ListSellerShippingMethodsQuery,
  PaginatedSellerShippingMethodsDto,
  ReplaceShippingMethodCountriesInput,
  ReplaceShippingMethodRatesInput,
  SellerShippingMethodResponseDto,
  SellerShippingOptionsDto,
  ShippingMethodCountryResponseDto,
  ShippingMethodRateResponseDto,
  UpdateSellerShippingMethodInput,
} from './dto/seller-shipping.dto';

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

const methodInclude = {
  carrier: { select: { id: true, name: true } },
  countries: {
    orderBy: { countryCode: 'asc' },
    include: { country: { select: { code: true, name: true } } },
  },
  rates: {
    orderBy: [{ zoneId: 'asc' }, { currencyCode: 'asc' }],
    include: { zone: { select: { id: true, name: true } } },
  },
} satisfies Prisma.ShippingMethodInclude;

type MethodWithRelations = Prisma.ShippingMethodGetPayload<{ include: typeof methodInclude }>;

@Injectable()
export class SellerShippingService {
  constructor(private readonly prisma: PrismaService) {}

  async getOptions(): Promise<SellerShippingOptionsDto> {
    const [carriers, zones, countries, currencies] = await Promise.all([
      this.prisma.carrier.findMany({
        where: { isActive: true },
        orderBy: { name: 'asc' },
        select: { id: true, code: true, name: true },
      }),
      this.prisma.shippingZone.findMany({
        where: { isActive: true },
        orderBy: { name: 'asc' },
        select: { id: true, name: true, countryCode: true },
      }),
      this.prisma.country.findMany({
        where: { isActive: true },
        orderBy: { name: 'asc' },
        select: { code: true, name: true },
      }),
      this.prisma.currency.findMany({
        where: { isActive: true },
        orderBy: { code: 'asc' },
        select: { code: true, name: true, symbol: true, minorUnit: true },
      }),
    ]);

    return {
      carriers: carriers.map((c) => ({ id: c.id.toString(), code: c.code, name: c.name })),
      zones: zones.map((z) => ({
        id: z.id.toString(),
        name: z.name,
        country_code: z.countryCode,
      })),
      countries,
      currencies: currencies.map((c) => ({
        code: c.code,
        name: c.name,
        symbol: c.symbol,
        minor_unit: c.minorUnit,
      })),
    };
  }

  async listMethods(
    sellerIdRaw: string,
    query: ListSellerShippingMethodsQuery,
  ): Promise<PaginatedSellerShippingMethodsDto> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');
    const skip = (query.page - 1) * query.limit;

    const where: Prisma.ShippingMethodWhereInput = { sellerId };
    if (query.is_active !== undefined) where.isActive = query.is_active;
    if (query.search) {
      where.name = { contains: query.search, mode: 'insensitive' };
    }

    const [rows, total] = await Promise.all([
      this.prisma.shippingMethod.findMany({
        where,
        include: methodInclude,
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.limit,
      }),
      this.prisma.shippingMethod.count({ where }),
    ]);

    return {
      data: rows.map((row) => this.toMethodDto(row)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        total_pages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async getMethod(
    sellerIdRaw: string,
    methodIdRaw: string,
  ): Promise<SellerShippingMethodResponseDto> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');
    const methodId = parseId(methodIdRaw, 'shipping_method_id');

    const row = await this.prisma.shippingMethod.findFirst({
      where: { id: methodId, sellerId },
      include: methodInclude,
    });
    if (!row) {
      throw new NotFoundException('Shipping method not found');
    }

    return this.toMethodDto(row);
  }

  async createMethod(
    sellerIdRaw: string,
    input: CreateSellerShippingMethodInput,
  ): Promise<SellerShippingMethodResponseDto> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');

    let carrierId: bigint | null = null;
    if (input.carrier_id) {
      carrierId = parseId(input.carrier_id, 'carrier_id');
      const carrier = await this.prisma.carrier.findUnique({
        where: { id: carrierId },
        select: { id: true, isActive: true },
      });
      if (!carrier || !carrier.isActive) {
        throw new BadRequestException('Selected carrier is invalid or inactive');
      }
    }

    const created = await this.prisma.shippingMethod.create({
      data: {
        sellerId,
        carrierId,
        name: input.name,
        type: input.type,
        supportsCod: input.supports_cod,
        isActive: input.is_active,
      },
      include: methodInclude,
    });

    return this.toMethodDto(created);
  }

  async updateMethod(
    sellerIdRaw: string,
    methodIdRaw: string,
    input: UpdateSellerShippingMethodInput,
  ): Promise<SellerShippingMethodResponseDto> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');
    const methodId = parseId(methodIdRaw, 'shipping_method_id');

    const existing = await this.prisma.shippingMethod.findFirst({
      where: { id: methodId, sellerId },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException('Shipping method not found');
    }

    let carrierUpdate: Prisma.ShippingMethodUpdateInput['carrier'];
    if (input.carrier_id !== undefined) {
      if (input.carrier_id === null) {
        carrierUpdate = { disconnect: true };
      } else {
        const carrierId = parseId(input.carrier_id, 'carrier_id');
        const carrier = await this.prisma.carrier.findUnique({
          where: { id: carrierId },
          select: { id: true, isActive: true },
        });
        if (!carrier || !carrier.isActive) {
          throw new BadRequestException('Selected carrier is invalid or inactive');
        }
        carrierUpdate = { connect: { id: carrierId } };
      }
    }

    const updated = await this.prisma.shippingMethod.update({
      where: { id: methodId },
      data: {
        ...(carrierUpdate ? { carrier: carrierUpdate } : {}),
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.type !== undefined ? { type: input.type } : {}),
        ...(input.supports_cod !== undefined ? { supportsCod: input.supports_cod } : {}),
        ...(input.is_active !== undefined ? { isActive: input.is_active } : {}),
      },
      include: methodInclude,
    });

    return this.toMethodDto(updated);
  }

  async getCountries(
    sellerIdRaw: string,
    methodIdRaw: string,
  ): Promise<ShippingMethodCountryResponseDto[]> {
    const method = await this.getMethod(sellerIdRaw, methodIdRaw);
    return method.countries;
  }

  async replaceCountries(
    sellerIdRaw: string,
    methodIdRaw: string,
    input: ReplaceShippingMethodCountriesInput,
  ): Promise<ShippingMethodCountryResponseDto[]> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');
    const methodId = parseId(methodIdRaw, 'shipping_method_id');

    const method = await this.prisma.shippingMethod.findFirst({
      where: { id: methodId, sellerId },
      select: { id: true },
    });
    if (!method) {
      throw new NotFoundException('Shipping method not found');
    }

    const codes = Array.from(new Set(input.countries.map((c) => c.country_code)));
    if (codes.length > 0) {
      const found = await this.prisma.country.findMany({
        where: { code: { in: codes }, isActive: true },
        select: { code: true },
      });
      if (found.length !== codes.length) {
        throw new BadRequestException('One or more country codes are invalid or inactive');
      }
    }

    const seen = new Map<string, boolean>();
    for (const c of input.countries) {
      seen.set(c.country_code, c.is_active);
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.shippingMethodCountry.deleteMany({ where: { shippingMethodId: methodId } });
      if (seen.size > 0) {
        await tx.shippingMethodCountry.createMany({
          data: Array.from(seen.entries()).map(([countryCode, isActive]) => ({
            shippingMethodId: methodId,
            countryCode,
            isActive,
          })),
        });
      }
    });

    return this.getCountries(sellerIdRaw, methodIdRaw);
  }

  async getRates(
    sellerIdRaw: string,
    methodIdRaw: string,
  ): Promise<ShippingMethodRateResponseDto[]> {
    const method = await this.getMethod(sellerIdRaw, methodIdRaw);
    return method.rates;
  }

  async replaceRates(
    sellerIdRaw: string,
    methodIdRaw: string,
    input: ReplaceShippingMethodRatesInput,
  ): Promise<ShippingMethodRateResponseDto[]> {
    const sellerId = parseId(sellerIdRaw, 'seller_id');
    const methodId = parseId(methodIdRaw, 'shipping_method_id');

    const method = await this.prisma.shippingMethod.findFirst({
      where: { id: methodId, sellerId },
      select: { id: true },
    });
    if (!method) {
      throw new NotFoundException('Shipping method not found');
    }

    const zoneIds = Array.from(new Set(input.rates.map((r) => parseId(r.zone_id, 'zone_id'))));
    const currencyCodes = Array.from(new Set(input.rates.map((r) => r.currency_code)));

    const [zones, currencies] = await Promise.all([
      zoneIds.length
        ? this.prisma.shippingZone.findMany({
            where: { id: { in: zoneIds }, isActive: true },
            select: { id: true },
          })
        : [],
      currencyCodes.length
        ? this.prisma.currency.findMany({
            where: { code: { in: currencyCodes }, isActive: true },
            select: { code: true, minorUnit: true },
          })
        : [],
    ]);

    if (zones.length !== zoneIds.length) {
      throw new BadRequestException('One or more shipping zones are invalid or inactive');
    }
    const currencyMap = new Map(currencies.map((c) => [c.code, c]));
    if (currencyMap.size !== currencyCodes.length) {
      throw new BadRequestException('One or more currencies are invalid or inactive');
    }

    const seenKeys = new Set<string>();
    for (const rate of input.rates) {
      const key = `${rate.zone_id}:${rate.currency_code}`;
      if (seenKeys.has(key)) {
        throw new BadRequestException(
          `Duplicate shipping rate for zone ${rate.zone_id} and currency ${rate.currency_code}`,
        );
      }
      seenKeys.add(key);

      const curr = currencyMap.get(rate.currency_code)!;
      if (significantFractionDigits(rate.base_fee) > curr.minorUnit) {
        throw new BadRequestException(
          `base_fee exceeds minor-unit scale (${curr.minorUnit}) for ${curr.code}`,
        );
      }
      if (significantFractionDigits(rate.fee_per_kg) > curr.minorUnit) {
        throw new BadRequestException(
          `fee_per_kg exceeds minor-unit scale (${curr.minorUnit}) for ${curr.code}`,
        );
      }
      if (
        rate.free_shipping_min_amount != null &&
        significantFractionDigits(rate.free_shipping_min_amount) > curr.minorUnit
      ) {
        throw new BadRequestException(
          `free_shipping_min_amount exceeds minor-unit scale (${curr.minorUnit}) for ${curr.code}`,
        );
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.shippingRate.deleteMany({ where: { shippingMethodId: methodId } });
      if (input.rates.length > 0) {
        await tx.shippingRate.createMany({
          data: input.rates.map((r) => ({
            shippingMethodId: methodId,
            zoneId: parseId(r.zone_id, 'zone_id'),
            currencyCode: r.currency_code,
            baseFee: new Prisma.Decimal(r.base_fee),
            feePerKg: new Prisma.Decimal(r.fee_per_kg),
            freeShippingMinAmount:
              r.free_shipping_min_amount != null
                ? new Prisma.Decimal(r.free_shipping_min_amount)
                : null,
            minDays: r.min_days,
            maxDays: r.max_days,
          })),
        });
      }
    });

    return this.getRates(sellerIdRaw, methodIdRaw);
  }

  private toMethodDto(row: MethodWithRelations): SellerShippingMethodResponseDto {
    return {
      id: row.id.toString(),
      seller_id: row.sellerId ? row.sellerId.toString() : '',
      carrier_id: row.carrierId ? row.carrierId.toString() : null,
      carrier_name: row.carrier?.name ?? null,
      name: row.name,
      type: row.type,
      supports_cod: row.supportsCod,
      is_active: row.isActive,
      countries_count: row.countries.length,
      rates_count: row.rates.length,
      countries: row.countries.map((c) => ({
        country_code: c.countryCode,
        country_name: c.country.name,
        is_active: c.isActive,
      })),
      rates: row.rates.map((r) => ({
        id: r.id.toString(),
        zone_id: r.zoneId.toString(),
        zone_name: r.zone.name,
        currency_code: r.currencyCode,
        base_fee: formatDecimal(r.baseFee) ?? '0',
        fee_per_kg: formatDecimal(r.feePerKg) ?? '0',
        free_shipping_min_amount: formatDecimal(r.freeShippingMinAmount),
        min_days: r.minDays,
        max_days: r.maxDays,
      })),
      created_at: row.createdAt.toISOString(),
      updated_at: row.updatedAt.toISOString(),
    };
  }
}
