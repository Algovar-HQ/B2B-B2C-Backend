import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { type Prisma } from '@prisma/client';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { PrismaService } from '../../database/prisma.service';
import {
  type AuditLogDetailDto,
  type AuditLogItemDto,
  type ListAuditLogsQuery,
  type PaginatedAuditLogsDto,
} from './dto/audit-log.dto';

export interface AuditEventInput {
  actorUserId?: bigint | string | null;
  action: string;
  entityType: string;
  entityId: string;
  sellerId?: bigint | string | null;
  companyId?: bigint | string | null;
  oldValues?: Prisma.InputJsonValue;
  newValues?: Prisma.InputJsonValue;
  ipAddress?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
}

type AuditLogWithActor = Prisma.AuditLogGetPayload<{
  include: {
    actor: {
      select: {
        id: true;
        email: true;
        fullName: true;
      };
    };
  };
}>;

@Injectable()
export class AuditLogService {
  private readonly logger = new Logger(AuditLogService.name);

  constructor(private readonly prisma: PrismaService) {}

  private parseOptionalBigInt(value?: bigint | string | null): bigint | null {
    if (value === undefined || value === null) return null;
    if (typeof value === 'bigint') return value;
    return /^\d+$/.test(value) ? BigInt(value) : null;
  }

  private parseRequiredId(rawId: string): bigint {
    if (!/^\d+$/.test(rawId)) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Invalid audit log ID format',
      });
    }
    return BigInt(rawId);
  }

  private toItemDto(row: AuditLogWithActor): AuditLogItemDto {
    return {
      id: row.id.toString(),
      actor_user_id: row.actorUserId ? row.actorUserId.toString() : null,
      actor: row.actor
        ? {
            id: row.actor.id.toString(),
            email: row.actor.email,
            full_name: row.actor.fullName,
          }
        : null,
      action: row.action,
      entity_type: row.entityType,
      entity_id: row.entityId,
      seller_id: row.sellerId ? row.sellerId.toString() : null,
      company_id: row.companyId ? row.companyId.toString() : null,
      ip_address: row.ipAddress ?? null,
      request_id: row.requestId ?? null,
      created_at: row.createdAt.toISOString(),
    };
  }

  private toDetailDto(row: AuditLogWithActor): AuditLogDetailDto {
    return {
      ...this.toItemDto(row),
      old_values: row.oldValues ?? null,
      new_values: row.newValues ?? null,
      user_agent: row.userAgent ?? null,
    };
  }

  async record(event: AuditEventInput): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          actorUserId: this.parseOptionalBigInt(event.actorUserId),
          action: event.action,
          entityType: event.entityType,
          entityId: event.entityId,
          sellerId: this.parseOptionalBigInt(event.sellerId),
          companyId: this.parseOptionalBigInt(event.companyId),
          oldValues: event.oldValues,
          newValues: event.newValues,
          ipAddress: event.ipAddress ?? null,
          userAgent: event.userAgent ?? null,
          requestId: event.requestId ?? null,
        },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown audit error';
      this.logger.warn(`Failed to write audit log (${event.action}): ${message}`);
    }
  }

  async listAuditLogs(query: ListAuditLogsQuery): Promise<PaginatedAuditLogsDto> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 25;
    const skip = (page - 1) * limit;

    const conditions: Prisma.AuditLogWhereInput[] = [];

    if (query.actor_user_id) {
      conditions.push({ actorUserId: BigInt(query.actor_user_id) });
    }
    if (query.action) {
      conditions.push({ action: { contains: query.action, mode: 'insensitive' } });
    }
    if (query.entity_type) {
      conditions.push({ entityType: { equals: query.entity_type, mode: 'insensitive' } });
    }
    if (query.entity_id) {
      conditions.push({ entityId: query.entity_id });
    }
    if (query.seller_id) {
      conditions.push({ sellerId: BigInt(query.seller_id) });
    }
    if (query.company_id) {
      conditions.push({ companyId: BigInt(query.company_id) });
    }
    if (query.request_id) {
      conditions.push({ requestId: query.request_id });
    }
    if (query.from || query.to) {
      const createdAtFilter: Prisma.DateTimeFilter = {};
      if (query.from) createdAtFilter.gte = new Date(query.from);
      if (query.to) createdAtFilter.lte = new Date(query.to);
      conditions.push({ createdAt: createdAtFilter });
    }
    if (query.search) {
      conditions.push({
        OR: [
          { action: { contains: query.search, mode: 'insensitive' } },
          { entityType: { contains: query.search, mode: 'insensitive' } },
          { entityId: { contains: query.search, mode: 'insensitive' } },
          { requestId: { contains: query.search, mode: 'insensitive' } },
          { actor: { email: { contains: query.search, mode: 'insensitive' } } },
          { actor: { fullName: { contains: query.search, mode: 'insensitive' } } },
        ],
      });
    }

    const where: Prisma.AuditLogWhereInput = conditions.length > 0 ? { AND: conditions } : {};

    const [rows, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: {
          actor: {
            select: {
              id: true,
              email: true,
              fullName: true,
            },
          },
        },
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    return {
      items: rows.map((row) => this.toItemDto(row)),
      meta: {
        page,
        limit,
        total,
        total_pages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  async getAuditLog(rawId: string): Promise<AuditLogDetailDto> {
    const id = this.parseRequiredId(rawId);
    const row = await this.prisma.auditLog.findUnique({
      where: { id },
      include: {
        actor: {
          select: {
            id: true,
            email: true,
            fullName: true,
          },
        },
      },
    });

    if (!row) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        code: ErrorCode.NOT_FOUND,
        message: 'Audit log entry not found',
      });
    }

    return this.toDetailDto(row);
  }
}
