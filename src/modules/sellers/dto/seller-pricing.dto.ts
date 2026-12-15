import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

function emptyToUndefined(value: unknown): unknown {
  if (typeof value === 'string' && value.trim() === '') {
    return undefined;
  }
  return value;
}

const idStringSchema = z.string().trim().regex(/^\d+$/, 'ID must be a positive integer string');

const decimalPriceSchema = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).trim())
  .refine((v) => /^\d+(\.\d{1,4})?$/.test(v), {
    message: 'unit_price must be a non-negative decimal with up to 4 fractional digits',
  });

const decimalQtySchema = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).trim())
  .refine((v) => /^\d+(\.\d{1,3})?$/.test(v) && Number(v) > 0, {
    message: 'min_qty must be a positive decimal with up to 3 fractional digits',
  });

const nullableDateStringSchema = z.preprocess(
  (value) => {
    if (value === null) return null;
    if (typeof value === 'string' && value.trim() === '') return null;
    if (value === undefined) return undefined;
    return value;
  },
  z.string().datetime({ offset: true }).nullable().optional(),
);

export const replacePriceTiersSchema = z.object({
  tiers: z
    .array(
      z.object({
        min_qty: decimalQtySchema,
        unit_price: decimalPriceSchema,
        currency_code: z.preprocess(
          emptyToUndefined,
          z.string().trim().toUpperCase().length(3).optional(),
        ),
      }),
    )
    .max(50),
});
export type ReplacePriceTiersInput = z.infer<typeof replacePriceTiersSchema>;

export const listPriceListsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.preprocess(emptyToUndefined, z.string().trim().max(120).optional()),
  is_active: z.preprocess((val) => {
    if (val === 'true' || val === true) return true;
    if (val === 'false' || val === false) return false;
    return undefined;
  }, z.boolean().optional()),
});
export type ListPriceListsQuery = z.infer<typeof listPriceListsQuerySchema>;

export const createPriceListSchema = z
  .object({
    name: z.string().trim().min(1).max(160),
    currency_code: z.string().trim().toUpperCase().length(3),
    country_code: z.preprocess(
      emptyToUndefined,
      z.string().trim().toUpperCase().length(2).nullable().optional(),
    ),
    priority: z.coerce.number().int().min(-1000).max(10000).default(0),
    starts_at: nullableDateStringSchema,
    ends_at: nullableDateStringSchema,
    is_active: z.boolean().default(true),
  })
  .superRefine((data, ctx) => {
    if (data.starts_at && data.ends_at && new Date(data.ends_at) <= new Date(data.starts_at)) {
      ctx.addIssue({
        code: 'custom',
        path: ['ends_at'],
        message: 'ends_at must be after starts_at',
      });
    }
  });
export type CreatePriceListInput = z.infer<typeof createPriceListSchema>;

export const updatePriceListSchema = z.object({
  name: z.string().trim().min(1).max(160).optional(),
  country_code: z.preprocess((value) => {
    if (value === null) return null;
    if (typeof value === 'string' && value.trim() === '') return null;
    return value;
  }, z.string().trim().toUpperCase().length(2).nullable().optional()),
  priority: z.coerce.number().int().min(-1000).max(10000).optional(),
  starts_at: nullableDateStringSchema,
  ends_at: nullableDateStringSchema,
  is_active: z.boolean().optional(),
});
export type UpdatePriceListInput = z.infer<typeof updatePriceListSchema>;

export const assignPriceListCompanySchema = z.object({
  company_id: idStringSchema,
});
export type AssignPriceListCompanyInput = z.infer<typeof assignPriceListCompanySchema>;

export const replacePriceListItemsSchema = z.object({
  items: z
    .array(
      z.object({
        listing_variant_id: idStringSchema,
        min_qty: decimalQtySchema.default('1'),
        unit_price: decimalPriceSchema,
        currency_code: z.preprocess(
          emptyToUndefined,
          z.string().trim().toUpperCase().length(3).optional(),
        ),
      }),
    )
    .max(500),
});
export type ReplacePriceListItemsInput = z.infer<typeof replacePriceListItemsSchema>;

export class ReplacePriceTiersDto {
  @ApiProperty({
    type: 'array',
    example: [
      { min_qty: '10', unit_price: '125.00', currency_code: 'USD' },
      { min_qty: '50', unit_price: '110.00', currency_code: 'USD' },
    ],
  })
  tiers!: Array<{ min_qty: string; unit_price: string; currency_code?: string }>;
}

export class CreatePriceListDto {
  @ApiProperty({ example: 'Tier-1 Distributors 2027' })
  name!: string;

  @ApiProperty({ example: 'USD' })
  currency_code!: string;

  @ApiPropertyOptional({ nullable: true, example: 'DE' })
  country_code?: string | null;

  @ApiPropertyOptional({ default: 0, example: 10 })
  priority?: number;

  @ApiPropertyOptional({ nullable: true, example: '2027-01-01T00:00:00.000Z' })
  starts_at?: string | null;

  @ApiPropertyOptional({ nullable: true, example: '2027-12-31T23:59:59.000Z' })
  ends_at?: string | null;

  @ApiPropertyOptional({ default: true })
  is_active?: boolean;
}

export class UpdatePriceListDto {
  @ApiPropertyOptional()
  name?: string;

  @ApiPropertyOptional({ nullable: true })
  country_code?: string | null;

  @ApiPropertyOptional()
  priority?: number;

  @ApiPropertyOptional({ nullable: true })
  starts_at?: string | null;

  @ApiPropertyOptional({ nullable: true })
  ends_at?: string | null;

  @ApiPropertyOptional()
  is_active?: boolean;
}

export class AssignPriceListCompanyDto {
  @ApiProperty({ example: '3' })
  company_id!: string;
}

export class ReplacePriceListItemsDto {
  @ApiProperty({
    type: 'array',
    example: [{ listing_variant_id: '15', min_qty: '10', unit_price: '99.50' }],
  })
  items!: Array<{
    listing_variant_id: string;
    min_qty: string;
    unit_price: string;
    currency_code?: string;
  }>;
}

export class PriceTierResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  listing_variant_id!: string;

  @ApiProperty()
  currency_code!: string;

  @ApiProperty()
  currency_minor_unit!: number;

  @ApiProperty()
  min_qty!: string;

  @ApiProperty()
  unit_price!: string;

  @ApiProperty()
  created_at!: string;
}

export class PriceListCompanyResponseDto {
  @ApiProperty()
  company_id!: string;

  @ApiProperty()
  company_name!: string;

  @ApiProperty()
  country_code!: string;

  @ApiProperty()
  verification_status!: string;

  @ApiProperty()
  created_at!: string;
}

export class PriceListItemResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  price_list_id!: string;

  @ApiProperty()
  listing_variant_id!: string;

  @ApiProperty()
  sku!: string;

  @ApiProperty()
  product_name!: string;

  @ApiProperty()
  variant_name!: string;

  @ApiProperty()
  unit_code!: string;

  @ApiProperty()
  currency_code!: string;

  @ApiProperty()
  min_qty!: string;

  @ApiProperty()
  unit_price!: string;

  @ApiProperty()
  created_at!: string;
}

export class PriceListResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  seller_id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  currency_code!: string;

  @ApiProperty()
  currency_minor_unit!: number;

  @ApiPropertyOptional({ nullable: true })
  country_code!: string | null;

  @ApiProperty()
  priority!: number;

  @ApiPropertyOptional({ nullable: true })
  starts_at!: string | null;

  @ApiPropertyOptional({ nullable: true })
  ends_at!: string | null;

  @ApiProperty()
  is_active!: boolean;

  @ApiProperty()
  companies_count!: number;

  @ApiProperty()
  items_count!: number;

  @ApiProperty({ type: [PriceListCompanyResponseDto] })
  companies!: PriceListCompanyResponseDto[];

  @ApiProperty({ type: [PriceListItemResponseDto] })
  items!: PriceListItemResponseDto[];

  @ApiProperty()
  created_at!: string;

  @ApiProperty()
  updated_at!: string;
}

export class PaginatedPriceListsDto {
  @ApiProperty({ type: [PriceListResponseDto] })
  data!: PriceListResponseDto[];

  @ApiProperty({ example: { page: 1, limit: 20, total: 1, total_pages: 1 } })
  meta!: {
    page: number;
    limit: number;
    total: number;
    total_pages: number;
  };
}

export class SellerPricingOptionsDto {
  @ApiProperty({ type: 'array' })
  currencies!: Array<{ code: string; name: string; symbol: string; minor_unit: number }>;

  @ApiProperty({ type: 'array' })
  countries!: Array<{ code: string; name: string }>;

  @ApiProperty({ type: 'array' })
  companies!: Array<{
    id: string;
    name: string;
    country_code: string;
    verification_status: string;
  }>;

  @ApiProperty({ type: 'array' })
  listing_variants!: Array<{
    id: string;
    sku: string;
    product_name: string;
    variant_name: string;
    currency_code: string;
    unit_code: string;
    unit_allows_fraction: boolean;
    wholesale_price: string | null;
    retail_price: string | null;
  }>;
}
