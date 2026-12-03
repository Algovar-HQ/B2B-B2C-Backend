import { type ExecutionContext, HttpStatus } from '@nestjs/common';
import { type Reflector } from '@nestjs/core';
import { AppException } from '../../../common/errors/app.exception';
import { ErrorCode } from '../../../common/errors/error-codes';
import { PermissionsGuard } from './permissions.guard';
import { RolesGuard } from './roles.guard';

const createContext = (user?: { roles: string[]; permissions: string[] }): ExecutionContext =>
  ({
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  }) as unknown as ExecutionContext;

describe('RolesGuard & PermissionsGuard', () => {
  it('RolesGuard allows when no roles metadata is set', () => {
    const reflector = { getAllAndOverride: () => undefined } as unknown as Reflector;
    const guard = new RolesGuard(reflector);
    expect(guard.canActivate(createContext())).toBe(true);
  });

  it('RolesGuard allows matching role and denies missing role with 403', () => {
    const reflector = {
      getAllAndOverride: () => ['super_admin', 'platform_admin'],
    } as unknown as Reflector;
    const guard = new RolesGuard(reflector);

    expect(guard.canActivate(createContext({ roles: ['platform_admin'], permissions: [] }))).toBe(
      true,
    );

    try {
      guard.canActivate(createContext({ roles: ['customer'], permissions: [] }));
      fail('Expected Forbidden');
    } catch (error) {
      expect(error).toBeInstanceOf(AppException);
      expect((error as AppException).getStatus()).toBe(HttpStatus.FORBIDDEN);
      expect((error as AppException).code).toBe(ErrorCode.FORBIDDEN);
    }
  });

  it('PermissionsGuard requires all declared permissions', () => {
    const reflector = {
      getAllAndOverride: () => ['users:read', 'users:write'],
    } as unknown as Reflector;
    const guard = new PermissionsGuard(reflector);

    expect(
      guard.canActivate(createContext({ roles: [], permissions: ['users:read', 'users:write'] })),
    ).toBe(true);

    expect(() =>
      guard.canActivate(createContext({ roles: [], permissions: ['users:read'] })),
    ).toThrow(AppException);
  });
});
