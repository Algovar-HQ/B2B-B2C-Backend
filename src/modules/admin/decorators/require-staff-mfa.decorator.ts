import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';

export const REQUIRE_STAFF_MFA_KEY = 'require_staff_mfa';

export const RequireStaffMfa = () => SetMetadata(REQUIRE_STAFF_MFA_KEY, true);

export interface ActivePlatformStaff {
  userId: string;
  roleCode: string;
  roleName: string;
  roleScope: string;
  status: string;
  mfaEnabled: boolean;
  permissions: string[];
}

export const CurrentPlatformStaff = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): ActivePlatformStaff | undefined => {
    const request = ctx.switchToHttp().getRequest<{ platformStaff?: ActivePlatformStaff }>();
    return request.platformStaff;
  },
);
