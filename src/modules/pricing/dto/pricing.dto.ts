import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';
import { emptyToUndefined } from '../../../common/validation/query.schema';

const positiveQuantitySchema = z
  .union([
    z.number().positive(),
    z
      .string()
      .trim()
      .regex(/^\d+(?:\.\d{1,3})?$/),
  ])
  .transform((val) => (typeof val === 'number' ? val.toString() : val))
  .refine((val) => Number(val) > 0, 'Quantity must be greater than zero');

export const resolvePriceItemSchema = z.object({
  listing_variant_id: z.string().trim().regex(/^\d+$/, 'listing_variant_id must be numeric'),
  quantity: positiveQuantitySchema,
});

export const resolvePricesSchema = z.object({
  items: z.array(resolvePriceItemSchema).min(1).max(100),
  channel: z.enum(['b2c', 'b2b']).optional(),
  target_currency_code: z.preprocess(
    emptyToUndefined,
    z.string().trim().toUpperCase().length(3).optional(),
  ),
});

export type ResolvePricesInput = z.infer<typeof resolvePricesSchema>;

export class ResolvePriceItemDto {
  @ApiProperty({ example: '101' })
  listing_variant_id!: string;

  @ApiProperty({ example: '10' })
  quantity!: string;
}

export class ResolvePricesDto {
  @ApiProperty({ type: [ResolvePriceItemDto] })
  items!: ResolvePriceItemDto[];

  @ApiPropertyOptional({ enum: ['b2c', 'b2b'] })
  channel?: 'b2c' | 'b2b';

  @ApiPropertyOptional({ example: 'USD' })
  target_currency_code?: string;
}

export class PriceTierRangeDto {
  @ApiProperty({ example: '1' })
  min_qty!: string;

  @ApiPropertyOptional({ example: '4', nullable: true })
  max_qty!: string | null;

  @ApiPropertyOptional({ example: null, nullable: true })
  upper_bound_exclusive!: string | null;

  @ApiProperty({ example: '146.00' })
  unit_price!: string;

  @ApiProperty({ example: 'USD' })
  currency_code!: string;
}

export class ConvertedEstimateDto {
  @ApiProperty({ example: 'BDT' })
  currency_code!: string;

  @ApiProperty({ example: '17520.00' })
  unit_price!: string;

  @ApiProperty({ example: '87600.00' })
  line_subtotal!: string;

  @ApiProperty({ example: '120.0000000000' })
  exchange_rate!: string;

  @ApiProperty()
  effective_at!: string;

  @ApiProperty({ example: true })
  is_estimate!: true;
}

export class PricingValidationErrorDto {
  @ApiProperty({ example: 'BELOW_MOQ' })
  code!: string;

  @ApiProperty({ example: 'Minimum order quantity is 5' })
  message!: string;
}

export class ResolvedVariantPriceDto {
  @ApiProperty({ example: '101' })
  listing_variant_id!: string;

  @ApiProperty({ example: '5' })
  quantity!: string;

  @ApiProperty({ example: true })
  purchasable!: boolean;

  @ApiProperty({ example: true })
  price_visible!: boolean;

  @ApiProperty({ example: true })
  b2b_pricing_visible!: boolean;

  @ApiPropertyOptional({ enum: ['b2c', 'b2b'], nullable: true })
  channel_applied!: 'b2c' | 'b2b' | null;

  @ApiProperty({ enum: ['price_list', 'tier', 'wholesale', 'retail', 'unavailable'] })
  pricing_source!: string;

  @ApiProperty({ example: 'USD' })
  currency_code!: string;

  @ApiPropertyOptional({ example: '137.00', nullable: true })
  unit_price!: string | null;

  @ApiPropertyOptional({ example: '160.00', nullable: true })
  compare_at_price!: string | null;

  @ApiPropertyOptional({ example: 14, nullable: true })
  discount_percent!: number | null;

  @ApiPropertyOptional({ example: '685.00', nullable: true })
  line_subtotal!: string | null;

  @ApiProperty({ example: false })
  tax_inclusive!: boolean;

  @ApiProperty({ example: 'pcs' })
  unit_code!: string;

  @ApiPropertyOptional({ example: '1', nullable: true })
  min_order_qty!: string | null;

  @ApiPropertyOptional({ nullable: true })
  max_order_qty!: string | null;

  @ApiPropertyOptional({ example: '1', nullable: true })
  order_increment!: string | null;

  @ApiPropertyOptional({ type: PriceTierRangeDto, nullable: true })
  applied_tier!: PriceTierRangeDto | null;

  @ApiPropertyOptional({ type: PriceTierRangeDto, nullable: true })
  next_tier!: PriceTierRangeDto | null;

  @ApiProperty({ type: [PriceTierRangeDto] })
  price_tiers!: PriceTierRangeDto[];

  @ApiProperty({ type: [PricingValidationErrorDto] })
  validation_errors!: PricingValidationErrorDto[];

  @ApiPropertyOptional({ type: ConvertedEstimateDto, nullable: true })
  converted_estimate!: ConvertedEstimateDto | null;
}

export class ResolvePricesResponseDto {
  @ApiProperty({
    example: 'b2b_verified',
    enum: ['guest', 'customer', 'b2b_unverified', 'b2b_verified'],
  })
  viewer_tier!: 'guest' | 'customer' | 'b2b_unverified' | 'b2b_verified';

  @ApiProperty({ type: [ResolvedVariantPriceDto] })
  items!: ResolvedVariantPriceDto[];
}

export const createExchangeRateSchema = z
  .object({
    base_currency_code: z.string().trim().toUpperCase().length(3),
    quote_currency_code: z.string().trim().toUpperCase().length(3),
    rate: z
      .union([
        z.number().positive(),
        z
          .string()
          .trim()
          .regex(/^\d+(?:\.\d{1,10})?$/),
      ])
      .transform((val) => (typeof val === 'number' ? val.toFixed(6) : val))
      .refine((val) => Number(val) > 0, 'Exchange rate must be positive'),
    effective_at: z.iso.datetime().optional(),
    source: z.preprocess(emptyToUndefined, z.string().trim().min(1).max(80).optional()),
  })
  .refine((data) => data.base_currency_code !== data.quote_currency_code, {
    message: 'base_currency_code and quote_currency_code must differ',
    path: ['quote_currency_code'],
  });

export type CreateExchangeRateInput = z.infer<typeof createExchangeRateSchema>;

export class CreateExchangeRateDto {
  @ApiProperty({ example: 'USD' })
  base_currency_code!: string;

  @ApiProperty({ example: 'BDT' })
  quote_currency_code!: string;

  @ApiProperty({ example: '120.500000' })
  rate!: string;

  @ApiPropertyOptional({ example: '2026-12-14T00:00:00.000Z' })
  effective_at?: string;

  @ApiPropertyOptional({ example: 'manual_admin' })
  source?: string;
}

export const listExchangeRatesQuerySchema = z.object({
  base_currency_code: z.preprocess(
    emptyToUndefined,
    z.string().trim().toUpperCase().length(3).optional(),
  ),
  quote_currency_code: z.preprocess(
    emptyToUndefined,
    z.string().trim().toUpperCase().length(3).optional(),
  ),
});

export type ListExchangeRatesQuery = z.infer<typeof listExchangeRatesQuerySchema>;

export class ExchangeRateDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ example: 'USD' })
  base_currency_code!: string;

  @ApiProperty({ example: 'BDT' })
  quote_currency_code!: string;

  @ApiProperty({ example: '120.5000000000' })
  rate!: string;

  @ApiProperty()
  effective_at!: string;

  @ApiPropertyOptional({ nullable: true })
  source!: string | null;

  @ApiProperty()
  created_at!: string;
}
