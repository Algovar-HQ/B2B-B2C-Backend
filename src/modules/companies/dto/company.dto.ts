import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';
import {
  emptyToUndefined,
  optionalBooleanQuerySchema,
  type PaginationMeta,
  paginationQueryFields,
} from '../../../common/validation/query.schema';
import { DocumentDto } from '../../documents/dto/document.dto';

export const createCompanySchema = z.object({
  legal_name: z.string().trim().min(2).max(160),
  trading_name: z.preprocess(emptyToUndefined, z.string().trim().min(2).max(160).optional()),
  tax_id: z.preprocess(emptyToUndefined, z.string().trim().min(2).max(64).optional()),
  vat_number: z.preprocess(emptyToUndefined, z.string().trim().min(2).max(64).optional()),
  trade_license_number: z.preprocess(emptyToUndefined, z.string().trim().min(2).max(80).optional()),
  email: z.preprocess(emptyToUndefined, z.email().trim().toLowerCase().optional()),
  phone: z.preprocess(emptyToUndefined, z.string().trim().min(6).max(30).optional()),
  country_code: z.preprocess(
    emptyToUndefined,
    z.string().trim().toUpperCase().length(2).default('BD'),
  ),
  default_currency_code: z.preprocess(
    emptyToUndefined,
    z.string().trim().toUpperCase().length(3).default('BDT'),
  ),
  default_locale: z.preprocess(emptyToUndefined, z.enum(['en', 'bn']).optional()),
  timezone: z.preprocess(emptyToUndefined, z.string().trim().min(2).max(64).optional()),
});

export type CreateCompanyInput = z.infer<typeof createCompanySchema>;

export class CreateCompanyDto {
  @ApiProperty({ example: 'Apex Industrial Supplies Ltd.' })
  legal_name!: string;

  @ApiPropertyOptional({ example: 'Apex Supplies' })
  trading_name?: string;

  @ApiPropertyOptional({ example: 'TIN-123456789' })
  tax_id?: string;

  @ApiPropertyOptional({ example: 'VAT-987654321' })
  vat_number?: string;

  @ApiPropertyOptional({ example: 'TRAD/DSCC/001234/2026' })
  trade_license_number?: string;

  @ApiPropertyOptional({ example: 'procurement@apex.com' })
  email?: string;

  @ApiPropertyOptional({ example: '+8801712345678' })
  phone?: string;

  @ApiPropertyOptional({ example: 'BD' })
  country_code?: string;

  @ApiPropertyOptional({ example: 'BDT' })
  default_currency_code?: string;

  @ApiPropertyOptional({ example: 'en', enum: ['en', 'bn'] })
  default_locale?: 'en' | 'bn';

  @ApiPropertyOptional({ example: 'Asia/Dhaka' })
  timezone?: string;

  @ApiPropertyOptional({
    type: 'string',
    format: 'binary',
    description: 'Company trade license or incorporation PDF/image (company_trade_license)',
  })
  trade_license?: unknown;

  @ApiPropertyOptional({
    type: 'string',
    format: 'binary',
    description: 'Company TIN / tax certificate PDF/image (company_tax_certificate)',
  })
  tax_certificate?: unknown;

  @ApiPropertyOptional({
    type: 'string',
    format: 'binary',
    description: 'Company VAT / BIN certificate PDF/image (company_vat_certificate)',
  })
  vat_certificate?: unknown;

  @ApiPropertyOptional({
    type: 'string',
    format: 'binary',
    description: 'Tax exemption certificate PDF/image (company_tax_exemption_certificate)',
  })
  tax_exemption_certificate?: unknown;
}

export const updateCompanySchema = z
  .object({
    legal_name: z.string().trim().min(2).max(160).optional(),
    trading_name: z.string().trim().min(2).max(160).nullable().optional(),
    tax_id: z.string().trim().min(2).max(64).nullable().optional(),
    vat_number: z.string().trim().min(2).max(64).nullable().optional(),
    trade_license_number: z.string().trim().min(2).max(80).nullable().optional(),
    email: z.email().trim().toLowerCase().nullable().optional(),
    phone: z.string().trim().min(6).max(30).nullable().optional(),
    country_code: z.string().trim().toUpperCase().length(2).optional(),
    default_currency_code: z.string().trim().toUpperCase().length(3).optional(),
    default_locale: z.enum(['en', 'bn']).nullable().optional(),
    timezone: z.string().trim().min(2).max(64).nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  });

export type UpdateCompanyInput = z.infer<typeof updateCompanySchema>;

export class UpdateCompanyDto {
  @ApiPropertyOptional({ example: 'Apex Industrial Supplies Ltd.' })
  legal_name?: string;

  @ApiPropertyOptional({ example: 'Apex Supplies', nullable: true })
  trading_name?: string | null;

  @ApiPropertyOptional({ nullable: true })
  tax_id?: string | null;

  @ApiPropertyOptional({ nullable: true })
  vat_number?: string | null;

  @ApiPropertyOptional({ nullable: true })
  trade_license_number?: string | null;

  @ApiPropertyOptional({ nullable: true })
  email?: string | null;

  @ApiPropertyOptional({ nullable: true })
  phone?: string | null;

  @ApiPropertyOptional({ example: 'BD' })
  country_code?: string;

  @ApiPropertyOptional({ example: 'BDT' })
  default_currency_code?: string;

  @ApiPropertyOptional({ example: 'en', enum: ['en', 'bn'], nullable: true })
  default_locale?: 'en' | 'bn' | null;

  @ApiPropertyOptional({ example: 'Asia/Dhaka', nullable: true })
  timezone?: string | null;
}

export const verifyCompanySchema = z
  .object({
    decision: z.enum(['verified', 'rejected']),
    is_tax_exempt: z.boolean().optional(),
    tax_exempt_reference: z.string().trim().min(2).max(120).nullable().optional(),
    tax_exempt_until: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'tax_exempt_until must be YYYY-MM-DD')
      .nullable()
      .optional(),
    rejection_reason: z.string().trim().min(3).max(500).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.decision === 'rejected' && !data.rejection_reason) {
      ctx.addIssue({
        code: 'custom',
        path: ['rejection_reason'],
        message: 'rejection_reason is required when rejecting a company',
      });
    }
  });

export type VerifyCompanyInput = z.infer<typeof verifyCompanySchema>;

export class VerifyCompanyDto {
  @ApiProperty({ example: 'verified', enum: ['verified', 'rejected'] })
  decision!: 'verified' | 'rejected';

  @ApiPropertyOptional({ example: false })
  is_tax_exempt?: boolean;

  @ApiPropertyOptional({ example: 'TAX-EXEMPT-2026-01', nullable: true })
  tax_exempt_reference?: string | null;

  @ApiPropertyOptional({ example: '2027-12-31', nullable: true })
  tax_exempt_until?: string | null;

  @ApiPropertyOptional({ example: 'Trade license document expired' })
  rejection_reason?: string;
}

export class CompanyDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ example: 'Apex Industrial Supplies Ltd.' })
  legal_name!: string;

  @ApiPropertyOptional({ nullable: true })
  trading_name!: string | null;

  @ApiPropertyOptional({ nullable: true })
  tax_id!: string | null;

  @ApiPropertyOptional({ nullable: true })
  vat_number!: string | null;

  @ApiPropertyOptional({ nullable: true })
  trade_license_number!: string | null;

  @ApiPropertyOptional({ nullable: true })
  email!: string | null;

  @ApiPropertyOptional({ nullable: true })
  phone!: string | null;

  @ApiProperty({ example: 'BD' })
  country_code!: string;

  @ApiProperty({ example: 'BDT' })
  default_currency_code!: string;

  @ApiPropertyOptional({ nullable: true })
  default_locale!: string | null;

  @ApiPropertyOptional({ nullable: true })
  timezone!: string | null;

  @ApiProperty({ example: false })
  is_tax_exempt!: boolean;

  @ApiPropertyOptional({ nullable: true })
  tax_exempt_reference!: string | null;

  @ApiPropertyOptional({ nullable: true })
  tax_exempt_until!: string | null;

  @ApiProperty({ example: 'pending', enum: ['pending', 'verified', 'rejected'] })
  verification_status!: string;

  @ApiPropertyOptional({ nullable: true })
  rejection_reason!: string | null;

  @ApiPropertyOptional({ nullable: true })
  verified_at!: string | null;

  @ApiProperty({ example: '1' })
  created_by_user_id!: string;

  @ApiProperty()
  created_at!: string;

  @ApiProperty()
  updated_at!: string;

  @ApiPropertyOptional({ type: [DocumentDto] })
  documents?: DocumentDto[];
}

export const listCompaniesQuerySchema = z.object({
  ...paginationQueryFields,
  search: z.preprocess(emptyToUndefined, z.string().trim().min(1).max(100).optional()),
  verification_status: z.preprocess(
    emptyToUndefined,
    z.enum(['pending', 'verified', 'rejected']).optional(),
  ),
  country_code: z.preprocess(
    emptyToUndefined,
    z.string().trim().toUpperCase().length(2).optional(),
  ),
  is_tax_exempt: optionalBooleanQuerySchema,
});

export type ListCompaniesQuery = z.infer<typeof listCompaniesQuerySchema>;

export class PaginatedCompaniesResponseDto {
  @ApiProperty({ type: [CompanyDto] })
  items!: CompanyDto[];

  @ApiProperty({
    example: { page: 1, limit: 20, total: 1, total_pages: 1 },
  })
  meta!: PaginationMeta;
}
