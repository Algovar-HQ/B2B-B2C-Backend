import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';
import {
  emptyToUndefined,
  optionalBooleanQuerySchema,
  type PaginationMeta,
  paginationQueryFields,
} from '../../../common/validation/query.schema';

export const listCategoriesQuerySchema = z.object({
  format: z.enum(['tree', 'flat']).default('tree'),
  include_inactive: optionalBooleanQuerySchema,
});

export type ListCategoriesQuery = z.infer<typeof listCategoriesQuerySchema>;

export class AttributeOptionDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ example: 'Yellow' })
  value!: string;

  @ApiProperty({ example: 0 })
  sort_order!: number;
}

export class CategoryAttributeDto {
  @ApiProperty({ example: '1' })
  attribute_id!: string;

  @ApiProperty({ example: 'color' })
  code!: string;

  @ApiProperty({ example: 'Color' })
  name!: string;

  @ApiProperty({ example: 'select' })
  input_type!: string;

  @ApiProperty({ example: false })
  is_required!: boolean;

  @ApiProperty({ example: true })
  is_variant_axis!: boolean;

  @ApiProperty({ example: true })
  is_filterable!: boolean;

  @ApiProperty({ example: 0 })
  sort_order!: number;

  @ApiProperty({ type: [AttributeOptionDto] })
  options!: AttributeOptionDto[];
}

export class CategoryDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiPropertyOptional({ example: null, nullable: true })
  parent_id!: string | null;

  @ApiProperty({ example: 'Safety & Industrial' })
  name!: string;

  @ApiProperty({ example: 'safety-industrial' })
  slug!: string;

  @ApiProperty({ example: 0 })
  sort_order!: number;

  @ApiProperty({ example: true })
  is_active!: boolean;

  @ApiPropertyOptional({ type: () => [CategoryDto] })
  children?: CategoryDto[];

  @ApiPropertyOptional({ type: [CategoryAttributeDto] })
  attributes?: CategoryAttributeDto[];
}

export const listBrandsQuerySchema = z.object({
  ...paginationQueryFields,
  search: z.preprocess(emptyToUndefined, z.string().trim().min(1).max(100).optional()),
  include_inactive: optionalBooleanQuerySchema,
});

export type ListBrandsQuery = z.infer<typeof listBrandsQuerySchema>;

export class BrandDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ example: '3M Safety' })
  name!: string;

  @ApiProperty({ example: '3m-safety' })
  slug!: string;

  @ApiPropertyOptional({ nullable: true })
  logo_url!: string | null;

  @ApiProperty({ example: true })
  is_active!: boolean;
}

export class PaginatedBrandsResponseDto {
  @ApiProperty({ type: [BrandDto] })
  items!: BrandDto[];

  @ApiProperty({ example: { page: 1, limit: 20, total: 1, total_pages: 1 } })
  meta!: PaginationMeta;
}

export class UnitDto {
  @ApiProperty({ example: 'pcs' })
  code!: string;

  @ApiProperty({ example: 'Piece' })
  name!: string;

  @ApiProperty({ example: false })
  allows_fraction!: boolean;

  @ApiProperty({ example: true })
  is_active!: boolean;
}

export class TaxCategoryDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ example: 'standard' })
  code!: string;

  @ApiProperty({ example: 'Standard Rate' })
  name!: string;

  @ApiProperty({ example: true })
  is_active!: boolean;
}
