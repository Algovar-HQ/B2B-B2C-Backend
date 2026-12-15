import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';
import { UserProfileDto } from '../../users/dto/user.dto';

export const updateAdminProfileSchema = z
  .object({
    full_name: z.string().trim().min(2).max(120).optional(),
    phone: z.string().trim().min(6).max(30).nullable().optional(),
    avatar_url: z.url().nullable().optional(),
    locale: z.enum(['en', 'bn']).optional(),
    country_code: z.string().trim().toUpperCase().length(2).nullable().optional(),
    phone_country_code: z.string().trim().toUpperCase().length(2).nullable().optional(),
    timezone: z.string().trim().min(2).max(64).nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  });

export type UpdateAdminProfileInput = z.infer<typeof updateAdminProfileSchema>;

export class UpdateAdminProfileDto {
  @ApiPropertyOptional({ example: 'Tariq Mahmud' })
  full_name?: string;

  @ApiPropertyOptional({ example: '+8801712345678', nullable: true })
  phone?: string | null;

  @ApiPropertyOptional({ example: 'https://cdn.example.com/admin-avatar.png', nullable: true })
  avatar_url?: string | null;

  @ApiPropertyOptional({ example: 'en', enum: ['en', 'bn'] })
  locale?: 'en' | 'bn';

  @ApiPropertyOptional({ example: 'BD', nullable: true })
  country_code?: string | null;

  @ApiPropertyOptional({ example: 'BD', nullable: true })
  phone_country_code?: string | null;

  @ApiPropertyOptional({ example: 'Asia/Dhaka', nullable: true })
  timezone?: string | null;
}

export class AdminProfileDto extends UserProfileDto {
  @ApiProperty({ example: 'super_admin' })
  staff_role_code!: string;

  @ApiProperty({ example: 'Super Admin' })
  staff_role_name!: string;

  @ApiProperty({ example: 'active', enum: ['active', 'inactive', 'suspended'] })
  staff_status!: string;

  @ApiProperty({ example: '2026-12-03T18:00:00.000Z' })
  staff_created_at!: string;

  @ApiProperty({ example: '2026-12-03T18:00:00.000Z' })
  staff_updated_at!: string;
}

export class AdminSecurityStatusDto {
  @ApiProperty({ example: '1' })
  user_id!: string;

  @ApiProperty({ example: 'super_admin' })
  staff_role_code!: string;

  @ApiProperty({ example: 'active' })
  staff_status!: string;

  @ApiProperty({ example: true })
  mfa_enabled!: boolean;

  @ApiProperty({ example: 2 })
  active_sessions_count!: number;

  @ApiPropertyOptional({ example: '2026-12-03T18:00:00.000Z', nullable: true })
  password_changed_at!: string | null;

  @ApiPropertyOptional({ example: '2026-12-03T18:00:00.000Z', nullable: true })
  last_login_at!: string | null;
}
