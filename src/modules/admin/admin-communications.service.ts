import { HttpStatus, Injectable, Logger, Optional } from '@nestjs/common';
import { type Prisma } from '@prisma/client';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { PrismaService } from '../../database/prisma.service';
import { AuditLogService } from '../audit/audit-log.service';
import { EmailService } from '../notifications/email.service';
import {
  type AdminNotificationTemplateDto,
  type AdminNotificationTemplatesPageDto,
  type AdminNotificationTemplatesQuery,
  type AdminTranslationDto,
  type AdminTranslationsPageDto,
  type AdminTranslationsQuery,
  type CreateNotificationTemplateInput,
  type PreviewNotificationTemplateInput,
  type PreviewNotificationTemplateResponseDto,
  type UpdateNotificationTemplateInput,
  type UpsertTranslationInput,
} from './dto/admin-communications.dto';

@Injectable()
export class AdminCommunicationsService {
  private readonly logger = new Logger(AdminCommunicationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly auditLog?: AuditLogService,
    @Optional() private readonly emailService?: EmailService,
  ) {}

  private parseId(raw: string, entity: string): bigint {
    if (!/^\d+$/.test(raw)) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: `Invalid ${entity} id "${raw}"`,
      });
    }
    return BigInt(raw);
  }

  // ======================== ENTITY TRANSLATIONS ========================

  private toTranslationDto(row: {
    id: bigint;
    entityType: string;
    entityId: bigint;
    locale: string;
    field: string;
    value: string;
    createdAt: Date;
    updatedAt: Date;
    localeRef?: { name: string };
  }): AdminTranslationDto {
    return {
      id: row.id.toString(),
      entity_type: row.entityType,
      entity_id: row.entityId.toString(),
      locale: row.locale,
      locale_name: row.localeRef?.name ?? row.locale,
      field: row.field,
      value: row.value,
      created_at: row.createdAt.toISOString(),
      updated_at: row.updatedAt.toISOString(),
    };
  }

  async listTranslations(query: AdminTranslationsQuery): Promise<AdminTranslationsPageDto> {
    const where: Prisma.TranslationWhereInput = {};
    if (query.entity_type) where.entityType = query.entity_type;
    if (query.entity_id) where.entityId = BigInt(query.entity_id);
    if (query.locale) where.locale = query.locale;
    if (query.field) where.field = query.field;
    if (query.search) {
      const q = query.search;
      where.OR = [
        { entityType: { contains: q, mode: 'insensitive' } },
        { field: { contains: q, mode: 'insensitive' } },
        { value: { contains: q, mode: 'insensitive' } },
      ];
    }

    const skip = (query.page - 1) * query.page_size;
    const [total, rows] = await Promise.all([
      this.prisma.translation.count({ where }),
      this.prisma.translation.findMany({
        where,
        skip,
        take: query.page_size,
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        include: { localeRef: { select: { name: true } } },
      }),
    ]);

    return {
      items: rows.map((r) => this.toTranslationDto(r)),
      total,
      page: query.page,
      page_size: query.page_size,
    };
  }

  async upsertTranslation(
    rawActorId: string,
    input: UpsertTranslationInput,
  ): Promise<AdminTranslationDto> {
    const actorUserId = BigInt(rawActorId);
    const entityId = BigInt(input.entity_id);

    const saved = await this.prisma.$transaction(async (tx) => {
      const locale = await tx.locale.findUnique({ where: { code: input.locale } });
      if (!locale) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: `Unknown language "${input.locale}". Add it in Multi-Language first.`,
        });
      }

      return tx.translation.upsert({
        where: {
          entityType_entityId_locale_field: {
            entityType: input.entity_type,
            entityId,
            locale: input.locale,
            field: input.field,
          },
        },
        update: { value: input.value },
        create: {
          entityType: input.entity_type,
          entityId,
          locale: input.locale,
          field: input.field,
          value: input.value,
        },
        include: { localeRef: { select: { name: true } } },
      });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_TRANSLATION_UPSERTED',
      entityType: 'translation',
      entityId: saved.id.toString(),
      newValues: {
        entity_type: saved.entityType,
        entity_id: saved.entityId.toString(),
        locale: saved.locale,
        field: saved.field,
      },
    });

    return this.toTranslationDto(saved);
  }

  async deleteTranslation(rawId: string, rawActorId: string): Promise<{ message: string }> {
    const id = this.parseId(rawId, 'translation');
    const actorUserId = BigInt(rawActorId);

    const existing = await this.prisma.$transaction(async (tx) => {
      const found = await tx.translation.findUnique({ where: { id } });
      if (!found) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Translation not found',
        });
      }
      await tx.translation.delete({ where: { id } });
      return found;
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_TRANSLATION_DELETED',
      entityType: 'translation',
      entityId: id.toString(),
      oldValues: {
        entity_type: existing.entityType,
        entity_id: existing.entityId.toString(),
        locale: existing.locale,
        field: existing.field,
      },
    });

    return { message: 'Translation deleted successfully' };
  }

  // ======================== NOTIFICATION TEMPLATES ========================

  private toTemplateDto(row: {
    id: bigint;
    code: string;
    channel: string;
    locale: string;
    subject: string | null;
    body: string;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
    localeRef?: { name: string };
  }): AdminNotificationTemplateDto {
    return {
      id: row.id.toString(),
      code: row.code,
      channel: row.channel,
      locale: row.locale,
      locale_name: row.localeRef?.name ?? row.locale,
      subject: row.subject,
      body: row.body,
      is_active: row.isActive,
      created_at: row.createdAt.toISOString(),
      updated_at: row.updatedAt.toISOString(),
    };
  }

  async listNotificationTemplates(
    query: AdminNotificationTemplatesQuery,
  ): Promise<AdminNotificationTemplatesPageDto> {
    const where: Prisma.NotificationTemplateWhereInput = {};
    if (query.channel) where.channel = query.channel;
    if (query.locale) where.locale = query.locale;
    if (query.is_active !== undefined) where.isActive = query.is_active === 'true';
    if (query.search) {
      const q = query.search;
      where.OR = [
        { code: { contains: q, mode: 'insensitive' } },
        { subject: { contains: q, mode: 'insensitive' } },
        { body: { contains: q, mode: 'insensitive' } },
      ];
    }

    const skip = (query.page - 1) * query.page_size;
    const [total, rows] = await Promise.all([
      this.prisma.notificationTemplate.count({ where }),
      this.prisma.notificationTemplate.findMany({
        where,
        skip,
        take: query.page_size,
        orderBy: [{ code: 'asc' }, { channel: 'asc' }, { locale: 'asc' }],
        include: { localeRef: { select: { name: true } } },
      }),
    ]);

    return {
      items: rows.map((r) => this.toTemplateDto(r)),
      total,
      page: query.page,
      page_size: query.page_size,
    };
  }

  async createNotificationTemplate(
    rawActorId: string,
    input: CreateNotificationTemplateInput,
  ): Promise<AdminNotificationTemplateDto> {
    const actorUserId = BigInt(rawActorId);

    const created = await this.prisma.$transaction(async (tx) => {
      const locale = await tx.locale.findUnique({ where: { code: input.locale } });
      if (!locale) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          code: ErrorCode.BAD_REQUEST,
          message: `Unknown language "${input.locale}". Add it in Multi-Language first.`,
        });
      }

      const dup = await tx.notificationTemplate.findUnique({
        where: {
          code_channel_locale: {
            code: input.code,
            channel: input.channel,
            locale: input.locale,
          },
        },
      });
      if (dup) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: `Template "${input.code}" (${input.channel} / ${input.locale}) already exists`,
        });
      }

      return tx.notificationTemplate.create({
        data: {
          code: input.code,
          channel: input.channel,
          locale: input.locale,
          subject: input.subject ?? null,
          body: input.body,
          isActive: input.is_active ?? true,
        },
        include: { localeRef: { select: { name: true } } },
      });
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_NOTIFICATION_TEMPLATE_CREATED',
      entityType: 'notification_template',
      entityId: created.id.toString(),
      newValues: { code: created.code, channel: created.channel, locale: created.locale },
    });

    return this.toTemplateDto(created);
  }

  async updateNotificationTemplate(
    rawId: string,
    rawActorId: string,
    input: UpdateNotificationTemplateInput,
  ): Promise<AdminNotificationTemplateDto> {
    const id = this.parseId(rawId, 'notification template');
    const actorUserId = BigInt(rawActorId);

    const { existing, updated } = await this.prisma.$transaction(async (tx) => {
      const found = await tx.notificationTemplate.findUnique({ where: { id } });
      if (!found) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Notification template not found',
        });
      }

      const saved = await tx.notificationTemplate.update({
        where: { id },
        data: {
          ...(input.subject !== undefined ? { subject: input.subject } : {}),
          ...(input.body !== undefined ? { body: input.body } : {}),
          ...(input.is_active !== undefined ? { isActive: input.is_active } : {}),
        },
        include: { localeRef: { select: { name: true } } },
      });

      return { existing: found, updated: saved };
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_NOTIFICATION_TEMPLATE_UPDATED',
      entityType: 'notification_template',
      entityId: id.toString(),
      oldValues: { subject: existing.subject, is_active: existing.isActive },
      newValues: { subject: updated.subject, is_active: updated.isActive },
    });

    return this.toTemplateDto(updated);
  }

  async deleteNotificationTemplate(
    rawId: string,
    rawActorId: string,
  ): Promise<{ message: string }> {
    const id = this.parseId(rawId, 'notification template');
    const actorUserId = BigInt(rawActorId);

    const existing = await this.prisma.$transaction(async (tx) => {
      const found = await tx.notificationTemplate.findUnique({ where: { id } });
      if (!found) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          code: ErrorCode.NOT_FOUND,
          message: 'Notification template not found',
        });
      }
      await tx.notificationTemplate.delete({ where: { id } });
      return found;
    });

    await this.auditLog?.record({
      actorUserId,
      action: 'ADMIN_NOTIFICATION_TEMPLATE_DELETED',
      entityType: 'notification_template',
      entityId: id.toString(),
      oldValues: { code: existing.code, channel: existing.channel, locale: existing.locale },
    });

    return { message: 'Notification template deleted successfully' };
  }

  private renderTemplateText(
    template: string,
    variables: Record<string, string>,
    missing: Set<string>,
  ): string {
    return template.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_match, key: string) => {
      if (Object.prototype.hasOwnProperty.call(variables, key)) {
        return variables[key];
      }
      missing.add(key);
      return `{{${key}}}`;
    });
  }

  async previewNotificationTemplate(
    rawId: string,
    input: PreviewNotificationTemplateInput,
  ): Promise<PreviewNotificationTemplateResponseDto> {
    const id = this.parseId(rawId, 'notification template');
    const tpl = await this.prisma.notificationTemplate.findUnique({ where: { id } });
    if (!tpl) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Notification template not found',
      });
    }

    const missing = new Set<string>();
    const renderedSubject = tpl.subject
      ? this.renderTemplateText(tpl.subject, input.variables, missing)
      : null;
    const renderedBody = this.renderTemplateText(tpl.body, input.variables, missing);

    let testEmailSent = false;
    if (input.test_email && tpl.channel === 'email' && this.emailService) {
      await this.emailService.sendMail({
        to: input.test_email,
        subject: renderedSubject ?? `[Preview] ${tpl.code}`,
        html: renderedBody.replace(/\n/g, '<br />'),
        text: renderedBody,
      });
      testEmailSent = true;
      this.logger.log(`Sent test preview for template "${tpl.code}" to ${input.test_email}`);
    }

    return {
      subject: renderedSubject,
      body: renderedBody,
      missing_variables: Array.from(missing),
      test_email_sent: testEmailSent,
    };
  }
}
