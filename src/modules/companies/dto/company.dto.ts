import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

export const createCompanySchema = z.object({
  legal_name: z.string().trim().min(2).max(160),
  trading_name: z.string().trim().min(2).max(160).optional(),
  tax_id: z.string().trim().min(2).max(64).optional(),
  vat_number: z.string().trim().min(2).max(64).optional(),
  trade_license_number: z.string().trim().min(2).max(80).optional(),
  email: z.email().trim().toLowerCase().optional(),
  phone: z.string().trim().min(6).max(30).optional(),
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
}

export const verifyCompanySchema = z
  .object({
    decision: z.enum(['verified', 'rejected']),
    is_tax_exempt: z.boolean().optional(),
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

  @ApiProperty({ example: false })
  is_tax_exempt!: boolean;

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
}
