import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

const numericId = z.string().regex(/^\d+$/, 'Must be a positive numeric ID');
const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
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

export const PRODUCT_STATUSES = ['pending', 'approved', 'rejected'] as const;
export const LISTING_STATUSES = ['pending', 'approved', 'rejected', 'suspended'] as const;
export const QUESTION_STATUSES = ['pending', 'published', 'hidden'] as const;
export const REVIEW_STATUSES = ['pending', 'approved', 'rejected', 'hidden'] as const;
export const MEDIA_TYPES = ['image', 'video'] as const;

// ======================== PRODUCTS ========================

export const listAdminProductsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(15),
  search: z.string().trim().max(120).optional(),
  status: z.enum(PRODUCT_STATUSES).optional(),
  category_id: numericId.optional(),
  brand_id: numericId.optional(),
  seller_id: numericId.optional(),
});
export type ListAdminProductsQuery = z.infer<typeof listAdminProductsQuerySchema>;

export const createAdminProductSchema = z.object({
  category_id: numericId,
  brand_id: numericId.nullable().optional(),
  tax_category_id: numericId,
  name: z.string().trim().min(2).max(200),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(2)
    .max(200)
    .regex(slugRegex, 'Slug must be lowercase alphanumeric with hyphens'),
  description: z.string().trim().max(10000).nullable().optional(),
  status: z.enum(PRODUCT_STATUSES).optional().default('approved'),
});
export type CreateAdminProductInput = z.infer<typeof createAdminProductSchema>;

export const updateAdminProductSchema = z
  .object({
    category_id: numericId.optional(),
    brand_id: numericId.nullable().optional(),
    tax_category_id: numericId.optional(),
    name: z.string().trim().min(2).max(200).optional(),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .min(2)
      .max(200)
      .regex(slugRegex, 'Slug must be lowercase alphanumeric with hyphens')
      .optional(),
    description: z.string().trim().max(10000).nullable().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'At least one field must be provided' });
export type UpdateAdminProductInput = z.infer<typeof updateAdminProductSchema>;

export const reviewProductSchema = z
  .object({
    decision: z.enum(['approved', 'rejected']),
    review_note: z.string().trim().max(1000).nullable().optional(),
  })
  .refine((d) => d.decision !== 'rejected' || (d.review_note && d.review_note.trim().length > 0), {
    message: 'review_note is required when rejecting a product',
  });
export type ReviewProductInput = z.infer<typeof reviewProductSchema>;

// ======================== PRODUCT VARIANTS ========================

export const createProductVariantSchema = z.object({
  name: z.string().trim().min(1).max(160),
  barcode: z.string().trim().min(3).max(64).nullable().optional(),
  weight_grams: z.number().int().min(0).max(10_000_000).nullable().optional(),
  sort_order: z.number().int().min(0).default(0),
  is_active: z.boolean().default(true),
  hs_code: z.string().trim().min(2).max(32).nullable().optional(),
  country_of_origin_code: isoCountryCode.nullable().optional(),
  customs_value: z.number().min(0).nullable().optional(),
  customs_currency_code: isoCurrencyCode.nullable().optional(),
});
export type CreateProductVariantInput = z.infer<typeof createProductVariantSchema>;

export const updateProductVariantSchema = z
  .object({
    name: z.string().trim().min(1).max(160).optional(),
    barcode: z.string().trim().min(3).max(64).nullable().optional(),
    weight_grams: z.number().int().min(0).max(10_000_000).nullable().optional(),
    sort_order: z.number().int().min(0).optional(),
    is_active: z.boolean().optional(),
    hs_code: z.string().trim().min(2).max(32).nullable().optional(),
    country_of_origin_code: isoCountryCode.nullable().optional(),
    customs_value: z.number().min(0).nullable().optional(),
    customs_currency_code: isoCurrencyCode.nullable().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'At least one field must be provided' });
export type UpdateProductVariantInput = z.infer<typeof updateProductVariantSchema>;

// ======================== PRODUCT ATTRIBUTE VALUES ========================

export const productAttributeValueItemSchema = z
  .object({
    variant_id: numericId.nullable().optional(),
    attribute_id: numericId,
    option_id: numericId.nullable().optional(),
    value_text: z.string().trim().min(1).max(500).nullable().optional(),
  })
  .refine(
    (item) => {
      const hasOption = Boolean(item.option_id);
      const hasText = Boolean(item.value_text && item.value_text.trim().length > 0);
      return (hasOption && !hasText) || (!hasOption && hasText);
    },
    { message: 'Provide exactly one of option_id or value_text' },
  );

export const putProductAttributesSchema = z.object({
  items: z.array(productAttributeValueItemSchema).max(200),
});
export type PutProductAttributesInput = z.infer<typeof putProductAttributesSchema>;

// ======================== PRODUCT MEDIA ========================

export const createProductMediaSchema = z.object({
  variant_id: numericId.nullable().optional(),
  media_type: z.enum(MEDIA_TYPES).default('image'),
  url: z.string().trim().url().max(2000),
  alt_text: z.string().trim().max(255).nullable().optional(),
  sort_order: z.number().int().min(0).default(0),
});
export type CreateProductMediaInput = z.infer<typeof createProductMediaSchema>;

// ======================== LISTINGS MODERATION ========================

export const listAdminListingsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(15),
  search: z.string().trim().max(120).optional(),
  status: z.enum(LISTING_STATUSES).optional(),
  seller_id: numericId.optional(),
});
export type ListAdminListingsQuery = z.infer<typeof listAdminListingsQuerySchema>;

export const reviewListingSchema = z
  .object({
    decision: z.enum(['approved', 'rejected', 'suspended']),
    review_note: z.string().trim().max(1000).nullable().optional(),
  })
  .refine(
    (d) =>
      (d.decision !== 'rejected' && d.decision !== 'suspended') ||
      (d.review_note && d.review_note.trim().length > 0),
    { message: 'review_note is required when rejecting or suspending a listing' },
  );
export type ReviewListingInput = z.infer<typeof reviewListingSchema>;

// ======================== Q&A & REVIEWS MODERATION ========================

export const listAdminQuestionsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(15),
  search: z.string().trim().max(120).optional(),
  status: z.enum(QUESTION_STATUSES).optional(),
});
export type ListAdminQuestionsQuery = z.infer<typeof listAdminQuestionsQuerySchema>;

export const moderateQuestionSchema = z
  .object({
    status: z.enum(QUESTION_STATUSES).optional(),
    answer: z.string().trim().min(1).max(4000).nullable().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'At least one field must be provided' });
export type ModerateQuestionInput = z.infer<typeof moderateQuestionSchema>;

export const listAdminReviewsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(15),
  search: z.string().trim().max(120).optional(),
  status: z.enum(REVIEW_STATUSES).optional(),
  rating: z.coerce.number().int().min(1).max(5).optional(),
});
export type ListAdminReviewsQuery = z.infer<typeof listAdminReviewsQuerySchema>;

export const moderateReviewSchema = z.object({
  status: z.enum(REVIEW_STATUSES),
});
export type ModerateReviewInput = z.infer<typeof moderateReviewSchema>;

// ======================== SWAGGER DTO CLASSES ========================

export class CreateAdminProductDto {
  @ApiProperty({ example: '1' })
  category_id!: string;
  @ApiPropertyOptional({ example: '1', nullable: true })
  brand_id?: string | null;
  @ApiProperty({ example: '1' })
  tax_category_id!: string;
  @ApiProperty({ example: 'Industrial Servo Motor 2kW' })
  name!: string;
  @ApiProperty({ example: 'industrial-servo-motor-2kw' })
  slug!: string;
  @ApiPropertyOptional({ nullable: true })
  description?: string | null;
  @ApiPropertyOptional({ enum: PRODUCT_STATUSES, default: 'approved' })
  status?: (typeof PRODUCT_STATUSES)[number];
}

export class UpdateAdminProductDto {
  @ApiPropertyOptional({ example: '1' })
  category_id?: string;
  @ApiPropertyOptional({ example: '1', nullable: true })
  brand_id?: string | null;
  @ApiPropertyOptional({ example: '1' })
  tax_category_id?: string;
  @ApiPropertyOptional({ example: 'Industrial Servo Motor 2kW' })
  name?: string;
  @ApiPropertyOptional({ example: 'industrial-servo-motor-2kw' })
  slug?: string;
  @ApiPropertyOptional({ nullable: true })
  description?: string | null;
}

export class ReviewProductDto {
  @ApiProperty({ enum: ['approved', 'rejected'] })
  decision!: 'approved' | 'rejected';
  @ApiPropertyOptional({ nullable: true })
  review_note?: string | null;
}

export class CreateProductVariantDto {
  @ApiProperty({ example: '220V / Black' })
  name!: string;
  @ApiPropertyOptional({ example: '8901234567890', nullable: true })
  barcode?: string | null;
  @ApiPropertyOptional({ example: 1500, nullable: true })
  weight_grams?: number | null;
  @ApiPropertyOptional({ example: 0 })
  sort_order?: number;
  @ApiPropertyOptional({ example: true })
  is_active?: boolean;
  @ApiPropertyOptional({ example: '8501.52', nullable: true })
  hs_code?: string | null;
  @ApiPropertyOptional({ example: 'DE', nullable: true })
  country_of_origin_code?: string | null;
  @ApiPropertyOptional({ example: 249.5, nullable: true })
  customs_value?: number | null;
  @ApiPropertyOptional({ example: 'USD', nullable: true })
  customs_currency_code?: string | null;
}

export class UpdateProductVariantDto {
  @ApiPropertyOptional({ example: '220V / Silver' })
  name?: string;
  @ApiPropertyOptional({ nullable: true })
  barcode?: string | null;
  @ApiPropertyOptional({ nullable: true })
  weight_grams?: number | null;
  @ApiPropertyOptional()
  sort_order?: number;
  @ApiPropertyOptional()
  is_active?: boolean;
  @ApiPropertyOptional({ nullable: true })
  hs_code?: string | null;
  @ApiPropertyOptional({ nullable: true })
  country_of_origin_code?: string | null;
  @ApiPropertyOptional({ nullable: true })
  customs_value?: number | null;
  @ApiPropertyOptional({ nullable: true })
  customs_currency_code?: string | null;
}

export class ProductAttributeValueInputDto {
  @ApiPropertyOptional({ nullable: true })
  variant_id?: string | null;
  @ApiProperty({ example: '1' })
  attribute_id!: string;
  @ApiPropertyOptional({ example: '2', nullable: true })
  option_id?: string | null;
  @ApiPropertyOptional({ nullable: true })
  value_text?: string | null;
}

export class PutProductAttributesDto {
  @ApiProperty({ type: [ProductAttributeValueInputDto] })
  items!: ProductAttributeValueInputDto[];
}

export class CreateProductMediaDto {
  @ApiPropertyOptional({ nullable: true })
  variant_id?: string | null;
  @ApiPropertyOptional({ enum: MEDIA_TYPES, default: 'image' })
  media_type?: (typeof MEDIA_TYPES)[number];
  @ApiProperty({ example: 'https://cdn.example.com/product.webp' })
  url!: string;
  @ApiPropertyOptional({ nullable: true })
  alt_text?: string | null;
  @ApiPropertyOptional({ default: 0 })
  sort_order?: number;
}

export class ReviewListingDto {
  @ApiProperty({ enum: ['approved', 'rejected', 'suspended'] })
  decision!: 'approved' | 'rejected' | 'suspended';
  @ApiPropertyOptional({ nullable: true })
  review_note?: string | null;
}

export class ModerateQuestionDto {
  @ApiPropertyOptional({ enum: QUESTION_STATUSES })
  status?: (typeof QUESTION_STATUSES)[number];
  @ApiPropertyOptional({ nullable: true })
  answer?: string | null;
}

export class ModerateReviewDto {
  @ApiProperty({ enum: REVIEW_STATUSES })
  status!: (typeof REVIEW_STATUSES)[number];
}

export class AdminProductVariantDto {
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

export class AdminProductAttributeValueDto {
  @ApiProperty()
  id!: string;
  @ApiProperty()
  product_id!: string;
  @ApiPropertyOptional({ nullable: true })
  variant_id!: string | null;
  @ApiProperty()
  attribute_id!: string;
  @ApiProperty()
  attribute_code!: string;
  @ApiProperty()
  attribute_name!: string;
  @ApiPropertyOptional({ nullable: true })
  option_id!: string | null;
  @ApiPropertyOptional({ nullable: true })
  option_value!: string | null;
  @ApiPropertyOptional({ nullable: true })
  value_text!: string | null;
}

export class AdminProductMediaDto {
  @ApiProperty()
  id!: string;
  @ApiProperty()
  product_id!: string;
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

export class AdminProductSummaryDto {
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
  @ApiProperty()
  status!: string;
  @ApiPropertyOptional({ nullable: true })
  submitted_by_seller_id!: string | null;
  @ApiPropertyOptional({ nullable: true })
  submitted_by_seller_name!: string | null;
  @ApiPropertyOptional({ nullable: true })
  reviewed_by_user_id!: string | null;
  @ApiPropertyOptional({ nullable: true })
  reviewed_at!: string | null;
  @ApiPropertyOptional({ nullable: true })
  review_note!: string | null;
  @ApiProperty()
  variants_count!: number;
  @ApiProperty()
  listings_count!: number;
  @ApiPropertyOptional({ nullable: true })
  primary_image_url!: string | null;
  @ApiProperty()
  created_at!: string;
  @ApiProperty()
  updated_at!: string;
}

export class AdminProductDetailDto extends AdminProductSummaryDto {
  @ApiProperty({ type: [AdminProductVariantDto] })
  variants!: AdminProductVariantDto[];
  @ApiProperty({ type: [AdminProductAttributeValueDto] })
  attribute_values!: AdminProductAttributeValueDto[];
  @ApiProperty({ type: [AdminProductMediaDto] })
  media!: AdminProductMediaDto[];
}

export class AdminProductsPageDto {
  @ApiProperty({ type: [AdminProductSummaryDto] })
  items!: AdminProductSummaryDto[];
  @ApiProperty()
  total!: number;
  @ApiProperty()
  page!: number;
  @ApiProperty()
  page_size!: number;
}

export class AdminListingDto {
  @ApiProperty()
  id!: string;
  @ApiProperty()
  seller_id!: string;
  @ApiProperty()
  seller_name!: string;
  @ApiProperty()
  product_id!: string;
  @ApiProperty()
  product_name!: string;
  @ApiProperty()
  product_slug!: string;
  @ApiProperty()
  sells_b2c!: boolean;
  @ApiProperty()
  sells_b2b!: boolean;
  @ApiProperty()
  visibility!: string;
  @ApiProperty()
  status!: string;
  @ApiPropertyOptional({ nullable: true })
  seller_note!: string | null;
  @ApiPropertyOptional({ nullable: true })
  origin_country!: string | null;
  @ApiPropertyOptional({ nullable: true })
  warranty_months!: number | null;
  @ApiProperty()
  dispatch_days!: number;
  @ApiPropertyOptional({ nullable: true })
  reviewed_by_user_id!: string | null;
  @ApiPropertyOptional({ nullable: true })
  reviewed_at!: string | null;
  @ApiPropertyOptional({ nullable: true })
  review_note!: string | null;
  @ApiProperty()
  created_at!: string;
  @ApiProperty()
  updated_at!: string;
}

export class AdminListingsPageDto {
  @ApiProperty({ type: [AdminListingDto] })
  items!: AdminListingDto[];
  @ApiProperty()
  total!: number;
  @ApiProperty()
  page!: number;
  @ApiProperty()
  page_size!: number;
}

export class AdminQuestionDto {
  @ApiProperty()
  id!: string;
  @ApiProperty()
  listing_id!: string;
  @ApiProperty()
  product_id!: string;
  @ApiProperty()
  product_name!: string;
  @ApiProperty()
  seller_name!: string;
  @ApiProperty()
  user_id!: string;
  @ApiPropertyOptional({ nullable: true })
  user_name!: string | null;
  @ApiProperty()
  question!: string;
  @ApiPropertyOptional({ nullable: true })
  answer!: string | null;
  @ApiPropertyOptional({ nullable: true })
  answered_by_user_id!: string | null;
  @ApiPropertyOptional({ nullable: true })
  answered_at!: string | null;
  @ApiProperty()
  status!: string;
  @ApiProperty()
  created_at!: string;
  @ApiProperty()
  updated_at!: string;
}

export class AdminQuestionsPageDto {
  @ApiProperty({ type: [AdminQuestionDto] })
  items!: AdminQuestionDto[];
  @ApiProperty()
  total!: number;
  @ApiProperty()
  page!: number;
  @ApiProperty()
  page_size!: number;
}

export class AdminReviewDto {
  @ApiProperty()
  id!: string;
  @ApiProperty()
  order_item_id!: string;
  @ApiProperty()
  user_id!: string;
  @ApiPropertyOptional({ nullable: true })
  user_name!: string | null;
  @ApiProperty()
  product_id!: string;
  @ApiProperty()
  product_name!: string;
  @ApiProperty()
  seller_id!: string;
  @ApiProperty()
  seller_name!: string;
  @ApiProperty()
  rating!: number;
  @ApiPropertyOptional({ nullable: true })
  seller_rating!: number | null;
  @ApiPropertyOptional({ nullable: true })
  title!: string | null;
  @ApiPropertyOptional({ nullable: true })
  body!: string | null;
  @ApiProperty()
  status!: string;
  @ApiPropertyOptional({ nullable: true })
  seller_reply!: string | null;
  @ApiPropertyOptional({ nullable: true })
  seller_replied_at!: string | null;
  @ApiProperty()
  created_at!: string;
  @ApiProperty()
  updated_at!: string;
}

export class AdminProductMediaUploadDto {
  @ApiProperty({ type: 'string', format: 'binary' })
  file!: unknown;
  @ApiPropertyOptional({ nullable: true })
  variant_id?: string;
  @ApiPropertyOptional({ nullable: true })
  alt_text?: string;
}

export class AdminReviewsPageDto {
  @ApiProperty({ type: [AdminReviewDto] })
  items!: AdminReviewDto[];
  @ApiProperty()
  total!: number;
  @ApiProperty()
  page!: number;
  @ApiProperty()
  page_size!: number;
}
