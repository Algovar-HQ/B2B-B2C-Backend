import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

export const roleScopeEnum = z.enum(['platform', 'company', 'seller', 'customer']);

export const listAdminRolesQuerySchema = z.object({
  scope: roleScopeEnum.default('platform'),
  search: z.string().trim().min(1).max(64).optional(),
});

export type ListAdminRolesQuery = z.infer<typeof listAdminRolesQuerySchema>;

export const listAdminPermissionsQuerySchema = z.object({
  scope: roleScopeEnum.default('platform'),
  search: z.string().trim().min(1).max(64).optional(),
});

export type ListAdminPermissionsQuery = z.infer<typeof listAdminPermissionsQuerySchema>;

export const createAdminRoleSchema = z.object({
  scope: roleScopeEnum.default('platform'),
  code: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z][a-z0-9_]{1,62}$/, 'Role code must be snake_case (2-63 chars)'),
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(255).nullable().optional(),
  permission_codes: z.array(z.string().trim().min(1).max(64)).max(100).optional(),
});

export type CreateAdminRoleInput = z.infer<typeof createAdminRoleSchema>;

export const updateAdminRoleSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    description: z.string().trim().max(255).nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  });

export type UpdateAdminRoleInput = z.infer<typeof updateAdminRoleSchema>;

export const replaceRolePermissionsSchema = z.object({
  permission_codes: z.array(z.string().trim().min(1).max(64)).max(100),
});

export type ReplaceRolePermissionsInput = z.infer<typeof replaceRolePermissionsSchema>;

export class AdminPermissionDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ example: 'users:read' })
  code!: string;

  @ApiProperty({ example: 'Read user profiles and user lists' })
  description!: string;

  @ApiProperty({ type: [String], example: ['platform'] })
  allowed_scopes!: string[];

  @ApiProperty({ example: '2026-12-03T18:00:00.000Z' })
  created_at!: string;
}

export class AdminRoleDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ example: 'platform', enum: ['platform', 'company', 'seller', 'customer'] })
  scope!: string;

  @ApiProperty({ example: 'super_admin' })
  code!: string;

  @ApiProperty({ example: 'Super Admin' })
  name!: string;

  @ApiPropertyOptional({ example: 'Full platform administration access', nullable: true })
  description!: string | null;

  @ApiProperty({ example: true })
  is_system!: boolean;

  @ApiProperty({ type: [String], example: ['users:read', 'users:write'] })
  permissions!: string[];

  @ApiProperty({ example: '2026-12-03T18:00:00.000Z' })
  created_at!: string;

  @ApiProperty({ example: '2026-12-03T18:00:00.000Z' })
  updated_at!: string;
}

export class CreateAdminRoleDto {
  @ApiPropertyOptional({
    example: 'platform',
    enum: ['platform', 'company', 'seller', 'customer'],
    default: 'platform',
  })
  scope?: 'platform' | 'company' | 'seller' | 'customer';

  @ApiProperty({ example: 'support_lead' })
  code!: string;

  @ApiProperty({ example: 'Support Lead' })
  name!: string;

  @ApiPropertyOptional({ example: 'Manages customer and seller support queues', nullable: true })
  description?: string | null;

  @ApiPropertyOptional({ type: [String], example: ['users:read', 'seller:read'] })
  permission_codes?: string[];
}

export class UpdateAdminRoleDto {
  @ApiPropertyOptional({ example: 'Support Team Lead' })
  name?: string;

  @ApiPropertyOptional({ example: 'Updated description', nullable: true })
  description?: string | null;
}

export class ReplaceRolePermissionsDto {
  @ApiProperty({ type: [String], example: ['users:read', 'company:read', 'seller:read'] })
  permission_codes!: string[];
}

export class DeleteRoleResponseDto {
  @ApiProperty({ example: 'Role deleted successfully' })
  message!: string;
}
