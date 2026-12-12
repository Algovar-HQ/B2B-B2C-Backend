import { jest } from '@jest/globals';
import { type ExecutionContext, HttpStatus } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AppException } from '../../../common/errors/app.exception';
import { type PrismaService } from '../../../database/prisma.service';
import { PlatformStaffGuard } from './platform-staff.guard';

function createExecutionContext(request: Record<string, unknown>): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => request,
    }),
    getHandler: () => (() => undefined) as unknown,
    getClass: () => class TestController {},
  } as unknown as ExecutionContext;
}

describe('PlatformStaffGuard', () => {
  let guard: PlatformStaffGuard;
  let reflector: Reflector;
  let findUniqueMock: jest.Mock;

  beforeEach(() => {
    reflector = new Reflector();
    findUniqueMock = jest.fn();
    const prismaMock = {
      platformStaff: {
        findUnique: findUniqueMock,
      },
    } as unknown as PrismaService;
    guard = new PlatformStaffGuard(reflector, prismaMock);
  });

  it('rejects unauthenticated requests with 401', async () => {
    const ctx = createExecutionContext({});

    await expect(guard.canActivate(ctx)).rejects.toMatchObject({
      status: HttpStatus.UNAUTHORIZED,
    });
  });

  it('rejects users without an active platform_staff record with 403', async () => {
    findUniqueMock.mockResolvedValue(null as never);
    const ctx = createExecutionContext({ user: { id: '42' } });

    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(AppException);
    await expect(guard.canActivate(ctx)).rejects.toMatchObject({
      status: HttpStatus.FORBIDDEN,
    });
  });

  it('rejects suspended platform_staff with 403', async () => {
    findUniqueMock.mockResolvedValue({
      userId: 42n,
      roleScope: 'platform',
      status: 'suspended',
      role: {
        code: 'platform_admin',
        name: 'Platform Admin',
        rolePermissions: [],
      },
      user: {
        isActive: true,
        mfaEnabled: true,
      },
    } as never);
    const ctx = createExecutionContext({ user: { id: '42' } });

    await expect(guard.canActivate(ctx)).rejects.toMatchObject({
      status: HttpStatus.FORBIDDEN,
    });
  });

  it('allows active platform_staff when MFA is not required and attaches platformStaff context', async () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
    findUniqueMock.mockResolvedValue({
      userId: 1n,
      roleScope: 'platform',
      status: 'active',
      role: {
        code: 'super_admin',
        name: 'Super Admin',
        rolePermissions: [{ permission: { code: 'users:read' } }],
      },
      user: {
        isActive: true,
        mfaEnabled: false,
      },
    } as never);

    const req: Record<string, unknown> = { user: { id: '1' } };
    const result = await guard.canActivate(createExecutionContext(req));

    expect(result).toBe(true);
    expect(req.platformStaff).toEqual({
      userId: '1',
      roleCode: 'super_admin',
      roleName: 'Super Admin',
      roleScope: 'platform',
      status: 'active',
      mfaEnabled: false,
      permissions: ['users:read'],
    });
  });

  it('blocks active platform_staff without MFA when @RequireStaffMfa() is set', async () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(true);
    findUniqueMock.mockResolvedValue({
      userId: 1n,
      roleScope: 'platform',
      status: 'active',
      role: {
        code: 'super_admin',
        name: 'Super Admin',
        rolePermissions: [],
      },
      user: {
        isActive: true,
        mfaEnabled: false,
      },
    } as never);

    const ctx = createExecutionContext({ user: { id: '1' } });
    await expect(guard.canActivate(ctx)).rejects.toMatchObject({
      status: HttpStatus.FORBIDDEN,
    });
  });

  it('allows active platform_staff with MFA enabled when @RequireStaffMfa() is set', async () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(true);
    findUniqueMock.mockResolvedValue({
      userId: 1n,
      roleScope: 'platform',
      status: 'active',
      role: {
        code: 'super_admin',
        name: 'Super Admin',
        rolePermissions: [],
      },
      user: {
        isActive: true,
        mfaEnabled: true,
      },
    } as never);

    const ctx = createExecutionContext({ user: { id: '1' } });
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
  });
});
