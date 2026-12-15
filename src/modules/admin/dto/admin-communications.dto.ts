import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

const snakeCodeRegex = /^[a-z0-9]+(?:_[a-z0-9]+)*$/;
export const NOTIFICATION_CHANNELS = ['email', 'sms', 'push', 'in_app'] as const;

// ======================== ENTITY TRANSLATIONS ========================

export const adminTranslationsQuerySchema = z.object({
  entity_type: z.string().trim().toLowerCase().max(60).optional(),
  entity_id: z.string().trim().regex(/^\d+$/).optional(),
  locale: z.string().trim().min(2).max(16).optional(),
  field: z.string().trim().max(60).optional(),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(20),
});

export type AdminTranslationsQuery = z.infer<typeof adminTranslationsQuerySchema>;

export const upsertTranslationSchema = z.object({
  entity_type: z
    .string()
    .trim()
    .toLowerCase()
    .min(1)
    .max(60)
    .regex(snakeCodeRegex, 'entity_type must be snake_case'),
  entity_id: z.string().trim().regex(/^\d+$/, 'entity_id must be a positive integer'),
  locale: z.string().trim().min(2).max(16),
  field: z
    .string()
    .trim()
    .toLowerCase()
    .min(1)
    .max(60)
    .regex(snakeCodeRegex, 'field must be snake_case'),
  value: z.string().trim().min(1).max(10000),
});

export type UpsertTranslationInput = z.infer<typeof upsertTranslationSchema>;

export class UpsertTranslationDto {
  @ApiProperty({ example: 'category' })
  entity_type!: string;

  @ApiProperty({ example: '1' })
  entity_id!: string;

  @ApiProperty({ example: 'bn' })
  locale!: string;

  @ApiProperty({ example: 'name' })
  field!: string;

  @ApiProperty({ example: 'ইলেকট্রনিক্স' })
  value!: string;
}

export class AdminTranslationDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ example: 'category' })
  entity_type!: string;

  @ApiProperty({ example: '1' })
  entity_id!: string;

  @ApiProperty({ example: 'bn' })
  locale!: string;

  @ApiProperty({ example: 'Bengali' })
  locale_name!: string;

  @ApiProperty({ example: 'name' })
  field!: string;

  @ApiProperty({ example: 'ইলেকট্রনিক্স' })
  value!: string;

  @ApiProperty()
  created_at!: string;

  @ApiProperty()
  updated_at!: string;
}

export class AdminTranslationsPageDto {
  @ApiProperty({ type: [AdminTranslationDto] })
  items!: AdminTranslationDto[];

  @ApiProperty({ example: 1 })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 20 })
  page_size!: number;
}

// ======================== NOTIFICATION TEMPLATES ========================

export const adminNotificationTemplatesQuerySchema = z.object({
  channel: z.enum(NOTIFICATION_CHANNELS).optional(),
  locale: z.string().trim().min(2).max(16).optional(),
  is_active: z.enum(['true', 'false']).optional(),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(20),
});

export type AdminNotificationTemplatesQuery = z.infer<typeof adminNotificationTemplatesQuerySchema>;

export const createNotificationTemplateSchema = z.object({
  code: z
    .string()
    .trim()
    .toLowerCase()
    .min(1)
    .max(80)
    .regex(snakeCodeRegex, 'code must be snake_case'),
  channel: z.enum(NOTIFICATION_CHANNELS),
  locale: z.string().trim().min(2).max(16).default('en'),
  subject: z.string().trim().max(240).nullable().optional(),
  body: z.string().trim().min(1).max(20000),
  is_active: z.boolean().default(true),
});

export type CreateNotificationTemplateInput = z.infer<typeof createNotificationTemplateSchema>;

export const updateNotificationTemplateSchema = z
  .object({
    subject: z.string().trim().max(240).nullable().optional(),
    body: z.string().trim().min(1).max(20000).optional(),
    is_active: z.boolean().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'At least one field must be provided' });

export type UpdateNotificationTemplateInput = z.infer<typeof updateNotificationTemplateSchema>;

export const previewNotificationTemplateSchema = z.object({
  variables: z.record(z.string(), z.string()).default({}),
  test_email: z.string().trim().email().nullable().optional(),
});

export type PreviewNotificationTemplateInput = z.infer<typeof previewNotificationTemplateSchema>;

export class CreateNotificationTemplateDto {
  @ApiProperty({ example: 'order_confirmed' })
  code!: string;

  @ApiProperty({ enum: NOTIFICATION_CHANNELS, example: 'email' })
  channel!: (typeof NOTIFICATION_CHANNELS)[number];

  @ApiProperty({ example: 'en' })
  locale!: string;

  @ApiPropertyOptional({ example: 'Order {{order_number}} confirmed', nullable: true })
  subject?: string | null;

  @ApiProperty({ example: 'Hi {{name}}, your order {{order_number}} is confirmed.' })
  body!: string;

  @ApiPropertyOptional({ example: true })
  is_active?: boolean;
}

export class UpdateNotificationTemplateDto {
  @ApiPropertyOptional({ nullable: true })
  subject?: string | null;

  @ApiPropertyOptional()
  body?: string;

  @ApiPropertyOptional()
  is_active?: boolean;
}

export class PreviewNotificationTemplateDto {
  @ApiProperty({ example: { name: 'Alex', otp: '123456' } })
  variables!: Record<string, string>;

  @ApiPropertyOptional({ example: 'qa@example.com', nullable: true })
  test_email?: string | null;
}

export class AdminNotificationTemplateDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ example: 'otp_verification' })
  code!: string;

  @ApiProperty({ enum: NOTIFICATION_CHANNELS, example: 'email' })
  channel!: string;

  @ApiProperty({ example: 'en' })
  locale!: string;

  @ApiProperty({ example: 'English' })
  locale_name!: string;

  @ApiPropertyOptional({ nullable: true })
  subject!: string | null;

  @ApiProperty()
  body!: string;

  @ApiProperty({ example: true })
  is_active!: boolean;

  @ApiProperty()
  created_at!: string;

  @ApiProperty()
  updated_at!: string;
}

export class AdminNotificationTemplatesPageDto {
  @ApiProperty({ type: [AdminNotificationTemplateDto] })
  items!: AdminNotificationTemplateDto[];

  @ApiProperty({ example: 1 })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 20 })
  page_size!: number;
}

export class PreviewNotificationTemplateResponseDto {
  @ApiPropertyOptional({ nullable: true })
  subject!: string | null;

  @ApiProperty()
  body!: string;

  @ApiProperty({ type: [String] })
  missing_variables!: string[];

  @ApiProperty({ example: false })
  test_email_sent!: boolean;
}
