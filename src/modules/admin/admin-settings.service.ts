import { HttpStatus, Injectable, Logger, Optional } from '@nestjs/common';
import { type Prisma } from '@prisma/client';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { PrismaService } from '../../database/prisma.service';
import { AuditLogService } from '../audit/audit-log.service';
import {
  type BulkUpdatePlatformSettingsInput,
  DEFAULT_PLATFORM_SETTINGS,
  PLATFORM_SETTING_KEYS,
  type PlatformSettingDto,
  type PlatformSettingKey,
  platformSettingKeySchema,
  SETTING_VALUE_SCHEMAS,
  type UpsertPlatformSettingInput,
} from './dto/admin-settings.dto';

@Injectable()
export class AdminSettingsService {
  private readonly logger = new Logger(AdminSettingsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly auditLog?: AuditLogService,
  ) {}

  private parseSettingKey(rawKey: string): PlatformSettingKey {
    const parsed = platformSettingKeySchema.safeParse(rawKey);
    if (!parsed.success) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: `Unknown platform setting key "${rawKey}"`,
      });
    }
    return parsed.data;
  }

  private validateSettingValue(
    key: PlatformSettingKey,
    rawValue: Record<string, unknown>,
  ): Record<string, unknown> {
    const schema = SETTING_VALUE_SCHEMAS[key];
    const parsed = schema.safeParse(rawValue);
    if (!parsed.success) {
      const details = parsed.error.issues.map((issue) => ({
        field: issue.path.join('.') || key,
        message: issue.message,
      }));
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: `Invalid value for setting "${key}"`,
        details,
      });
    }
    return parsed.data as Record<string, unknown>;
  }

  private toDto(
    key: PlatformSettingKey,
    row?: {
      key: string;
      value: Prisma.JsonValue;
      description: string | null;
      updatedByUserId: bigint | null;
      updatedAt: Date;
    } | null,
  ): PlatformSettingDto {
    if (row) {
      return {
        key,
        value: (row.value as Record<string, unknown>) ?? DEFAULT_PLATFORM_SETTINGS[key].value,
        description: row.description ?? DEFAULT_PLATFORM_SETTINGS[key].description,
        updated_by_user_id: row.updatedByUserId ? row.updatedByUserId.toString() : null,
        updated_at: row.updatedAt.toISOString(),
      };
    }

    const fallback = DEFAULT_PLATFORM_SETTINGS[key];
    return {
      key,
      value: fallback.value,
      description: fallback.description,
      updated_by_user_id: null,
      updated_at: new Date(0).toISOString(),
    };
  }

  async listSettings(): Promise<PlatformSettingDto[]> {
    const rows = await this.prisma.platformSetting.findMany({
      orderBy: { key: 'asc' },
    });
    const byKey = new Map(rows.map((row) => [row.key, row]));

    return PLATFORM_SETTING_KEYS.map((key) => this.toDto(key, byKey.get(key) ?? null));
  }

  async getSetting(rawKey: string): Promise<PlatformSettingDto> {
    const key = this.parseSettingKey(rawKey);
    const row = await this.prisma.platformSetting.findUnique({
      where: { key },
    });

    return this.toDto(key, row);
  }

  async upsertSetting(
    rawKey: string,
    rawActorId: string,
    input: UpsertPlatformSettingInput,
  ): Promise<PlatformSettingDto> {
    const key = this.parseSettingKey(rawKey);
    const validatedValue = this.validateSettingValue(key, input.value);
    const actorUserId = BigInt(rawActorId);

    const { previous, updated } = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.platformSetting.findUnique({
        where: { key },
      });

      const saved = await tx.platformSetting.upsert({
        where: { key },
        update: {
          value: validatedValue as Prisma.InputJsonValue,
          ...(input.description !== undefined ? { description: input.description } : {}),
          updatedByUserId: actorUserId,
        },
        create: {
          key,
          value: validatedValue as Prisma.InputJsonValue,
          description: input.description ?? DEFAULT_PLATFORM_SETTINGS[key].description,
          updatedByUserId: actorUserId,
        },
      });

      return { previous: existing, updated: saved };
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_SETTING_UPDATED',
      entityType: 'platform_setting',
      entityId: key,
      oldValues: previous
        ? (previous.value as Prisma.InputJsonValue)
        : (DEFAULT_PLATFORM_SETTINGS[key].value as Prisma.InputJsonValue),
      newValues: updated.value as Prisma.InputJsonValue,
    });

    this.logger.log(`Updated platform setting "${key}" by user ${rawActorId}`);
    return this.toDto(key, updated);
  }

  async bulkUpdateSettings(
    rawActorId: string,
    input: BulkUpdatePlatformSettingsInput,
  ): Promise<PlatformSettingDto[]> {
    const actorUserId = BigInt(rawActorId);
    const validatedItems = input.settings.map((item) => ({
      key: item.key,
      value: this.validateSettingValue(item.key, item.value),
      description: item.description,
    }));

    const changes = await this.prisma.$transaction(async (tx) => {
      const results: Array<{
        key: PlatformSettingKey;
        previousValue: Prisma.InputJsonValue;
        saved: {
          key: string;
          value: Prisma.JsonValue;
          description: string | null;
          updatedByUserId: bigint | null;
          updatedAt: Date;
        };
      }> = [];

      for (const item of validatedItems) {
        const existing = await tx.platformSetting.findUnique({
          where: { key: item.key },
        });
        const saved = await tx.platformSetting.upsert({
          where: { key: item.key },
          update: {
            value: item.value as Prisma.InputJsonValue,
            ...(item.description !== undefined ? { description: item.description } : {}),
            updatedByUserId: actorUserId,
          },
          create: {
            key: item.key,
            value: item.value as Prisma.InputJsonValue,
            description: item.description ?? DEFAULT_PLATFORM_SETTINGS[item.key].description,
            updatedByUserId: actorUserId,
          },
        });
        results.push({
          key: item.key,
          previousValue: existing
            ? (existing.value as Prisma.InputJsonValue)
            : (DEFAULT_PLATFORM_SETTINGS[item.key].value as Prisma.InputJsonValue),
          saved,
        });
      }

      return results;
    });

    if (this.auditLog) {
      const auditLog = this.auditLog;
      await Promise.all(
        changes.map((entry) =>
          auditLog.record({
            actorUserId,
            action: 'ADMIN_SETTING_UPDATED',
            entityType: 'platform_setting',
            entityId: entry.key,
            oldValues: entry.previousValue,
            newValues: entry.saved.value as Prisma.InputJsonValue,
          }),
        ),
      );
    }

    this.logger.log(`Bulk-updated ${changes.length} platform settings by user ${rawActorId}`);
    return changes.map((entry) => this.toDto(entry.key, entry.saved));
  }
}
