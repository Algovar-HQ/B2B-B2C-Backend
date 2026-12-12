import { jest } from '@jest/globals';
import { HttpStatus } from '@nestjs/common';
import { type PrismaService } from '../../database/prisma.service';
import { AuditLogService } from './audit-log.service';

describe('AuditLogService', () => {
  let service: AuditLogService;
  let prismaMock: {
    auditLog: {
      create: jest.Mock;
      findMany: jest.Mock;
      count: jest.Mock;
      findUnique: jest.Mock;
    };
  };

  beforeEach(() => {
    prismaMock = {
      auditLog: {
        create: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        findUnique: jest.fn(),
      },
    };
    service = new AuditLogService(prismaMock as unknown as PrismaService);
  });

  it('lists paginated audit logs with snake_case fields', async () => {
    const createdAt = new Date('2026-12-12T10:00:00.000Z');
    prismaMock.auditLog.findMany.mockResolvedValue([
      {
        id: 101n,
        actorUserId: 1n,
        actor: {
          id: 1n,
          email: 'admin@gmail.com',
          fullName: 'Platform Super Admin',
        },
        action: 'ADMIN_ROLE_CREATED',
        entityType: 'role',
        entityId: '5',
        sellerId: null,
        companyId: null,
        ipAddress: '127.0.0.1',
        requestId: 'req-abc',
        createdAt,
      },
    ] as never);
    prismaMock.auditLog.count.mockResolvedValue(1 as never);

    const result = await service.listAuditLogs({ page: 1, limit: 25, action: 'ROLE' });

    expect(result).toEqual({
      items: [
        {
          id: '101',
          actor_user_id: '1',
          actor: {
            id: '1',
            email: 'admin@gmail.com',
            full_name: 'Platform Super Admin',
          },
          action: 'ADMIN_ROLE_CREATED',
          entity_type: 'role',
          entity_id: '5',
          seller_id: null,
          company_id: null,
          ip_address: '127.0.0.1',
          request_id: 'req-abc',
          created_at: '2026-12-12T10:00:00.000Z',
        },
      ],
      meta: {
        page: 1,
        limit: 25,
        total: 1,
        total_pages: 1,
      },
    });
  });

  it('returns detail DTO including old_values, new_values, and user_agent', async () => {
    const createdAt = new Date('2026-12-12T10:00:00.000Z');
    prismaMock.auditLog.findUnique.mockResolvedValue({
      id: 101n,
      actorUserId: 1n,
      actor: { id: 1n, email: 'admin@gmail.com', fullName: 'Platform Super Admin' },
      action: 'USER_STATUS_UPDATED',
      entityType: 'user',
      entityId: '42',
      sellerId: null,
      companyId: null,
      oldValues: { status: 'active' },
      newValues: { status: 'suspended' },
      ipAddress: '127.0.0.1',
      userAgent: 'Jest/Supertest',
      requestId: 'req-xyz',
      createdAt,
    } as never);

    const detail = await service.getAuditLog('101');

    expect(detail.old_values).toEqual({ status: 'active' });
    expect(detail.new_values).toEqual({ status: 'suspended' });
    expect(detail.user_agent).toBe('Jest/Supertest');
  });

  it('throws 404 when audit log entry does not exist', async () => {
    prismaMock.auditLog.findUnique.mockResolvedValue(null as never);

    let caught: unknown;
    try {
      await service.getAuditLog('9999');
    } catch (error) {
      caught = error;
    }

    expect((caught as { getStatus: () => number }).getStatus()).toBe(HttpStatus.NOT_FOUND);
  });

  it('throws 400 on invalid non-numeric audit log ID', async () => {
    let caught: unknown;
    try {
      await service.getAuditLog('not-a-number');
    } catch (error) {
      caught = error;
    }

    expect((caught as { getStatus: () => number }).getStatus()).toBe(HttpStatus.BAD_REQUEST);
  });
});
