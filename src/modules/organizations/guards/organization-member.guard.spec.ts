import { jest } from '@jest/globals';
import { HttpStatus } from '@nestjs/common';
import { type Reflector } from '@nestjs/core';
import { AppException } from '../../../common/errors/app.exception';
import { ErrorCode } from '../../../common/errors/error-codes';
import { type PrismaService } from '../../../database/prisma.service';
import { ALLOW_PLATFORM_ADMIN_KEY, ORG_ROLES_KEY } from '../decorators/org-access.decorator';
import { OrganizationMemberGuard } from './organization-member.guard';

describe('OrganizationMemberGuard', () => {
  const createContext = (user?: { id: string; roles: string[] }, orgId = '10') => {
    const request: Record<string, unknown> = {
      user,
      params: { id: orgId },
    };
    const context = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => request,
      }),
    };
    return { context: context as never, request };
  };

  it('rejects non-numeric organization ID with 400 BAD_REQUEST', async () => {
    const reflector = { getAllAndOverride: () => undefined } as unknown as Reflector;
    const guard = new OrganizationMemberGuard(reflector, {} as PrismaService);
    const { context } = createContext({ id: '1', roles: ['b2b_buyer'] }, 'not-a-number');

    await expect(guard.canActivate(context)).rejects.toMatchObject({
      code: ErrorCode.BAD_REQUEST,
    });
  });

  it('allows platform_admin when AllowPlatformAdmin is set', async () => {
    const reflector = {
      getAllAndOverride: jest.fn((key: string) => key === ALLOW_PLATFORM_ADMIN_KEY),
    } as unknown as Reflector;
    const prisma = { organizationMember: { findUnique: jest.fn() } } as unknown as PrismaService;
    const guard = new OrganizationMemberGuard(reflector, prisma);
    const { context } = createContext({ id: '1', roles: ['platform_admin'] }, '10');

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(prisma.organizationMember.findUnique).not.toHaveBeenCalled();
  });

  it('denies active non-admin member when OrgRoles requires org_admin', async () => {
    const reflector = {
      getAllAndOverride: jest.fn((key: string) =>
        key === ORG_ROLES_KEY ? ['org_admin'] : undefined,
      ),
    } as unknown as Reflector;

    const prisma = {
      organizationMember: {
        findUnique: jest.fn<() => Promise<unknown>>().mockResolvedValue({
          id: 5n,
          organizationId: 10n,
          userId: 2n,
          status: 'active',
          branchId: null,
          role: {
            code: 'b2b_buyer',
            rolePermissions: [{ permission: { code: 'org:read' } }],
          },
        }),
      },
    } as unknown as PrismaService;

    const guard = new OrganizationMemberGuard(reflector, prisma);
    const { context } = createContext({ id: '2', roles: ['b2b_buyer'] }, '10');

    try {
      await guard.canActivate(context);
      fail('Expected FORBIDDEN');
    } catch (error) {
      expect(error).toBeInstanceOf(AppException);
      expect((error as AppException).getStatus()).toBe(HttpStatus.FORBIDDEN);
      expect((error as AppException).code).toBe(ErrorCode.FORBIDDEN);
    }
  });

  it('attaches organizationMember when active member satisfies OrgRoles', async () => {
    const reflector = {
      getAllAndOverride: jest.fn((key: string) =>
        key === ORG_ROLES_KEY ? ['org_admin'] : undefined,
      ),
    } as unknown as Reflector;

    const prisma = {
      organizationMember: {
        findUnique: jest.fn<() => Promise<unknown>>().mockResolvedValue({
          id: 5n,
          organizationId: 10n,
          userId: 2n,
          status: 'active',
          branchId: 3n,
          role: {
            code: 'org_admin',
            rolePermissions: [{ permission: { code: 'org:write' } }],
          },
        }),
      },
    } as unknown as PrismaService;

    const guard = new OrganizationMemberGuard(reflector, prisma);
    const { context, request } = createContext({ id: '2', roles: ['b2b_buyer'] }, '10');

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.organizationMember).toEqual({
      id: '5',
      organizationId: '10',
      userId: '2',
      roleCode: 'org_admin',
      permissions: ['org:write'],
      branchId: '3',
    });
  });
});
