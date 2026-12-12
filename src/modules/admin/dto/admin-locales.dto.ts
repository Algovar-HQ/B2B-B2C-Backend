import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

const bcp47CodeSchema = z
  .string()
  .trim()
  .regex(
    /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/,
    'Must be a valid BCP-47 language code (e.g. en, en-US, bn, ar)',
  )
  .transform((val) => {
    const parts = val.split('-');
    return [parts[0].toLowerCase(), ...parts.slice(1)].join('-');
  });

export const createAdminLocaleSchema = z.object({
  code: bcp47CodeSchema,
  name: z.string().trim().min(2).max(80),
  is_active: z.boolean().default(true),
  is_default: z.boolean().default(false),
});

export type CreateAdminLocaleInput = z.infer<typeof createAdminLocaleSchema>;

export const updateAdminLocaleSchema = z
  .object({
    code: bcp47CodeSchema.optional(),
    name: z.string().trim().min(2).max(80).optional(),
    is_active: z.boolean().optional(),
    is_default: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  });

export type UpdateAdminLocaleInput = z.infer<typeof updateAdminLocaleSchema>;

export class AdminLocaleDto {
  @ApiProperty({ example: 'en' })
  code!: string;

  @ApiProperty({ example: 'English' })
  name!: string;

  @ApiProperty({ example: true })
  is_active!: boolean;

  @ApiProperty({ example: true })
  is_default!: boolean;

  @ApiProperty({ example: '2026-12-12T23:00:00.000Z' })
  created_at!: string;

  @ApiProperty({ example: '2026-12-12T23:00:00.000Z' })
  updated_at!: string;
}

export class CreateAdminLocaleDto {
  @ApiProperty({ example: 'fr' })
  code!: string;

  @ApiProperty({ example: 'French' })
  name!: string;

  @ApiPropertyOptional({ example: true, default: true })
  is_active?: boolean;

  @ApiPropertyOptional({ example: false, default: false })
  is_default?: boolean;
}

export class UpdateAdminLocaleDto {
  @ApiPropertyOptional({ example: 'fr-CA' })
  code?: string;

  @ApiPropertyOptional({ example: 'French (International)' })
  name?: string;

  @ApiPropertyOptional({ example: true })
  is_active?: boolean;

  @ApiPropertyOptional({ example: false })
  is_default?: boolean;
}

export class DeleteLocaleResponseDto {
  @ApiProperty({ example: 'Language removed successfully' })
  message!: string;
}
