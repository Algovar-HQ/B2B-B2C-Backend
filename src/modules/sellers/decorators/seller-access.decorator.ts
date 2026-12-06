import { SetMetadata } from '@nestjs/common';

export const SELLER_ROLES_KEY = 'seller_roles';
export const SELLER_PERMISSIONS_KEY = 'seller_permissions';
export const ALLOW_PLATFORM_ADMIN_SELLER_KEY = 'allow_platform_admin_seller';

export const SellerRoles = (...roles: string[]) => SetMetadata(SELLER_ROLES_KEY, roles);
export const SellerPermissions = (...permissions: string[]) =>
  SetMetadata(SELLER_PERMISSIONS_KEY, permissions);
export const AllowPlatformAdminSeller = () => SetMetadata(ALLOW_PLATFORM_ADMIN_SELLER_KEY, true);
