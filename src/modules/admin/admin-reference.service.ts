import { HttpStatus, Injectable, Logger, Optional } from '@nestjs/common';
import { type Prisma } from '@prisma/client';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { PrismaService } from '../../database/prisma.service';
import { AuditLogService } from '../audit/audit-log.service';
import {
  type AdminCountriesPageDto,
  type AdminCountryDto,
  type AdminCountryRegionDto,
  type AdminCountryRegionsPageDto,
  type AdminCurrenciesPageDto,
  type AdminCurrencyDto,
  type AdminDocumentTypeDto,
  type AdminDocumentTypesPageDto,
  type AdminUnitDto,
  type AdminUnitsPageDto,
  type CreateCountryInput,
  type CreateCountryRegionInput,
  type CreateCurrencyInput,
  type CreateDocumentTypeInput,
  type CreateUnitInput,
  type ReferenceListQuery,
  type UpdateCountryInput,
  type UpdateCountryRegionInput,
  type UpdateCurrencyInput,
  type UpdateDocumentTypeInput,
  type UpdateUnitInput,
} from './dto/admin-reference.dto';

@Injectable()
export class AdminReferenceService {
  private readonly logger = new Logger(AdminReferenceService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly auditLog?: AuditLogService,
  ) {}

  // ======================== CURRENCIES ========================

  private toCurrencyDto(row: {
    code: string;
    name: string;
    symbol: string;
    minorUnit: number;
    isBase: boolean;
    isActive: boolean;
    createdAt: Date;
  }): AdminCurrencyDto {
    return {
      code: row.code,
      name: row.name,
      symbol: row.symbol,
      minor_unit: row.minorUnit,
      is_base: row.isBase,
      is_active: row.isActive,
      created_at: row.createdAt.toISOString(),
    };
  }

  async listCurrencies(query: ReferenceListQuery): Promise<AdminCurrenciesPageDto> {
    const q = query.search?.trim();
    const where: Prisma.CurrencyWhereInput = q
      ? {
          OR: [
            { code: { contains: q, mode: 'insensitive' } },
            { name: { contains: q, mode: 'insensitive' } },
          ],
        }
      : {};
    const skip = (query.page - 1) * query.page_size;
    const [total, rows] = await Promise.all([
      this.prisma.currency.count({ where }),
      this.prisma.currency.findMany({
        where,
        skip,
        take: query.page_size,
        orderBy: [{ isBase: 'desc' }, { code: 'asc' }],
      }),
    ]);
    return {
      items: rows.map((r) => this.toCurrencyDto(r)),
      total,
      page: query.page,
      page_size: query.page_size,
    };
  }

  async createCurrency(rawActorId: string, input: CreateCurrencyInput): Promise<AdminCurrencyDto> {
    const actorUserId = BigInt(rawActorId);
    const isBase = input.is_base ?? false;
    const isActive = isBase ? true : (input.is_active ?? true);

    const created = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.currency.findUnique({ where: { code: input.code } });
      if (existing) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: `Currency "${input.code}" already exists`,
        });
      }

      if (isBase) {
        await tx.currency.updateMany({ where: { isBase: true }, data: { isBase: false } });
      }

      return tx.currency.create({
        data: {
          code: input.code,
          name: input.name,
          symbol: input.symbol,
          minorUnit: input.minor_unit ?? 2,
          isBase,
          isActive,
        },
      });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_CURRENCY_CREATED',
      entityType: 'currency',
      entityId: created.code,
      newValues: { code: created.code, name: created.name, is_base: created.isBase },
    });

    return this.toCurrencyDto(created);
  }

  async updateCurrency(
    rawCode: string,
    rawActorId: string,
    input: UpdateCurrencyInput,
  ): Promise<AdminCurrencyDto> {
    const code = rawCode.trim().toUpperCase();
    const actorUserId = BigInt(rawActorId);

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.currency.findUnique({ where: { code } });
      if (!existing) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: `Currency "${code}" not found`,
        });
      }

      if (existing.isBase && input.is_base === false) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: 'Cannot unset base currency directly; set another currency as base instead',
        });
      }

      const settingBase = input.is_base === true;
      if ((existing.isBase || settingBase) && input.is_active === false) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: 'Base currency must remain active',
        });
      }

      if (settingBase) {
        await tx.currency.updateMany({ where: { isBase: true }, data: { isBase: false } });
      }

      return tx.currency.update({
        where: { code },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.symbol !== undefined ? { symbol: input.symbol } : {}),
          ...(input.minor_unit !== undefined ? { minorUnit: input.minor_unit } : {}),
          ...(settingBase
            ? { isBase: true, isActive: true }
            : input.is_active !== undefined
              ? { isActive: input.is_active }
              : {}),
        },
      });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_CURRENCY_UPDATED',
      entityType: 'currency',
      entityId: updated.code,
      newValues: input,
    });

    return this.toCurrencyDto(updated);
  }

  // ======================== COUNTRIES ========================

  private toCountryDto(row: {
    code: string;
    name: string;
    defaultCurrencyCode: string;
    defaultLocale: string;
    phoneCode: string | null;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
  }): AdminCountryDto {
    return {
      code: row.code,
      name: row.name,
      default_currency_code: row.defaultCurrencyCode,
      default_locale: row.defaultLocale,
      phone_code: row.phoneCode,
      is_active: row.isActive,
      created_at: row.createdAt.toISOString(),
      updated_at: row.updatedAt.toISOString(),
    };
  }

  async listCountries(query: ReferenceListQuery): Promise<AdminCountriesPageDto> {
    const q = query.search?.trim();
    const where: Prisma.CountryWhereInput = q
      ? {
          OR: [
            { code: { contains: q, mode: 'insensitive' } },
            { name: { contains: q, mode: 'insensitive' } },
            { defaultCurrencyCode: { contains: q, mode: 'insensitive' } },
          ],
        }
      : {};
    const skip = (query.page - 1) * query.page_size;
    const [total, rows] = await Promise.all([
      this.prisma.country.count({ where }),
      this.prisma.country.findMany({
        where,
        skip,
        take: query.page_size,
        orderBy: { name: 'asc' },
      }),
    ]);
    return {
      items: rows.map((r) => this.toCountryDto(r)),
      total,
      page: query.page,
      page_size: query.page_size,
    };
  }

  async createCountry(rawActorId: string, input: CreateCountryInput): Promise<AdminCountryDto> {
    const actorUserId = BigInt(rawActorId);

    const created = await this.prisma.$transaction(async (tx) => {
      const [existing, currency, locale] = await Promise.all([
        tx.country.findUnique({ where: { code: input.code } }),
        tx.currency.findUnique({ where: { code: input.default_currency_code } }),
        tx.locale.findUnique({ where: { code: input.default_locale } }),
      ]);

      if (existing) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: `Country "${input.code}" already exists`,
        });
      }
      if (!currency) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: `Unknown default currency "${input.default_currency_code}"`,
        });
      }
      if (!locale) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: `Unknown default locale "${input.default_locale}"`,
        });
      }

      return tx.country.create({
        data: {
          code: input.code,
          name: input.name,
          defaultCurrencyCode: input.default_currency_code,
          defaultLocale: input.default_locale,
          phoneCode: input.phone_code ?? null,
          isActive: input.is_active ?? true,
        },
      });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_COUNTRY_CREATED',
      entityType: 'country',
      entityId: created.code,
      newValues: { code: created.code, name: created.name },
    });

    return this.toCountryDto(created);
  }

  async updateCountry(
    rawCode: string,
    rawActorId: string,
    input: UpdateCountryInput,
  ): Promise<AdminCountryDto> {
    const code = rawCode.trim().toUpperCase();
    const actorUserId = BigInt(rawActorId);

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.country.findUnique({ where: { code } });
      if (!existing) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: `Country "${code}" not found`,
        });
      }

      if (input.default_currency_code) {
        const currency = await tx.currency.findUnique({
          where: { code: input.default_currency_code },
        });
        if (!currency) {
          throw new AppException({
            statusCode: HttpStatus.BAD_REQUEST,
            code: ErrorCode.BAD_REQUEST,
            message: `Unknown default currency "${input.default_currency_code}"`,
          });
        }
      }

      if (input.default_locale) {
        const locale = await tx.locale.findUnique({
          where: { code: input.default_locale },
        });
        if (!locale) {
          throw new AppException({
            statusCode: HttpStatus.BAD_REQUEST,
            code: ErrorCode.BAD_REQUEST,
            message: `Unknown default locale "${input.default_locale}"`,
          });
        }
      }

      return tx.country.update({
        where: { code },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.default_currency_code !== undefined
            ? { defaultCurrencyCode: input.default_currency_code }
            : {}),
          ...(input.default_locale !== undefined ? { defaultLocale: input.default_locale } : {}),
          ...(input.phone_code !== undefined ? { phoneCode: input.phone_code } : {}),
          ...(input.is_active !== undefined ? { isActive: input.is_active } : {}),
        },
      });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_COUNTRY_UPDATED',
      entityType: 'country',
      entityId: updated.code,
      newValues: input,
    });

    return this.toCountryDto(updated);
  }

  // ======================== COUNTRY REGIONS ========================

  private toRegionDto(row: {
    id: bigint;
    countryCode: string;
    code: string;
    name: string;
    kind: string;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
  }): AdminCountryRegionDto {
    return {
      id: row.id.toString(),
      country_code: row.countryCode,
      code: row.code,
      name: row.name,
      kind: row.kind,
      is_active: row.isActive,
      created_at: row.createdAt.toISOString(),
      updated_at: row.updatedAt.toISOString(),
    };
  }

  async listCountryRegions(
    rawCountryCode: string,
    query: ReferenceListQuery,
  ): Promise<AdminCountryRegionsPageDto> {
    const countryCode = rawCountryCode.trim().toUpperCase();
    const country = await this.prisma.country.findUnique({ where: { code: countryCode } });
    if (!country) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: `Country "${countryCode}" not found`,
      });
    }

    const q = query.search?.trim();
    const where: Prisma.CountryRegionWhereInput = {
      countryCode,
      ...(q
        ? {
            OR: [
              { code: { contains: q, mode: 'insensitive' } },
              { name: { contains: q, mode: 'insensitive' } },
              { kind: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const skip = (query.page - 1) * query.page_size;
    const [total, rows] = await Promise.all([
      this.prisma.countryRegion.count({ where }),
      this.prisma.countryRegion.findMany({
        where,
        skip,
        take: query.page_size,
        orderBy: { name: 'asc' },
      }),
    ]);
    return {
      items: rows.map((r) => this.toRegionDto(r)),
      total,
      page: query.page,
      page_size: query.page_size,
    };
  }

  async createCountryRegion(
    rawCountryCode: string,
    rawActorId: string,
    input: CreateCountryRegionInput,
  ): Promise<AdminCountryRegionDto> {
    const countryCode = rawCountryCode.trim().toUpperCase();
    const actorUserId = BigInt(rawActorId);

    const created = await this.prisma.$transaction(async (tx) => {
      const country = await tx.country.findUnique({ where: { code: countryCode } });
      if (!country) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: `Country "${countryCode}" not found`,
        });
      }

      const duplicate = await tx.countryRegion.findUnique({
        where: { countryCode_code: { countryCode, code: input.code } },
      });
      if (duplicate) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: `Region "${input.code}" already exists in "${countryCode}"`,
        });
      }

      return tx.countryRegion.create({
        data: {
          countryCode,
          code: input.code,
          name: input.name,
          kind: input.kind ?? 'state',
          isActive: input.is_active ?? true,
        },
      });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_COUNTRY_REGION_CREATED',
      entityType: 'country_region',
      entityId: created.id.toString(),
      newValues: { country_code: countryCode, code: created.code, name: created.name },
    });

    return this.toRegionDto(created);
  }

  async updateCountryRegion(
    rawCountryCode: string,
    rawRegionId: string,
    rawActorId: string,
    input: UpdateCountryRegionInput,
  ): Promise<AdminCountryRegionDto> {
    const countryCode = rawCountryCode.trim().toUpperCase();
    if (!/^\d+$/.test(rawRegionId)) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Invalid region ID format',
      });
    }
    const regionId = BigInt(rawRegionId);
    const actorUserId = BigInt(rawActorId);

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.countryRegion.findUnique({ where: { id: regionId } });
      if (!existing || existing.countryCode !== countryCode) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Country region not found',
        });
      }

      if (input.code && input.code !== existing.code) {
        const duplicate = await tx.countryRegion.findUnique({
          where: { countryCode_code: { countryCode, code: input.code } },
        });
        if (duplicate) {
          throw new AppException({
            statusCode: HttpStatus.CONFLICT,
            code: ErrorCode.CONFLICT,
            message: `Region "${input.code}" already exists in "${countryCode}"`,
          });
        }
      }

      return tx.countryRegion.update({
        where: { id: regionId },
        data: {
          ...(input.code !== undefined ? { code: input.code } : {}),
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.kind !== undefined ? { kind: input.kind } : {}),
          ...(input.is_active !== undefined ? { isActive: input.is_active } : {}),
        },
      });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_COUNTRY_REGION_UPDATED',
      entityType: 'country_region',
      entityId: rawRegionId,
      newValues: input,
    });

    return this.toRegionDto(updated);
  }

  // ======================== UNITS ========================

  private toUnitDto(row: {
    code: string;
    name: string;
    allowsFraction: boolean;
    createdAt: Date;
  }): AdminUnitDto {
    return {
      code: row.code,
      name: row.name,
      allows_fraction: row.allowsFraction,
      created_at: row.createdAt.toISOString(),
    };
  }

  async listUnits(query: ReferenceListQuery): Promise<AdminUnitsPageDto> {
    const q = query.search?.trim();
    const where: Prisma.UnitWhereInput = q
      ? {
          OR: [
            { code: { contains: q, mode: 'insensitive' } },
            { name: { contains: q, mode: 'insensitive' } },
          ],
        }
      : {};
    const skip = (query.page - 1) * query.page_size;
    const [total, rows] = await Promise.all([
      this.prisma.unit.count({ where }),
      this.prisma.unit.findMany({
        where,
        skip,
        take: query.page_size,
        orderBy: { code: 'asc' },
      }),
    ]);
    return {
      items: rows.map((r) => this.toUnitDto(r)),
      total,
      page: query.page,
      page_size: query.page_size,
    };
  }

  async createUnit(rawActorId: string, input: CreateUnitInput): Promise<AdminUnitDto> {
    const actorUserId = BigInt(rawActorId);

    const created = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.unit.findUnique({ where: { code: input.code } });
      if (existing) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: `Unit "${input.code}" already exists`,
        });
      }

      return tx.unit.create({
        data: {
          code: input.code,
          name: input.name,
          allowsFraction: input.allows_fraction ?? false,
        },
      });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_UNIT_CREATED',
      entityType: 'unit',
      entityId: created.code,
      newValues: {
        code: created.code,
        name: created.name,
        allows_fraction: created.allowsFraction,
      },
    });

    return this.toUnitDto(created);
  }

  async updateUnit(
    rawCode: string,
    rawActorId: string,
    input: UpdateUnitInput,
  ): Promise<AdminUnitDto> {
    const code = rawCode.trim().toLowerCase();
    const actorUserId = BigInt(rawActorId);

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.unit.findUnique({ where: { code } });
      if (!existing) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: `Unit "${code}" not found`,
        });
      }

      return tx.unit.update({
        where: { code },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.allows_fraction !== undefined ? { allowsFraction: input.allows_fraction } : {}),
        },
      });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_UNIT_UPDATED',
      entityType: 'unit',
      entityId: updated.code,
      newValues: input,
    });

    return this.toUnitDto(updated);
  }

  // ======================== DOCUMENT TYPES ========================

  private toDocumentTypeDto(row: {
    code: string;
    name: string;
    appliesTo: string;
    countryCode: string | null;
    isRequired: boolean;
    hasExpiry: boolean;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
  }): AdminDocumentTypeDto {
    return {
      code: row.code,
      name: row.name,
      applies_to: row.appliesTo,
      country_code: row.countryCode,
      is_required: row.isRequired,
      has_expiry: row.hasExpiry,
      is_active: row.isActive,
      created_at: row.createdAt.toISOString(),
      updated_at: row.updatedAt.toISOString(),
    };
  }

  async listDocumentTypes(query: ReferenceListQuery): Promise<AdminDocumentTypesPageDto> {
    const q = query.search?.trim();
    const where: Prisma.DocumentTypeWhereInput = q
      ? {
          OR: [
            { code: { contains: q, mode: 'insensitive' } },
            { name: { contains: q, mode: 'insensitive' } },
            { appliesTo: { contains: q, mode: 'insensitive' } },
          ],
        }
      : {};
    const skip = (query.page - 1) * query.page_size;
    const [total, rows] = await Promise.all([
      this.prisma.documentType.count({ where }),
      this.prisma.documentType.findMany({
        where,
        skip,
        take: query.page_size,
        orderBy: [{ appliesTo: 'asc' }, { code: 'asc' }],
      }),
    ]);
    return {
      items: rows.map((r) => this.toDocumentTypeDto(r)),
      total,
      page: query.page,
      page_size: query.page_size,
    };
  }

  async createDocumentType(
    rawActorId: string,
    input: CreateDocumentTypeInput,
  ): Promise<AdminDocumentTypeDto> {
    const actorUserId = BigInt(rawActorId);

    const created = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.documentType.findUnique({ where: { code: input.code } });
      if (existing) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: `Document type "${input.code}" already exists`,
        });
      }

      if (input.country_code) {
        const country = await tx.country.findUnique({ where: { code: input.country_code } });
        if (!country) {
          throw new AppException({
            statusCode: HttpStatus.BAD_REQUEST,
            code: ErrorCode.BAD_REQUEST,
            message: `Unknown country "${input.country_code}"`,
          });
        }
      }

      return tx.documentType.create({
        data: {
          code: input.code,
          name: input.name,
          appliesTo: input.applies_to,
          countryCode: input.country_code ?? null,
          isRequired: input.is_required ?? false,
          hasExpiry: input.has_expiry ?? false,
          isActive: input.is_active ?? true,
        },
      });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_DOCUMENT_TYPE_CREATED',
      entityType: 'document_type',
      entityId: created.code,
      newValues: { code: created.code, name: created.name, applies_to: created.appliesTo },
    });

    return this.toDocumentTypeDto(created);
  }

  async updateDocumentType(
    rawCode: string,
    rawActorId: string,
    input: UpdateDocumentTypeInput,
  ): Promise<AdminDocumentTypeDto> {
    const code = rawCode.trim().toLowerCase();
    const actorUserId = BigInt(rawActorId);

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.documentType.findUnique({ where: { code } });
      if (!existing) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: `Document type "${code}" not found`,
        });
      }

      if (input.country_code) {
        const country = await tx.country.findUnique({ where: { code: input.country_code } });
        if (!country) {
          throw new AppException({
            statusCode: HttpStatus.BAD_REQUEST,
            code: ErrorCode.BAD_REQUEST,
            message: `Unknown country "${input.country_code}"`,
          });
        }
      }

      return tx.documentType.update({
        where: { code },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.applies_to !== undefined ? { appliesTo: input.applies_to } : {}),
          ...(input.country_code !== undefined ? { countryCode: input.country_code } : {}),
          ...(input.is_required !== undefined ? { isRequired: input.is_required } : {}),
          ...(input.has_expiry !== undefined ? { hasExpiry: input.has_expiry } : {}),
          ...(input.is_active !== undefined ? { isActive: input.is_active } : {}),
        },
      });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_DOCUMENT_TYPE_UPDATED',
      entityType: 'document_type',
      entityId: updated.code,
      newValues: input,
    });

    return this.toDocumentTypeDto(updated);
  }

  // ======================== DELETIONS WITH DEPENDENCY CHECKS ========================

  private throwDependencyConflict(entityLabel: string, deps: Array<[string, number]>): never {
    const active = deps.filter(([, count]) => count > 0).map(([name, count]) => `${count} ${name}`);
    throw new AppException({
      statusCode: HttpStatus.CONFLICT,
      code: ErrorCode.CONFLICT,
      message: `Cannot delete ${entityLabel} because it is referenced by ${active.join(', ')}`,
    });
  }

  async deleteCurrency(rawCode: string, rawActorId: string): Promise<{ message: string }> {
    const code = rawCode.trim().toUpperCase();
    const actorUserId = BigInt(rawActorId);

    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.currency.findUnique({ where: { code } });
      if (!existing) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: `Currency "${code}" not found`,
        });
      }
      if (existing.isBase) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: 'Cannot delete the base currency. Set another base currency first.',
        });
      }

      const [countries, companies, sellers, b2bSellers, payouts, fxBase, fxQuote] =
        await Promise.all([
          tx.country.count({ where: { defaultCurrencyCode: code } }),
          tx.company.count({ where: { defaultCurrencyCode: code } }),
          tx.seller.count({ where: { defaultCurrencyCode: code } }),
          tx.seller.count({ where: { b2bMinOrderCurrencyCode: code } }),
          tx.sellerPayoutMethod.count({ where: { accountCurrencyCode: code } }),
          tx.exchangeRate.count({ where: { baseCurrencyCode: code } }),
          tx.exchangeRate.count({ where: { quoteCurrencyCode: code } }),
        ]);

      const total = countries + companies + sellers + b2bSellers + payouts + fxBase + fxQuote;
      if (total > 0) {
        this.throwDependencyConflict(`currency "${code}"`, [
          ['country(ies)', countries],
          ['company(ies)', companies],
          ['seller(s)', sellers + b2bSellers],
          ['payout method(s)', payouts],
          ['exchange rate(s)', fxBase + fxQuote],
        ]);
      }

      await tx.currency.delete({ where: { code } });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_CURRENCY_DELETED',
      entityType: 'currency',
      entityId: code,
    });
    return { message: 'Currency deleted successfully' };
  }

  async deleteCountry(rawCode: string, rawActorId: string): Promise<{ message: string }> {
    const code = rawCode.trim().toUpperCase();
    const actorUserId = BigInt(rawActorId);

    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.country.findUnique({ where: { code } });
      if (!existing) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: `Country "${code}" not found`,
        });
      }

      const [regions, users, companies, sellers, payouts, docTypes, jurisdictions, taxRates] =
        await Promise.all([
          tx.countryRegion.count({ where: { countryCode: code } }),
          tx.user.count({ where: { OR: [{ countryCode: code }, { phoneCountryCode: code }] } }),
          tx.company.count({ where: { countryCode: code } }),
          tx.seller.count({ where: { countryCode: code } }),
          tx.sellerPayoutMethod.count({ where: { bankCountryCode: code } }),
          tx.documentType.count({ where: { countryCode: code } }),
          tx.taxJurisdiction.count({ where: { countryCode: code } }),
          tx.taxRate.count({ where: { countryCode: code } }),
        ]);

      const total =
        regions + users + companies + sellers + payouts + docTypes + jurisdictions + taxRates;
      if (total > 0) {
        this.throwDependencyConflict(`country "${code}"`, [
          ['region(s)', regions],
          ['user(s)', users],
          ['company(ies)', companies],
          ['seller(s)', sellers],
          ['payout method(s)', payouts],
          ['document type(s)', docTypes],
          ['tax jurisdiction(s)', jurisdictions],
          ['tax rate(s)', taxRates],
        ]);
      }

      await tx.country.delete({ where: { code } });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_COUNTRY_DELETED',
      entityType: 'country',
      entityId: code,
    });
    return { message: 'Country deleted successfully' };
  }

  async deleteCountryRegion(
    rawCountryCode: string,
    rawRegionId: string,
    rawActorId: string,
  ): Promise<{ message: string }> {
    const countryCode = rawCountryCode.trim().toUpperCase();
    if (!/^\d+$/.test(rawRegionId)) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Invalid region ID format',
      });
    }
    const regionId = BigInt(rawRegionId);
    const actorUserId = BigInt(rawActorId);

    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.countryRegion.findUnique({ where: { id: regionId } });
      if (!existing || existing.countryCode !== countryCode) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Country region not found',
        });
      }

      const jurisdictions = await tx.taxJurisdiction.count({ where: { regionId } });
      if (jurisdictions > 0) {
        this.throwDependencyConflict(`region "${existing.code}"`, [
          ['tax jurisdiction(s)', jurisdictions],
        ]);
      }

      await tx.countryRegion.delete({ where: { id: regionId } });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_COUNTRY_REGION_DELETED',
      entityType: 'country_region',
      entityId: rawRegionId,
    });
    return { message: 'Country region deleted successfully' };
  }

  async deleteUnit(rawCode: string, rawActorId: string): Promise<{ message: string }> {
    const code = rawCode.trim().toLowerCase();
    const actorUserId = BigInt(rawActorId);

    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.unit.findUnique({ where: { code } });
      if (!existing) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: `Unit "${code}" not found`,
        });
      }

      await tx.unit.delete({ where: { code } });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_UNIT_DELETED',
      entityType: 'unit',
      entityId: code,
    });
    return { message: 'Unit deleted successfully' };
  }

  async deleteDocumentType(rawCode: string, rawActorId: string): Promise<{ message: string }> {
    const code = rawCode.trim().toLowerCase();
    const actorUserId = BigInt(rawActorId);

    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.documentType.findUnique({ where: { code } });
      if (!existing) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: `Document type "${code}" not found`,
        });
      }

      const documents = await tx.document.count({ where: { documentTypeCode: code } });
      if (documents > 0) {
        this.throwDependencyConflict(`document type "${code}"`, [
          ['uploaded document(s)', documents],
        ]);
      }

      await tx.documentType.delete({ where: { code } });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_DOCUMENT_TYPE_DELETED',
      entityType: 'document_type',
      entityId: code,
    });
    return { message: 'Document type deleted successfully' };
  }
}
