import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

function emptyToUndefined(value: unknown): unknown {
  if (typeof value === 'string' && value.trim() === '') {
    return undefined;
  }
  return value;
}

const idStringSchema = z.string().trim().regex(/^\d+$/, 'ID must be a positive integer string');

const feeDecimalSchema = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).trim())
  .refine((v) => /^\d+(\.\d{1,4})?$/.test(v), {
    message: 'Amount must be a non-negative decimal with up to 4 fractional digits',
  });

const nullableFeeDecimalSchema = z.preprocess((value) => {
  if (value === null) return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  if (value === undefined) return undefined;
  return value;
}, feeDecimalSchema.nullable().optional());

export const shippingMethodTypeEnum = z.enum(['courier', 'freight', 'pickup', 'digital']);

export const listSellerShippingMethodsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.preprocess(emptyToUndefined, z.string().trim().max(120).optional()),
  is_active: z.preprocess((val) => {
    if (val === 'true' || val === true) return true;
    if (val === 'false' || val === false) return false;
    return undefined;
  }, z.boolean().optional()),
});
export type ListSellerShippingMethodsQuery = z.infer<typeof listSellerShippingMethodsQuerySchema>;

export const createSellerShippingMethodSchema = z.object({
  carrier_id: z.preprocess(emptyToUndefined, idStringSchema.nullable().optional()),
  name: z.string().trim().min(1).max(160),
  type: shippingMethodTypeEnum.default('courier'),
  supports_cod: z.boolean().default(true),
  is_active: z.boolean().default(true),
});
export type CreateSellerShippingMethodInput = z.infer<typeof createSellerShippingMethodSchema>;

export const updateSellerShippingMethodSchema = z.object({
  carrier_id: z.preprocess((value) => {
    if (value === null) return null;
    if (typeof value === 'string' && value.trim() === '') return null;
    return value;
  }, idStringSchema.nullable().optional()),
  name: z.string().trim().min(1).max(160).optional(),
  type: shippingMethodTypeEnum.optional(),
  supports_cod: z.boolean().optional(),
  is_active: z.boolean().optional(),
});
export type UpdateSellerShippingMethodInput = z.infer<typeof updateSellerShippingMethodSchema>;

export const replaceShippingMethodCountriesSchema = z.object({
  countries: z
    .array(
      z.object({
        country_code: z.string().trim().toUpperCase().length(2),
        is_active: z.boolean().default(true),
      }),
    )
    .max(250),
});
export type ReplaceShippingMethodCountriesInput = z.infer<
  typeof replaceShippingMethodCountriesSchema
>;

export const replaceShippingMethodRatesSchema = z.object({
  rates: z
    .array(
      z
        .object({
          zone_id: idStringSchema,
          currency_code: z.string().trim().toUpperCase().length(3),
          base_fee: feeDecimalSchema,
          fee_per_kg: feeDecimalSchema.default('0'),
          free_shipping_min_amount: nullableFeeDecimalSchema,
          min_days: z.coerce.number().int().min(0).max(365).default(1),
          max_days: z.coerce.number().int().min(0).max(365).default(3),
        })
        .superRefine((rate, ctx) => {
          if (rate.max_days < rate.min_days) {
            ctx.addIssue({
              code: 'custom',
              path: ['max_days'],
              message: 'max_days must be greater than or equal to min_days',
            });
          }
        }),
    )
    .max(200),
});
export type ReplaceShippingMethodRatesInput = z.infer<typeof replaceShippingMethodRatesSchema>;

// Swagger DTOs
export class CreateSellerShippingMethodDto {
  @ApiPropertyOptional({ nullable: true, example: '1' })
  carrier_id?: string | null;

  @ApiProperty({ example: 'Express Seller Courier' })
  name!: string;

  @ApiPropertyOptional({ enum: ['courier', 'freight', 'pickup', 'digital'], default: 'courier' })
  type?: 'courier' | 'freight' | 'pickup' | 'digital';

  @ApiPropertyOptional({ default: true })
  supports_cod?: boolean;

  @ApiPropertyOptional({ default: true })
  is_active?: boolean;
}

export class UpdateSellerShippingMethodDto {
  @ApiPropertyOptional({ nullable: true }) carrier_id?: string | null;
  @ApiPropertyOptional() name?: string;
  @ApiPropertyOptional({ enum: ['courier', 'freight', 'pickup', 'digital'] })
  type?: 'courier' | 'freight' | 'pickup' | 'digital';
  @ApiPropertyOptional() supports_cod?: boolean;
  @ApiPropertyOptional() is_active?: boolean;
}

export class ReplaceShippingMethodCountriesDto {
  @ApiProperty({
    type: 'array',
    example: [{ country_code: 'US', is_active: true }],
  })
  countries!: Array<{ country_code: string; is_active?: boolean }>;
}

export class ReplaceShippingMethodRatesDto {
  @ApiProperty({
    type: 'array',
    example: [
      {
        zone_id: '1',
        currency_code: 'USD',
        base_fee: '12.50',
        fee_per_kg: '2.00',
        free_shipping_min_amount: '150.00',
        min_days: 2,
        max_days: 5,
      },
    ],
  })
  rates!: Array<{
    zone_id: string;
    currency_code: string;
    base_fee: string;
    fee_per_kg?: string;
    free_shipping_min_amount?: string | null;
    min_days?: number;
    max_days?: number;
  }>;
}

export class ShippingMethodCountryResponseDto {
  @ApiProperty() country_code!: string;
  @ApiProperty() country_name!: string;
  @ApiProperty() is_active!: boolean;
}

export class ShippingMethodRateResponseDto {
  @ApiProperty() id!: string;
  @ApiProperty() zone_id!: string;
  @ApiProperty() zone_name!: string;
  @ApiProperty() currency_code!: string;
  @ApiProperty() base_fee!: string;
  @ApiProperty() fee_per_kg!: string;
  @ApiPropertyOptional({ nullable: true }) free_shipping_min_amount!: string | null;
  @ApiProperty() min_days!: number;
  @ApiProperty() max_days!: number;
}

export class SellerShippingMethodResponseDto {
  @ApiProperty() id!: string;
  @ApiProperty() seller_id!: string;
  @ApiPropertyOptional({ nullable: true }) carrier_id!: string | null;
  @ApiPropertyOptional({ nullable: true }) carrier_name!: string | null;
  @ApiProperty() name!: string;
  @ApiProperty() type!: string;
  @ApiProperty() supports_cod!: boolean;
  @ApiProperty() is_active!: boolean;
  @ApiProperty() countries_count!: number;
  @ApiProperty() rates_count!: number;
  @ApiProperty({ type: [ShippingMethodCountryResponseDto] })
  countries!: ShippingMethodCountryResponseDto[];
  @ApiProperty({ type: [ShippingMethodRateResponseDto] })
  rates!: ShippingMethodRateResponseDto[];
  @ApiProperty() created_at!: string;
  @ApiProperty() updated_at!: string;
}

export class PaginatedSellerShippingMethodsDto {
  @ApiProperty({ type: [SellerShippingMethodResponseDto] })
  data!: SellerShippingMethodResponseDto[];
  @ApiProperty() meta!: { page: number; limit: number; total: number; total_pages: number };
}

export class SellerShippingOptionsDto {
  @ApiProperty({ type: 'array' })
  carriers!: Array<{ id: string; code: string; name: string }>;
  @ApiProperty({ type: 'array' })
  zones!: Array<{ id: string; name: string; country_code: string | null }>;
  @ApiProperty({ type: 'array' })
  countries!: Array<{ code: string; name: string }>;
  @ApiProperty({ type: 'array' })
  currencies!: Array<{ code: string; name: string; symbol: string; minor_unit: number }>;
}
