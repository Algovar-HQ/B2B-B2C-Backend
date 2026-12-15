import { HttpStatus, Injectable, Logger, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { PrismaService } from '../../database/prisma.service';
import { AuditLogService } from '../audit/audit-log.service';
import {
  type AdminExchangeRateDto,
  type AdminExchangeRatesPageDto,
  type AdminTaxCategoriesPageDto,
  type AdminTaxCategoryDto,
  type AdminTaxJurisdictionDto,
  type AdminTaxJurisdictionsPageDto,
  type AdminTaxRateDto,
  type AdminTaxRatesPageDto,
  type CreateExchangeRateInput,
  type CreateTaxCategoryInput,
  type CreateTaxJurisdictionInput,
  type CreateTaxRateInput,
  type FxTaxListQuery,
  type ListExchangeRatesQuery,
  type UpdateExchangeRateInput,
  type UpdateTaxCategoryInput,
  type UpdateTaxJurisdictionInput,
  type UpdateTaxRateInput,
} from './dto/admin-fx-tax.dto';

@Injectable()
export class AdminFxTaxService {
  private readonly logger = new Logger(AdminFxTaxService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly auditLog?: AuditLogService,
  ) {}

  private parseId(rawId: string, label: string): bigint {
    if (!/^\d+$/.test(rawId)) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: `Invalid ${label} ID format`,
      });
    }
    return BigInt(rawId);
  }

  // ======================== EXCHANGE RATES ========================

  private toExchangeRateDto(row: {
    id: bigint;
    baseCurrencyCode: string;
    quoteCurrencyCode: string;
    rate: Prisma.Decimal;
    effectiveAt: Date;
    source: string | null;
    createdAt: Date;
  }): AdminExchangeRateDto {
    return {
      id: row.id.toString(),
      base_currency_code: row.baseCurrencyCode,
      quote_currency_code: row.quoteCurrencyCode,
      rate: row.rate.toString(),
      effective_at: row.effectiveAt.toISOString(),
      source: row.source,
      created_at: row.createdAt.toISOString(),
    };
  }

  async listExchangeRates(query: ListExchangeRatesQuery): Promise<AdminExchangeRatesPageDto> {
    const q = query.search?.trim();
    const where: Prisma.ExchangeRateWhereInput = {
      ...(query.base_currency_code ? { baseCurrencyCode: query.base_currency_code } : {}),
      ...(query.quote_currency_code ? { quoteCurrencyCode: query.quote_currency_code } : {}),
      ...(q
        ? {
            OR: [
              { baseCurrencyCode: { contains: q, mode: 'insensitive' } },
              { quoteCurrencyCode: { contains: q, mode: 'insensitive' } },
              { source: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const skip = (query.page - 1) * query.page_size;
    const [total, rows] = await Promise.all([
      this.prisma.exchangeRate.count({ where }),
      this.prisma.exchangeRate.findMany({
        where,
        skip,
        take: query.page_size,
        orderBy: [{ effectiveAt: 'desc' }, { id: 'desc' }],
      }),
    ]);
    return {
      items: rows.map((r) => this.toExchangeRateDto(r)),
      total,
      page: query.page,
      page_size: query.page_size,
    };
  }

  async createExchangeRate(
    rawActorId: string,
    input: CreateExchangeRateInput,
  ): Promise<AdminExchangeRateDto> {
    const actorUserId = BigInt(rawActorId);
    const effectiveAt = input.effective_at ? new Date(input.effective_at) : new Date();

    const created = await this.prisma.$transaction(async (tx) => {
      const [base, quote] = await Promise.all([
        tx.currency.findUnique({ where: { code: input.base_currency_code } }),
        tx.currency.findUnique({ where: { code: input.quote_currency_code } }),
      ]);

      if (!base) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: `Unknown base currency "${input.base_currency_code}"`,
        });
      }
      if (!quote) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: `Unknown quote currency "${input.quote_currency_code}"`,
        });
      }

      const duplicate = await tx.exchangeRate.findUnique({
        where: {
          baseCurrencyCode_quoteCurrencyCode_effectiveAt: {
            baseCurrencyCode: input.base_currency_code,
            quoteCurrencyCode: input.quote_currency_code,
            effectiveAt,
          },
        },
      });
      if (duplicate) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: 'An exchange rate for this currency pair and timestamp already exists',
        });
      }

      return tx.exchangeRate.create({
        data: {
          baseCurrencyCode: input.base_currency_code,
          quoteCurrencyCode: input.quote_currency_code,
          rate: new Prisma.Decimal(input.rate),
          effectiveAt,
          source: input.source ?? null,
        },
      });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_EXCHANGE_RATE_CREATED',
      entityType: 'exchange_rate',
      entityId: created.id.toString(),
      newValues: {
        base_currency_code: created.baseCurrencyCode,
        quote_currency_code: created.quoteCurrencyCode,
        rate: created.rate.toString(),
        effective_at: created.effectiveAt.toISOString(),
      },
    });

    return this.toExchangeRateDto(created);
  }

  async updateExchangeRate(
    rawId: string,
    rawActorId: string,
    input: UpdateExchangeRateInput,
  ): Promise<AdminExchangeRateDto> {
    const id = this.parseId(rawId, 'exchange rate');
    const actorUserId = BigInt(rawActorId);

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.exchangeRate.findUnique({ where: { id } });
      if (!existing) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Exchange rate not found',
        });
      }

      return tx.exchangeRate.update({
        where: { id },
        data: {
          ...(input.rate !== undefined ? { rate: new Prisma.Decimal(input.rate) } : {}),
          ...(input.effective_at !== undefined
            ? { effectiveAt: new Date(input.effective_at) }
            : {}),
          ...(input.source !== undefined ? { source: input.source } : {}),
        },
      });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_EXCHANGE_RATE_UPDATED',
      entityType: 'exchange_rate',
      entityId: rawId,
      newValues: input,
    });
    return this.toExchangeRateDto(updated);
  }

  async deleteExchangeRate(rawId: string, rawActorId: string): Promise<{ message: string }> {
    const id = this.parseId(rawId, 'exchange rate');
    const actorUserId = BigInt(rawActorId);

    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.exchangeRate.findUnique({ where: { id } });
      if (!existing) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Exchange rate not found',
        });
      }
      await tx.exchangeRate.delete({ where: { id } });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_EXCHANGE_RATE_DELETED',
      entityType: 'exchange_rate',
      entityId: rawId,
    });
    return { message: 'Exchange rate deleted successfully' };
  }

  // ======================== TAX CATEGORIES ========================

  private toTaxCategoryDto(row: {
    id: bigint;
    code: string;
    name: string;
    createdAt: Date;
    updatedAt: Date;
  }): AdminTaxCategoryDto {
    return {
      id: row.id.toString(),
      code: row.code,
      name: row.name,
      created_at: row.createdAt.toISOString(),
      updated_at: row.updatedAt.toISOString(),
    };
  }

  async listTaxCategories(query: FxTaxListQuery): Promise<AdminTaxCategoriesPageDto> {
    const q = query.search?.trim();
    const where: Prisma.TaxCategoryWhereInput = q
      ? {
          OR: [
            { code: { contains: q, mode: 'insensitive' } },
            { name: { contains: q, mode: 'insensitive' } },
          ],
        }
      : {};
    const skip = (query.page - 1) * query.page_size;
    const [total, rows] = await Promise.all([
      this.prisma.taxCategory.count({ where }),
      this.prisma.taxCategory.findMany({
        where,
        skip,
        take: query.page_size,
        orderBy: { code: 'asc' },
      }),
    ]);
    return {
      items: rows.map((r) => this.toTaxCategoryDto(r)),
      total,
      page: query.page,
      page_size: query.page_size,
    };
  }

  async createTaxCategory(
    rawActorId: string,
    input: CreateTaxCategoryInput,
  ): Promise<AdminTaxCategoryDto> {
    const actorUserId = BigInt(rawActorId);

    const created = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.taxCategory.findUnique({ where: { code: input.code } });
      if (existing) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: `Tax category "${input.code}" already exists`,
        });
      }
      return tx.taxCategory.create({ data: { code: input.code, name: input.name } });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_TAX_CATEGORY_CREATED',
      entityType: 'tax_category',
      entityId: created.id.toString(),
      newValues: { code: created.code, name: created.name },
    });

    return this.toTaxCategoryDto(created);
  }

  async updateTaxCategory(
    rawId: string,
    rawActorId: string,
    input: UpdateTaxCategoryInput,
  ): Promise<AdminTaxCategoryDto> {
    const id = this.parseId(rawId, 'tax category');
    const actorUserId = BigInt(rawActorId);

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.taxCategory.findUnique({ where: { id } });
      if (!existing) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Tax category not found',
        });
      }
      return tx.taxCategory.update({ where: { id }, data: { name: input.name } });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_TAX_CATEGORY_UPDATED',
      entityType: 'tax_category',
      entityId: rawId,
      newValues: input,
    });

    return this.toTaxCategoryDto(updated);
  }

  // ======================== TAX JURISDICTIONS ========================

  private toJurisdictionDto(row: {
    id: bigint;
    countryCode: string;
    regionId: bigint | null;
    code: string;
    name: string;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
  }): AdminTaxJurisdictionDto {
    return {
      id: row.id.toString(),
      country_code: row.countryCode,
      region_id: row.regionId ? row.regionId.toString() : null,
      code: row.code,
      name: row.name,
      is_active: row.isActive,
      created_at: row.createdAt.toISOString(),
      updated_at: row.updatedAt.toISOString(),
    };
  }

  async listTaxJurisdictions(query: FxTaxListQuery): Promise<AdminTaxJurisdictionsPageDto> {
    const q = query.search?.trim();
    const where: Prisma.TaxJurisdictionWhereInput = q
      ? {
          OR: [
            { countryCode: { contains: q, mode: 'insensitive' } },
            { code: { contains: q, mode: 'insensitive' } },
            { name: { contains: q, mode: 'insensitive' } },
          ],
        }
      : {};
    const skip = (query.page - 1) * query.page_size;
    const [total, rows] = await Promise.all([
      this.prisma.taxJurisdiction.count({ where }),
      this.prisma.taxJurisdiction.findMany({
        where,
        skip,
        take: query.page_size,
        orderBy: [{ countryCode: 'asc' }, { code: 'asc' }],
      }),
    ]);
    return {
      items: rows.map((r) => this.toJurisdictionDto(r)),
      total,
      page: query.page,
      page_size: query.page_size,
    };
  }

  async createTaxJurisdiction(
    rawActorId: string,
    input: CreateTaxJurisdictionInput,
  ): Promise<AdminTaxJurisdictionDto> {
    const actorUserId = BigInt(rawActorId);
    const regionId = input.region_id ? BigInt(input.region_id) : null;

    const created = await this.prisma.$transaction(async (tx) => {
      const country = await tx.country.findUnique({ where: { code: input.country_code } });
      if (!country) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: `Unknown country "${input.country_code}"`,
        });
      }

      if (regionId !== null) {
        const region = await tx.countryRegion.findUnique({ where: { id: regionId } });
        if (!region || region.countryCode !== input.country_code) {
          throw new AppException({
            statusCode: HttpStatus.BAD_REQUEST,
            code: ErrorCode.BAD_REQUEST,
            message: `Region "${input.region_id}" does not belong to country "${input.country_code}"`,
          });
        }
      }

      const duplicate = await tx.taxJurisdiction.findUnique({
        where: { countryCode_code: { countryCode: input.country_code, code: input.code } },
      });
      if (duplicate) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: `Jurisdiction "${input.code}" already exists in "${input.country_code}"`,
        });
      }

      return tx.taxJurisdiction.create({
        data: {
          countryCode: input.country_code,
          regionId,
          code: input.code,
          name: input.name,
          isActive: input.is_active ?? true,
        },
      });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_TAX_JURISDICTION_CREATED',
      entityType: 'tax_jurisdiction',
      entityId: created.id.toString(),
      newValues: { country_code: created.countryCode, code: created.code, name: created.name },
    });

    return this.toJurisdictionDto(created);
  }

  async updateTaxJurisdiction(
    rawId: string,
    rawActorId: string,
    input: UpdateTaxJurisdictionInput,
  ): Promise<AdminTaxJurisdictionDto> {
    const id = this.parseId(rawId, 'tax jurisdiction');
    const actorUserId = BigInt(rawActorId);

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.taxJurisdiction.findUnique({ where: { id } });
      if (!existing) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Tax jurisdiction not found',
        });
      }

      if (input.region_id !== undefined && input.region_id !== null) {
        const regionId = BigInt(input.region_id);
        const region = await tx.countryRegion.findUnique({ where: { id: regionId } });
        if (!region || region.countryCode !== existing.countryCode) {
          throw new AppException({
            statusCode: HttpStatus.BAD_REQUEST,
            code: ErrorCode.BAD_REQUEST,
            message: `Region "${input.region_id}" does not belong to country "${existing.countryCode}"`,
          });
        }
      }

      return tx.taxJurisdiction.update({
        where: { id },
        data: {
          ...(input.region_id !== undefined
            ? { regionId: input.region_id ? BigInt(input.region_id) : null }
            : {}),
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.is_active !== undefined ? { isActive: input.is_active } : {}),
        },
      });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_TAX_JURISDICTION_UPDATED',
      entityType: 'tax_jurisdiction',
      entityId: rawId,
      newValues: input,
    });

    return this.toJurisdictionDto(updated);
  }

  // ======================== TAX RATES ========================

  private toTaxRateDto(row: {
    id: bigint;
    taxCategoryId: bigint;
    countryCode: string;
    jurisdictionId: bigint;
    taxType: string;
    rate: Prisma.Decimal;
    isInclusive: boolean;
    reverseCharge: boolean;
    validFrom: Date;
    validTo: Date | null;
    isActive: boolean;
    createdAt: Date;
    taxCategory: { code: string };
    jurisdiction: { code: string };
  }): AdminTaxRateDto {
    return {
      id: row.id.toString(),
      tax_category_id: row.taxCategoryId.toString(),
      tax_category_code: row.taxCategory.code,
      country_code: row.countryCode,
      jurisdiction_id: row.jurisdictionId.toString(),
      jurisdiction_code: row.jurisdiction.code,
      tax_type: row.taxType,
      rate: row.rate.toString(),
      is_inclusive: row.isInclusive,
      reverse_charge: row.reverseCharge,
      valid_from: row.validFrom.toISOString().slice(0, 10),
      valid_to: row.validTo ? row.validTo.toISOString().slice(0, 10) : null,
      is_active: row.isActive,
      created_at: row.createdAt.toISOString(),
    };
  }

  async listTaxRates(query: FxTaxListQuery): Promise<AdminTaxRatesPageDto> {
    const q = query.search?.trim();
    const where: Prisma.TaxRateWhereInput = q
      ? {
          OR: [
            { countryCode: { contains: q, mode: 'insensitive' } },
            { taxType: { contains: q, mode: 'insensitive' } },
            { taxCategory: { code: { contains: q, mode: 'insensitive' } } },
            { jurisdiction: { code: { contains: q, mode: 'insensitive' } } },
          ],
        }
      : {};
    const skip = (query.page - 1) * query.page_size;
    const [total, rows] = await Promise.all([
      this.prisma.taxRate.count({ where }),
      this.prisma.taxRate.findMany({
        where,
        skip,
        take: query.page_size,
        include: {
          taxCategory: { select: { code: true } },
          jurisdiction: { select: { code: true } },
        },
        orderBy: [{ countryCode: 'asc' }, { validFrom: 'desc' }],
      }),
    ]);
    return {
      items: rows.map((r) => this.toTaxRateDto(r)),
      total,
      page: query.page,
      page_size: query.page_size,
    };
  }

  async createTaxRate(rawActorId: string, input: CreateTaxRateInput): Promise<AdminTaxRateDto> {
    const actorUserId = BigInt(rawActorId);
    const categoryId = BigInt(input.tax_category_id);
    const jurisdictionId = BigInt(input.jurisdiction_id);

    const created = await this.prisma.$transaction(async (tx) => {
      const [category, jurisdiction] = await Promise.all([
        tx.taxCategory.findUnique({ where: { id: categoryId } }),
        tx.taxJurisdiction.findUnique({ where: { id: jurisdictionId } }),
      ]);

      if (!category) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: `Unknown tax category "${input.tax_category_id}"`,
        });
      }
      if (!jurisdiction) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: `Unknown tax jurisdiction "${input.jurisdiction_id}"`,
        });
      }

      return tx.taxRate.create({
        data: {
          taxCategoryId: categoryId,
          jurisdictionId,
          countryCode: jurisdiction.countryCode,
          taxType: input.tax_type ?? 'VAT',
          rate: new Prisma.Decimal(input.rate),
          isInclusive: input.is_inclusive ?? false,
          reverseCharge: input.reverse_charge ?? false,
          validFrom: new Date(input.valid_from),
          validTo: input.valid_to ? new Date(input.valid_to) : null,
          isActive: input.is_active ?? true,
        },
        include: {
          taxCategory: { select: { code: true } },
          jurisdiction: { select: { code: true } },
        },
      });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_TAX_RATE_CREATED',
      entityType: 'tax_rate',
      entityId: created.id.toString(),
      newValues: {
        jurisdiction_id: created.jurisdictionId.toString(),
        tax_type: created.taxType,
        rate: created.rate.toString(),
      },
    });

    return this.toTaxRateDto(created);
  }

  async updateTaxRate(
    rawId: string,
    rawActorId: string,
    input: UpdateTaxRateInput,
  ): Promise<AdminTaxRateDto> {
    const id = this.parseId(rawId, 'tax rate');
    const actorUserId = BigInt(rawActorId);

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.taxRate.findUnique({ where: { id } });
      if (!existing) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Tax rate not found',
        });
      }

      const nextFrom = input.valid_from ? new Date(input.valid_from) : existing.validFrom;
      const nextTo =
        input.valid_to === undefined
          ? existing.validTo
          : input.valid_to === null
            ? null
            : new Date(input.valid_to);

      if (nextTo && nextTo <= nextFrom) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: 'valid_to must be after valid_from',
        });
      }

      return tx.taxRate.update({
        where: { id },
        data: {
          ...(input.tax_type !== undefined ? { taxType: input.tax_type } : {}),
          ...(input.rate !== undefined ? { rate: new Prisma.Decimal(input.rate) } : {}),
          ...(input.is_inclusive !== undefined ? { isInclusive: input.is_inclusive } : {}),
          ...(input.reverse_charge !== undefined ? { reverseCharge: input.reverse_charge } : {}),
          ...(input.valid_from !== undefined ? { validFrom: nextFrom } : {}),
          ...(input.valid_to !== undefined ? { validTo: nextTo } : {}),
          ...(input.is_active !== undefined ? { isActive: input.is_active } : {}),
        },
        include: {
          taxCategory: { select: { code: true } },
          jurisdiction: { select: { code: true } },
        },
      });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_TAX_RATE_UPDATED',
      entityType: 'tax_rate',
      entityId: rawId,
      newValues: input,
    });

    return this.toTaxRateDto(updated);
  }

  async deleteTaxCategory(rawId: string, rawActorId: string): Promise<{ message: string }> {
    const id = this.parseId(rawId, 'tax category');
    const actorUserId = BigInt(rawActorId);

    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.taxCategory.findUnique({ where: { id } });
      if (!existing) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Tax category not found',
        });
      }

      const taxRatesCount = await tx.taxRate.count({ where: { taxCategoryId: id } });
      if (taxRatesCount > 0) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: `Cannot delete tax category "${existing.code}" because it is referenced by ${taxRatesCount} tax rate(s)`,
        });
      }

      await tx.taxCategory.delete({ where: { id } });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_TAX_CATEGORY_DELETED',
      entityType: 'tax_category',
      entityId: rawId,
    });
    return { message: 'Tax category deleted successfully' };
  }

  async deleteTaxJurisdiction(rawId: string, rawActorId: string): Promise<{ message: string }> {
    const id = this.parseId(rawId, 'tax jurisdiction');
    const actorUserId = BigInt(rawActorId);

    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.taxJurisdiction.findUnique({ where: { id } });
      if (!existing) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Tax jurisdiction not found',
        });
      }

      const taxRatesCount = await tx.taxRate.count({ where: { jurisdictionId: id } });
      if (taxRatesCount > 0) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: `Cannot delete tax jurisdiction "${existing.code}" because it is referenced by ${taxRatesCount} tax rate(s)`,
        });
      }

      await tx.taxJurisdiction.delete({ where: { id } });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_TAX_JURISDICTION_DELETED',
      entityType: 'tax_jurisdiction',
      entityId: rawId,
    });
    return { message: 'Tax jurisdiction deleted successfully' };
  }

  async deleteTaxRate(rawId: string, rawActorId: string): Promise<{ message: string }> {
    const id = this.parseId(rawId, 'tax rate');
    const actorUserId = BigInt(rawActorId);

    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.taxRate.findUnique({ where: { id } });
      if (!existing) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Tax rate not found',
        });
      }
      await tx.taxRate.delete({ where: { id } });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_TAX_RATE_DELETED',
      entityType: 'tax_rate',
      entityId: rawId,
    });
    return { message: 'Tax rate deleted successfully' };
  }
}
