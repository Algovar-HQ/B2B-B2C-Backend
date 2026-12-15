import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

function emptyToUndefined(value: unknown): unknown {
  if (typeof value === 'string' && value.trim() === '') {
    return undefined;
  }
  return value;
}

const optionalBooleanQuery = z.preprocess((v) => {
  if (v === undefined || v === null || v === '') return undefined;
  if (v === true || v === 'true') return true;
  if (v === false || v === 'false') return false;
  return v;
}, z.boolean().optional());

export const listSellerMasterDataQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(15),
  search: z.preprocess(emptyToUndefined, z.string().trim().max(100).optional()),
  is_active: optionalBooleanQuery,
});

export type ListSellerMasterDataQuery = z.infer<typeof listSellerMasterDataQuerySchema>;

export const createWarehouseSchema = z.object({
  name: z.string().trim().min(2).max(120),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .min(2)
    .max(40)
    .regex(/^[A-Z0-9_-]+$/, 'code must be uppercase alphanumeric, hyphen, or underscore'),
  phone: z.preprocess(emptyToUndefined, z.string().trim().min(5).max(30).optional()),
  line1: z.string().trim().min(2).max(200),
  line2: z.preprocess(emptyToUndefined, z.string().trim().max(200).optional()),
  city: z.string().trim().min(2).max(80),
  region: z.preprocess(emptyToUndefined, z.string().trim().min(2).max(80).optional()),
  postal_code: z.preprocess(emptyToUndefined, z.string().trim().min(2).max(20).optional()),
  country_code: z.string().trim().toUpperCase().length(2),
  is_default: z.boolean().default(false),
  is_active: z.boolean().default(true),
});

export type CreateWarehouseInput = z.infer<typeof createWarehouseSchema>;

export class CreateWarehouseDto {
  @ApiProperty({ example: 'Main Fulfillment Center' })
  name!: string;

  @ApiProperty({ example: 'WH-US-EAST-01' })
  code!: string;

  @ApiPropertyOptional({ example: '+1-555-0199' })
  phone?: string;

  @ApiProperty({ example: '1200 Logistics Way' })
  line1!: string;

  @ApiPropertyOptional({ example: 'Suite 4B' })
  line2?: string;

  @ApiProperty({ example: 'Newark' })
  city!: string;

  @ApiPropertyOptional({ example: 'New Jersey' })
  region?: string;

  @ApiPropertyOptional({ example: '07102' })
  postal_code?: string;

  @ApiProperty({ example: 'US' })
  country_code!: string;

  @ApiPropertyOptional({ example: true })
  is_default?: boolean;

  @ApiPropertyOptional({ example: true })
  is_active?: boolean;
}

export const updateWarehouseSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    code: z
      .string()
      .trim()
      .toUpperCase()
      .min(2)
      .max(40)
      .regex(/^[A-Z0-9_-]+$/, 'code must be uppercase alphanumeric, hyphen, or underscore')
      .optional(),
    phone: z.string().trim().min(5).max(30).nullable().optional(),
    line1: z.string().trim().min(2).max(200).optional(),
    line2: z.string().trim().max(200).nullable().optional(),
    city: z.string().trim().min(2).max(80).optional(),
    region: z.string().trim().min(2).max(80).nullable().optional(),
    postal_code: z.string().trim().min(2).max(20).nullable().optional(),
    country_code: z.string().trim().toUpperCase().length(2).optional(),
    is_default: z.boolean().optional(),
    is_active: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  });

export type UpdateWarehouseInput = z.infer<typeof updateWarehouseSchema>;

export class UpdateWarehouseDto {
  @ApiPropertyOptional()
  name?: string;

  @ApiPropertyOptional()
  code?: string;

  @ApiPropertyOptional({ nullable: true })
  phone?: string | null;

  @ApiPropertyOptional()
  line1?: string;

  @ApiPropertyOptional({ nullable: true })
  line2?: string | null;

  @ApiPropertyOptional()
  city?: string;

  @ApiPropertyOptional({ nullable: true })
  region?: string | null;

  @ApiPropertyOptional({ nullable: true })
  postal_code?: string | null;

  @ApiPropertyOptional()
  country_code?: string;

  @ApiPropertyOptional()
  is_default?: boolean;

  @ApiPropertyOptional()
  is_active?: boolean;
}

export class WarehouseDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ example: '1' })
  seller_id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  code!: string;

  @ApiPropertyOptional({ nullable: true })
  phone!: string | null;

  @ApiProperty()
  line1!: string;

  @ApiPropertyOptional({ nullable: true })
  line2!: string | null;

  @ApiProperty()
  city!: string;

  @ApiPropertyOptional({ nullable: true })
  region!: string | null;

  @ApiPropertyOptional({ nullable: true })
  postal_code!: string | null;

  @ApiProperty()
  country_code!: string;

  @ApiProperty()
  is_default!: boolean;

  @ApiProperty()
  is_active!: boolean;

  @ApiProperty()
  created_at!: string;

  @ApiProperty()
  updated_at!: string;
}

export class PaginatedWarehousesDto {
  @ApiProperty({ type: [WarehouseDto] })
  items!: WarehouseDto[];

  @ApiProperty()
  total!: number;

  @ApiProperty()
  page!: number;

  @ApiProperty()
  limit!: number;

  @ApiProperty()
  total_pages!: number;
}

export const createSupplierSchema = z.object({
  name: z.string().trim().min(2).max(160),
  contact_name: z.preprocess(emptyToUndefined, z.string().trim().min(2).max(120).optional()),
  email: z.preprocess(emptyToUndefined, z.email().trim().toLowerCase().optional()),
  phone: z.preprocess(emptyToUndefined, z.string().trim().min(5).max(30).optional()),
  address: z.preprocess(emptyToUndefined, z.string().trim().max(300).optional()),
  country_code: z.string().trim().toUpperCase().length(2),
  region: z.preprocess(emptyToUndefined, z.string().trim().min(2).max(80).optional()),
  tax_id: z.preprocess(emptyToUndefined, z.string().trim().min(2).max(64).optional()),
  is_active: z.boolean().default(true),
});

export type CreateSupplierInput = z.infer<typeof createSupplierSchema>;

export class CreateSupplierDto {
  @ApiProperty({ example: 'Apex Electronics Manufacturing Ltd.' })
  name!: string;

  @ApiPropertyOptional({ example: 'Jane Doe' })
  contact_name?: string;

  @ApiPropertyOptional({ example: 'orders@apexmfg.com' })
  email?: string;

  @ApiPropertyOptional({ example: '+1-555-0142' })
  phone?: string;

  @ApiPropertyOptional({ example: '450 Industrial Blvd' })
  address?: string;

  @ApiProperty({ example: 'US' })
  country_code!: string;

  @ApiPropertyOptional({ example: 'California' })
  region?: string;

  @ApiPropertyOptional({ example: 'EIN-99-1234567' })
  tax_id?: string;

  @ApiPropertyOptional({ example: true })
  is_active?: boolean;
}

export const updateSupplierSchema = z
  .object({
    name: z.string().trim().min(2).max(160).optional(),
    contact_name: z.string().trim().min(2).max(120).nullable().optional(),
    email: z.email().trim().toLowerCase().nullable().optional(),
    phone: z.string().trim().min(5).max(30).nullable().optional(),
    address: z.string().trim().max(300).nullable().optional(),
    country_code: z.string().trim().toUpperCase().length(2).optional(),
    region: z.string().trim().min(2).max(80).nullable().optional(),
    tax_id: z.string().trim().min(2).max(64).nullable().optional(),
    is_active: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  });

export type UpdateSupplierInput = z.infer<typeof updateSupplierSchema>;

export class UpdateSupplierDto {
  @ApiPropertyOptional()
  name?: string;

  @ApiPropertyOptional({ nullable: true })
  contact_name?: string | null;

  @ApiPropertyOptional({ nullable: true })
  email?: string | null;

  @ApiPropertyOptional({ nullable: true })
  phone?: string | null;

  @ApiPropertyOptional({ nullable: true })
  address?: string | null;

  @ApiPropertyOptional()
  country_code?: string;

  @ApiPropertyOptional({ nullable: true })
  region?: string | null;

  @ApiPropertyOptional({ nullable: true })
  tax_id?: string | null;

  @ApiPropertyOptional()
  is_active?: boolean;
}

export class SupplierDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ example: '1' })
  seller_id!: string;

  @ApiProperty()
  name!: string;

  @ApiPropertyOptional({ nullable: true })
  contact_name!: string | null;

  @ApiPropertyOptional({ nullable: true })
  email!: string | null;

  @ApiPropertyOptional({ nullable: true })
  phone!: string | null;

  @ApiPropertyOptional({ nullable: true })
  address!: string | null;

  @ApiProperty()
  country_code!: string;

  @ApiPropertyOptional({ nullable: true })
  region!: string | null;

  @ApiPropertyOptional({ nullable: true })
  tax_id!: string | null;

  @ApiProperty()
  is_active!: boolean;

  @ApiProperty()
  created_at!: string;

  @ApiProperty()
  updated_at!: string;
}

export class PaginatedSuppliersDto {
  @ApiProperty({ type: [SupplierDto] })
  items!: SupplierDto[];

  @ApiProperty()
  total!: number;

  @ApiProperty()
  page!: number;

  @ApiProperty()
  limit!: number;

  @ApiProperty()
  total_pages!: number;
}
