import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';
import { passwordPolicySchema } from '../../../common/validation/password-policy.schema';
import { AuthTokensDto } from '../../auth/dto/auth.dto';
import { UserProfileDto } from '../../users/dto/user.dto';

export const platformRoleCodeSchema = z.enum(['super_admin', 'platform_admin']);
export type PlatformRoleCode = z.infer<typeof platformRoleCodeSchema>;

export const createPlatformInvitationSchema = z
  .object({
    email: z.email().trim().toLowerCase().optional(),
    phone: z
      .string()
      .trim()
      .transform((val) => val.replace(/[\s()-]/g, ''))
      .refine((val) => /^\+?[1-9]\d{6,14}$/.test(val), 'Invalid phone number format')
      .optional(),
    role_code: platformRoleCodeSchema.default('platform_admin'),
    expires_in_hours: z.coerce.number().int().min(1).max(720).default(72),
  })
  .superRefine((data, ctx) => {
    if (!data.email && !data.phone) {
      ctx.addIssue({
        code: 'custom',
        path: ['email'],
        message: 'Either email or phone must be provided for a platform staff invitation',
      });
    }
  });

export type CreatePlatformInvitationInput = z.infer<typeof createPlatformInvitationSchema>;

export class CreatePlatformInvitationDto {
  @ApiPropertyOptional({ example: 'ops.admin@platform.com' })
  email?: string;

  @ApiPropertyOptional({ example: '+8801712345680' })
  phone?: string;

  @ApiPropertyOptional({
    example: 'platform_admin',
    enum: ['super_admin', 'platform_admin'],
  })
  role_code?: 'super_admin' | 'platform_admin';

  @ApiPropertyOptional({ example: 72 })
  expires_in_hours?: number;
}

export const previewPlatformInvitationQuerySchema = z.object({
  token: z.string().trim().min(16, 'Invalid invitation token').max(256),
});

export type PreviewPlatformInvitationQuery = z.infer<typeof previewPlatformInvitationQuerySchema>;

export const onboardPlatformInvitationSchema = z.object({
  token: z.string().trim().min(16, 'Invalid invitation token').max(256),
  full_name: z.string().trim().min(2).max(120),
  password: passwordPolicySchema,
  locale: z.enum(['en', 'bn']).default('en'),
  terms_accepted: z
    .boolean()
    .default(true)
    .refine((value) => value === true, 'Terms of service must be accepted'),
});

export type OnboardPlatformInvitationInput = z.infer<typeof onboardPlatformInvitationSchema>;

export class OnboardPlatformInvitationDto {
  @ApiProperty({ example: 'd41d8cd98f00b204e9800998ecf8427e...' })
  token!: string;

  @ApiProperty({ example: 'Nadia Islam' })
  full_name!: string;

  @ApiProperty({ example: 'StrongPass123!', minLength: 8 })
  password!: string;

  @ApiPropertyOptional({ example: 'en', enum: ['en', 'bn'] })
  locale?: 'en' | 'bn';

  @ApiPropertyOptional({ example: true })
  terms_accepted?: boolean;
}

export const updatePlatformStaffSchema = z
  .object({
    role_code: platformRoleCodeSchema.optional(),
    status: z.enum(['active', 'inactive', 'suspended']).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  });

export type UpdatePlatformStaffInput = z.infer<typeof updatePlatformStaffSchema>;

export class UpdatePlatformStaffDto {
  @ApiPropertyOptional({
    example: 'platform_admin',
    enum: ['super_admin', 'platform_admin'],
  })
  role_code?: 'super_admin' | 'platform_admin';

  @ApiPropertyOptional({ example: 'active', enum: ['active', 'inactive', 'suspended'] })
  status?: 'active' | 'inactive' | 'suspended';
}

export class PlatformInvitationDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ example: 'platform_admin' })
  role_code!: string;

  @ApiPropertyOptional({ nullable: true })
  email!: string | null;

  @ApiPropertyOptional({ nullable: true })
  phone!: string | null;

  @ApiProperty()
  expires_at!: string;

  @ApiPropertyOptional({ nullable: true })
  accepted_at!: string | null;

  @ApiPropertyOptional({ nullable: true })
  revoked_at!: string | null;

  @ApiProperty()
  created_at!: string;
}

export class PlatformInvitationPreviewDto {
  @ApiProperty({ example: 'platform_admin' })
  role_code!: string;

  @ApiProperty({ example: 'Platform Admin' })
  role_name!: string;

  @ApiPropertyOptional({ example: 'ops.admin@platform.com', nullable: true })
  email!: string | null;

  @ApiPropertyOptional({ example: '+8801712345680', nullable: true })
  phone!: string | null;

  @ApiProperty({ example: false })
  account_exists!: boolean;

  @ApiProperty()
  expires_at!: string;
}

export class PlatformStaffMemberDto {
  @ApiProperty({ example: '2' })
  user_id!: string;

  @ApiProperty({ example: 'Nadia Islam' })
  full_name!: string;

  @ApiPropertyOptional({ nullable: true })
  email!: string | null;

  @ApiPropertyOptional({ nullable: true })
  phone!: string | null;

  @ApiProperty({ example: 'platform_admin' })
  role_code!: string;

  @ApiProperty({ example: 'Platform Admin' })
  role_name!: string;

  @ApiProperty({ example: 'active' })
  status!: string;

  @ApiProperty()
  created_at!: string;

  @ApiProperty()
  updated_at!: string;
}

export class OnboardPlatformInvitationResponseDto {
  @ApiProperty({ type: UserProfileDto })
  user!: UserProfileDto;

  @ApiProperty({ type: AuthTokensDto })
  tokens!: AuthTokensDto;

  @ApiProperty({ type: PlatformStaffMemberDto })
  staff!: PlatformStaffMemberDto;
}

export class PlatformStaffActionResponseDto {
  @ApiProperty({ example: true })
  success!: true;

  @ApiProperty({ example: 'Operation completed successfully' })
  message!: string;
}
