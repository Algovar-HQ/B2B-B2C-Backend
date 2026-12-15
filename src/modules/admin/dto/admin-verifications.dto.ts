import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

export const VERIFICATION_QUEUE_STATUSES = ['pending', 'approved', 'rejected'] as const;
export const TAX_REGISTRATION_STATUSES = ['pending', 'verified', 'rejected'] as const;

export const adminCompaniesQuerySchema = z.object({
  verification_status: z.enum(VERIFICATION_QUEUE_STATUSES).optional(),
  country_code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/)
    .optional(),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(20),
});

export type AdminCompaniesQuery = z.infer<typeof adminCompaniesQuerySchema>;

export const adminSellersQuerySchema = z.object({
  verification_status: z.enum(VERIFICATION_QUEUE_STATUSES).optional(),
  country_code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/)
    .optional(),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(20),
});

export type AdminSellersQuery = z.infer<typeof adminSellersQuerySchema>;

export const adminTaxRegistrationsQuerySchema = z.object({
  status: z.enum(TAX_REGISTRATION_STATUSES).optional(),
  owner_type: z.enum(['company', 'seller']).optional(),
  country_code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/)
    .optional(),
  tax_type: z.string().trim().toUpperCase().max(40).optional(),
  search: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(20),
});

export type AdminTaxRegistrationsQuery = z.infer<typeof adminTaxRegistrationsQuerySchema>;

export const verifyTaxRegistrationSchema = z
  .object({
    status: z.enum(['verified', 'rejected']),
    rejection_reason: z.string().trim().min(1).max(1000).optional().nullable(),
  })
  .superRefine((data, ctx) => {
    if (data.status === 'rejected' && !data.rejection_reason) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['rejection_reason'],
        message: 'rejection_reason is required when rejecting a tax registration',
      });
    }
  });

export type VerifyTaxRegistrationInput = z.infer<typeof verifyTaxRegistrationSchema>;

export class VerifyTaxRegistrationDto {
  @ApiProperty({ enum: ['verified', 'rejected'], example: 'verified' })
  status!: 'verified' | 'rejected';

  @ApiPropertyOptional({ example: 'Tax ID could not be validated with registry', nullable: true })
  rejection_reason?: string | null;
}

export class VerificationOwnerSummaryDto {
  @ApiProperty({ example: '12' })
  id!: string;

  @ApiProperty({ example: 'Buyer Owner' })
  full_name!: string;

  @ApiPropertyOptional({ example: 'owner@acme.com', nullable: true })
  email!: string | null;
}

export class AdminCompanyQueueItemDto {
  @ApiProperty({ example: '10' })
  id!: string;

  @ApiProperty({ example: 'Acme Procurement Ltd.' })
  legal_name!: string;

  @ApiPropertyOptional({ example: 'Acme Supply', nullable: true })
  trading_name!: string | null;

  @ApiPropertyOptional({ example: 'REG-9001', nullable: true })
  trade_license_number!: string | null;

  @ApiPropertyOptional({ example: 'US-99-123456', nullable: true })
  tax_id!: string | null;

  @ApiPropertyOptional({ example: 'VAT-12345', nullable: true })
  vat_number!: string | null;

  @ApiPropertyOptional({ example: 'procurement@acme.com', nullable: true })
  email!: string | null;

  @ApiPropertyOptional({ example: '+15550101', nullable: true })
  phone!: string | null;

  @ApiProperty({ example: 'US' })
  country_code!: string;

  @ApiProperty({ example: 'USD' })
  default_currency_code!: string;

  @ApiProperty({ example: false })
  is_tax_exempt!: boolean;

  @ApiProperty({ enum: VERIFICATION_QUEUE_STATUSES, example: 'pending' })
  verification_status!: string;

  @ApiPropertyOptional({ nullable: true })
  rejection_reason!: string | null;

  @ApiPropertyOptional({ nullable: true })
  verified_at!: string | null;

  @ApiProperty({ example: 2 })
  documents_count!: number;

  @ApiProperty({ example: 1 })
  tax_registrations_count!: number;

  @ApiProperty({ type: VerificationOwnerSummaryDto })
  created_by!: VerificationOwnerSummaryDto;

  @ApiProperty()
  created_at!: string;

  @ApiProperty()
  updated_at!: string;
}

export class AdminCompaniesPageDto {
  @ApiProperty({ type: [AdminCompanyQueueItemDto] })
  items!: AdminCompanyQueueItemDto[];

  @ApiProperty({ example: 1 })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 20 })
  page_size!: number;
}

export class AdminSellerQueueItemDto {
  @ApiProperty({ example: '5' })
  id!: string;

  @ApiProperty({ example: 'Demo Wholesale Store' })
  store_name!: string;

  @ApiProperty({ example: 'demo-wholesale-store' })
  store_slug!: string;

  @ApiProperty({ example: 'Demo Wholesale Trading Ltd.' })
  legal_name!: string;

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

  @ApiProperty({ example: false })
  payout_hold!: boolean;

  @ApiProperty({ enum: VERIFICATION_QUEUE_STATUSES, example: 'pending' })
  verification_status!: string;

  @ApiPropertyOptional({ nullable: true })
  rejection_reason!: string | null;

  @ApiPropertyOptional({ nullable: true })
  approved_at!: string | null;

  @ApiProperty({ example: 3 })
  documents_count!: number;

  @ApiProperty({ example: 1 })
  verifications_count!: number;

  @ApiProperty({ example: 1 })
  tax_registrations_count!: number;

  @ApiProperty({ type: VerificationOwnerSummaryDto })
  created_by!: VerificationOwnerSummaryDto;

  @ApiProperty()
  created_at!: string;

  @ApiProperty()
  updated_at!: string;
}

export class AdminSellersPageDto {
  @ApiProperty({ type: [AdminSellerQueueItemDto] })
  items!: AdminSellerQueueItemDto[];

  @ApiProperty({ example: 1 })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 20 })
  page_size!: number;
}

export class AdminTaxRegistrationDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ enum: ['company', 'seller'], example: 'seller' })
  owner_type!: 'company' | 'seller';

  @ApiPropertyOptional({ example: null, nullable: true })
  company_id!: string | null;

  @ApiPropertyOptional({ example: '5', nullable: true })
  seller_id!: string | null;

  @ApiProperty({ example: 'Demo Wholesale Store' })
  owner_name!: string;

  @ApiProperty({ example: 'BD' })
  country_code!: string;

  @ApiProperty({ example: 'Bangladesh' })
  country_name!: string;

  @ApiProperty({ example: 'VAT' })
  tax_type!: string;

  @ApiProperty({ example: 'BD-VAT-100200' })
  tax_id!: string;

  @ApiProperty({ example: true })
  is_primary!: boolean;

  @ApiProperty({ enum: TAX_REGISTRATION_STATUSES, example: 'pending' })
  status!: string;

  @ApiPropertyOptional({ nullable: true })
  rejection_reason!: string | null;

  @ApiPropertyOptional({ nullable: true })
  verified_at!: string | null;

  @ApiPropertyOptional({ example: '2028-12-31', nullable: true })
  expires_on!: string | null;

  @ApiProperty()
  created_at!: string;

  @ApiProperty()
  updated_at!: string;
}

export class AdminTaxRegistrationsPageDto {
  @ApiProperty({ type: [AdminTaxRegistrationDto] })
  items!: AdminTaxRegistrationDto[];

  @ApiProperty({ example: 1 })
  total!: number;

  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 20 })
  page_size!: number;
}
