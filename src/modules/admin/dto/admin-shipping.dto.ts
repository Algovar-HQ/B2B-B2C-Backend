import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

const numericId = z.string().regex(/^\d+$/, 'Must be a positive numeric ID');
const snakeCode = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z][a-z0-9_-]{1,62}$/, 'Must be lowercase alphanumeric with _ or -');
const isoCountryCode = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{2}$/, 'Must be ISO 3166-1 alpha-2 country code');
const isoCurrencyCode = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, 'Must be ISO 4217 3-letter currency code');

export const SHIPPING_METHOD_TYPES = ['courier', 'freight', 'pickup', 'digital'] as const;

export const shippingListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).max(500).default(15),
  search: z.string().trim().max(120).optional(),
});
export type ShippingListQuery = z.infer<typeof shippingListQuerySchema>;

export const listShippingRatesQuerySchema = shippingListQuerySchema.extend({
  shipping_method_id: numericId.optional(),
  zone_id: numericId.optional(),
});
export type ListShippingRatesQuery = z.infer<typeof listShippingRatesQuerySchema>;

// ======================== CARRIERS ========================

export const createCarrierSchema = z.object({
  code: snakeCode,
  name: z.string().trim().min(2).max(120),
  tracking_url_template: z.string().trim().url().max(500).nullable().optional(),
  is_active: z.boolean().default(true),
});
export type CreateCarrierInput = z.infer<typeof createCarrierSchema>;

export const updateCarrierSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    tracking_url_template: z.string().trim().url().max(500).nullable().optional(),
    is_active: z.boolean().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'At least one field must be provided' });
export type UpdateCarrierInput = z.infer<typeof updateCarrierSchema>;

// ======================== SHIPPING ZONES & AREAS ========================

export const createShippingZoneSchema = z.object({
  name: z.string().trim().min(2).max(120),
  country_code: isoCountryCode.nullable().optional(),
  is_active: z.boolean().default(true),
});
export type CreateShippingZoneInput = z.infer<typeof createShippingZoneSchema>;

export const updateShippingZoneSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    country_code: isoCountryCode.nullable().optional(),
    is_active: z.boolean().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'At least one field must be provided' });
export type UpdateShippingZoneInput = z.infer<typeof updateShippingZoneSchema>;

export const shippingZoneAreaItemSchema = z.object({
  country_code: isoCountryCode,
  region: z.string().trim().min(1).max(100).nullable().optional(),
});

export const putShippingZoneAreasSchema = z.object({
  items: z.array(shippingZoneAreaItemSchema).max(500),
});
export type PutShippingZoneAreasInput = z.infer<typeof putShippingZoneAreasSchema>;

// ======================== SHIPPING METHODS & COUNTRIES ========================

export const createShippingMethodSchema = z.object({
  carrier_id: numericId.nullable().optional(),
  name: z.string().trim().min(2).max(120),
  type: z.enum(SHIPPING_METHOD_TYPES).default('courier'),
  supports_cod: z.boolean().default(true),
  is_active: z.boolean().default(true),
});
export type CreateShippingMethodInput = z.infer<typeof createShippingMethodSchema>;

export const updateShippingMethodSchema = z
  .object({
    carrier_id: numericId.nullable().optional(),
    name: z.string().trim().min(2).max(120).optional(),
    type: z.enum(SHIPPING_METHOD_TYPES).optional(),
    supports_cod: z.boolean().optional(),
    is_active: z.boolean().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'At least one field must be provided' });
export type UpdateShippingMethodInput = z.infer<typeof updateShippingMethodSchema>;

export const shippingMethodCountryItemSchema = z.object({
  country_code: isoCountryCode,
  is_active: z.boolean().default(true),
});

export const putShippingMethodCountriesSchema = z.object({
  items: z.array(shippingMethodCountryItemSchema).max(300),
});
export type PutShippingMethodCountriesInput = z.infer<typeof putShippingMethodCountriesSchema>;

// ======================== SHIPPING RATES ========================

export const createShippingRateSchema = z
  .object({
    shipping_method_id: numericId,
    zone_id: numericId,
    currency_code: isoCurrencyCode,
    base_fee: z.number().min(0),
    fee_per_kg: z.number().min(0).default(0),
    free_shipping_min_amount: z.number().min(0).nullable().optional(),
    min_days: z.number().int().min(0).default(1),
    max_days: z.number().int().min(0).default(3),
  })
  .refine((d) => d.max_days >= d.min_days, {
    message: 'max_days must be greater than or equal to min_days',
  });
export type CreateShippingRateInput = z.infer<typeof createShippingRateSchema>;

export const updateShippingRateSchema = z
  .object({
    currency_code: isoCurrencyCode.optional(),
    base_fee: z.number().min(0).optional(),
    fee_per_kg: z.number().min(0).optional(),
    free_shipping_min_amount: z.number().min(0).nullable().optional(),
    min_days: z.number().int().min(0).optional(),
    max_days: z.number().int().min(0).optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'At least one field must be provided' });
export type UpdateShippingRateInput = z.infer<typeof updateShippingRateSchema>;

// ======================== SWAGGER DTO CLASSES ========================

export class CreateCarrierDto {
  @ApiProperty({ example: 'dhl_express' })
  code!: string;
  @ApiProperty({ example: 'DHL Express' })
  name!: string;
  @ApiPropertyOptional({
    example: 'https://www.dhl.com/en/express/tracking.html?AWB={tracking_number}',
    nullable: true,
  })
  tracking_url_template?: string | null;
  @ApiPropertyOptional({ default: true })
  is_active?: boolean;
}

export class UpdateCarrierDto {
  @ApiPropertyOptional({ example: 'DHL Express Worldwide' })
  name?: string;
  @ApiPropertyOptional({ nullable: true })
  tracking_url_template?: string | null;
  @ApiPropertyOptional()
  is_active?: boolean;
}

export class AdminCarrierDto {
  @ApiProperty()
  id!: string;
  @ApiProperty()
  code!: string;
  @ApiProperty()
  name!: string;
  @ApiPropertyOptional({ nullable: true })
  tracking_url_template!: string | null;
  @ApiProperty()
  is_active!: boolean;
  @ApiProperty()
  methods_count!: number;
  @ApiProperty()
  created_at!: string;
  @ApiProperty()
  updated_at!: string;
}

export class AdminCarriersPageDto {
  @ApiProperty({ type: [AdminCarrierDto] })
  items!: AdminCarrierDto[];
  @ApiProperty()
  total!: number;
  @ApiProperty()
  page!: number;
  @ApiProperty()
  page_size!: number;
}

export class CreateShippingZoneDto {
  @ApiProperty({ example: 'North America' })
  name!: string;
  @ApiPropertyOptional({ example: 'US', nullable: true })
  country_code?: string | null;
  @ApiPropertyOptional({ default: true })
  is_active?: boolean;
}

export class UpdateShippingZoneDto {
  @ApiPropertyOptional()
  name?: string;
  @ApiPropertyOptional({ nullable: true })
  country_code?: string | null;
  @ApiPropertyOptional()
  is_active?: boolean;
}

export class ShippingZoneAreaItemDto {
  @ApiProperty({ example: 'US' })
  country_code!: string;
  @ApiPropertyOptional({ example: 'CA', nullable: true })
  region?: string | null;
}

export class PutShippingZoneAreasDto {
  @ApiProperty({ type: [ShippingZoneAreaItemDto] })
  items!: ShippingZoneAreaItemDto[];
}

export class AdminShippingZoneAreaDto {
  @ApiProperty()
  id!: string;
  @ApiProperty()
  zone_id!: string;
  @ApiProperty()
  country_code!: string;
  @ApiPropertyOptional({ nullable: true })
  region!: string | null;
  @ApiProperty()
  created_at!: string;
}

export class AdminShippingZoneDto {
  @ApiProperty()
  id!: string;
  @ApiProperty()
  name!: string;
  @ApiPropertyOptional({ nullable: true })
  country_code!: string | null;
  @ApiProperty()
  is_active!: boolean;
  @ApiProperty({ type: [AdminShippingZoneAreaDto] })
  areas!: AdminShippingZoneAreaDto[];
  @ApiProperty()
  rates_count!: number;
  @ApiProperty()
  created_at!: string;
  @ApiProperty()
  updated_at!: string;
}

export class AdminShippingZonesPageDto {
  @ApiProperty({ type: [AdminShippingZoneDto] })
  items!: AdminShippingZoneDto[];
  @ApiProperty()
  total!: number;
  @ApiProperty()
  page!: number;
  @ApiProperty()
  page_size!: number;
}

export class CreateShippingMethodDto {
  @ApiPropertyOptional({ nullable: true })
  carrier_id?: string | null;
  @ApiProperty({ example: 'Platform Standard Courier' })
  name!: string;
  @ApiPropertyOptional({ enum: SHIPPING_METHOD_TYPES, default: 'courier' })
  type?: (typeof SHIPPING_METHOD_TYPES)[number];
  @ApiPropertyOptional({ default: true })
  supports_cod?: boolean;
  @ApiPropertyOptional({ default: true })
  is_active?: boolean;
}

export class UpdateShippingMethodDto {
  @ApiPropertyOptional({ nullable: true })
  carrier_id?: string | null;
  @ApiPropertyOptional()
  name?: string;
  @ApiPropertyOptional({ enum: SHIPPING_METHOD_TYPES })
  type?: (typeof SHIPPING_METHOD_TYPES)[number];
  @ApiPropertyOptional()
  supports_cod?: boolean;
  @ApiPropertyOptional()
  is_active?: boolean;
}

export class ShippingMethodCountryItemDto {
  @ApiProperty({ example: 'US' })
  country_code!: string;
  @ApiPropertyOptional({ default: true })
  is_active?: boolean;
}

export class PutShippingMethodCountriesDto {
  @ApiProperty({ type: [ShippingMethodCountryItemDto] })
  items!: ShippingMethodCountryItemDto[];
}

export class AdminShippingMethodCountryDto {
  @ApiProperty()
  shipping_method_id!: string;
  @ApiProperty()
  country_code!: string;
  @ApiProperty()
  is_active!: boolean;
}

export class AdminShippingMethodDto {
  @ApiProperty()
  id!: string;
  @ApiPropertyOptional({ nullable: true })
  carrier_id!: string | null;
  @ApiPropertyOptional({ nullable: true })
  carrier_name!: string | null;
  @ApiProperty()
  name!: string;
  @ApiProperty()
  type!: string;
  @ApiProperty()
  supports_cod!: boolean;
  @ApiProperty()
  is_active!: boolean;
  @ApiProperty({ type: [AdminShippingMethodCountryDto] })
  countries!: AdminShippingMethodCountryDto[];
  @ApiProperty()
  rates_count!: number;
  @ApiProperty()
  created_at!: string;
  @ApiProperty()
  updated_at!: string;
}

export class AdminShippingMethodsPageDto {
  @ApiProperty({ type: [AdminShippingMethodDto] })
  items!: AdminShippingMethodDto[];
  @ApiProperty()
  total!: number;
  @ApiProperty()
  page!: number;
  @ApiProperty()
  page_size!: number;
}

export class CreateShippingRateDto {
  @ApiProperty({ example: '1' })
  shipping_method_id!: string;
  @ApiProperty({ example: '1' })
  zone_id!: string;
  @ApiProperty({ example: 'USD' })
  currency_code!: string;
  @ApiProperty({ example: 15 })
  base_fee!: number;
  @ApiPropertyOptional({ example: 2.5, default: 0 })
  fee_per_kg?: number;
  @ApiPropertyOptional({ example: 200, nullable: true })
  free_shipping_min_amount?: number | null;
  @ApiPropertyOptional({ example: 1, default: 1 })
  min_days?: number;
  @ApiPropertyOptional({ example: 3, default: 3 })
  max_days?: number;
}

export class UpdateShippingRateDto {
  @ApiPropertyOptional({ example: 'USD' })
  currency_code?: string;
  @ApiPropertyOptional({ example: 18 })
  base_fee?: number;
  @ApiPropertyOptional({ example: 3 })
  fee_per_kg?: number;
  @ApiPropertyOptional({ nullable: true })
  free_shipping_min_amount?: number | null;
  @ApiPropertyOptional()
  min_days?: number;
  @ApiPropertyOptional()
  max_days?: number;
}

export class AdminShippingRateDto {
  @ApiProperty()
  id!: string;
  @ApiProperty()
  shipping_method_id!: string;
  @ApiProperty()
  shipping_method_name!: string;
  @ApiProperty()
  zone_id!: string;
  @ApiProperty()
  zone_name!: string;
  @ApiProperty()
  currency_code!: string;
  @ApiProperty()
  base_fee!: string;
  @ApiProperty()
  fee_per_kg!: string;
  @ApiPropertyOptional({ nullable: true })
  free_shipping_min_amount!: string | null;
  @ApiProperty()
  min_days!: number;
  @ApiProperty()
  max_days!: number;
  @ApiProperty()
  created_at!: string;
}

export class AdminShippingRatesPageDto {
  @ApiProperty({ type: [AdminShippingRateDto] })
  items!: AdminShippingRateDto[];
  @ApiProperty()
  total!: number;
  @ApiProperty()
  page!: number;
  @ApiProperty()
  page_size!: number;
}
