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
    message: 'Price must be a non-negative decimal with up to 4 fractional digits',
  });

const optionalNullablePriceSchema = z.preprocess((value) => {
  if (value === null) return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  if (value === undefined) return undefined;
  return value;
}, decimalPriceSchema.nullable().optional());

const decimalQtySchema = z
  .union([z.string(), z.number()])
  .transform((v) => String(v).trim())
  .refine((v) => /^\d+(\.\d{1,3})?$/.test(v) && Number(v) > 0, {
    message: 'Quantity must be a positive decimal with up to 3 fractional digits',
  });

const optionalNullableQtySchema = z.preprocess((value) => {
  if (value === null) return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  if (value === undefined) return undefined;
  return value;
}, decimalQtySchema.nullable().optional());

export const listingVisibilityEnum = z.enum(['public', 'b2b_only', 'private']);
export const listingStatusEnum = z.enum(['pending', 'approved', 'rejected']);

export const listSellerListingsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.preprocess(emptyToUndefined, z.string().trim().max(120).optional()),
  status: z.preprocess(emptyToUndefined, listingStatusEnum.optional()),
});
export type ListSellerListingsQuery = z.infer<typeof listSellerListingsQuerySchema>;

export const createSellerListingSchema = z
  .object({
    product_id: idStringSchema,
    sells_b2c: z.boolean().default(true),
    sells_b2b: z.boolean().default(false),
    visibility: listingVisibilityEnum.default('public'),
    origin_country: z.preprocess(
      emptyToUndefined,
      z.string().trim().toUpperCase().length(2).nullable().optional(),
    ),
    warranty_months: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(0).max(1200).nullable().optional(),
    ),
    dispatch_days: z.coerce.number().int().min(0).max(365).default(1),
    seller_note: z.preprocess(emptyToUndefined, z.string().trim().max(2000).nullable().optional()),
  })
  .superRefine((data, ctx) => {
    if (!data.sells_b2c && !data.sells_b2b) {
      ctx.addIssue({
        code: 'custom',
        path: ['sells_b2c'],
        message: 'At least one sales channel (sells_b2c or sells_b2b) must be enabled',
      });
    }
  });
export type CreateSellerListingInput = z.infer<typeof createSellerListingSchema>;

export const updateSellerListingSchema = z.object({
  sells_b2c: z.boolean().optional(),
  sells_b2b: z.boolean().optional(),
  visibility: listingVisibilityEnum.optional(),
  origin_country: z.preprocess((value) => {
    if (value === null) return null;
    if (typeof value === 'string' && value.trim() === '') return null;
    return value;
  }, z.string().trim().toUpperCase().length(2).nullable().optional()),
  warranty_months: z.preprocess((value) => {
    if (value === null) return null;
    if (typeof value === 'string' && value.trim() === '') return null;
    return value;
  }, z.coerce.number().int().min(0).max(1200).nullable().optional()),
  dispatch_days: z.coerce.number().int().min(0).max(365).optional(),
  seller_note: z.preprocess((value) => {
    if (value === null) return null;
    if (typeof value === 'string' && value.trim() === '') return null;
    return value;
  }, z.string().trim().max(2000).nullable().optional()),
});
export type UpdateSellerListingInput = z.infer<typeof updateSellerListingSchema>;

export const createListingVariantSchema = z
  .object({
    product_variant_id: idStringSchema,
    sku: z.string().trim().min(1).max(120),
    unit_code: z.string().trim().min(1).max(32).default('pcs'),
    currency_code: z.string().trim().toUpperCase().length(3),
    retail_price: optionalNullablePriceSchema,
    wholesale_price: optionalNullablePriceSchema,
    compare_at_price: optionalNullablePriceSchema,
    min_order_qty: decimalQtySchema.default('1'),
    max_order_qty: optionalNullableQtySchema,
    order_increment: decimalQtySchema.default('1'),
    tax_inclusive: z.boolean().default(false),
    track_inventory: z.boolean().default(true),
    is_active: z.boolean().default(true),
  })
  .superRefine((data, ctx) => {
    if (
      data.max_order_qty !== undefined &&
      data.max_order_qty !== null &&
      Number(data.max_order_qty) < Number(data.min_order_qty)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['max_order_qty'],
        message: 'max_order_qty must be greater than or equal to min_order_qty',
      });
    }
    if (data.retail_price == null && data.wholesale_price == null) {
      ctx.addIssue({
        code: 'custom',
        path: ['retail_price'],
        message: 'At least one of retail_price or wholesale_price must be provided',
      });
    }
  });
export type CreateListingVariantInput = z.infer<typeof createListingVariantSchema>;

export const updateListingVariantSchema = z
  .object({
    sku: z.string().trim().min(1).max(120).optional(),
    unit_code: z.string().trim().min(1).max(32).optional(),
    currency_code: z.string().trim().toUpperCase().length(3).optional(),
    retail_price: optionalNullablePriceSchema,
    wholesale_price: optionalNullablePriceSchema,
    compare_at_price: optionalNullablePriceSchema,
    min_order_qty: decimalQtySchema.optional(),
    max_order_qty: optionalNullableQtySchema,
    order_increment: decimalQtySchema.optional(),
    tax_inclusive: z.boolean().optional(),
    track_inventory: z.boolean().optional(),
    is_active: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    if (
      data.min_order_qty !== undefined &&
      data.max_order_qty !== undefined &&
      data.max_order_qty !== null &&
      Number(data.max_order_qty) < Number(data.min_order_qty)
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['max_order_qty'],
        message: 'max_order_qty must be greater than or equal to min_order_qty',
      });
    }
  });
export type UpdateListingVariantInput = z.infer<typeof updateListingVariantSchema>;

export class CreateSellerListingDto {
  @ApiProperty({ example: '12' })
  product_id!: string;

  @ApiPropertyOptional({ default: true })
  sells_b2c?: boolean;

  @ApiPropertyOptional({ default: false })
  sells_b2b?: boolean;

  @ApiPropertyOptional({ enum: ['public', 'b2b_only', 'private'], default: 'public' })
  visibility?: 'public' | 'b2b_only' | 'private';

  @ApiPropertyOptional({ nullable: true, example: 'DE' })
  origin_country?: string | null;

  @ApiPropertyOptional({ nullable: true, example: 12 })
  warranty_months?: number | null;

  @ApiPropertyOptional({ default: 1, example: 2 })
  dispatch_days?: number;

  @ApiPropertyOptional({ nullable: true })
  seller_note?: string | null;
}

export class UpdateSellerListingDto {
  @ApiPropertyOptional()
  sells_b2c?: boolean;

  @ApiPropertyOptional()
  sells_b2b?: boolean;

  @ApiPropertyOptional({ enum: ['public', 'b2b_only', 'private'] })
  visibility?: 'public' | 'b2b_only' | 'private';

  @ApiPropertyOptional({ nullable: true, example: 'DE' })
  origin_country?: string | null;

  @ApiPropertyOptional({ nullable: true, example: 12 })
  warranty_months?: number | null;

  @ApiPropertyOptional({ example: 2 })
  dispatch_days?: number;

  @ApiPropertyOptional({ nullable: true })
  seller_note?: string | null;
}

export class CreateListingVariantDto {
  @ApiProperty({ example: '44' })
  product_variant_id!: string;

  @ApiProperty({ example: 'PLC-X200-BLK-24V' })
  sku!: string;

  @ApiPropertyOptional({ default: 'pcs', example: 'pcs' })
  unit_code?: string;

  @ApiProperty({ example: 'USD' })
  currency_code!: string;

  @ApiPropertyOptional({ nullable: true, example: '199.99' })
  retail_price?: string | null;

  @ApiPropertyOptional({ nullable: true, example: '149.50' })
  wholesale_price?: string | null;

  @ApiPropertyOptional({ nullable: true, example: '249.99' })
  compare_at_price?: string | null;

  @ApiPropertyOptional({ default: '1', example: '1' })
  min_order_qty?: string;

  @ApiPropertyOptional({ nullable: true, example: '500' })
  max_order_qty?: string | null;

  @ApiPropertyOptional({ default: '1', example: '1' })
  order_increment?: string;

  @ApiPropertyOptional({ default: false })
  tax_inclusive?: boolean;

  @ApiPropertyOptional({ default: true })
  track_inventory?: boolean;

  @ApiPropertyOptional({ default: true })
  is_active?: boolean;
}

export class UpdateListingVariantDto {
  @ApiPropertyOptional({ example: 'PLC-X200-BLK-24V' })
  sku?: string;

  @ApiPropertyOptional({ example: 'pcs' })
  unit_code?: string;

  @ApiPropertyOptional({ example: 'USD' })
  currency_code?: string;

  @ApiPropertyOptional({ nullable: true, example: '199.99' })
  retail_price?: string | null;

  @ApiPropertyOptional({ nullable: true, example: '149.50' })
  wholesale_price?: string | null;

  @ApiPropertyOptional({ nullable: true, example: '249.99' })
  compare_at_price?: string | null;

  @ApiPropertyOptional({ example: '1' })
  min_order_qty?: string;

  @ApiPropertyOptional({ nullable: true, example: '500' })
  max_order_qty?: string | null;

  @ApiPropertyOptional({ example: '1' })
  order_increment?: string;

  @ApiPropertyOptional()
  tax_inclusive?: boolean;

  @ApiPropertyOptional()
  track_inventory?: boolean;

  @ApiPropertyOptional()
  is_active?: boolean;
}

export class ListingVariantResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  listing_id!: string;

  @ApiProperty()
  seller_id!: string;

  @ApiProperty()
  product_id!: string;

  @ApiProperty()
  product_variant_id!: string;

  @ApiProperty()
  product_variant_name!: string;

  @ApiPropertyOptional({ nullable: true })
  product_variant_barcode!: string | null;

  @ApiProperty()
  sku!: string;

  @ApiProperty()
  unit_code!: string;

  @ApiProperty()
  unit_allows_fraction!: boolean;

  @ApiProperty()
  currency_code!: string;

  @ApiProperty()
  currency_minor_unit!: number;

  @ApiPropertyOptional({ nullable: true })
  retail_price!: string | null;

  @ApiPropertyOptional({ nullable: true })
  wholesale_price!: string | null;

  @ApiPropertyOptional({ nullable: true })
  compare_at_price!: string | null;

  @ApiProperty()
  min_order_qty!: string;

  @ApiPropertyOptional({ nullable: true })
  max_order_qty!: string | null;

  @ApiProperty()
  order_increment!: string;

  @ApiProperty()
  tax_inclusive!: boolean;

  @ApiProperty()
  track_inventory!: boolean;

  @ApiProperty()
  is_active!: boolean;

  @ApiProperty()
  created_at!: string;

  @ApiProperty()
  updated_at!: string;
}

export class SellerListingProductSummaryDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  slug!: string;

  @ApiProperty()
  status!: string;

  @ApiPropertyOptional({ nullable: true })
  category_name!: string | null;

  @ApiPropertyOptional({ nullable: true })
  brand_name!: string | null;

  @ApiPropertyOptional({ nullable: true })
  thumbnail_url!: string | null;

  @ApiProperty()
  variants_count!: number;
}

export class SellerListingProductVariantOptionDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiPropertyOptional({ nullable: true })
  barcode!: string | null;

  @ApiPropertyOptional({ nullable: true })
  weight_grams!: number | null;

  @ApiProperty()
  is_active!: boolean;
}

export class SellerListingResponseDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  seller_id!: string;

  @ApiProperty()
  product_id!: string;

  @ApiProperty()
  sells_b2c!: boolean;

  @ApiProperty()
  sells_b2b!: boolean;

  @ApiProperty()
  visibility!: string;

  @ApiProperty()
  status!: string;

  @ApiPropertyOptional({ nullable: true })
  origin_country!: string | null;

  @ApiPropertyOptional({ nullable: true })
  warranty_months!: number | null;

  @ApiProperty()
  dispatch_days!: number;

  @ApiPropertyOptional({ nullable: true })
  seller_note!: string | null;

  @ApiPropertyOptional({ nullable: true })
  review_note!: string | null;

  @ApiPropertyOptional({ nullable: true })
  reviewed_at!: string | null;

  @ApiProperty()
  variants_count!: number;

  @ApiProperty({ type: SellerListingProductSummaryDto })
  product!: SellerListingProductSummaryDto;

  @ApiProperty({ type: [ListingVariantResponseDto] })
  variants!: ListingVariantResponseDto[];

  @ApiProperty({ type: [SellerListingProductVariantOptionDto] })
  available_product_variants!: SellerListingProductVariantOptionDto[];

  @ApiProperty()
  created_at!: string;

  @ApiProperty()
  updated_at!: string;
}

export class PaginatedSellerListingsDto {
  @ApiProperty({ type: [SellerListingResponseDto] })
  data!: SellerListingResponseDto[];

  @ApiProperty({
    example: { page: 1, limit: 20, total: 1, total_pages: 1 },
  })
  meta!: {
    page: number;
    limit: number;
    total: number;
    total_pages: number;
  };
}

export class SellerListingCatalogOptionsDto {
  @ApiProperty({ type: 'array' })
  products!: Array<{
    id: string;
    name: string;
    slug: string;
    category_name: string | null;
    brand_name: string | null;
    thumbnail_url: string | null;
    already_listed: boolean;
    variants: SellerListingProductVariantOptionDto[];
  }>;

  @ApiProperty({ type: 'array' })
  currencies!: Array<{ code: string; name: string; symbol: string; minor_unit: number }>;

  @ApiProperty({ type: 'array' })
  units!: Array<{ code: string; name: string; allows_fraction: boolean }>;

  @ApiProperty({ type: 'array' })
  countries!: Array<{ code: string; name: string }>;
}
