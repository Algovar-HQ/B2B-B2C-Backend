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

const snakeCode = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z][a-z0-9_]{0,62}$/, 'Code must be lowercase snake_case');

export const regionKindEnum = z.enum([
  'state',
  'province',
  'region',
  'county',
  'district',
  'emirate',
  'other',
]);

export const documentAppliesToEnum = z.enum(['seller', 'company', 'user', 'all']);

// --- Currencies ---
export const createCurrencySchema = z.object({
  code: isoCurrencyCode,
  name: z.string().trim().min(2).max(80),
  symbol: z.string().trim().min(1).max(12),
  minor_unit: z.number().int().min(0).max(4).default(2),
  is_base: z.boolean().default(false),
  is_active: z.boolean().default(true),
});
export type CreateCurrencyInput = z.infer<typeof createCurrencySchema>;

export const updateCurrencySchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    symbol: z.string().trim().min(1).max(12).optional(),
    minor_unit: z.number().int().min(0).max(4).optional(),
    is_base: z.boolean().optional(),
    is_active: z.boolean().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'At least one field must be provided' });
export type UpdateCurrencyInput = z.infer<typeof updateCurrencySchema>;

export class AdminCurrencyDto {
  @ApiProperty({ example: 'USD' })
  code!: string;
  @ApiProperty({ example: 'US Dollar' })
  name!: string;
  @ApiProperty({ example: '$' })
  symbol!: string;
  @ApiProperty({ example: 2 })
  minor_unit!: number;
  @ApiProperty({ example: true })
  is_base!: boolean;
  @ApiProperty({ example: true })
  is_active!: boolean;
  @ApiProperty()
  created_at!: string;
}

// --- Countries ---
export const createCountrySchema = z.object({
  code: isoCountryCode,
  name: z.string().trim().min(2).max(100),
  default_currency_code: isoCurrencyCode,
  default_locale: z.string().trim().min(2).max(16),
  phone_code: z.string().trim().min(1).max(16).nullable().optional(),
  is_active: z.boolean().default(true),
});
export type CreateCountryInput = z.infer<typeof createCountrySchema>;

export const updateCountrySchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    default_currency_code: isoCurrencyCode.optional(),
    default_locale: z.string().trim().min(2).max(16).optional(),
    phone_code: z.string().trim().min(1).max(16).nullable().optional(),
    is_active: z.boolean().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'At least one field must be provided' });
export type UpdateCountryInput = z.infer<typeof updateCountrySchema>;

export class AdminCountryDto {
  @ApiProperty({ example: 'US' })
  code!: string;
  @ApiProperty({ example: 'United States' })
  name!: string;
  @ApiProperty({ example: 'USD' })
  default_currency_code!: string;
  @ApiProperty({ example: 'en' })
  default_locale!: string;
  @ApiPropertyOptional({ example: '+1', nullable: true })
  phone_code!: string | null;
  @ApiProperty({ example: true })
  is_active!: boolean;
  @ApiProperty()
  created_at!: string;
  @ApiProperty()
  updated_at!: string;
}

// --- Country Regions ---
export const createCountryRegionSchema = z.object({
  code: z.string().trim().toUpperCase().min(1).max(32),
  name: z.string().trim().min(2).max(100),
  kind: regionKindEnum.default('state'),
  is_active: z.boolean().default(true),
});
export type CreateCountryRegionInput = z.infer<typeof createCountryRegionSchema>;

export const updateCountryRegionSchema = z
  .object({
    code: z.string().trim().toUpperCase().min(1).max(32).optional(),
    name: z.string().trim().min(2).max(100).optional(),
    kind: regionKindEnum.optional(),
    is_active: z.boolean().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'At least one field must be provided' });
export type UpdateCountryRegionInput = z.infer<typeof updateCountryRegionSchema>;

export class AdminCountryRegionDto {
  @ApiProperty({ example: '1' })
  id!: string;
  @ApiProperty({ example: 'US' })
  country_code!: string;
  @ApiProperty({ example: 'CA' })
  code!: string;
  @ApiProperty({ example: 'California' })
  name!: string;
  @ApiProperty({ example: 'state' })
  kind!: string;
  @ApiProperty({ example: true })
  is_active!: boolean;
  @ApiProperty()
  created_at!: string;
  @ApiProperty()
  updated_at!: string;
}

// --- Units ---
export const createUnitSchema = z.object({
  code: snakeCode,
  name: z.string().trim().min(1).max(80),
  allows_fraction: z.boolean().default(false),
});
export type CreateUnitInput = z.infer<typeof createUnitSchema>;

export const updateUnitSchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    allows_fraction: z.boolean().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'At least one field must be provided' });
export type UpdateUnitInput = z.infer<typeof updateUnitSchema>;

export class AdminUnitDto {
  @ApiProperty({ example: 'kg' })
  code!: string;
  @ApiProperty({ example: 'Kilograms' })
  name!: string;
  @ApiProperty({ example: true })
  allows_fraction!: boolean;
  @ApiProperty()
  created_at!: string;
}

// --- Document Types ---
export const createDocumentTypeSchema = z.object({
  code: snakeCode,
  name: z.string().trim().min(2).max(100),
  applies_to: documentAppliesToEnum,
  country_code: isoCountryCode.nullable().optional(),
  is_required: z.boolean().default(false),
  has_expiry: z.boolean().default(false),
  is_active: z.boolean().default(true),
});
export type CreateDocumentTypeInput = z.infer<typeof createDocumentTypeSchema>;

export const updateDocumentTypeSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    applies_to: documentAppliesToEnum.optional(),
    country_code: isoCountryCode.nullable().optional(),
    is_required: z.boolean().optional(),
    has_expiry: z.boolean().optional(),
    is_active: z.boolean().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'At least one field must be provided' });
export type UpdateDocumentTypeInput = z.infer<typeof updateDocumentTypeSchema>;

export class AdminDocumentTypeDto {
  @ApiProperty({ example: 'seller_trade_license' })
  code!: string;
  @ApiProperty({ example: 'Trade License' })
  name!: string;
  @ApiProperty({ example: 'seller' })
  applies_to!: string;
  @ApiPropertyOptional({ example: null, nullable: true })
  country_code!: string | null;
  @ApiProperty({ example: true })
  is_required!: boolean;
  @ApiProperty({ example: true })
  has_expiry!: boolean;
  @ApiProperty({ example: true })
  is_active!: boolean;
  @ApiProperty()
  created_at!: string;
  @ApiProperty()
  updated_at!: string;
}

export const referenceListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).max(500).default(15),
  search: z.string().trim().max(120).optional(),
});
export type ReferenceListQuery = z.infer<typeof referenceListQuerySchema>;

export class AdminCurrenciesPageDto {
  @ApiProperty({ type: [AdminCurrencyDto] })
  items!: AdminCurrencyDto[];
  @ApiProperty()
  total!: number;
  @ApiProperty()
  page!: number;
  @ApiProperty()
  page_size!: number;
}

export class AdminCountriesPageDto {
  @ApiProperty({ type: [AdminCountryDto] })
  items!: AdminCountryDto[];
  @ApiProperty()
  total!: number;
  @ApiProperty()
  page!: number;
  @ApiProperty()
  page_size!: number;
}

export class AdminCountryRegionsPageDto {
  @ApiProperty({ type: [AdminCountryRegionDto] })
  items!: AdminCountryRegionDto[];
  @ApiProperty()
  total!: number;
  @ApiProperty()
  page!: number;
  @ApiProperty()
  page_size!: number;
}

export class AdminUnitsPageDto {
  @ApiProperty({ type: [AdminUnitDto] })
  items!: AdminUnitDto[];
  @ApiProperty()
  total!: number;
  @ApiProperty()
  page!: number;
  @ApiProperty()
  page_size!: number;
}

export class AdminDocumentTypesPageDto {
  @ApiProperty({ type: [AdminDocumentTypeDto] })
  items!: AdminDocumentTypeDto[];
  @ApiProperty()
  total!: number;
  @ApiProperty()
  page!: number;
  @ApiProperty()
  page_size!: number;
}
