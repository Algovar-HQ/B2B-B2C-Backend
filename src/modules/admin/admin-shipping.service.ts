import { HttpStatus, Injectable, Logger, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { PrismaService } from '../../database/prisma.service';
import { AuditLogService } from '../audit/audit-log.service';
import {
  type AdminCarrierDto,
  type AdminCarriersPageDto,
  type AdminShippingMethodDto,
  type AdminShippingMethodsPageDto,
  type AdminShippingRateDto,
  type AdminShippingRatesPageDto,
  type AdminShippingZoneAreaDto,
  type AdminShippingZoneDto,
  type AdminShippingZonesPageDto,
  type CreateCarrierInput,
  type CreateShippingMethodInput,
  type CreateShippingRateInput,
  type CreateShippingZoneInput,
  type ListShippingRatesQuery,
  type PutShippingMethodCountriesInput,
  type PutShippingZoneAreasInput,
  type ShippingListQuery,
  type UpdateCarrierInput,
  type UpdateShippingMethodInput,
  type UpdateShippingRateInput,
  type UpdateShippingZoneInput,
} from './dto/admin-shipping.dto';

@Injectable()
export class AdminShippingService {
  private readonly logger = new Logger(AdminShippingService.name);

  constructor(
    private readonly prisma: PrismaService,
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

  private toCarrierDto(c: {
    id: bigint;
    code: string;
    name: string;
    trackingUrlTemplate: string | null;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
    _count: { shippingMethods: number };
  }): AdminCarrierDto {
    return {
      id: c.id.toString(),
      code: c.code,
      name: c.name,
      tracking_url_template: c.trackingUrlTemplate,
      is_active: c.isActive,
      methods_count: c._count.shippingMethods,
      created_at: c.createdAt.toISOString(),
      updated_at: c.updatedAt.toISOString(),
    };
  }

  private toZoneDto(z: {
    id: bigint;
    name: string;
    countryCode: string | null;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
    areas: Array<{
      id: bigint;
      zoneId: bigint;
      countryCode: string;
      region: string | null;
      createdAt: Date;
    }>;
    _count: { shippingRates: number };
  }): AdminShippingZoneDto {
    return {
      id: z.id.toString(),
      name: z.name,
      country_code: z.countryCode,
      is_active: z.isActive,
      areas: z.areas.map((a) => ({
        id: a.id.toString(),
        zone_id: a.zoneId.toString(),
        country_code: a.countryCode,
        region: a.region,
        created_at: a.createdAt.toISOString(),
      })),
      rates_count: z._count.shippingRates,
      created_at: z.createdAt.toISOString(),
      updated_at: z.updatedAt.toISOString(),
    };
  }

  private toMethodDto(m: {
    id: bigint;
    carrierId: bigint | null;
    name: string;
    type: string;
    supportsCod: boolean;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
    carrier: { name: string } | null;
    countries: Array<{
      shippingMethodId: bigint;
      countryCode: string;
      isActive: boolean;
    }>;
    _count: { rates: number };
  }): AdminShippingMethodDto {
    return {
      id: m.id.toString(),
      carrier_id: m.carrierId ? m.carrierId.toString() : null,
      carrier_name: m.carrier ? m.carrier.name : null,
      name: m.name,
      type: m.type,
      supports_cod: m.supportsCod,
      is_active: m.isActive,
      countries: m.countries.map((c) => ({
        shipping_method_id: c.shippingMethodId.toString(),
        country_code: c.countryCode,
        is_active: c.isActive,
      })),
      rates_count: m._count.rates,
      created_at: m.createdAt.toISOString(),
      updated_at: m.updatedAt.toISOString(),
    };
  }

  private toRateDto(r: {
    id: bigint;
    shippingMethodId: bigint;
    zoneId: bigint;
    currencyCode: string;
    baseFee: Prisma.Decimal;
    feePerKg: Prisma.Decimal;
    freeShippingMinAmount: Prisma.Decimal | null;
    minDays: number;
    maxDays: number;
    createdAt: Date;
    shippingMethod: { name: string };
    zone: { name: string };
  }): AdminShippingRateDto {
    return {
      id: r.id.toString(),
      shipping_method_id: r.shippingMethodId.toString(),
      shipping_method_name: r.shippingMethod.name,
      zone_id: r.zoneId.toString(),
      zone_name: r.zone.name,
      currency_code: r.currencyCode,
      base_fee: r.baseFee.toString(),
      fee_per_kg: r.feePerKg.toString(),
      free_shipping_min_amount: r.freeShippingMinAmount ? r.freeShippingMinAmount.toString() : null,
      min_days: r.minDays,
      max_days: r.maxDays,
      created_at: r.createdAt.toISOString(),
    };
  }

  // ======================== CARRIERS ========================

  async listCarriers(query: ShippingListQuery): Promise<AdminCarriersPageDto> {
    const q = query.search?.trim();
    const where: Prisma.CarrierWhereInput = q
      ? {
          OR: [
            { code: { contains: q, mode: 'insensitive' } },
            { name: { contains: q, mode: 'insensitive' } },
          ],
        }
      : {};
    const skip = (query.page - 1) * query.page_size;
    const [total, rows] = await Promise.all([
      this.prisma.carrier.count({ where }),
      this.prisma.carrier.findMany({
        where,
        skip,
        take: query.page_size,
        orderBy: { name: 'asc' },
        include: { _count: { select: { shippingMethods: true } } },
      }),
    ]);

    return {
      items: rows.map((r) => this.toCarrierDto(r)),
      total,
      page: query.page,
      page_size: query.page_size,
    };
  }

  async createCarrier(rawActorId: string, input: CreateCarrierInput): Promise<AdminCarrierDto> {
    const actorUserId = BigInt(rawActorId);

    const existing = await this.prisma.carrier.findUnique({ where: { code: input.code } });
    if (existing) {
      throw new AppException({
        statusCode: HttpStatus.CONFLICT,
        code: ErrorCode.CONFLICT,
        message: `Carrier code "${input.code}" already exists`,
      });
    }

    const created = await this.prisma.carrier.create({
      data: {
        code: input.code,
        name: input.name,
        trackingUrlTemplate: input.tracking_url_template ?? null,
        isActive: input.is_active,
      },
      include: { _count: { select: { shippingMethods: true } } },
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'CARRIER_CREATED',
      entityType: 'carrier',
      entityId: created.id.toString(),
      newValues: { code: created.code, name: created.name },
    });

    this.logger.log(`Created carrier "${created.code}" by admin ${rawActorId}`);
    return this.toCarrierDto(created);
  }

  async updateCarrier(
    rawId: string,
    rawActorId: string,
    input: UpdateCarrierInput,
  ): Promise<AdminCarrierDto> {
    const id = this.parseId(rawId, 'carrier ID');
    const actorUserId = BigInt(rawActorId);

    const existing = await this.prisma.carrier.findUnique({ where: { id } });
    if (!existing) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Carrier not found',
      });
    }

    const updated = await this.prisma.carrier.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.tracking_url_template !== undefined
          ? { trackingUrlTemplate: input.tracking_url_template }
          : {}),
        ...(input.is_active !== undefined ? { isActive: input.is_active } : {}),
      },
      include: { _count: { select: { shippingMethods: true } } },
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'CARRIER_UPDATED',
      entityType: 'carrier',
      entityId: id.toString(),
      newValues: { ...input },
    });

    return this.toCarrierDto(updated);
  }

  async deleteCarrier(rawId: string, rawActorId: string): Promise<{ message: string }> {
    const id = this.parseId(rawId, 'carrier ID');
    const actorUserId = BigInt(rawActorId);

    const existing = await this.prisma.carrier.findUnique({
      where: { id },
      include: { _count: { select: { shippingMethods: true } } },
    });
    if (!existing) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Carrier not found',
      });
    }

    if (existing._count.shippingMethods > 0) {
      throw new AppException({
        statusCode: HttpStatus.CONFLICT,
        code: ErrorCode.CONFLICT,
        message: 'Cannot delete carrier assigned to shipping methods',
      });
    }

    await this.prisma.carrier.delete({ where: { id } });
    await this.auditLog?.record({
      actorUserId,
      action: 'CARRIER_DELETED',
      entityType: 'carrier',
      entityId: id.toString(),
      oldValues: { code: existing.code, name: existing.name },
    });

    return { message: 'Carrier deleted' };
  }

  // ======================== SHIPPING ZONES & AREAS ========================

  async listZones(query: ShippingListQuery): Promise<AdminShippingZonesPageDto> {
    const q = query.search?.trim();
    const where: Prisma.ShippingZoneWhereInput = q
      ? {
          OR: [
            { name: { contains: q, mode: 'insensitive' } },
            { countryCode: { contains: q, mode: 'insensitive' } },
          ],
        }
      : {};
    const skip = (query.page - 1) * query.page_size;
    const [total, rows] = await Promise.all([
      this.prisma.shippingZone.count({ where }),
      this.prisma.shippingZone.findMany({
        where,
        skip,
        take: query.page_size,
        orderBy: { name: 'asc' },
        include: {
          areas: { orderBy: [{ countryCode: 'asc' }, { region: 'asc' }] },
          _count: { select: { shippingRates: true } },
        },
      }),
    ]);

    return {
      items: rows.map((r) => this.toZoneDto(r)),
      total,
      page: query.page,
      page_size: query.page_size,
    };
  }

  async createZone(
    rawActorId: string,
    input: CreateShippingZoneInput,
  ): Promise<AdminShippingZoneDto> {
    const actorUserId = BigInt(rawActorId);

    if (input.country_code) {
      const country = await this.prisma.country.findUnique({
        where: { code: input.country_code },
      });
      if (!country) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: `Country "${input.country_code}" not found`,
        });
      }
    }

    const created = await this.prisma.shippingZone.create({
      data: {
        name: input.name,
        countryCode: input.country_code ?? null,
        isActive: input.is_active,
      },
      include: {
        areas: true,
        _count: { select: { shippingRates: true } },
      },
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'SHIPPING_ZONE_CREATED',
      entityType: 'shipping_zone',
      entityId: created.id.toString(),
      newValues: { name: created.name, country_code: created.countryCode },
    });

    return this.toZoneDto(created);
  }

  async updateZone(
    rawId: string,
    rawActorId: string,
    input: UpdateShippingZoneInput,
  ): Promise<AdminShippingZoneDto> {
    const id = this.parseId(rawId, 'shipping zone ID');
    const actorUserId = BigInt(rawActorId);

    const existing = await this.prisma.shippingZone.findUnique({ where: { id } });
    if (!existing) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Shipping zone not found',
      });
    }

    if (input.country_code) {
      const country = await this.prisma.country.findUnique({
        where: { code: input.country_code },
      });
      if (!country) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: `Country "${input.country_code}" not found`,
        });
      }
    }

    const updated = await this.prisma.shippingZone.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.country_code !== undefined ? { countryCode: input.country_code } : {}),
        ...(input.is_active !== undefined ? { isActive: input.is_active } : {}),
      },
      include: {
        areas: { orderBy: [{ countryCode: 'asc' }, { region: 'asc' }] },
        _count: { select: { shippingRates: true } },
      },
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'SHIPPING_ZONE_UPDATED',
      entityType: 'shipping_zone',
      entityId: id.toString(),
      newValues: { ...input },
    });

    return this.toZoneDto(updated);
  }

  async deleteZone(rawId: string, rawActorId: string): Promise<{ message: string }> {
    const id = this.parseId(rawId, 'shipping zone ID');
    const actorUserId = BigInt(rawActorId);

    const existing = await this.prisma.shippingZone.findUnique({
      where: { id },
      include: { _count: { select: { shippingRates: true } } },
    });
    if (!existing) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Shipping zone not found',
      });
    }

    if (existing._count.shippingRates > 0) {
      throw new AppException({
        statusCode: HttpStatus.CONFLICT,
        code: ErrorCode.CONFLICT,
        message: 'Cannot delete shipping zone with active shipping rates',
      });
    }

    await this.prisma.shippingZone.delete({ where: { id } });
    await this.auditLog?.record({
      actorUserId,
      action: 'SHIPPING_ZONE_DELETED',
      entityType: 'shipping_zone',
      entityId: id.toString(),
      oldValues: { name: existing.name },
    });

    return { message: 'Shipping zone deleted' };
  }

  async putZoneAreas(
    rawId: string,
    rawActorId: string,
    input: PutShippingZoneAreasInput,
  ): Promise<AdminShippingZoneAreaDto[]> {
    const zoneId = this.parseId(rawId, 'shipping zone ID');
    const actorUserId = BigInt(rawActorId);

    const saved = await this.prisma.$transaction(async (tx) => {
      const zone = await tx.shippingZone.findUnique({ where: { id: zoneId } });
      if (!zone) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Shipping zone not found',
        });
      }

      const uniqueCountries = [...new Set(input.items.map((i) => i.country_code))];
      if (uniqueCountries.length > 0) {
        const found = await tx.country.findMany({
          where: { code: { in: uniqueCountries } },
          select: { code: true },
        });
        const foundSet = new Set(found.map((c) => c.code));
        const missing = uniqueCountries.find((c) => !foundSet.has(c));
        if (missing) {
          throw new AppException({
            statusCode: HttpStatus.BAD_REQUEST,
            code: ErrorCode.BAD_REQUEST,
            message: `Country "${missing}" not found`,
          });
        }
      }

      await tx.shippingZoneArea.deleteMany({ where: { zoneId } });

      if (input.items.length > 0) {
        await tx.shippingZoneArea.createMany({
          data: input.items.map((i) => ({
            zoneId,
            countryCode: i.country_code,
            region: i.region ?? null,
          })),
        });
      }

      return tx.shippingZoneArea.findMany({
        where: { zoneId },
        orderBy: [{ countryCode: 'asc' }, { region: 'asc' }],
      });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'SHIPPING_ZONE_AREAS_UPDATED',
      entityType: 'shipping_zone',
      entityId: zoneId.toString(),
      newValues: { count: saved.length },
    });

    return saved.map((a) => ({
      id: a.id.toString(),
      zone_id: a.zoneId.toString(),
      country_code: a.countryCode,
      region: a.region,
      created_at: a.createdAt.toISOString(),
    }));
  }

  // ======================== PLATFORM SHIPPING METHODS ========================

  async listMethods(query: ShippingListQuery): Promise<AdminShippingMethodsPageDto> {
    const q = query.search?.trim();
    const where: Prisma.ShippingMethodWhereInput = {
      sellerId: null,
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { type: { contains: q, mode: 'insensitive' } },
              { carrier: { name: { contains: q, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
    const skip = (query.page - 1) * query.page_size;
    const [total, rows] = await Promise.all([
      this.prisma.shippingMethod.count({ where }),
      this.prisma.shippingMethod.findMany({
        where,
        skip,
        take: query.page_size,
        orderBy: { name: 'asc' },
        include: {
          carrier: { select: { name: true } },
          countries: { orderBy: { countryCode: 'asc' } },
          _count: { select: { rates: true } },
        },
      }),
    ]);

    return {
      items: rows.map((r) => this.toMethodDto(r)),
      total,
      page: query.page,
      page_size: query.page_size,
    };
  }

  async createMethod(
    rawActorId: string,
    input: CreateShippingMethodInput,
  ): Promise<AdminShippingMethodDto> {
    const actorUserId = BigInt(rawActorId);
    const carrierId = input.carrier_id ? BigInt(input.carrier_id) : null;

    if (carrierId) {
      const carrier = await this.prisma.carrier.findUnique({ where: { id: carrierId } });
      if (!carrier) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: 'Carrier not found',
        });
      }
    }

    const created = await this.prisma.shippingMethod.create({
      data: {
        sellerId: null,
        carrierId,
        name: input.name,
        type: input.type,
        supportsCod: input.supports_cod,
        isActive: input.is_active,
      },
      include: {
        carrier: { select: { name: true } },
        countries: true,
        _count: { select: { rates: true } },
      },
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'SHIPPING_METHOD_CREATED',
      entityType: 'shipping_method',
      entityId: created.id.toString(),
      newValues: { name: created.name, type: created.type },
    });

    return this.toMethodDto(created);
  }

  async updateMethod(
    rawId: string,
    rawActorId: string,
    input: UpdateShippingMethodInput,
  ): Promise<AdminShippingMethodDto> {
    const id = this.parseId(rawId, 'shipping method ID');
    const actorUserId = BigInt(rawActorId);

    const existing = await this.prisma.shippingMethod.findFirst({
      where: { id, sellerId: null },
    });
    if (!existing) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Platform shipping method not found',
      });
    }

    if (input.carrier_id) {
      const carrier = await this.prisma.carrier.findUnique({
        where: { id: BigInt(input.carrier_id) },
      });
      if (!carrier) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: 'Carrier not found',
        });
      }
    }

    const updated = await this.prisma.shippingMethod.update({
      where: { id },
      data: {
        ...(input.carrier_id !== undefined
          ? { carrierId: input.carrier_id ? BigInt(input.carrier_id) : null }
          : {}),
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.type !== undefined ? { type: input.type } : {}),
        ...(input.supports_cod !== undefined ? { supportsCod: input.supports_cod } : {}),
        ...(input.is_active !== undefined ? { isActive: input.is_active } : {}),
      },
      include: {
        carrier: { select: { name: true } },
        countries: { orderBy: { countryCode: 'asc' } },
        _count: { select: { rates: true } },
      },
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'SHIPPING_METHOD_UPDATED',
      entityType: 'shipping_method',
      entityId: id.toString(),
      newValues: { ...input },
    });

    return this.toMethodDto(updated);
  }

  async deleteMethod(rawId: string, rawActorId: string): Promise<{ message: string }> {
    const id = this.parseId(rawId, 'shipping method ID');
    const actorUserId = BigInt(rawActorId);

    const existing = await this.prisma.shippingMethod.findFirst({
      where: { id, sellerId: null },
      include: { _count: { select: { rates: true } } },
    });
    if (!existing) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Platform shipping method not found',
      });
    }

    if (existing._count.rates > 0) {
      throw new AppException({
        statusCode: HttpStatus.CONFLICT,
        code: ErrorCode.CONFLICT,
        message: 'Cannot delete shipping method with configured shipping rates',
      });
    }

    await this.prisma.shippingMethod.delete({ where: { id } });
    await this.auditLog?.record({
      actorUserId,
      action: 'SHIPPING_METHOD_DELETED',
      entityType: 'shipping_method',
      entityId: id.toString(),
      oldValues: { name: existing.name },
    });

    return { message: 'Shipping method deleted' };
  }

  async putMethodCountries(
    rawId: string,
    rawActorId: string,
    input: PutShippingMethodCountriesInput,
  ): Promise<AdminShippingMethodDto> {
    const shippingMethodId = this.parseId(rawId, 'shipping method ID');
    const actorUserId = BigInt(rawActorId);

    const updated = await this.prisma.$transaction(async (tx) => {
      const method = await tx.shippingMethod.findFirst({
        where: { id: shippingMethodId, sellerId: null },
      });
      if (!method) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Platform shipping method not found',
        });
      }

      const codes = [...new Set(input.items.map((i) => i.country_code))];
      if (codes.length > 0) {
        const found = await tx.country.findMany({
          where: { code: { in: codes } },
          select: { code: true },
        });
        const foundSet = new Set(found.map((c) => c.code));
        const missing = codes.find((c) => !foundSet.has(c));
        if (missing) {
          throw new AppException({
            statusCode: HttpStatus.BAD_REQUEST,
            code: ErrorCode.BAD_REQUEST,
            message: `Country "${missing}" not found`,
          });
        }
      }

      await tx.shippingMethodCountry.deleteMany({ where: { shippingMethodId } });
      if (input.items.length > 0) {
        await tx.shippingMethodCountry.createMany({
          data: input.items.map((i) => ({
            shippingMethodId,
            countryCode: i.country_code,
            isActive: i.is_active,
          })),
        });
      }

      return tx.shippingMethod.findUniqueOrThrow({
        where: { id: shippingMethodId },
        include: {
          carrier: { select: { name: true } },
          countries: { orderBy: { countryCode: 'asc' } },
          _count: { select: { rates: true } },
        },
      });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'SHIPPING_METHOD_COUNTRIES_UPDATED',
      entityType: 'shipping_method',
      entityId: shippingMethodId.toString(),
      newValues: { count: updated.countries.length },
    });

    return this.toMethodDto(updated);
  }

  // ======================== SHIPPING RATES ========================

  async listRates(query: ListShippingRatesQuery): Promise<AdminShippingRatesPageDto> {
    const q = query.search?.trim();
    const where: Prisma.ShippingRateWhereInput = {
      shippingMethod: { sellerId: null },
      ...(query.shipping_method_id ? { shippingMethodId: BigInt(query.shipping_method_id) } : {}),
      ...(query.zone_id ? { zoneId: BigInt(query.zone_id) } : {}),
      ...(q
        ? {
            OR: [
              { currencyCode: { contains: q, mode: 'insensitive' } },
              { shippingMethod: { name: { contains: q, mode: 'insensitive' } } },
              { zone: { name: { contains: q, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const skip = (query.page - 1) * query.page_size;
    const [total, rows] = await Promise.all([
      this.prisma.shippingRate.count({ where }),
      this.prisma.shippingRate.findMany({
        where,
        skip,
        take: query.page_size,
        orderBy: [{ shippingMethodId: 'asc' }, { zoneId: 'asc' }],
        include: {
          shippingMethod: { select: { name: true } },
          zone: { select: { name: true } },
        },
      }),
    ]);

    return {
      items: rows.map((r) => this.toRateDto(r)),
      total,
      page: query.page,
      page_size: query.page_size,
    };
  }

  async createRate(
    rawActorId: string,
    input: CreateShippingRateInput,
  ): Promise<AdminShippingRateDto> {
    const actorUserId = BigInt(rawActorId);
    const shippingMethodId = BigInt(input.shipping_method_id);
    const zoneId = BigInt(input.zone_id);

    const [method, zone, currency, dup] = await Promise.all([
      this.prisma.shippingMethod.findFirst({ where: { id: shippingMethodId, sellerId: null } }),
      this.prisma.shippingZone.findUnique({ where: { id: zoneId } }),
      this.prisma.currency.findUnique({ where: { code: input.currency_code } }),
      this.prisma.shippingRate.findUnique({
        where: { shippingMethodId_zoneId: { shippingMethodId, zoneId } },
      }),
    ]);

    if (!method) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Platform shipping method not found',
      });
    }
    if (!zone) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Shipping zone not found',
      });
    }
    if (!currency) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: `Currency "${input.currency_code}" not found`,
      });
    }
    if (dup) {
      throw new AppException({
        statusCode: HttpStatus.CONFLICT,
        code: ErrorCode.CONFLICT,
        message: 'A shipping rate already exists for this method and zone',
      });
    }

    const created = await this.prisma.shippingRate.create({
      data: {
        shippingMethodId,
        zoneId,
        currencyCode: input.currency_code,
        baseFee: new Prisma.Decimal(input.base_fee),
        feePerKg: new Prisma.Decimal(input.fee_per_kg),
        freeShippingMinAmount:
          input.free_shipping_min_amount !== undefined && input.free_shipping_min_amount !== null
            ? new Prisma.Decimal(input.free_shipping_min_amount)
            : null,
        minDays: input.min_days,
        maxDays: input.max_days,
      },
      include: {
        shippingMethod: { select: { name: true } },
        zone: { select: { name: true } },
      },
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'SHIPPING_RATE_CREATED',
      entityType: 'shipping_rate',
      entityId: created.id.toString(),
      newValues: {
        shipping_method_id: shippingMethodId.toString(),
        zone_id: zoneId.toString(),
        base_fee: created.baseFee.toString(),
      },
    });

    return this.toRateDto(created);
  }

  async updateRate(
    rawId: string,
    rawActorId: string,
    input: UpdateShippingRateInput,
  ): Promise<AdminShippingRateDto> {
    const id = this.parseId(rawId, 'shipping rate ID');
    const actorUserId = BigInt(rawActorId);

    const existing = await this.prisma.shippingRate.findUnique({ where: { id } });
    if (!existing) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Shipping rate not found',
      });
    }

    if (input.currency_code) {
      const currency = await this.prisma.currency.findUnique({
        where: { code: input.currency_code },
      });
      if (!currency) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: `Currency "${input.currency_code}" not found`,
        });
      }
    }

    const nextMin = input.min_days ?? existing.minDays;
    const nextMax = input.max_days ?? existing.maxDays;
    if (nextMax < nextMin) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'max_days must be greater than or equal to min_days',
      });
    }

    const updated = await this.prisma.shippingRate.update({
      where: { id },
      data: {
        ...(input.currency_code !== undefined ? { currencyCode: input.currency_code } : {}),
        ...(input.base_fee !== undefined ? { baseFee: new Prisma.Decimal(input.base_fee) } : {}),
        ...(input.fee_per_kg !== undefined
          ? { feePerKg: new Prisma.Decimal(input.fee_per_kg) }
          : {}),
        ...(input.free_shipping_min_amount !== undefined
          ? {
              freeShippingMinAmount:
                input.free_shipping_min_amount !== null
                  ? new Prisma.Decimal(input.free_shipping_min_amount)
                  : null,
            }
          : {}),
        ...(input.min_days !== undefined ? { minDays: input.min_days } : {}),
        ...(input.max_days !== undefined ? { maxDays: input.max_days } : {}),
      },
      include: {
        shippingMethod: { select: { name: true } },
        zone: { select: { name: true } },
      },
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'SHIPPING_RATE_UPDATED',
      entityType: 'shipping_rate',
      entityId: id.toString(),
      newValues: { ...input },
    });

    return this.toRateDto(updated);
  }

  async deleteRate(rawId: string, rawActorId: string): Promise<{ message: string }> {
    const id = this.parseId(rawId, 'shipping rate ID');
    const actorUserId = BigInt(rawActorId);

    const existing = await this.prisma.shippingRate.findUnique({ where: { id } });
    if (!existing) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Shipping rate not found',
      });
    }

    await this.prisma.shippingRate.delete({ where: { id } });
    await this.auditLog?.record({
      actorUserId,
      action: 'SHIPPING_RATE_DELETED',
      entityType: 'shipping_rate',
      entityId: id.toString(),
    });

    return { message: 'Shipping rate deleted' };
  }
}
