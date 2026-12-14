import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';
import {
  emptyToUndefined,
  optionalBooleanQuerySchema,
  type PaginationMeta,
  paginationQueryFields,
} from '../../../common/validation/query.schema';

const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const slugFieldSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2)
  .max(100)
  .regex(slugRegex, 'Slug must contain lowercase letters, numbers, and hyphens only');

export const listCategoriesQuerySchema = z.object({
  format: z.enum(['tree', 'flat']).default('tree'),
  include_inactive: optionalBooleanQuerySchema,
});

export type ListCategoriesQuery = z.infer<typeof listCategoriesQuerySchema>;

export const createCategorySchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: z.preprocess(emptyToUndefined, slugFieldSchema.optional()),
  parent_id: z.preprocess(
    emptyToUndefined,
    z.string().trim().regex(/^\d+$/, 'parent_id must be numeric').nullable().optional(),
  ),
  sort_order: z.coerce.number().int().min(0).max(10000).default(0),
  is_active: z.boolean().default(true),
});

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;

export const updateCategorySchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    slug: slugFieldSchema.optional(),
    parent_id: z.string().trim().regex(/^\d+$/, 'parent_id must be numeric').nullable().optional(),
    sort_order: z.coerce.number().int().min(0).max(10000).optional(),
    is_active: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  });

export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;

export const categoryAttributeAssignmentItemSchema = z.object({
  attribute_id: z.string().trim().regex(/^\d+$/, 'attribute_id must be numeric'),
  is_required: z.boolean().default(false),
  is_variant_axis: z.boolean().default(false),
  is_filterable: z.boolean().default(false),
  sort_order: z.coerce.number().int().min(0).max(10000).default(0),
});

export const assignCategoryAttributesSchema = z.object({
  attributes: z.array(categoryAttributeAssignmentItemSchema).max(50),
});

export type AssignCategoryAttributesInput = z.infer<typeof assignCategoryAttributesSchema>;

export class CreateCategoryDto {
  @ApiProperty({ example: 'Personal Protective Equipment' })
  name!: string;

  @ApiPropertyOptional({ example: 'personal-protective-equipment' })
  slug?: string;

  @ApiPropertyOptional({ example: '1', nullable: true })
  parent_id?: string | null;

  @ApiPropertyOptional({ example: 0 })
  sort_order?: number;

  @ApiPropertyOptional({ example: true })
  is_active?: boolean;
}

export class UpdateCategoryDto {
  @ApiPropertyOptional({ example: 'Safety Gear' })
  name?: string;

  @ApiPropertyOptional({ example: 'safety-gear' })
  slug?: string;

  @ApiPropertyOptional({ example: null, nullable: true })
  parent_id?: string | null;

  @ApiPropertyOptional({ example: 10 })
  sort_order?: number;

  @ApiPropertyOptional({ example: true })
  is_active?: boolean;
}

export class CategoryAttributeAssignmentItemDto {
  @ApiProperty({ example: '1' })
  attribute_id!: string;

  @ApiPropertyOptional({ example: true })
  is_required?: boolean;

  @ApiPropertyOptional({ example: true })
  is_variant_axis?: boolean;

  @ApiPropertyOptional({ example: true })
  is_filterable?: boolean;

  @ApiPropertyOptional({ example: 0 })
  sort_order?: number;
}

export class AssignCategoryAttributesDto {
  @ApiProperty({ type: [CategoryAttributeAssignmentItemDto] })
  attributes!: CategoryAttributeAssignmentItemDto[];
}

export class AttributeOptionDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ example: 'Yellow' })
  value!: string;

  @ApiProperty({ example: 0 })
  sort_order!: number;
}

export class AttributeDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ example: 'color' })
  code!: string;

  @ApiProperty({ example: 'Color' })
  name!: string;

  @ApiProperty({ example: 'select', enum: ['select', 'text', 'number', 'boolean'] })
  input_type!: string;

  @ApiProperty({ type: [AttributeOptionDto] })
  options!: AttributeOptionDto[];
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

export const createBrandSchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: z.preprocess(emptyToUndefined, slugFieldSchema.optional()),
  logo_url: z.preprocess(emptyToUndefined, z.url().nullable().optional()),
  is_active: z.boolean().default(true),
});

export type CreateBrandInput = z.infer<typeof createBrandSchema>;

export const updateBrandSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    slug: slugFieldSchema.optional(),
    logo_url: z.url().nullable().optional(),
    is_active: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  });

export type UpdateBrandInput = z.infer<typeof updateBrandSchema>;

export class CreateBrandDto {
  @ApiProperty({ example: '3M Safety' })
  name!: string;

  @ApiPropertyOptional({ example: '3m-safety' })
  slug?: string;

  @ApiPropertyOptional({ example: null, nullable: true })
  logo_url?: string | null;

  @ApiPropertyOptional({ example: true })
  is_active?: boolean;
}

export class UpdateBrandDto {
  @ApiPropertyOptional({ example: '3M Industrial' })
  name?: string;

  @ApiPropertyOptional({ example: '3m-industrial' })
  slug?: string;

  @ApiPropertyOptional({ nullable: true })
  logo_url?: string | null;

  @ApiPropertyOptional({ example: true })
  is_active?: boolean;
}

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

export const createAttributeSchema = z.object({
  code: z
    .string()
    .trim()
    .toLowerCase()
    .min(2)
    .max(64)
    .regex(/^[a-z][a-z0-9_]*$/, 'code must be lowercase snake_case'),
  name: z.string().trim().min(1).max(120),
  input_type: z.enum(['select', 'text', 'number', 'boolean']).default('select'),
  options: z.array(z.string().trim().min(1).max(120)).max(100).optional(),
});

export type CreateAttributeInput = z.infer<typeof createAttributeSchema>;

export class CreateAttributeDto {
  @ApiProperty({ example: 'color' })
  code!: string;

  @ApiProperty({ example: 'Color' })
  name!: string;

  @ApiPropertyOptional({ example: 'select', enum: ['select', 'text', 'number', 'boolean'] })
  input_type?: 'select' | 'text' | 'number' | 'boolean';

  @ApiPropertyOptional({ example: ['Yellow', 'White', 'Blue'], type: [String] })
  options?: string[];
}

export const createAttributeOptionSchema = z.object({
  value: z.string().trim().min(1).max(120),
  sort_order: z.coerce.number().int().min(0).max(10000).default(0),
});

export type CreateAttributeOptionInput = z.infer<typeof createAttributeOptionSchema>;

export class CreateAttributeOptionDto {
  @ApiProperty({ example: 'Red' })
  value!: string;

  @ApiPropertyOptional({ example: 3 })
  sort_order?: number;
}

export const createUnitSchema = z.object({
  code: z
    .string()
    .trim()
    .toLowerCase()
    .min(1)
    .max(20)
    .regex(/^[a-z0-9_]+$/, 'Unit code must be lowercase alphanumeric'),
  name: z.string().trim().min(1).max(80),
  allows_fraction: z.boolean().default(false),
  is_active: z.boolean().default(true),
});

export type CreateUnitInput = z.infer<typeof createUnitSchema>;

export class CreateUnitDto {
  @ApiProperty({ example: 'dozen' })
  code!: string;

  @ApiProperty({ example: 'Dozen' })
  name!: string;

  @ApiPropertyOptional({ example: false })
  allows_fraction?: boolean;

  @ApiPropertyOptional({ example: true })
  is_active?: boolean;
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

export const createTaxCategorySchema = z.object({
  code: z
    .string()
    .trim()
    .toLowerCase()
    .min(2)
    .max(64)
    .regex(/^[a-z][a-z0-9_]*$/, 'Tax category code must be lowercase snake_case'),
  name: z.string().trim().min(2).max(120),
  is_active: z.boolean().default(true),
});

export type CreateTaxCategoryInput = z.infer<typeof createTaxCategorySchema>;

export class CreateTaxCategoryDto {
  @ApiProperty({ example: 'luxury' })
  code!: string;

  @ApiProperty({ example: 'Luxury Goods Rate' })
  name!: string;

  @ApiPropertyOptional({ example: true })
  is_active?: boolean;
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
