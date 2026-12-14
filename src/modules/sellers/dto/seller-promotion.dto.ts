import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

function emptyToUndefined(value: unknown): unknown {
  if (typeof value === 'string' && value.trim() === '') {
    return undefined;
  }
  return value;
}

function emptyToNull(value: unknown): unknown {
  if (value === null) return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  return value;
}

const idStringSchema = z.string().trim().regex(/^\d+$/, 'ID must be a positive integer string');

const decimalSchema = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).trim())
  .refine((v) => /^\d+(\.\d{1,4})?$/.test(v), {
    message: 'Amount must be a non-negative decimal with up to 4 fractional digits',
  });

const nullableDecimalSchema = z.preprocess(emptyToNull, decimalSchema.nullable().optional());

const nullablePositiveIntSchema = z.preprocess((value) => {
  if (value === null) return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  if (value === undefined) return undefined;
  return value;
}, z.coerce.number().int().min(1).max(1_000_000_000).nullable().optional());

const isoDateStringSchema = z
  .string()
  .trim()
  .refine((val) => !Number.isNaN(Date.parse(val)), { message: 'Must be a valid ISO date string' });

const nullableIsoDateStringSchema = z.preprocess(
  emptyToNull,
  isoDateStringSchema.nullable().optional(),
);

const promoCodeSchema = z.preprocess(
  emptyToNull,
  z
    .string()
    .trim()
    .toUpperCase()
    .min(2, 'Coupon code must be at least 2 characters')
    .max(64, 'Coupon code must be at most 64 characters')
    .regex(
      /^[A-Z0-9_-]+$/,
      'Coupon code may only contain letters, numbers, hyphens, and underscores',
    )
    .nullable()
    .optional(),
);

const nullableCurrencySchema = z.preprocess(
  emptyToNull,
  z.string().trim().toUpperCase().length(3).nullable().optional(),
);

const nullableCountrySchema = z.preprocess(
  emptyToNull,
  z.string().trim().toUpperCase().length(2).nullable().optional(),
);

export const promotionTypeEnum = z.enum(['percent', 'fixed', 'free_shipping']);
export const promotionChannelEnum = z.enum(['all', 'b2c', 'b2b']);

export const listSellerPromotionsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.preprocess(emptyToUndefined, z.string().trim().max(120).optional()),
  type: z.preprocess(emptyToUndefined, promotionTypeEnum.optional()),
  channel: z.preprocess(emptyToUndefined, promotionChannelEnum.optional()),
  is_active: z.preprocess((val) => {
    if (val === 'true' || val === true) return true;
    if (val === 'false' || val === false) return false;
    return undefined;
  }, z.boolean().optional()),
});
export type ListSellerPromotionsQuery = z.infer<typeof listSellerPromotionsQuerySchema>;

export const createSellerPromotionSchema = z
  .object({
    name: z.string().trim().min(1).max(160),
    code: promoCodeSchema,
    type: promotionTypeEnum,
    value: decimalSchema.default('0'),
    channel: promotionChannelEnum.default('all'),
    currency_code: nullableCurrencySchema,
    country_code: nullableCountrySchema,
    min_order_amount: decimalSchema.default('0'),
    max_discount_amount: nullableDecimalSchema,
    usage_limit: nullablePositiveIntSchema,
    usage_limit_per_user: nullablePositiveIntSchema,
    is_stackable: z.boolean().default(false),
    starts_at: z.preprocess(emptyToUndefined, isoDateStringSchema.optional()),
    ends_at: nullableIsoDateStringSchema,
    is_active: z.boolean().default(true),
  })
  .superRefine((data, ctx) => {
    const val = Number(data.value);
    const minOrder = Number(data.min_order_amount);

    if (data.type === 'percent' && val > 100) {
      ctx.addIssue({
        code: 'custom',
        path: ['value'],
        message: 'Percent discount value cannot exceed 100',
      });
    }
    if (data.type === 'fixed' && !data.currency_code) {
      ctx.addIssue({
        code: 'custom',
        path: ['currency_code'],
        message: 'currency_code is required for fixed promotions',
      });
    }
    if (
      !data.currency_code &&
      (data.type !== 'percent' || minOrder > 0 || data.max_discount_amount != null)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['currency_code'],
        message:
          'currency_code is required unless promotion is percent with zero min_order_amount and no max_discount_amount',
      });
    }
    if (data.starts_at && data.ends_at && new Date(data.ends_at) <= new Date(data.starts_at)) {
      ctx.addIssue({
        code: 'custom',
        path: ['ends_at'],
        message: 'ends_at must be later than starts_at',
      });
    }
  });
export type CreateSellerPromotionInput = z.infer<typeof createSellerPromotionSchema>;

export const updateSellerPromotionSchema = z.object({
  name: z.string().trim().min(1).max(160).optional(),
  code: promoCodeSchema,
  type: promotionTypeEnum.optional(),
  value: decimalSchema.optional(),
  channel: promotionChannelEnum.optional(),
  currency_code: nullableCurrencySchema,
  country_code: nullableCountrySchema,
  min_order_amount: decimalSchema.optional(),
  max_discount_amount: nullableDecimalSchema,
  usage_limit: nullablePositiveIntSchema,
  usage_limit_per_user: nullablePositiveIntSchema,
  is_stackable: z.boolean().optional(),
  starts_at: isoDateStringSchema.optional(),
  ends_at: nullableIsoDateStringSchema,
  is_active: z.boolean().optional(),
});
export type UpdateSellerPromotionInput = z.infer<typeof updateSellerPromotionSchema>;

const promotionTargetItemSchema = z
  .object({
    listing_id: z.preprocess(emptyToNull, idStringSchema.nullable().optional()),
    product_id: z.preprocess(emptyToNull, idStringSchema.nullable().optional()),
    category_id: z.preprocess(emptyToNull, idStringSchema.nullable().optional()),
  })
  .superRefine((item, ctx) => {
    const count =
      (item.listing_id ? 1 : 0) + (item.product_id ? 1 : 0) + (item.category_id ? 1 : 0);
    if (count !== 1) {
      ctx.addIssue({
        code: 'custom',
        message: 'Each target must specify exactly one of listing_id, product_id, or category_id',
      });
    }
  });

export const replacePromotionTargetsSchema = z.object({
  targets: z.array(promotionTargetItemSchema).max(500),
});
export type ReplacePromotionTargetsInput = z.infer<typeof replacePromotionTargetsSchema>;

// Swagger DTOs
export class CreateSellerPromotionDto {
  @ApiProperty({ example: 'Summer B2C Sale' }) name!: string;
  @ApiPropertyOptional({ nullable: true, example: 'SUMMER15' }) code?: string | null;
  @ApiProperty({ enum: ['percent', 'fixed', 'free_shipping'], example: 'percent' })
  type!: 'percent' | 'fixed' | 'free_shipping';
  @ApiPropertyOptional({ example: '15' }) value?: string;
  @ApiPropertyOptional({ enum: ['all', 'b2c', 'b2b'], default: 'all' })
  channel?: 'all' | 'b2c' | 'b2b';
  @ApiPropertyOptional({ nullable: true, example: 'USD' }) currency_code?: string | null;
  @ApiPropertyOptional({ nullable: true, example: 'US' }) country_code?: string | null;
  @ApiPropertyOptional({ example: '50' }) min_order_amount?: string;
  @ApiPropertyOptional({ nullable: true, example: '25' }) max_discount_amount?: string | null;
  @ApiPropertyOptional({ nullable: true, example: 100 }) usage_limit?: number | null;
  @ApiPropertyOptional({ nullable: true, example: 1 }) usage_limit_per_user?: number | null;
  @ApiPropertyOptional({ default: false }) is_stackable?: boolean;
  @ApiPropertyOptional({ example: '2026-12-13T00:00:00.000Z' }) starts_at?: string;
  @ApiPropertyOptional({ nullable: true, example: '2027-01-13T00:00:00.000Z' })
  ends_at?: string | null;
  @ApiPropertyOptional({ default: true }) is_active?: boolean;
}

export class UpdateSellerPromotionDto {
  @ApiPropertyOptional() name?: string;
  @ApiPropertyOptional({ nullable: true }) code?: string | null;
  @ApiPropertyOptional({ enum: ['percent', 'fixed', 'free_shipping'] })
  type?: 'percent' | 'fixed' | 'free_shipping';
  @ApiPropertyOptional() value?: string;
  @ApiPropertyOptional({ enum: ['all', 'b2c', 'b2b'] })
  channel?: 'all' | 'b2c' | 'b2b';
  @ApiPropertyOptional({ nullable: true }) currency_code?: string | null;
  @ApiPropertyOptional({ nullable: true }) country_code?: string | null;
  @ApiPropertyOptional() min_order_amount?: string;
  @ApiPropertyOptional({ nullable: true }) max_discount_amount?: string | null;
  @ApiPropertyOptional({ nullable: true }) usage_limit?: number | null;
  @ApiPropertyOptional({ nullable: true }) usage_limit_per_user?: number | null;
  @ApiPropertyOptional() is_stackable?: boolean;
  @ApiPropertyOptional() starts_at?: string;
  @ApiPropertyOptional({ nullable: true }) ends_at?: string | null;
  @ApiPropertyOptional() is_active?: boolean;
}

export class ReplacePromotionTargetsDto {
  @ApiProperty({
    type: 'array',
    example: [{ listing_id: '1' }, { category_id: '2' }],
  })
  targets!: Array<{
    listing_id?: string | null;
    product_id?: string | null;
    category_id?: string | null;
  }>;
}

export class PromotionTargetResponseDto {
  @ApiProperty() id!: string;
  @ApiProperty() target_type!: 'listing' | 'product' | 'category';
  @ApiPropertyOptional({ nullable: true }) listing_id!: string | null;
  @ApiPropertyOptional({ nullable: true }) listing_name!: string | null;
  @ApiPropertyOptional({ nullable: true }) product_id!: string | null;
  @ApiPropertyOptional({ nullable: true }) product_name!: string | null;
  @ApiPropertyOptional({ nullable: true }) category_id!: string | null;
  @ApiPropertyOptional({ nullable: true }) category_name!: string | null;
  @ApiProperty() created_at!: string;
}

export class SellerPromotionResponseDto {
  @ApiProperty() id!: string;
  @ApiProperty() seller_id!: string;
  @ApiProperty() name!: string;
  @ApiPropertyOptional({ nullable: true }) code!: string | null;
  @ApiProperty({ enum: ['percent', 'fixed', 'free_shipping'] }) type!: string;
  @ApiProperty() value!: string;
  @ApiProperty({ enum: ['all', 'b2c', 'b2b'] }) channel!: string;
  @ApiPropertyOptional({ nullable: true }) currency_code!: string | null;
  @ApiPropertyOptional({ nullable: true }) country_code!: string | null;
  @ApiProperty() min_order_amount!: string;
  @ApiPropertyOptional({ nullable: true }) max_discount_amount!: string | null;
  @ApiPropertyOptional({ nullable: true }) usage_limit!: number | null;
  @ApiPropertyOptional({ nullable: true }) usage_limit_per_user!: number | null;
  @ApiProperty() is_stackable!: boolean;
  @ApiProperty() starts_at!: string;
  @ApiPropertyOptional({ nullable: true }) ends_at!: string | null;
  @ApiProperty() is_active!: boolean;
  @ApiProperty() targets_count!: number;
  @ApiProperty({ type: [PromotionTargetResponseDto] })
  targets!: PromotionTargetResponseDto[];
  @ApiProperty() created_at!: string;
  @ApiProperty() updated_at!: string;
}

export class PaginatedSellerPromotionsDto {
  @ApiProperty({ type: [SellerPromotionResponseDto] })
  data!: SellerPromotionResponseDto[];
  @ApiProperty() meta!: { page: number; limit: number; total: number; total_pages: number };
}

export class SellerPromotionOptionsDto {
  @ApiProperty({ type: 'array' })
  currencies!: Array<{ code: string; name: string; symbol: string; minor_unit: number }>;
  @ApiProperty({ type: 'array' })
  countries!: Array<{ code: string; name: string }>;
  @ApiProperty({ type: 'array' })
  listings!: Array<{ id: string; product_id: string; product_name: string; status: string }>;
  @ApiProperty({ type: 'array' })
  products!: Array<{ id: string; name: string; status: string }>;
  @ApiProperty({ type: 'array' })
  categories!: Array<{ id: string; name: string }>;
}
