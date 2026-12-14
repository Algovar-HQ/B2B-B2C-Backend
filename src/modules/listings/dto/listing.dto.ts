import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';
import {
  emptyToUndefined,
  optionalBooleanQuerySchema,
  type PaginationMeta,
  paginationQueryFields,
} from '../../../common/validation/query.schema';
import { PriceTierRangeDto } from '../../pricing/dto/pricing.dto';

const positiveDecimalString = z
  .union([
    z.number().positive(),
    z
      .string()
      .trim()
      .regex(/^\d+(?:\.\d{1,4})?$/),
  ])
  .transform((val) => (typeof val === 'number' ? val.toString() : val))
  .refine((val) => Number(val) > 0, 'Must be greater than zero');

const nonNegativeDecimalString = z
  .union([
    z.number().nonnegative(),
    z
      .string()
      .trim()
      .regex(/^\d+(?:\.\d{1,4})?$/),
  ])
  .transform((val) => (typeof val === 'number' ? val.toFixed(2) : val));

const qtyDecimalString = z
  .union([
    z.number().positive(),
    z
      .string()
      .trim()
      .regex(/^\d+(?:\.\d{1,3})?$/),
  ])
  .transform((val) => (typeof val === 'number' ? val.toString() : val))
  .refine((val) => Number(val) > 0, 'Quantity must be greater than zero');

const nonNegativeQtyDecimalString = z
  .union([
    z.number().nonnegative(),
    z
      .string()
      .trim()
      .regex(/^\d+(?:\.\d{1,3})?$/),
  ])
  .transform((val) => (typeof val === 'number' ? val.toString() : val));

const numericIdSchema = z.string().trim().regex(/^\d+$/, 'Must be a numeric ID');
const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2)
  .max(140)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must be lowercase alphanumeric with hyphens');

export const priceTierInputSchema = z.object({
  min_qty: qtyDecimalString,
  unit_price: nonNegativeDecimalString,
});

export type PriceTierInput = z.infer<typeof priceTierInputSchema>;

export const replacePriceTiersSchema = z.object({
  tiers: z.array(priceTierInputSchema).max(20),
});

export type ReplacePriceTiersInput = z.infer<typeof replacePriceTiersSchema>;

export const variantPricingFieldsSchema = z.object({
  sku: z.string().trim().min(1).max(80),
  unit_code: z.string().trim().toLowerCase().min(1).max(20).default('pcs'),
  currency_code: z.string().trim().toUpperCase().length(3).default('USD'),
  retail_price: nonNegativeDecimalString.nullable().optional(),
  compare_at_price: nonNegativeDecimalString.nullable().optional(),
  wholesale_price: nonNegativeDecimalString.nullable().optional(),
  tax_inclusive: z.boolean().default(false),
  b2c_min_order_qty: qtyDecimalString.default('1'),
  b2c_max_order_qty: qtyDecimalString.nullable().optional(),
  b2c_order_increment: qtyDecimalString.default('1'),
  b2b_min_order_qty: qtyDecimalString.default('1'),
  b2b_max_order_qty: qtyDecimalString.nullable().optional(),
  b2b_order_increment: qtyDecimalString.default('1'),
  track_inventory: z.boolean().default(true),
  is_active: z.boolean().default(true),
  initial_stock: nonNegativeQtyDecimalString.optional(),
  reorder_point: nonNegativeQtyDecimalString.nullable().optional(),
  price_tiers: z.array(priceTierInputSchema).max(20).default([]),
});

export const productAttributeInputSchema = z
  .object({
    attribute_id: numericIdSchema,
    option_id: numericIdSchema.optional(),
    value_text: z.preprocess(emptyToUndefined, z.string().trim().min(1).max(500).optional()),
  })
  .refine((d) => Boolean(d.option_id) !== Boolean(d.value_text), {
    message: 'Provide either option_id or value_text (not both)',
  });

export const createSellerProductVariantSchema = variantPricingFieldsSchema.extend({
  name: z.string().trim().min(1).max(120),
  barcode: z.preprocess(emptyToUndefined, z.string().trim().min(2).max(64).optional()),
  weight_grams: z.coerce.number().int().min(0).max(10_000_000).optional(),
  hs_code: z.preprocess(emptyToUndefined, z.string().trim().min(2).max(32).optional()),
  country_of_origin_code: z.preprocess(
    emptyToUndefined,
    z.string().trim().toUpperCase().length(2).optional(),
  ),
  customs_value: nonNegativeDecimalString.optional(),
  customs_currency_code: z.preprocess(
    emptyToUndefined,
    z.string().trim().toUpperCase().length(3).optional(),
  ),
  attributes: z.array(productAttributeInputSchema).max(30).default([]),
});

export const createSellerProductSchema = z
  .object({
    category_id: numericIdSchema,
    brand_id: z.preprocess(emptyToUndefined, numericIdSchema.nullable().optional()),
    tax_category_code: z.string().trim().toLowerCase().min(2).max(64).default('standard'),
    name: z.string().trim().min(2).max(200),
    slug: z.preprocess(emptyToUndefined, slugSchema.optional()),
    description: z.preprocess(emptyToUndefined, z.string().trim().max(8000).optional()),
    attributes: z.array(productAttributeInputSchema).max(50).default([]),
    sells_b2c: z.boolean().default(true),
    sells_b2b: z.boolean().default(false),
    visibility: z.enum(['public', 'b2b_only', 'hidden']).default('public'),
    origin_country: z.preprocess(
      emptyToUndefined,
      z.string().trim().toUpperCase().length(2).optional(),
    ),
    warranty_months: z.coerce.number().int().min(0).max(240).nullable().optional(),
    dispatch_days: z.coerce.number().int().min(0).max(365).default(1),
    seller_note: z.preprocess(emptyToUndefined, z.string().trim().max(1000).optional()),
    submit_for_review: z.boolean().default(false),
    variants: z.array(createSellerProductVariantSchema).min(1).max(50),
  })
  .superRefine((data, ctx) => {
    if (!data.sells_b2c && !data.sells_b2b) {
      ctx.addIssue({
        code: 'custom',
        path: ['sells_b2c'],
        message: 'At least one of sells_b2c or sells_b2b must be enabled',
      });
    }
  });

export type CreateSellerProductInput = z.infer<typeof createSellerProductSchema>;

export const createSellerListingVariantSchema = variantPricingFieldsSchema.extend({
  product_variant_id: numericIdSchema,
});

export type CreateSellerListingVariantInput = z.infer<typeof createSellerListingVariantSchema>;

export const createSellerListingSchema = z
  .object({
    product_id: numericIdSchema,
    sells_b2c: z.boolean().default(true),
    sells_b2b: z.boolean().default(false),
    visibility: z.enum(['public', 'b2b_only', 'hidden']).default('public'),
    origin_country: z.preprocess(
      emptyToUndefined,
      z.string().trim().toUpperCase().length(2).optional(),
    ),
    warranty_months: z.coerce.number().int().min(0).max(240).nullable().optional(),
    dispatch_days: z.coerce.number().int().min(0).max(365).default(1),
    seller_note: z.preprocess(emptyToUndefined, z.string().trim().max(1000).optional()),
    submit_for_review: z.boolean().default(false),
    variants: z.array(createSellerListingVariantSchema).min(1).max(50),
  })
  .superRefine((data, ctx) => {
    if (!data.sells_b2c && !data.sells_b2b) {
      ctx.addIssue({
        code: 'custom',
        path: ['sells_b2c'],
        message: 'At least one of sells_b2c or sells_b2b must be enabled',
      });
    }
  });

export type CreateSellerListingInput = z.infer<typeof createSellerListingSchema>;

export const updateSellerListingSchema = z
  .object({
    sells_b2c: z.boolean().optional(),
    sells_b2b: z.boolean().optional(),
    visibility: z.enum(['public', 'b2b_only', 'hidden']).optional(),
    origin_country: z.string().trim().toUpperCase().length(2).nullable().optional(),
    warranty_months: z.coerce.number().int().min(0).max(240).nullable().optional(),
    dispatch_days: z.coerce.number().int().min(0).max(365).optional(),
    seller_note: z.string().trim().max(1000).nullable().optional(),
    status: z.enum(['draft', 'pending_review', 'active', 'paused']).optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'At least one field must be provided' });

export type UpdateSellerListingInput = z.infer<typeof updateSellerListingSchema>;

export const updateSellerListingVariantSchema = z
  .object({
    sku: z.string().trim().min(1).max(80).optional(),
    unit_code: z.string().trim().toLowerCase().min(1).max(20).optional(),
    currency_code: z.string().trim().toUpperCase().length(3).optional(),
    retail_price: nonNegativeDecimalString.nullable().optional(),
    compare_at_price: nonNegativeDecimalString.nullable().optional(),
    wholesale_price: nonNegativeDecimalString.nullable().optional(),
    tax_inclusive: z.boolean().optional(),
    b2c_min_order_qty: qtyDecimalString.optional(),
    b2c_max_order_qty: qtyDecimalString.nullable().optional(),
    b2c_order_increment: qtyDecimalString.optional(),
    b2b_min_order_qty: qtyDecimalString.optional(),
    b2b_max_order_qty: qtyDecimalString.nullable().optional(),
    b2b_order_increment: qtyDecimalString.optional(),
    track_inventory: z.boolean().optional(),
    is_active: z.boolean().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'At least one field must be provided' });

export type UpdateSellerListingVariantInput = z.infer<typeof updateSellerListingVariantSchema>;

export const createWarehouseSchema = z.object({
  name: z.string().trim().min(2).max(120),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .min(2)
    .max(32)
    .regex(/^[A-Z0-9_-]+$/, 'Warehouse code must be uppercase alphanumeric'),
  phone: z.preprocess(emptyToUndefined, z.string().trim().min(6).max(30).optional()),
  line1: z.string().trim().min(2).max(200),
  line2: z.preprocess(emptyToUndefined, z.string().trim().max(200).optional()),
  city: z.string().trim().min(2).max(80),
  region: z.preprocess(emptyToUndefined, z.string().trim().max(80).optional()),
  postal_code: z.preprocess(emptyToUndefined, z.string().trim().max(20).optional()),
  country_code: z.string().trim().toUpperCase().length(2),
  is_default: z.boolean().default(false),
});

export type CreateWarehouseInput = z.infer<typeof createWarehouseSchema>;

export const updateVariantStockSchema = z.object({
  warehouse_id: z.preprocess(emptyToUndefined, numericIdSchema.optional()),
  on_hand: nonNegativeQtyDecimalString,
  reorder_point: nonNegativeQtyDecimalString.nullable().optional(),
});

export type UpdateVariantStockInput = z.infer<typeof updateVariantStockSchema>;

export const listSellerListingsQuerySchema = z.object({
  ...paginationQueryFields,
  status: z.preprocess(
    emptyToUndefined,
    z.enum(['draft', 'pending_review', 'active', 'paused', 'rejected']).optional(),
  ),
  sells_b2c: optionalBooleanQuerySchema,
  sells_b2b: optionalBooleanQuerySchema,
  search: z.preprocess(emptyToUndefined, z.string().trim().min(1).max(100).optional()),
});

export type ListSellerListingsQuery = z.infer<typeof listSellerListingsQuerySchema>;

export const listAdminProductsQuerySchema = z.object({
  ...paginationQueryFields,
  status: z.preprocess(
    emptyToUndefined,
    z.enum(['draft', 'pending_review', 'approved', 'rejected', 'archived']).optional(),
  ),
  category_id: z.preprocess(emptyToUndefined, numericIdSchema.optional()),
  brand_id: z.preprocess(emptyToUndefined, numericIdSchema.optional()),
  submitted_by_seller_id: z.preprocess(emptyToUndefined, numericIdSchema.optional()),
  search: z.preprocess(emptyToUndefined, z.string().trim().min(1).max(100).optional()),
});

export type ListAdminProductsQuery = z.infer<typeof listAdminProductsQuerySchema>;

export const listAdminListingsQuerySchema = z.object({
  ...paginationQueryFields,
  status: z.preprocess(
    emptyToUndefined,
    z.enum(['draft', 'pending_review', 'active', 'paused', 'rejected']).optional(),
  ),
  seller_id: z.preprocess(emptyToUndefined, numericIdSchema.optional()),
  product_id: z.preprocess(emptyToUndefined, numericIdSchema.optional()),
  sells_b2c: optionalBooleanQuerySchema,
  sells_b2b: optionalBooleanQuerySchema,
  search: z.preprocess(emptyToUndefined, z.string().trim().min(1).max(100).optional()),
});

export type ListAdminListingsQuery = z.infer<typeof listAdminListingsQuerySchema>;

export const reviewProductSchema = z
  .object({
    decision: z.enum(['approved', 'rejected']),
    review_note: z.preprocess(emptyToUndefined, z.string().trim().min(3).max(500).optional()),
  })
  .superRefine((data, ctx) => {
    if (data.decision === 'rejected' && !data.review_note) {
      ctx.addIssue({
        code: 'custom',
        path: ['review_note'],
        message: 'review_note is required when rejecting a product',
      });
    }
  });

export type ReviewProductInput = z.infer<typeof reviewProductSchema>;

export const reviewListingSchema = z
  .object({
    decision: z.enum(['active', 'rejected']),
    review_note: z.preprocess(emptyToUndefined, z.string().trim().min(3).max(500).optional()),
  })
  .superRefine((data, ctx) => {
    if (data.decision === 'rejected' && !data.review_note) {
      ctx.addIssue({
        code: 'custom',
        path: ['review_note'],
        message: 'review_note is required when rejecting a listing',
      });
    }
  });

export type ReviewListingInput = z.infer<typeof reviewListingSchema>;

export const uploadProductMediaBodySchema = z.object({
  variant_id: z.preprocess(emptyToUndefined, numericIdSchema.optional()),
  alt_text: z.preprocess(emptyToUndefined, z.string().trim().max(200).optional()),
  sort_order: z.coerce.number().int().min(0).max(1000).default(0),
});

export type UploadProductMediaInput = z.infer<typeof uploadProductMediaBodySchema>;

// Keep positiveDecimalString exported if needed by catalog consumers
export { positiveDecimalString };

export class WarehouseDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ example: '10' })
  seller_id!: string;

  @ApiProperty({ example: 'Dhaka Main Warehouse' })
  name!: string;

  @ApiProperty({ example: 'MAIN' })
  code!: string;

  @ApiProperty({ example: '10 Gulshan Ave' })
  line1!: string;

  @ApiPropertyOptional({ nullable: true })
  line2!: string | null;

  @ApiProperty({ example: 'Dhaka' })
  city!: string;

  @ApiPropertyOptional({ nullable: true })
  region!: string | null;

  @ApiPropertyOptional({ nullable: true })
  postal_code!: string | null;

  @ApiProperty({ example: 'BD' })
  country_code!: string;

  @ApiProperty({ example: true })
  is_default!: boolean;

  @ApiProperty({ example: true })
  is_active!: boolean;
}

export class InventoryLevelDto {
  @ApiProperty({ example: '1' })
  warehouse_id!: string;

  @ApiProperty({ example: 'Dhaka Main Warehouse' })
  warehouse_name!: string;

  @ApiProperty({ example: '250' })
  on_hand!: string;

  @ApiProperty({ example: '0' })
  reserved!: string;

  @ApiProperty({ example: '250' })
  available!: string;

  @ApiPropertyOptional({ nullable: true })
  reorder_point!: string | null;
}

export class ProductMediaDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiPropertyOptional({ nullable: true })
  variant_id!: string | null;

  @ApiProperty({ example: 'image' })
  media_type!: string;

  @ApiProperty({ example: '/api/v1/catalog/media/1/photo.png' })
  url!: string;

  @ApiPropertyOptional({ nullable: true })
  alt_text!: string | null;

  @ApiProperty({ example: 0 })
  sort_order!: number;
}

export class ProductVariantSummaryDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ example: 'Yellow / Standard' })
  name!: string;

  @ApiPropertyOptional({ nullable: true })
  barcode!: string | null;

  @ApiProperty({ example: true })
  is_active!: boolean;
}

export class ProductSummaryDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ example: '12' })
  category_id!: string;

  @ApiPropertyOptional({ nullable: true })
  brand_id!: string | null;

  @ApiProperty({ example: '1' })
  tax_category_id!: string;

  @ApiProperty({ example: 'Industrial Safety Helmet Pro' })
  name!: string;

  @ApiProperty({ example: 'industrial-safety-helmet-pro' })
  slug!: string;

  @ApiPropertyOptional({ nullable: true })
  description!: string | null;

  @ApiProperty({ example: 'pending_review' })
  status!: string;

  @ApiPropertyOptional({ nullable: true })
  submitted_by_seller_id!: string | null;

  @ApiPropertyOptional({ nullable: true })
  reviewed_at!: string | null;

  @ApiPropertyOptional({ nullable: true })
  review_note!: string | null;

  @ApiProperty()
  created_at!: string;

  @ApiProperty()
  updated_at!: string;

  @ApiPropertyOptional({ type: [ProductVariantSummaryDto] })
  variants?: ProductVariantSummaryDto[];

  @ApiPropertyOptional({ type: [ProductMediaDto] })
  media?: ProductMediaDto[];
}

export class SellerListingVariantDto {
  @ApiProperty({ example: '101' })
  id!: string;

  @ApiProperty({ example: '55' })
  product_variant_id!: string;

  @ApiProperty({ example: 'Yellow / Standard' })
  product_variant_name!: string;

  @ApiProperty({ example: 'HELMET-YLW-001' })
  sku!: string;

  @ApiProperty({ example: 'pcs' })
  unit_code!: string;

  @ApiProperty({ example: 'USD' })
  currency_code!: string;

  @ApiPropertyOptional({ example: '160.0000', nullable: true })
  retail_price!: string | null;

  @ApiPropertyOptional({ example: '200.0000', nullable: true })
  compare_at_price!: string | null;

  @ApiPropertyOptional({ example: '146.0000', nullable: true })
  wholesale_price!: string | null;

  @ApiProperty({ example: false })
  tax_inclusive!: boolean;

  @ApiProperty({ example: '1' })
  b2c_min_order_qty!: string;

  @ApiPropertyOptional({ nullable: true })
  b2c_max_order_qty!: string | null;

  @ApiProperty({ example: '1' })
  b2c_order_increment!: string;

  @ApiProperty({ example: '1' })
  b2b_min_order_qty!: string;

  @ApiPropertyOptional({ nullable: true })
  b2b_max_order_qty!: string | null;

  @ApiProperty({ example: '1' })
  b2b_order_increment!: string;

  @ApiProperty({ example: true })
  track_inventory!: boolean;

  @ApiProperty({ example: true })
  is_active!: boolean;

  @ApiProperty({ type: [PriceTierRangeDto] })
  price_tiers!: PriceTierRangeDto[];

  @ApiProperty({ type: [InventoryLevelDto] })
  inventory!: InventoryLevelDto[];
}

export class SellerListingDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ example: '10' })
  seller_id!: string;

  @ApiProperty({ example: '1' })
  product_id!: string;

  @ApiProperty({ example: 'Industrial Safety Helmet Pro' })
  product_name!: string;

  @ApiProperty({ example: 'industrial-safety-helmet-pro' })
  product_slug!: string;

  @ApiProperty({ example: 'pending_review' })
  product_status!: string;

  @ApiProperty({ example: true })
  sells_b2c!: boolean;

  @ApiProperty({ example: true })
  sells_b2b!: boolean;

  @ApiProperty({ example: 'public' })
  visibility!: string;

  @ApiProperty({ example: 'pending_review' })
  status!: string;

  @ApiPropertyOptional({ nullable: true })
  origin_country!: string | null;

  @ApiPropertyOptional({ nullable: true })
  warranty_months!: number | null;

  @ApiProperty({ example: 1 })
  dispatch_days!: number;

  @ApiPropertyOptional({ nullable: true })
  seller_note!: string | null;

  @ApiPropertyOptional({ nullable: true })
  reviewed_at!: string | null;

  @ApiPropertyOptional({ nullable: true })
  review_note!: string | null;

  @ApiProperty()
  created_at!: string;

  @ApiProperty()
  updated_at!: string;

  @ApiProperty({ type: [SellerListingVariantDto] })
  variants!: SellerListingVariantDto[];
}

export class SellerProductCreatedDto {
  @ApiProperty({ type: ProductSummaryDto })
  product!: ProductSummaryDto;

  @ApiProperty({ type: SellerListingDto })
  listing!: SellerListingDto;
}

export class PaginatedProductsResponseDto {
  @ApiProperty({ type: [ProductSummaryDto] })
  items!: ProductSummaryDto[];

  @ApiProperty({ example: { page: 1, limit: 20, total: 1, total_pages: 1 } })
  meta!: PaginationMeta;
}

export class PaginatedListingsResponseDto {
  @ApiProperty({ type: [SellerListingDto] })
  items!: SellerListingDto[];

  @ApiProperty({ example: { page: 1, limit: 20, total: 1, total_pages: 1 } })
  meta!: PaginationMeta;
}

export class ReviewProductDto {
  @ApiProperty({ enum: ['approved', 'rejected'] })
  decision!: 'approved' | 'rejected';

  @ApiPropertyOptional({ example: 'Product metadata verified' })
  review_note?: string;
}

export class ReviewListingDto {
  @ApiProperty({ enum: ['active', 'rejected'] })
  decision!: 'active' | 'rejected';

  @ApiPropertyOptional({ example: 'Approved for marketplace listing' })
  review_note?: string;
}

export class UploadProductMediaDto {
  @ApiPropertyOptional({ example: '1' })
  variant_id?: string;

  @ApiPropertyOptional({ example: 'Front view of safety helmet' })
  alt_text?: string;

  @ApiPropertyOptional({ example: 0 })
  sort_order?: number;

  @ApiProperty({ type: 'string', format: 'binary' })
  file!: unknown;
}
