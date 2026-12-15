import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

const isoCurrencyCode = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, 'Must be an ISO 4217 3-letter currency code');

const isoCountryCode = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{2}$/, 'Must be an ISO 3166-1 alpha-2 country code');

const numericIdString = z.string().trim().regex(/^\d+$/, 'Must be a numeric ID');

const dateString = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be YYYY-MM-DD date');

export const taxTypeEnum = z.enum(['VAT', 'GST', 'SALES_TAX', 'WITHHOLDING', 'CUSTOMS', 'OTHER']);

// --- Exchange Rates (AD-06) ---
export const fxTaxListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).max(500).default(15),
  search: z.string().trim().max(120).optional(),
});
export type FxTaxListQuery = z.infer<typeof fxTaxListQuerySchema>;

export const listExchangeRatesQuerySchema = fxTaxListQuerySchema.extend({
  base_currency_code: isoCurrencyCode.optional(),
  quote_currency_code: isoCurrencyCode.optional(),
});
export type ListExchangeRatesQuery = z.infer<typeof listExchangeRatesQuerySchema>;

export const createExchangeRateSchema = z
  .object({
    base_currency_code: isoCurrencyCode,
    quote_currency_code: isoCurrencyCode,
    rate: z.number().positive(),
    effective_at: z.string().datetime({ offset: true }).optional(),
    source: z.string().trim().max(80).nullable().optional(),
  })
  .refine((d) => d.base_currency_code !== d.quote_currency_code, {
    message: 'Base and quote currencies must be different',
    path: ['quote_currency_code'],
  });
export type CreateExchangeRateInput = z.infer<typeof createExchangeRateSchema>;

export const updateExchangeRateSchema = z
  .object({
    rate: z.number().positive().optional(),
    effective_at: z.string().datetime({ offset: true }).optional(),
    source: z.string().trim().max(80).nullable().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'At least one field must be provided' });
export type UpdateExchangeRateInput = z.infer<typeof updateExchangeRateSchema>;

export class AdminExchangeRateDto {
  @ApiProperty({ example: '1' })
  id!: string;
  @ApiProperty({ example: 'USD' })
  base_currency_code!: string;
  @ApiProperty({ example: 'EUR' })
  quote_currency_code!: string;
  @ApiProperty({ example: '0.9250000000' })
  rate!: string;
  @ApiProperty()
  effective_at!: string;
  @ApiPropertyOptional({ example: 'ECB', nullable: true })
  source!: string | null;
  @ApiProperty()
  created_at!: string;
}

// --- Tax Categories (AD-07) ---
export const createTaxCategorySchema = z.object({
  code: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z][a-z0-9_]{1,62}$/, 'Must be snake_case'),
  name: z.string().trim().min(2).max(80),
});
export type CreateTaxCategoryInput = z.infer<typeof createTaxCategorySchema>;

export const updateTaxCategorySchema = z.object({
  name: z.string().trim().min(2).max(80),
});
export type UpdateTaxCategoryInput = z.infer<typeof updateTaxCategorySchema>;

export class AdminTaxCategoryDto {
  @ApiProperty({ example: '1' })
  id!: string;
  @ApiProperty({ example: 'standard' })
  code!: string;
  @ApiProperty({ example: 'Standard Rate' })
  name!: string;
  @ApiProperty()
  created_at!: string;
  @ApiProperty()
  updated_at!: string;
}

// --- Tax Jurisdictions (AD-07) ---
export const createTaxJurisdictionSchema = z.object({
  country_code: isoCountryCode,
  region_id: numericIdString.nullable().optional(),
  code: z.string().trim().toUpperCase().min(2).max(40),
  name: z.string().trim().min(2).max(100),
  is_active: z.boolean().default(true),
});
export type CreateTaxJurisdictionInput = z.infer<typeof createTaxJurisdictionSchema>;

export const updateTaxJurisdictionSchema = z
  .object({
    region_id: numericIdString.nullable().optional(),
    name: z.string().trim().min(2).max(100).optional(),
    is_active: z.boolean().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'At least one field must be provided' });
export type UpdateTaxJurisdictionInput = z.infer<typeof updateTaxJurisdictionSchema>;

export class AdminTaxJurisdictionDto {
  @ApiProperty({ example: '1' })
  id!: string;
  @ApiProperty({ example: 'US' })
  country_code!: string;
  @ApiPropertyOptional({ example: '1', nullable: true })
  region_id!: string | null;
  @ApiProperty({ example: 'US-CA' })
  code!: string;
  @ApiProperty({ example: 'California State Sales Tax' })
  name!: string;
  @ApiProperty({ example: true })
  is_active!: boolean;
  @ApiProperty()
  created_at!: string;
  @ApiProperty()
  updated_at!: string;
}

// --- Tax Rates (AD-07) ---
export const createTaxRateSchema = z
  .object({
    tax_category_id: numericIdString,
    jurisdiction_id: numericIdString,
    tax_type: taxTypeEnum.default('VAT'),
    rate: z.number().min(0).max(1),
    is_inclusive: z.boolean().default(false),
    reverse_charge: z.boolean().default(false),
    valid_from: dateString,
    valid_to: dateString.nullable().optional(),
    is_active: z.boolean().default(true),
  })
  .refine((d) => !d.valid_to || d.valid_to > d.valid_from, {
    message: 'valid_to must be after valid_from',
    path: ['valid_to'],
  });
export type CreateTaxRateInput = z.infer<typeof createTaxRateSchema>;

export const updateTaxRateSchema = z
  .object({
    tax_type: taxTypeEnum.optional(),
    rate: z.number().min(0).max(1).optional(),
    is_inclusive: z.boolean().optional(),
    reverse_charge: z.boolean().optional(),
    valid_from: dateString.optional(),
    valid_to: dateString.nullable().optional(),
    is_active: z.boolean().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'At least one field must be provided' });
export type UpdateTaxRateInput = z.infer<typeof updateTaxRateSchema>;

export class AdminTaxRateDto {
  @ApiProperty({ example: '1' })
  id!: string;
  @ApiProperty({ example: '1' })
  tax_category_id!: string;
  @ApiProperty({ example: 'standard' })
  tax_category_code!: string;
  @ApiProperty({ example: 'US' })
  country_code!: string;
  @ApiProperty({ example: '1' })
  jurisdiction_id!: string;
  @ApiProperty({ example: 'US-CA' })
  jurisdiction_code!: string;
  @ApiProperty({ example: 'SALES_TAX' })
  tax_type!: string;
  @ApiProperty({ example: '0.072500' })
  rate!: string;
  @ApiProperty({ example: false })
  is_inclusive!: boolean;
  @ApiProperty({ example: false })
  reverse_charge!: boolean;
  @ApiProperty({ example: '2026-01-01' })
  valid_from!: string;
  @ApiPropertyOptional({ example: null, nullable: true })
  valid_to!: string | null;
  @ApiProperty({ example: true })
  is_active!: boolean;
  @ApiProperty()
  created_at!: string;
}

export class AdminExchangeRatesPageDto {
  @ApiProperty({ type: [AdminExchangeRateDto] })
  items!: AdminExchangeRateDto[];
  @ApiProperty()
  total!: number;
  @ApiProperty()
  page!: number;
  @ApiProperty()
  page_size!: number;
}

export class AdminTaxCategoriesPageDto {
  @ApiProperty({ type: [AdminTaxCategoryDto] })
  items!: AdminTaxCategoryDto[];
  @ApiProperty()
  total!: number;
  @ApiProperty()
  page!: number;
  @ApiProperty()
  page_size!: number;
}

export class AdminTaxJurisdictionsPageDto {
  @ApiProperty({ type: [AdminTaxJurisdictionDto] })
  items!: AdminTaxJurisdictionDto[];
  @ApiProperty()
  total!: number;
  @ApiProperty()
  page!: number;
  @ApiProperty()
  page_size!: number;
}

export class AdminTaxRatesPageDto {
  @ApiProperty({ type: [AdminTaxRateDto] })
  items!: AdminTaxRateDto[];
  @ApiProperty()
  total!: number;
  @ApiProperty()
  page!: number;
  @ApiProperty()
  page_size!: number;
}
