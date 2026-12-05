import { Injectable, Logger } from '@nestjs/common';
import { type Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';

export interface AuditEventInput {
  actorUserId?: bigint | string | null;
  action: string;
  entityType: string;
  entityId: string;
  oldValues?: Prisma.InputJsonValue;
  newValues?: Prisma.InputJsonValue;
  ipAddress?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
}

@Injectable()
export class AuditLogService {
  private readonly logger = new Logger(AuditLogService.name);

  constructor(private readonly prisma: PrismaService) {}

  async record(event: AuditEventInput): Promise<void> {
    try {
      const actorId =
        event.actorUserId === undefined || event.actorUserId === null
          ? null
          : typeof event.actorUserId === 'bigint'
            ? event.actorUserId
            : /^\d+$/.test(event.actorUserId)
              ? BigInt(event.actorUserId)
              : null;

      await this.prisma.auditLog.create({
        data: {
          actorUserId: actorId,
          action: event.action,
          entityType: event.entityType,
          entityId: event.entityId,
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
}
