import { jest } from '@jest/globals';
import { HttpStatus } from '@nestjs/common';
import { type PrismaService } from '../../database/prisma.service';
import { type AuthCacheService } from '../../redis/auth-cache.service';
import { type AuditLogService } from '../audit/audit-log.service';
import { AdminRolesService } from './admin-roles.service';

describe('AdminRolesService', () => {
  let service: AdminRolesService;
  let prismaMock: {
    permission: { findMany: jest.Mock };
    role: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      findUniqueOrThrow: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
    };
    rolePermission: { deleteMany: jest.Mock; createMany: jest.Mock };
    userRole: { findMany: jest.Mock; count: jest.Mock };
    platformStaff: { findMany: jest.Mock; count: jest.Mock };
    sellerMember: { count: jest.Mock };
    invitation: { count: jest.Mock };
    $transaction: jest.Mock;
  };
  let authCacheMock: { invalidateUser: jest.Mock };
  let auditLogMock: { record: jest.Mock };

  beforeEach(() => {
    prismaMock = {
      permission: {
        findMany: jest.fn(),
      },
      role: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        findUniqueOrThrow: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      rolePermission: {
        deleteMany: jest.fn(() => Promise.resolve({ count: 0 })),
        createMany: jest.fn(() => Promise.resolve({ count: 1 })),
      },
      userRole: {
        findMany: jest.fn(() => Promise.resolve([])),
        count: jest.fn(() => Promise.resolve(0)),
      },
      platformStaff: {
        findMany: jest.fn(() => Promise.resolve([])),
        count: jest.fn(() => Promise.resolve(0)),
      },
      sellerMember: {
        count: jest.fn(() => Promise.resolve(0)),
      },
      invitation: {
        count: jest.fn(() => Promise.resolve(0)),
      },
      $transaction: jest.fn((cb: unknown) => (cb as (tx: unknown) => Promise<unknown>)(prismaMock)),
    };

    authCacheMock = {
      invalidateUser: jest.fn(() => Promise.resolve()),
    };
    auditLogMock = {
      record: jest.fn(() => Promise.resolve()),
    };

    service = new AdminRolesService(
      prismaMock as unknown as PrismaService,
      authCacheMock as unknown as AuthCacheService,
      auditLogMock as unknown as AuditLogService,
    );
  });

  it('lists permissions ordered by code', async () => {
    prismaMock.permission.findMany.mockResolvedValue([
      {
        id: 1n,
        code: 'users:read',
        description: 'Read users',
        allowedScopes: ['platform'],
        createdAt: new Date('2026-12-01T00:00:00.000Z'),
      },
    ] as never);

    const result = await service.listPermissions({ scope: 'platform' });
    expect(result).toEqual([
      {
        id: '1',
        code: 'users:read',
        description: 'Read users',
        allowed_scopes: ['platform'],
        created_at: '2026-12-01T00:00:00.000Z',
      },
    ]);
  });

  it('creates a custom role with validated permissions and records audit log', async () => {
    prismaMock.role.findUnique.mockResolvedValue(null as never);
    prismaMock.permission.findMany.mockResolvedValue([
      {
        id: 10n,
        code: 'users:read',
        description: 'Read users',
        allowedScopes: ['platform'],
      },
    ] as never);
    prismaMock.role.create.mockResolvedValue({ id: 5n } as never);
    prismaMock.role.findUniqueOrThrow.mockResolvedValue({
      id: 5n,
      scope: 'platform',
      code: 'support_lead',
      name: 'Support Lead',
      description: 'Support queue lead',
      isSystem: false,
      createdAt: new Date('2026-12-01T00:00:00.000Z'),
      updatedAt: new Date('2026-12-01T00:00:00.000Z'),
      rolePermissions: [{ permission: { code: 'users:read' } }],
    } as never);

    const created = await service.createRole('1', {
      scope: 'platform',
      code: 'support_lead',
      name: 'Support Lead',
      description: 'Support queue lead',
      permission_codes: ['users:read'],
    });

    expect(created.id).toBe('5');
    expect(created.is_system).toBe(false);
    expect(created.permissions).toEqual(['users:read']);
    expect(auditLogMock.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'ADMIN_ROLE_CREATED',
        entityType: 'role',
        entityId: '5',
      }),
    );
  });

  it('prevents deleting system roles', async () => {
    prismaMock.role.findUnique.mockResolvedValue({
      id: 1n,
      scope: 'platform',
      code: 'super_admin',
      name: 'Super Admin',
      isSystem: true,
    } as never);

    let caught: unknown;
    try {
      await service.deleteRole('1', '1');
    } catch (error) {
      caught = error;
    }

    expect((caught as { getStatus: () => number }).getStatus()).toBe(HttpStatus.BAD_REQUEST);
    expect((caught as Error).message).toBe('System roles cannot be deleted');
  });

  it('prevents deleting a custom role while assigned to staff/users', async () => {
    prismaMock.role.findUnique.mockResolvedValue({
      id: 9n,
      scope: 'platform',
      code: 'custom_ops',
      name: 'Custom Ops',
      isSystem: false,
    } as never);
    prismaMock.platformStaff.count.mockResolvedValue(1 as never);

    let caught: unknown;
    try {
      await service.deleteRole('9', '1');
    } catch (error) {
      caught = error;
    }

    expect((caught as { getStatus: () => number }).getStatus()).toBe(HttpStatus.CONFLICT);
  });

  it('prevents removing roles:read or roles:write from super_admin', async () => {
    prismaMock.role.findUnique.mockResolvedValue({
      id: 1n,
      scope: 'platform',
      code: 'super_admin',
      name: 'Super Admin',
      isSystem: true,
    } as never);

    let caught: unknown;
    try {
      await service.replaceRolePermissions('1', '1', ['users:read']);
    } catch (error) {
      caught = error;
    }

    expect((caught as { getStatus: () => number }).getStatus()).toBe(HttpStatus.BAD_REQUEST);
  });

  it('rejects assigning seller-only permissions to a platform role', async () => {
    prismaMock.role.findUnique.mockResolvedValue(null as never);
    prismaMock.permission.findMany.mockResolvedValue([
      {
        id: 20n,
        code: 'listings:write',
        description: 'Manage listings',
        allowedScopes: ['seller'],
      },
    ] as never);

    let caught: unknown;
    try {
      await service.createRole('1', {
        scope: 'platform',
        code: 'bad_ops',
        name: 'Bad Ops',
        permission_codes: ['listings:write'],
      });
    } catch (error) {
      caught = error;
    }

    expect((caught as { getStatus: () => number }).getStatus()).toBe(HttpStatus.BAD_REQUEST);
  });
});
