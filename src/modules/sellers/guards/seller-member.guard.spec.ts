import { jest } from '@jest/globals';
import { HttpStatus } from '@nestjs/common';
import { type Reflector } from '@nestjs/core';
import { AppException } from '../../../common/errors/app.exception';
import { ErrorCode } from '../../../common/errors/error-codes';
import { type PrismaService } from '../../../database/prisma.service';
import {
  ALLOW_PLATFORM_ADMIN_SELLER_KEY,
  SELLER_ROLES_KEY,
} from '../decorators/seller-access.decorator';
import { SellerMemberGuard } from './seller-member.guard';

describe('SellerMemberGuard', () => {
  const createContext = (user?: { id: string; roles: string[] }, sellerId = '10') => {
    const request: Record<string, unknown> = {
      user,
      params: { id: sellerId },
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

  it('rejects non-numeric seller ID with 400 BAD_REQUEST', async () => {
    const reflector = { getAllAndOverride: () => undefined } as unknown as Reflector;
    const guard = new SellerMemberGuard(reflector, {} as PrismaService);
    const { context } = createContext({ id: '1', roles: ['seller'] }, 'bad-id');

    await expect(guard.canActivate(context)).rejects.toMatchObject({
      code: ErrorCode.BAD_REQUEST,
    });
  });

  it('allows platform_admin when AllowPlatformAdminSeller is set', async () => {
    const reflector = {
      getAllAndOverride: jest.fn((key: string) => key === ALLOW_PLATFORM_ADMIN_SELLER_KEY),
    } as unknown as Reflector;
    const prisma = { sellerMember: { findUnique: jest.fn() } } as unknown as PrismaService;
    const guard = new SellerMemberGuard(reflector, prisma);
    const { context } = createContext({ id: '1', roles: ['platform_admin'] }, '10');

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(prisma.sellerMember.findUnique).not.toHaveBeenCalled();
  });

  it('denies seller_staff when SellerRoles requires seller_owner', async () => {
    const reflector = {
      getAllAndOverride: jest.fn((key: string) =>
        key === SELLER_ROLES_KEY ? ['seller_owner'] : undefined,
      ),
    } as unknown as Reflector;

    const prisma = {
      sellerMember: {
        findUnique: jest.fn<() => Promise<unknown>>().mockResolvedValue({
          id: 5n,
          sellerId: 10n,
          userId: 2n,
          status: 'active',
          role: {
            code: 'seller_staff',
            rolePermissions: [{ permission: { code: 'seller:read' } }],
          },
        }),
      },
    } as unknown as PrismaService;

    const guard = new SellerMemberGuard(reflector, prisma);
    const { context } = createContext({ id: '2', roles: ['seller'] }, '10');

    try {
      await guard.canActivate(context);
      fail('Expected FORBIDDEN');
    } catch (error) {
      expect(error).toBeInstanceOf(AppException);
      expect((error as AppException).getStatus()).toBe(HttpStatus.FORBIDDEN);
      expect((error as AppException).code).toBe(ErrorCode.FORBIDDEN);
    }
  });

  it('attaches sellerMember when active member satisfies SellerRoles', async () => {
    const reflector = {
      getAllAndOverride: jest.fn((key: string) =>
        key === SELLER_ROLES_KEY ? ['seller_owner'] : undefined,
      ),
    } as unknown as Reflector;

    const prisma = {
      sellerMember: {
        findUnique: jest.fn<() => Promise<unknown>>().mockResolvedValue({
          id: 5n,
          sellerId: 10n,
          userId: 2n,
          status: 'active',
          role: {
            code: 'seller_owner',
            rolePermissions: [{ permission: { code: 'seller:write' } }],
          },
        }),
      },
    } as unknown as PrismaService;

    const guard = new SellerMemberGuard(reflector, prisma);
    const { context, request } = createContext({ id: '2', roles: ['seller'] }, '10');

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.sellerMember).toEqual({
      id: '5',
      sellerId: '10',
      userId: '2',
      roleCode: 'seller_owner',
      permissions: ['seller:write'],
    });
  });
});
