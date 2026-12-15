import { HttpStatus, Injectable, Logger, Optional } from '@nestjs/common';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { PrismaService } from '../../database/prisma.service';
import { AuditLogService } from '../audit/audit-log.service';
import {
  type AdminLocaleDto,
  type CreateAdminLocaleInput,
  type DeleteLocaleResponseDto,
  type UpdateAdminLocaleInput,
} from './dto/admin-locales.dto';

@Injectable()
export class AdminLocalesService {
  private readonly logger = new Logger(AdminLocalesService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly auditLog?: AuditLogService,
  ) {}

  private toDto(locale: {
    code: string;
    name: string;
    isActive: boolean;
    isDefault: boolean;
    createdAt: Date;
    updatedAt: Date;
  }): AdminLocaleDto {
    return {
      code: locale.code,
      name: locale.name,
      is_active: locale.isActive,
      is_default: locale.isDefault,
      created_at: locale.createdAt.toISOString(),
      updated_at: locale.updatedAt.toISOString(),
    };
  }

  async listLocales(): Promise<AdminLocaleDto[]> {
    const locales = await this.prisma.locale.findMany({
      orderBy: [{ isDefault: 'desc' }, { code: 'asc' }],
    });
    return locales.map((loc) => this.toDto(loc));
  }

  async createLocale(rawActorId: string, input: CreateAdminLocaleInput): Promise<AdminLocaleDto> {
    const actorUserId = BigInt(rawActorId);
    const isDefault = input.is_default ?? false;
    const isActive = isDefault ? true : (input.is_active ?? true);

    const created = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.locale.findUnique({
        where: { code: input.code },
      });

      if (existing) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: `Language "${input.code}" already exists`,
        });
      }

      if (isDefault) {
        await tx.locale.updateMany({
          where: { isDefault: true },
          data: { isDefault: false },
        });
      }

      return tx.locale.create({
        data: {
          code: input.code,
          name: input.name,
          isActive,
          isDefault,
        },
      });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_LOCALE_CREATED',
      entityType: 'locale',
      entityId: created.code,
      newValues: {
        code: created.code,
        name: created.name,
        is_active: created.isActive,
        is_default: created.isDefault,
      },
    });

    this.logger.log(`Created locale "${created.code}" by user ${rawActorId}`);
    return this.toDto(created);
  }

  async updateLocale(
    rawCode: string,
    rawActorId: string,
    input: UpdateAdminLocaleInput,
  ): Promise<AdminLocaleDto> {
    const code = rawCode.trim();
    const actorUserId = BigInt(rawActorId);

    const { previous, updated } = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.locale.findUnique({
        where: { code },
      });

      if (!existing) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: `Language "${code}" not found`,
        });
      }

      const settingDefault = input.is_default === true;
      const unsettingDefault = existing.isDefault && input.is_default === false;

      if (unsettingDefault) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message:
            'Cannot unset default language directly; set another language as default instead',
        });
      }

      if ((existing.isDefault || settingDefault) && input.is_active === false) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: 'Default language must remain active. Set another default language first.',
        });
      }

      if (settingDefault) {
        await tx.locale.updateMany({
          where: { isDefault: true },
          data: { isDefault: false },
        });
      }

      const nextCode = input.code && input.code !== code ? input.code : undefined;
      if (nextCode) {
        const duplicate = await tx.locale.findUnique({ where: { code: nextCode } });
        if (duplicate) {
          throw new AppException({
            statusCode: HttpStatus.CONFLICT,
            code: ErrorCode.CONFLICT,
            message: `Language "${nextCode}" already exists`,
          });
        }

        const [usersCount, countriesCount, companiesCount, sellersCount] = await Promise.all([
          tx.user.count({ where: { locale: code } }),
          tx.country.count({ where: { defaultLocale: code } }),
          tx.company.count({ where: { defaultLocale: code } }),
          tx.seller.count({ where: { defaultLocale: code } }),
        ]);

        if (usersCount + countriesCount + companiesCount + sellersCount > 0) {
          throw new AppException({
            statusCode: HttpStatus.CONFLICT,
            code: ErrorCode.CONFLICT,
            message: 'Cannot change language code while it is referenced by existing records',
          });
        }
      }

      const saved = await tx.locale.update({
        where: { code },
        data: {
          ...(nextCode ? { code: nextCode } : {}),
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(settingDefault
            ? { isDefault: true, isActive: true }
            : input.is_active !== undefined
              ? { isActive: input.is_active }
              : {}),
        },
      });

      return { previous: existing, updated: saved };
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_LOCALE_UPDATED',
      entityType: 'locale',
      entityId: updated.code,
      oldValues: {
        name: previous.name,
        is_active: previous.isActive,
        is_default: previous.isDefault,
      },
      newValues: {
        name: updated.name,
        is_active: updated.isActive,
        is_default: updated.isDefault,
      },
    });

    this.logger.log(`Updated locale "${updated.code}" by user ${rawActorId}`);
    return this.toDto(updated);
  }

  async deleteLocale(rawCode: string, rawActorId: string): Promise<DeleteLocaleResponseDto> {
    const code = rawCode.trim();
    const actorUserId = BigInt(rawActorId);

    const deleted = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.locale.findUnique({
        where: { code },
      });

      if (!existing) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: `Language "${code}" not found`,
        });
      }

      if (existing.isDefault) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: 'Cannot delete the default language. Set another language as default first.',
        });
      }

      const [
        usersCount,
        countriesCount,
        companiesCount,
        sellersCount,
        translationsCount,
        templatesCount,
      ] = await Promise.all([
        tx.user.count({ where: { locale: code } }),
        tx.country.count({ where: { defaultLocale: code } }),
        tx.company.count({ where: { defaultLocale: code } }),
        tx.seller.count({ where: { defaultLocale: code } }),
        tx.translation.count({ where: { locale: code } }),
        tx.notificationTemplate.count({ where: { locale: code } }),
      ]);

      if (
        usersCount +
          countriesCount +
          companiesCount +
          sellersCount +
          translationsCount +
          templatesCount >
        0
      ) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message:
            'Cannot delete language while it is referenced by users, countries, companies, sellers, translations, or notification templates',
        });
      }

      await tx.locale.delete({ where: { code } });
      return existing;
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_LOCALE_DELETED',
      entityType: 'locale',
      entityId: deleted.code,
      oldValues: {
        code: deleted.code,
        name: deleted.name,
      },
    });

    this.logger.log(`Deleted locale "${deleted.code}" by user ${rawActorId}`);
    return { message: 'Language removed successfully' };
  }
}
