import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';
import {
  emptyToUndefined,
  optionalBooleanQuerySchema,
  type PaginationMeta,
  paginationQueryFields,
} from '../../../common/validation/query.schema';
import { ResolvedVariantPriceDto } from '../../pricing/dto/pricing.dto';

export class ProductMediaDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiPropertyOptional({ nullable: true, example: '10' })
  variant_id!: string | null;

  @ApiProperty({ example: 'image' })
  media_type!: string;

  @ApiProperty({ example: '/api/v1/catalog/media/1/image.webp' })
  url!: string;

  @ApiPropertyOptional({ nullable: true })
  alt_text!: string | null;

  @ApiProperty({ example: 0 })
  sort_order!: number;
}

export const listCatalogProductsQuerySchema = z.object({
  ...paginationQueryFields,
  q: z.preprocess(emptyToUndefined, z.string().trim().min(1).max(120).optional()),
  category: z.preprocess(
    emptyToUndefined,
    z.string().trim().toLowerCase().min(1).max(100).optional(),
  ),
  brand: z.preprocess(emptyToUndefined, z.string().trim().toLowerCase().min(1).max(100).optional()),
  country: z.preprocess(emptyToUndefined, z.string().trim().toUpperCase().length(2).optional()),
  channel: z.preprocess(emptyToUndefined, z.enum(['b2c', 'b2b']).optional()),
  min_price: z.coerce.number().nonnegative().optional(),
  max_price: z.coerce.number().nonnegative().optional(),
  max_moq: z.coerce.number().positive().optional(),
  in_stock: optionalBooleanQuerySchema,
  sort: z.enum(['best', 'price_asc', 'price_desc', 'moq', 'newest']).default('best'),
  target_currency_code: z.preprocess(
    emptyToUndefined,
    z.string().trim().toUpperCase().length(3).optional(),
  ),
});

export type ListCatalogProductsQuery = z.infer<typeof listCatalogProductsQuerySchema>;

export const getCatalogProductQuerySchema = z.object({
  channel: z.preprocess(emptyToUndefined, z.enum(['b2c', 'b2b']).optional()),
  target_currency_code: z.preprocess(
    emptyToUndefined,
    z.string().trim().toUpperCase().length(3).optional(),
  ),
});

export type GetCatalogProductQuery = z.infer<typeof getCatalogProductQuerySchema>;

export class StorefrontSellerBriefDto {
  @ApiProperty({ example: '10' })
  id!: string;

  @ApiProperty({ example: 'Dhaka Supply Hub' })
  store_name!: string;

  @ApiProperty({ example: 'dhaka-supply-hub' })
  store_slug!: string;

  @ApiProperty({ example: 'BD' })
  country_code!: string;
}

export class StorefrontProductCardDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ example: 'industrial-safety-helmet-pro' })
  slug!: string;

  @ApiProperty({ example: 'Industrial Safety Helmet Pro' })
  name!: string;

  @ApiProperty({ example: { id: '12', name: 'Helmets', slug: 'helmets' } })
  category!: { id: string; name: string; slug: string };

  @ApiPropertyOptional({ nullable: true })
  brand!: { id: string; name: string; slug: string } | null;

  @ApiPropertyOptional({ type: ProductMediaDto, nullable: true })
  primary_image!: ProductMediaDto | null;

  @ApiProperty({ example: 1 })
  offer_count!: number;

  @ApiProperty({ example: true })
  in_stock!: boolean;

  @ApiProperty({ example: '250' })
  available_qty!: string;

  @ApiPropertyOptional({ type: ResolvedVariantPriceDto, nullable: true })
  lead_price!: ResolvedVariantPriceDto | null;

  @ApiPropertyOptional({ type: StorefrontSellerBriefDto, nullable: true })
  lead_seller!: StorefrontSellerBriefDto | null;
}

export class PaginatedStorefrontProductsDto {
  @ApiProperty({ type: [StorefrontProductCardDto] })
  items!: StorefrontProductCardDto[];

  @ApiProperty({ example: { page: 1, limit: 20, total: 1, total_pages: 1 } })
  meta!: PaginationMeta;
}

export class StorefrontProductAttributeDto {
  @ApiProperty({ example: 'color' })
  code!: string;

  @ApiProperty({ example: 'Color' })
  name!: string;

  @ApiProperty({ example: 'Yellow' })
  value!: string;
}

export class StorefrontOfferDto {
  @ApiProperty({ example: '1' })
  listing_id!: string;

  @ApiProperty({ example: '101' })
  listing_variant_id!: string;

  @ApiProperty({ example: 'HELMET-YLW-001' })
  sku!: string;

  @ApiProperty({ type: StorefrontSellerBriefDto })
  seller!: StorefrontSellerBriefDto;

  @ApiProperty({ example: true })
  sells_b2c!: boolean;

  @ApiProperty({ example: true })
  sells_b2b!: boolean;

  @ApiProperty({ example: 2 })
  dispatch_days!: number;

  @ApiPropertyOptional({ nullable: true })
  warranty_months!: number | null;

  @ApiProperty({ example: true })
  in_stock!: boolean;

  @ApiProperty({ example: '250' })
  available_qty!: string;

  @ApiProperty({ type: ResolvedVariantPriceDto })
  resolved_price!: ResolvedVariantPriceDto;
}

export class StorefrontVariantDetailDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ example: 'Yellow / Standard' })
  name!: string;

  @ApiPropertyOptional({ nullable: true })
  barcode!: string | null;

  @ApiPropertyOptional({ nullable: true })
  weight_grams!: number | null;

  @ApiProperty({ type: [StorefrontProductAttributeDto] })
  attributes!: StorefrontProductAttributeDto[];

  @ApiProperty({ type: [StorefrontOfferDto] })
  offers!: StorefrontOfferDto[];
}

export class StorefrontProductDetailDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ example: 'industrial-safety-helmet-pro' })
  slug!: string;

  @ApiProperty({ example: 'Industrial Safety Helmet Pro' })
  name!: string;

  @ApiPropertyOptional({ nullable: true })
  description!: string | null;

  @ApiProperty({ example: { id: '12', name: 'Helmets', slug: 'helmets' } })
  category!: { id: string; name: string; slug: string };

  @ApiPropertyOptional({ nullable: true })
  brand!: { id: string; name: string; slug: string } | null;

  @ApiProperty({ example: { code: 'standard', name: 'Standard Rate' } })
  tax_category!: { code: string; name: string };

  @ApiProperty({ type: [ProductMediaDto] })
  media!: ProductMediaDto[];

  @ApiProperty({ type: [StorefrontProductAttributeDto] })
  attributes!: StorefrontProductAttributeDto[];

  @ApiProperty({ type: [StorefrontVariantDetailDto] })
  variants!: StorefrontVariantDetailDto[];
}

export class PublicSellerProfileDto {
  @ApiProperty({ example: '10' })
  id!: string;

  @ApiProperty({ example: 'Dhaka Supply Hub' })
  store_name!: string;

  @ApiProperty({ example: 'dhaka-supply-hub' })
  store_slug!: string;

  @ApiProperty({ example: 'BD' })
  country_code!: string;

  @ApiProperty({ example: 'USD' })
  default_currency_code!: string;

  @ApiPropertyOptional({ nullable: true })
  logo_url!: string | null;

  @ApiPropertyOptional({ nullable: true })
  banner_url!: string | null;

  @ApiPropertyOptional({ nullable: true })
  description!: string | null;

  @ApiProperty({ example: '500.0000' })
  b2b_min_order_value!: string;

  @ApiProperty({ example: 'USD' })
  b2b_min_order_currency_code!: string;

  @ApiPropertyOptional({ nullable: true })
  approved_at!: string | null;

  @ApiProperty({ type: PaginatedStorefrontProductsDto })
  products!: PaginatedStorefrontProductsDto;
}
