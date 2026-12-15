import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const codeRegex = /^[a-z0-9]+(?:_[a-z0-9]+)*$/;

export const ATTRIBUTE_INPUT_TYPES = [
  'select',
  'multiselect',
  'text',
  'number',
  'boolean',
] as const;

// ======================== CATEGORIES ========================

export const createCategorySchema = z.object({
  parent_id: z.string().regex(/^\d+$/).nullable().optional(),
  name: z.string().trim().min(1).max(120),
  slug: z.string().trim().toLowerCase().min(1).max(140).regex(slugRegex, 'Invalid slug format'),
  sort_order: z.coerce.number().int().min(0).max(100000).default(0),
  is_active: z.boolean().default(true),
});

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;

export const updateCategorySchema = z
  .object({
    parent_id: z.string().regex(/^\d+$/).nullable().optional(),
    name: z.string().trim().min(1).max(120).optional(),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .min(1)
      .max(140)
      .regex(slugRegex, 'Invalid slug format')
      .optional(),
    sort_order: z.coerce.number().int().min(0).max(100000).optional(),
    is_active: z.boolean().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'At least one field must be provided' });

export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;

export const reorderCategoriesSchema = z.object({
  parent_id: z.string().regex(/^\d+$/).nullable(),
  ordered_ids: z.array(z.string().regex(/^\d+$/)).min(1).max(500),
});

export type ReorderCategoriesInput = z.infer<typeof reorderCategoriesSchema>;

export class ReorderCategoriesDto {
  @ApiPropertyOptional({ example: null, nullable: true })
  parent_id!: string | null;

  @ApiProperty({ type: [String], example: ['2', '1', '3'] })
  ordered_ids!: string[];
}

export class CreateCategoryDto {
  @ApiPropertyOptional({ example: '1', nullable: true })
  parent_id?: string | null;

  @ApiProperty({ example: 'Industrial Machinery' })
  name!: string;

  @ApiProperty({ example: 'industrial-machinery' })
  slug!: string;

  @ApiPropertyOptional({ example: 0 })
  sort_order?: number;

  @ApiPropertyOptional({ example: true })
  is_active?: boolean;
}

export class UpdateCategoryDto {
  @ApiPropertyOptional({ example: '1', nullable: true })
  parent_id?: string | null;

  @ApiPropertyOptional({ example: 'Industrial Machinery' })
  name?: string;

  @ApiPropertyOptional({ example: 'industrial-machinery' })
  slug?: string;

  @ApiPropertyOptional({ example: 1 })
  sort_order?: number;

  @ApiPropertyOptional({ example: true })
  is_active?: boolean;
}

export class AdminCategoryDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiPropertyOptional({ example: null, nullable: true })
  parent_id!: string | null;

  @ApiPropertyOptional({ example: 'Electronics', nullable: true })
  parent_name!: string | null;

  @ApiProperty({ example: 'Industrial Electronics' })
  name!: string;

  @ApiProperty({ example: 'industrial-electronics' })
  slug!: string;

  @ApiPropertyOptional({ nullable: true })
  image_url!: string | null;

  @ApiProperty({ example: 0 })
  sort_order!: number;

  @ApiProperty({ example: true })
  is_active!: boolean;

  @ApiProperty({ example: 0 })
  children_count!: number;

  @ApiProperty({ example: 2 })
  attributes_count!: number;

  @ApiProperty()
  created_at!: string;

  @ApiProperty()
  updated_at!: string;
}

// ======================== BRANDS ========================

export const createBrandSchema = z.object({
  name: z.string().trim().min(1).max(120),
  slug: z.string().trim().toLowerCase().min(1).max(140).regex(slugRegex, 'Invalid slug format'),
  logo_url: z.string().trim().url().max(500).nullable().optional(),
  is_active: z.boolean().default(true),
});

export type CreateBrandInput = z.infer<typeof createBrandSchema>;

export const updateBrandSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .min(1)
      .max(140)
      .regex(slugRegex, 'Invalid slug format')
      .optional(),
    logo_url: z.string().trim().url().max(500).nullable().optional(),
    is_active: z.boolean().optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'At least one field must be provided' });

export type UpdateBrandInput = z.infer<typeof updateBrandSchema>;

export class CreateBrandDto {
  @ApiProperty({ example: 'Apex Industrial' })
  name!: string;

  @ApiProperty({ example: 'apex-industrial' })
  slug!: string;

  @ApiPropertyOptional({ example: null, nullable: true })
  logo_url?: string | null;

  @ApiPropertyOptional({ example: true })
  is_active?: boolean;
}

export class UpdateBrandDto {
  @ApiPropertyOptional({ example: 'Apex Industrial' })
  name?: string;

  @ApiPropertyOptional({ example: 'apex-industrial' })
  slug?: string;

  @ApiPropertyOptional({ example: null, nullable: true })
  logo_url?: string | null;

  @ApiPropertyOptional({ example: true })
  is_active?: boolean;
}

export class AdminBrandDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ example: 'Apex Industrial' })
  name!: string;

  @ApiProperty({ example: 'apex-industrial' })
  slug!: string;

  @ApiPropertyOptional({ nullable: true })
  logo_url!: string | null;

  @ApiProperty({ example: true })
  is_active!: boolean;

  @ApiProperty()
  created_at!: string;

  @ApiProperty()
  updated_at!: string;
}

// ======================== ATTRIBUTES & OPTIONS ========================

export const createAttributeSchema = z.object({
  code: z.string().trim().toLowerCase().min(1).max(80).regex(codeRegex, 'Use snake_case code'),
  name: z.string().trim().min(1).max(120),
  input_type: z.enum(ATTRIBUTE_INPUT_TYPES).default('select'),
});

export type CreateAttributeInput = z.infer<typeof createAttributeSchema>;

export const updateAttributeSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    input_type: z.enum(ATTRIBUTE_INPUT_TYPES).optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'At least one field must be provided' });

export type UpdateAttributeInput = z.infer<typeof updateAttributeSchema>;

export const createAttributeOptionSchema = z.object({
  value: z.string().trim().min(1).max(120),
  sort_order: z.coerce.number().int().min(0).max(100000).default(0),
});

export type CreateAttributeOptionInput = z.infer<typeof createAttributeOptionSchema>;

export const updateAttributeOptionSchema = z
  .object({
    value: z.string().trim().min(1).max(120).optional(),
    sort_order: z.coerce.number().int().min(0).max(100000).optional(),
  })
  .refine((d) => Object.keys(d).length > 0, { message: 'At least one field must be provided' });

export type UpdateAttributeOptionInput = z.infer<typeof updateAttributeOptionSchema>;

export class CreateAttributeDto {
  @ApiProperty({ example: 'voltage' })
  code!: string;

  @ApiProperty({ example: 'Voltage' })
  name!: string;

  @ApiPropertyOptional({ enum: ATTRIBUTE_INPUT_TYPES, example: 'select' })
  input_type?: (typeof ATTRIBUTE_INPUT_TYPES)[number];
}

export class UpdateAttributeDto {
  @ApiPropertyOptional({ example: 'Voltage' })
  name?: string;

  @ApiPropertyOptional({ enum: ATTRIBUTE_INPUT_TYPES, example: 'select' })
  input_type?: (typeof ATTRIBUTE_INPUT_TYPES)[number];
}

export class CreateAttributeOptionDto {
  @ApiProperty({ example: '220V' })
  value!: string;

  @ApiPropertyOptional({ example: 0 })
  sort_order?: number;
}

export class UpdateAttributeOptionDto {
  @ApiPropertyOptional({ example: '220V' })
  value?: string;

  @ApiPropertyOptional({ example: 1 })
  sort_order?: number;
}

export class AdminAttributeOptionDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ example: '1' })
  attribute_id!: string;

  @ApiProperty({ example: 'Black' })
  value!: string;

  @ApiProperty({ example: 0 })
  sort_order!: number;

  @ApiProperty()
  created_at!: string;
}

export class AdminAttributeDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ example: 'color' })
  code!: string;

  @ApiProperty({ example: 'Color' })
  name!: string;

  @ApiProperty({ enum: ATTRIBUTE_INPUT_TYPES, example: 'select' })
  input_type!: string;

  @ApiProperty({ type: [AdminAttributeOptionDto] })
  options!: AdminAttributeOptionDto[];

  @ApiProperty({ example: 1 })
  categories_count!: number;

  @ApiProperty()
  created_at!: string;

  @ApiProperty()
  updated_at!: string;
}

// ======================== CATEGORY ATTRIBUTES ========================

export const categoryAttributeMappingItemSchema = z.object({
  attribute_id: z.string().regex(/^\d+$/),
  is_required: z.boolean().default(false),
  is_variant_axis: z.boolean().default(false),
  is_filterable: z.boolean().default(false),
  sort_order: z.coerce.number().int().min(0).max(100000).default(0),
});

export const putCategoryAttributesSchema = z.object({
  items: z.array(categoryAttributeMappingItemSchema).max(100),
});

export type PutCategoryAttributesInput = z.infer<typeof putCategoryAttributesSchema>;

export class CategoryAttributeMappingItemDto {
  @ApiProperty({ example: '1' })
  attribute_id!: string;

  @ApiProperty({ example: false })
  is_required!: boolean;

  @ApiProperty({ example: true })
  is_variant_axis!: boolean;

  @ApiProperty({ example: true })
  is_filterable!: boolean;

  @ApiProperty({ example: 0 })
  sort_order!: number;
}

export class PutCategoryAttributesDto {
  @ApiProperty({ type: [CategoryAttributeMappingItemDto] })
  items!: CategoryAttributeMappingItemDto[];
}

export class TaxonomyImageUploadDto {
  @ApiProperty({ type: 'string', format: 'binary' })
  file!: unknown;
}

export class AdminCategoryAttributeDto {
  @ApiProperty({ example: '1' })
  category_id!: string;

  @ApiProperty({ example: '1' })
  attribute_id!: string;

  @ApiProperty({ example: 'color' })
  attribute_code!: string;

  @ApiProperty({ example: 'Color' })
  attribute_name!: string;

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
}

export const taxonomyListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).max(500).default(15),
  search: z.string().trim().max(120).optional(),
});
export type TaxonomyListQuery = z.infer<typeof taxonomyListQuerySchema>;

export class AdminBrandsPageDto {
  @ApiProperty({ type: [AdminBrandDto] })
  items!: AdminBrandDto[];

  @ApiProperty()
  total!: number;

  @ApiProperty()
  page!: number;

  @ApiProperty()
  page_size!: number;
}

export class AdminAttributesPageDto {
  @ApiProperty({ type: [AdminAttributeDto] })
  items!: AdminAttributeDto[];

  @ApiProperty()
  total!: number;

  @ApiProperty()
  page!: number;

  @ApiProperty()
  page_size!: number;
}

export class AdminAttributeOptionsPageDto {
  @ApiProperty({ type: [AdminAttributeOptionDto] })
  items!: AdminAttributeOptionDto[];

  @ApiProperty()
  total!: number;

  @ApiProperty()
  page!: number;

  @ApiProperty()
  page_size!: number;
}
