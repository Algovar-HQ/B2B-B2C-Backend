import { SetMetadata } from '@nestjs/common';

export const ORG_ROLES_KEY = 'org_roles';
export const ORG_PERMISSIONS_KEY = 'org_permissions';
export const ALLOW_PLATFORM_ADMIN_KEY = 'allow_platform_admin';

export const OrgRoles = (...roles: string[]) => SetMetadata(ORG_ROLES_KEY, roles);
export const OrgPermissions = (...permissions: string[]) =>
  SetMetadata(ORG_PERMISSIONS_KEY, permissions);
export const AllowPlatformAdmin = () => SetMetadata(ALLOW_PLATFORM_ADMIN_KEY, true);
