import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

export const updateProfileSchema = z
  .object({
    full_name: z.string().trim().min(2).max(120).optional(),
    phone: z.string().trim().min(6).max(30).nullable().optional(),
    avatar_url: z.url().nullable().optional(),
    locale: z.enum(['en', 'bn']).optional(),
    country_code: z.string().trim().toUpperCase().length(2).nullable().optional(),
    phone_country_code: z.string().trim().toUpperCase().length(2).nullable().optional(),
    timezone: z.string().trim().min(2).max(64).nullable().optional(),
    marketing_opt_in: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  });

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export class UpdateProfileDto {
  @ApiPropertyOptional({ example: 'Ayesha Rahman' })
  full_name?: string;

  @ApiPropertyOptional({ example: '+8801712345678', nullable: true })
  phone?: string | null;

  @ApiPropertyOptional({ example: 'https://cdn.example.com/avatar.png', nullable: true })
  avatar_url?: string | null;

  @ApiPropertyOptional({ example: 'en', enum: ['en', 'bn'] })
  locale?: 'en' | 'bn';

  @ApiPropertyOptional({ example: 'BD', nullable: true })
  country_code?: string | null;

  @ApiPropertyOptional({ example: 'BD', nullable: true })
  phone_country_code?: string | null;

  @ApiPropertyOptional({ example: 'Asia/Dhaka', nullable: true })
  timezone?: string | null;

  @ApiPropertyOptional({ example: true })
  marketing_opt_in?: boolean;
}

const optionalBooleanQuerySchema = z
  .union([z.boolean(), z.string()])
  .optional()
  .transform((val, ctx) => {
    if (val === undefined) return undefined;
    if (typeof val === 'boolean') return val;
    const normalized = val.trim().toLowerCase();
    if (normalized === '') return undefined;
    if (normalized === 'true' || normalized === '1') return true;
    if (normalized === 'false' || normalized === '0') return false;
    ctx.addIssue({
      code: 'custom',
      message: `Invalid boolean query value: "${val}"`,
    });
    return z.NEVER;
  });

export const listUsersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().min(1).max(100).optional(),
  is_active: optionalBooleanQuerySchema,
  role: z.string().trim().min(1).max(64).optional(),
});

export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;

export const assignRolesSchema = z.object({
  roles: z.array(z.string().trim().min(1).max(64)).min(1).max(20),
  scope: z.enum(['platform', 'company', 'seller', 'customer']).optional(),
});

export type AssignRolesInput = z.infer<typeof assignRolesSchema>;

export class AssignRolesDto {
  @ApiProperty({ example: ['customer', 'b2b_buyer'], type: [String] })
  roles!: string[];

  @ApiPropertyOptional({
    example: 'platform',
    enum: ['platform', 'company', 'seller', 'customer'],
  })
  scope?: 'platform' | 'company' | 'seller' | 'customer';
}

export const updateUserStatusSchema = z.object({
  is_active: z.boolean(),
});

export type UpdateUserStatusInput = z.infer<typeof updateUserStatusSchema>;

export class UpdateUserStatusDto {
  @ApiProperty({ example: false })
  is_active!: boolean;
}

export class UserProfileDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiPropertyOptional({ example: 'user@example.com', nullable: true })
  email!: string | null;

  @ApiPropertyOptional({ example: '+8801712345678', nullable: true })
  phone!: string | null;

  @ApiPropertyOptional({ nullable: true })
  email_verified_at!: string | null;

  @ApiPropertyOptional({ nullable: true })
  phone_verified_at!: string | null;

  @ApiProperty({ example: 'Ayesha Rahman' })
  full_name!: string;

  @ApiPropertyOptional({ nullable: true })
  avatar_url!: string | null;

  @ApiProperty({ example: 'en' })
  locale!: string;

  @ApiPropertyOptional({ example: 'BD', nullable: true })
  country_code!: string | null;

  @ApiPropertyOptional({ example: 'BD', nullable: true })
  phone_country_code!: string | null;

  @ApiPropertyOptional({ example: 'Asia/Dhaka', nullable: true })
  timezone!: string | null;

  @ApiProperty({ example: false })
  mfa_enabled!: boolean;

  @ApiProperty({ example: false })
  marketing_opt_in!: boolean;

  @ApiPropertyOptional({ example: 'USR-AB12CD34', nullable: true })
  referral_code!: string | null;

  @ApiProperty({ example: true })
  is_active!: boolean;

  @ApiProperty({ example: ['customer'], type: [String] })
  roles!: string[];

  @ApiProperty({ example: ['profile:read'], type: [String] })
  permissions!: string[];

  @ApiPropertyOptional({ nullable: true })
  last_login_at!: string | null;

  @ApiProperty()
  created_at!: string;

  @ApiProperty()
  updated_at!: string;
}

export class PaginatedUsersResponseDto {
  @ApiProperty({ type: [UserProfileDto] })
  items!: UserProfileDto[];

  @ApiProperty({
    example: { page: 1, limit: 20, total: 1, total_pages: 1 },
  })
  meta!: {
    page: number;
    limit: number;
    total: number;
    total_pages: number;
  };
}

export class DeactivateAccountResponseDto {
  @ApiProperty({ example: true })
  success!: true;

  @ApiProperty({ example: 'Account deactivated successfully' })
  message!: string;
}

export class AvatarUploadDto {
  @ApiProperty({ type: 'string', format: 'binary', description: 'JPEG, PNG, or WebP avatar image' })
  file!: unknown;
}
