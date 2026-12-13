import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

function emptyToUndefined(value: unknown): unknown {
  if (typeof value === 'string' && value.trim() === '') {
    return undefined;
  }
  return value;
}

const idStringSchema = z.string().trim().regex(/^\d+$/, 'ID must be a positive integer string');
const optionalIdStringSchema = z.preprocess(emptyToUndefined, idStringSchema.optional());

export const sellerProductVariantInputSchema = z.object({
  id: optionalIdStringSchema,
  name: z.string().trim().min(1).max(160),
  barcode: z.preprocess(emptyToUndefined, z.string().trim().min(1).max(80).nullable().optional()),
  weight_grams: z.preprocess(
    emptyToUndefined,
    z.coerce.number().int().min(0).max(100_000_000).nullable().optional(),
  ),
  sort_order: z.coerce.number().int().min(0).max(10000).default(0),
  is_active: z.boolean().default(true),
  hs_code: z.preprocess(emptyToUndefined, z.string().trim().min(2).max(20).nullable().optional()),
  country_of_origin_code: z.preprocess(
    emptyToUndefined,
    z.string().trim().toUpperCase().length(2).nullable().optional(),
  ),
  customs_value: z.preprocess(
    emptyToUndefined,
    z
      .union([z.string(), z.number()])
      .transform((v) => String(v).trim())
      .refine((v) => /^\d+(\.\d{1,4})?$/.test(v), {
        message: 'customs_value must be a non-negative decimal with up to 4 fractional digits',
      })
      .nullable()
      .optional(),
  ),
  customs_currency_code: z.preprocess(
    emptyToUndefined,
    z.string().trim().toUpperCase().length(3).nullable().optional(),
  ),
});

export type SellerProductVariantInput = z.infer<typeof sellerProductVariantInputSchema>;

export const sellerProductAttributeValueInputSchema = z
  .object({
    attribute_id: idStringSchema,
    variant_name: z.preprocess(emptyToUndefined, z.string().trim().min(1).max(160).optional()),
    option_id: z.preprocess(emptyToUndefined, idStringSchema.nullable().optional()),
    value_text: z.preprocess(
      emptyToUndefined,
      z.string().trim().min(1).max(1000).nullable().optional(),
    ),
  })
  .superRefine((data, ctx) => {
    if (!data.option_id && !data.value_text) {
      ctx.addIssue({
        code: 'custom',
        path: ['value_text'],
        message: 'Either option_id or value_text must be provided',
      });
    }
  });

export type SellerProductAttributeValueInput = z.infer<
  typeof sellerProductAttributeValueInputSchema
>;

export const sellerProductMediaInputSchema = z.object({
  variant_name: z.preprocess(emptyToUndefined, z.string().trim().min(1).max(160).optional()),
  media_type: z.enum(['image', 'video']).default('image'),
  url: z
    .string()
    .trim()
    .min(1)
    .max(2048)
    .refine(
      (v) => v.startsWith('http://') || v.startsWith('https://') || v.startsWith('/'),
      'URL must be an absolute http(s) URL or relative path',
    ),
  alt_text: z.preprocess(emptyToUndefined, z.string().trim().min(1).max(200).nullable().optional()),
  sort_order: z.coerce.number().int().min(0).max(10000).default(0),
});

export type SellerProductMediaInput = z.infer<typeof sellerProductMediaInputSchema>;

export const createSellerProductSchema = z.object({
  category_id: idStringSchema,
  brand_id: z.preprocess(emptyToUndefined, idStringSchema.nullable().optional()),
  tax_category_id: idStringSchema,
  name: z.string().trim().min(2).max(200),
  slug: z.preprocess(
    emptyToUndefined,
    z
      .string()
      .trim()
      .toLowerCase()
      .min(2)
      .max(220)
      .regex(
        /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
        'Slug must contain lowercase letters, numbers, and hyphens',
      )
      .optional(),
  ),
  description: z.preprocess(emptyToUndefined, z.string().trim().max(50000).nullable().optional()),
  variants: z.array(sellerProductVariantInputSchema).min(1).max(100),
  attribute_values: z.array(sellerProductAttributeValueInputSchema).max(200).default([]),
  media: z.array(sellerProductMediaInputSchema).max(50).default([]),
});

export type CreateSellerProductInput = z.infer<typeof createSellerProductSchema>;

export const updateSellerProductSchema = z
  .object({
    category_id: idStringSchema.optional(),
    brand_id: z.preprocess(emptyToUndefined, idStringSchema.nullable().optional()),
    tax_category_id: idStringSchema.optional(),
    name: z.string().trim().min(2).max(200).optional(),
    description: z.preprocess(emptyToUndefined, z.string().trim().max(50000).nullable().optional()),
    variants: z.array(sellerProductVariantInputSchema).min(1).max(100).optional(),
    attribute_values: z.array(sellerProductAttributeValueInputSchema).max(200).optional(),
    media: z.array(sellerProductMediaInputSchema).max(50).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

export type UpdateSellerProductInput = z.infer<typeof updateSellerProductSchema>;

export const listSellerProductsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.preprocess(emptyToUndefined, z.string().trim().max(120).optional()),
  status: z.preprocess(emptyToUndefined, z.enum(['pending', 'approved', 'rejected']).optional()),
});

export type ListSellerProductsQuery = z.infer<typeof listSellerProductsQuerySchema>;

export class SellerProductVariantInputDto {
  @ApiPropertyOptional({ example: '1' })
  id?: string;

  @ApiProperty({ example: '256GB / Matte Black' })
  name!: string;

  @ApiPropertyOptional({ example: '8801234567890', nullable: true })
  barcode?: string | null;

  @ApiPropertyOptional({ example: 450, nullable: true })
  weight_grams?: number | null;

  @ApiPropertyOptional({ example: 0 })
  sort_order?: number;

  @ApiPropertyOptional({ example: true })
  is_active?: boolean;

  @ApiPropertyOptional({ example: '8517.13.00', nullable: true })
  hs_code?: string | null;

  @ApiPropertyOptional({ example: 'CN', nullable: true })
  country_of_origin_code?: string | null;

  @ApiPropertyOptional({ example: '299.5000', nullable: true })
  customs_value?: string | null;

  @ApiPropertyOptional({ example: 'USD', nullable: true })
  customs_currency_code?: string | null;
}

export class SellerProductAttributeValueInputDto {
  @ApiProperty({ example: '1' })
  attribute_id!: string;

  @ApiPropertyOptional({ example: '256GB / Matte Black' })
  variant_name?: string;

  @ApiPropertyOptional({ example: '3', nullable: true })
  option_id?: string | null;

  @ApiPropertyOptional({ example: '240V AC', nullable: true })
  value_text?: string | null;
}

export class SellerProductMediaInputDto {
  @ApiPropertyOptional({ example: '256GB / Matte Black' })
  variant_name?: string;

  @ApiPropertyOptional({ enum: ['image', 'video'], example: 'image' })
  media_type?: 'image' | 'video';

  @ApiProperty({ example: '/api/v1/catalog/products/images/1/sample.webp' })
  url!: string;

  @ApiPropertyOptional({ example: 'Front view', nullable: true })
  alt_text?: string | null;

  @ApiPropertyOptional({ example: 0 })
  sort_order?: number;
}

export class CreateSellerProductDto {
  @ApiProperty({ example: '1' })
  category_id!: string;

  @ApiPropertyOptional({ example: '2', nullable: true })
  brand_id?: string | null;

  @ApiProperty({ example: '1' })
  tax_category_id!: string;

  @ApiProperty({ example: 'Industrial PLC Controller X200' })
  name!: string;

  @ApiPropertyOptional({ example: 'industrial-plc-controller-x200' })
  slug?: string;

  @ApiPropertyOptional({
    example: 'Compact DIN-rail programmable logic controller',
    nullable: true,
  })
  description?: string | null;

  @ApiProperty({ type: [SellerProductVariantInputDto] })
  variants!: SellerProductVariantInputDto[];

  @ApiPropertyOptional({ type: [SellerProductAttributeValueInputDto] })
  attribute_values?: SellerProductAttributeValueInputDto[];

  @ApiPropertyOptional({ type: [SellerProductMediaInputDto] })
  media?: SellerProductMediaInputDto[];
}

export class UpdateSellerProductDto {
  @ApiPropertyOptional({ example: '1' })
  category_id?: string;

  @ApiPropertyOptional({ example: '2', nullable: true })
  brand_id?: string | null;

  @ApiPropertyOptional({ example: '1' })
  tax_category_id?: string;

  @ApiPropertyOptional({ example: 'Industrial PLC Controller X200' })
  name?: string;

  @ApiPropertyOptional({ nullable: true })
  description?: string | null;

  @ApiPropertyOptional({ type: [SellerProductVariantInputDto] })
  variants?: SellerProductVariantInputDto[];

  @ApiPropertyOptional({ type: [SellerProductAttributeValueInputDto] })
  attribute_values?: SellerProductAttributeValueInputDto[];

  @ApiPropertyOptional({ type: [SellerProductMediaInputDto] })
  media?: SellerProductMediaInputDto[];
}

export class SellerProductVariantDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  product_id!: string;

  @ApiProperty()
  name!: string;

  @ApiPropertyOptional({ nullable: true })
  barcode!: string | null;

  @ApiPropertyOptional({ nullable: true })
  weight_grams!: number | null;

  @ApiProperty()
  sort_order!: number;

  @ApiProperty()
  is_active!: boolean;

  @ApiPropertyOptional({ nullable: true })
  hs_code!: string | null;

  @ApiPropertyOptional({ nullable: true })
  country_of_origin_code!: string | null;

  @ApiPropertyOptional({ nullable: true })
  customs_value!: string | null;

  @ApiPropertyOptional({ nullable: true })
  customs_currency_code!: string | null;

  @ApiProperty()
  created_at!: string;

  @ApiProperty()
  updated_at!: string;
}

export class SellerProductAttributeValueDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  attribute_id!: string;

  @ApiProperty()
  attribute_name!: string;

  @ApiProperty()
  attribute_code!: string;

  @ApiPropertyOptional({ nullable: true })
  variant_id!: string | null;

  @ApiPropertyOptional({ nullable: true })
  option_id!: string | null;

  @ApiPropertyOptional({ nullable: true })
  option_label!: string | null;

  @ApiPropertyOptional({ nullable: true })
  value_text!: string | null;
}

export class SellerProductMediaDto {
  @ApiProperty()
  id!: string;

  @ApiPropertyOptional({ nullable: true })
  variant_id!: string | null;

  @ApiProperty()
  media_type!: string;

  @ApiProperty()
  url!: string;

  @ApiPropertyOptional({ nullable: true })
  alt_text!: string | null;

  @ApiProperty()
  sort_order!: number;

  @ApiProperty()
  created_at!: string;
}

export const updateSellerProductMediaSchema = z
  .object({
    variant_id: z.preprocess(emptyToUndefined, idStringSchema.nullable().optional()),
    alt_text: z.preprocess(
      emptyToUndefined,
      z.string().trim().min(1).max(200).nullable().optional(),
    ),
    sort_order: z.coerce.number().int().min(0).max(10000).optional(),
    is_thumbnail: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for media update',
  });

export type UpdateSellerProductMediaInput = z.infer<typeof updateSellerProductMediaSchema>;

export class UpdateSellerProductMediaDto {
  @ApiPropertyOptional({ example: '12', nullable: true })
  variant_id?: string | null;

  @ApiPropertyOptional({ example: 'Front view', nullable: true })
  alt_text?: string | null;

  @ApiPropertyOptional({ example: 0 })
  sort_order?: number;

  @ApiPropertyOptional({ example: true })
  is_thumbnail?: boolean;
}

export const reorderSellerProductMediaSchema = z.object({
  media_ids: z.array(idStringSchema).min(1).max(100),
});

export type ReorderSellerProductMediaInput = z.infer<typeof reorderSellerProductMediaSchema>;

export class ReorderSellerProductMediaDto {
  @ApiProperty({ type: [String], example: ['10', '12', '11'] })
  media_ids!: string[];
}

export class SellerProductDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  category_id!: string;

  @ApiProperty()
  category_name!: string;

  @ApiPropertyOptional({ nullable: true })
  brand_id!: string | null;

  @ApiPropertyOptional({ nullable: true })
  brand_name!: string | null;

  @ApiProperty()
  tax_category_id!: string;

  @ApiProperty()
  tax_category_name!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  slug!: string;

  @ApiPropertyOptional({ nullable: true })
  description!: string | null;

  @ApiProperty({ enum: ['pending', 'approved', 'rejected'] })
  status!: string;

  @ApiPropertyOptional({ nullable: true })
  submitted_by_seller_id!: string | null;

  @ApiPropertyOptional({ nullable: true })
  reviewed_at!: string | null;

  @ApiPropertyOptional({ nullable: true })
  review_note!: string | null;

  @ApiProperty({ type: [SellerProductVariantDto] })
  variants!: SellerProductVariantDto[];

  @ApiProperty({ type: [SellerProductAttributeValueDto] })
  attribute_values!: SellerProductAttributeValueDto[];

  @ApiProperty({ type: [SellerProductMediaDto] })
  media!: SellerProductMediaDto[];

  @ApiProperty()
  documents_count!: number;

  @ApiProperty()
  created_at!: string;

  @ApiProperty()
  updated_at!: string;
}

export class PaginatedSellerProductsDto {
  @ApiProperty({ type: [SellerProductDto] })
  items!: SellerProductDto[];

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

export class SellerCatalogOptionsDto {
  @ApiProperty()
  categories!: Array<{
    id: string;
    name: string;
    slug: string;
    parent_id: string | null;
    attributes: Array<{
      attribute_id: string;
      code: string;
      name: string;
      data_type: string;
      is_required: boolean;
      is_variant_axis: boolean;
      options: Array<{ id: string; value: string; label: string }>;
    }>;
  }>;

  @ApiProperty()
  brands!: Array<{ id: string; name: string; slug: string }>;

  @ApiProperty()
  tax_categories!: Array<{ id: string; code: string; name: string }>;

  @ApiProperty()
  countries!: Array<{ code: string; name: string }>;

  @ApiProperty()
  currencies!: Array<{ code: string; name: string; symbol: string }>;
}
