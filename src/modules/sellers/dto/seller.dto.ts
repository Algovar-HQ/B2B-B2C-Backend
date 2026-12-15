import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';
import { passwordPolicySchema } from '../../../common/validation/password-policy.schema';
import {
  emptyToUndefined,
  optionalBooleanQuerySchema,
  type PaginationMeta,
  paginationQueryFields,
} from '../../../common/validation/query.schema';
import { AuthTokensDto } from '../../auth/dto/auth.dto';
import { DocumentDto } from '../../documents/dto/document.dto';
import { UserProfileDto } from '../../users/dto/user.dto';

const multipartBooleanSchema = z.union([z.boolean(), z.string()]).transform((val, ctx) => {
  if (typeof val === 'boolean') return val;
  const normalized = val.trim().toLowerCase();
  if (normalized === 'true' || normalized === '1') return true;
  if (normalized === 'false' || normalized === '0') return false;
  ctx.addIssue({
    code: 'custom',
    message: `Invalid boolean value: "${val}"`,
  });
  return z.NEVER;
});

const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'store_slug must be lowercase alphanumeric with hyphens');

const decimalStringSchema = z
  .union([
    z.number().nonnegative(),
    z
      .string()
      .trim()
      .regex(/^\d+(\.\d{1,4})?$/),
  ])
  .transform((val) => (typeof val === 'number' ? val.toFixed(2) : val));

export const createSellerSchema = z.object({
  legal_name: z.string().trim().min(2).max(160),
  store_name: z.string().trim().min(2).max(120),
  store_slug: z.preprocess(emptyToUndefined, slugSchema.optional()),
  tax_id: z.preprocess(emptyToUndefined, z.string().trim().min(2).max(64).optional()),
  vat_number: z.preprocess(emptyToUndefined, z.string().trim().min(2).max(64).optional()),
  trade_license_number: z.preprocess(emptyToUndefined, z.string().trim().min(2).max(80).optional()),
  email: z.preprocess(emptyToUndefined, z.email().trim().toLowerCase().optional()),
  phone: z.preprocess(emptyToUndefined, z.string().trim().min(6).max(30).optional()),
  address_line1: z.preprocess(emptyToUndefined, z.string().trim().min(2).max(200).optional()),
  address_line2: z.preprocess(emptyToUndefined, z.string().trim().max(200).optional()),
  city: z.preprocess(emptyToUndefined, z.string().trim().min(2).max(80).optional()),
  region: z.preprocess(emptyToUndefined, z.string().trim().min(2).max(80).optional()),
  postal_code: z.preprocess(emptyToUndefined, z.string().trim().min(2).max(20).optional()),
  country_code: z.preprocess(emptyToUndefined, z.string().trim().toUpperCase().length(2)),
  default_currency_code: z.preprocess(emptyToUndefined, z.string().trim().toUpperCase().length(3)),
  default_locale: z.preprocess(
    emptyToUndefined,
    z.string().trim().toLowerCase().min(2).max(16).optional(),
  ),
  timezone: z.preprocess(emptyToUndefined, z.string().trim().min(2).max(64).optional()),
  logo_url: z.preprocess(emptyToUndefined, z.url().optional()),
  banner_url: z.preprocess(emptyToUndefined, z.url().optional()),
  description: z.preprocess(emptyToUndefined, z.string().trim().max(2000).optional()),
  b2b_min_order_value: z.preprocess(emptyToUndefined, decimalStringSchema.default('0.00')),
  b2b_min_order_currency_code: z.preprocess(
    emptyToUndefined,
    z.string().trim().toUpperCase().length(3),
  ),
  terms_accepted: z.preprocess(
    emptyToUndefined,
    multipartBooleanSchema
      .default(true)
      .refine((value) => value === true, 'Seller terms must be accepted'),
  ),
});

export type CreateSellerInput = z.infer<typeof createSellerSchema>;

export class CreateSellerDto {
  @ApiProperty({ example: 'Dhaka Wholesale & Retail Ltd.' })
  legal_name!: string;

  @ApiProperty({ example: 'Dhaka Supply Hub' })
  store_name!: string;

  @ApiPropertyOptional({
    example: 'dhaka-supply-hub',
    description: 'Optional URL slug; auto-generated from store_name when omitted',
  })
  store_slug?: string;

  @ApiPropertyOptional({ example: 'TIN-555111222' })
  tax_id?: string;

  @ApiPropertyOptional({ example: 'VAT-444222111' })
  vat_number?: string;

  @ApiPropertyOptional({ example: 'TRAD/DNCC/009876/2026' })
  trade_license_number?: string;

  @ApiPropertyOptional({ example: 'store@dhakasupply.com' })
  email?: string;

  @ApiPropertyOptional({ example: '+8801712345678' })
  phone?: string;

  @ApiPropertyOptional({ example: 'House 12, Road 4, Banani' })
  address_line1?: string;

  @ApiPropertyOptional({ example: 'Floor 3' })
  address_line2?: string;

  @ApiPropertyOptional({ example: 'Dhaka' })
  city?: string;

  @ApiPropertyOptional({ example: 'Dhaka' })
  region?: string;

  @ApiPropertyOptional({ example: '1213' })
  postal_code?: string;

  @ApiProperty({ example: 'US' })
  country_code!: string;

  @ApiProperty({ example: 'USD' })
  default_currency_code!: string;

  @ApiPropertyOptional({ example: 'en' })
  default_locale?: string;

  @ApiPropertyOptional({ example: 'Asia/Dhaka' })
  timezone?: string;

  @ApiPropertyOptional({ example: 'https://cdn.example.com/logo.png' })
  logo_url?: string;

  @ApiPropertyOptional({ example: 'https://cdn.example.com/banner.png' })
  banner_url?: string;

  @ApiPropertyOptional({ example: 'Authorized distributor for B2B & B2C electronics.' })
  description?: string;

  @ApiPropertyOptional({ example: '5000.00' })
  b2b_min_order_value?: string;

  @ApiProperty({ example: 'USD' })
  b2b_min_order_currency_code!: string;

  @ApiPropertyOptional({ example: true })
  terms_accepted?: boolean;

  @ApiPropertyOptional({
    type: 'string',
    format: 'binary',
    description: 'Trade license PDF or image (seller_trade_license)',
  })
  trade_license?: unknown;

  @ApiPropertyOptional({
    type: 'string',
    format: 'binary',
    description: 'TIN / tax certificate PDF or image (seller_tax_certificate)',
  })
  tax_certificate?: unknown;

  @ApiPropertyOptional({
    type: 'string',
    format: 'binary',
    description: 'Owner NID or passport PDF/image (seller_owner_id)',
  })
  owner_id?: unknown;

  @ApiPropertyOptional({
    type: 'string',
    format: 'binary',
    description: 'Bank / MFS ownership proof PDF/image (seller_bank_proof)',
  })
  bank_proof?: unknown;
}

export const updateSellerSchema = z
  .object({
    legal_name: z.string().trim().min(2).max(160).optional(),
    store_name: z.string().trim().min(2).max(120).optional(),
    store_slug: slugSchema.optional(),
    tax_id: z.string().trim().min(2).max(64).nullable().optional(),
    vat_number: z.string().trim().min(2).max(64).nullable().optional(),
    trade_license_number: z.string().trim().min(2).max(80).nullable().optional(),
    email: z.email().trim().toLowerCase().nullable().optional(),
    phone: z.string().trim().min(6).max(30).nullable().optional(),
    address_line1: z.string().trim().min(2).max(200).nullable().optional(),
    address_line2: z.string().trim().max(200).nullable().optional(),
    city: z.string().trim().min(2).max(80).nullable().optional(),
    region: z.string().trim().min(2).max(80).nullable().optional(),
    postal_code: z.string().trim().min(2).max(20).nullable().optional(),
    country_code: z.string().trim().toUpperCase().length(2).optional(),
    default_currency_code: z.string().trim().toUpperCase().length(3).optional(),
    default_locale: z.string().trim().toLowerCase().min(2).max(16).nullable().optional(),
    timezone: z.string().trim().min(2).max(64).nullable().optional(),
    logo_url: z.url().nullable().optional(),
    banner_url: z.url().nullable().optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    b2b_min_order_value: decimalStringSchema.optional(),
    b2b_min_order_currency_code: z.string().trim().toUpperCase().length(3).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  });

export type UpdateSellerInput = z.infer<typeof updateSellerSchema>;

export class UpdateSellerDto {
  @ApiPropertyOptional()
  legal_name?: string;

  @ApiPropertyOptional()
  store_name?: string;

  @ApiPropertyOptional()
  store_slug?: string;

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

  @ApiPropertyOptional({ nullable: true })
  address_line1?: string | null;

  @ApiPropertyOptional({ nullable: true })
  address_line2?: string | null;

  @ApiPropertyOptional({ nullable: true })
  city?: string | null;

  @ApiPropertyOptional({ nullable: true })
  region?: string | null;

  @ApiPropertyOptional({ nullable: true })
  postal_code?: string | null;

  @ApiPropertyOptional()
  country_code?: string;

  @ApiPropertyOptional({ example: 'BDT' })
  default_currency_code?: string;

  @ApiPropertyOptional({ example: 'en', nullable: true })
  default_locale?: string | null;

  @ApiPropertyOptional({ example: 'Asia/Dhaka', nullable: true })
  timezone?: string | null;

  @ApiPropertyOptional({ nullable: true })
  logo_url?: string | null;

  @ApiPropertyOptional({ nullable: true })
  banner_url?: string | null;

  @ApiPropertyOptional({ nullable: true })
  description?: string | null;

  @ApiPropertyOptional()
  b2b_min_order_value?: string;

  @ApiProperty({ example: 'USD' })
  b2b_min_order_currency_code!: string;
}

export const verifySellerSchema = z
  .object({
    decision: z.enum(['approved', 'rejected']),
    payout_hold: z.boolean().optional(),
    review_note: z.string().trim().min(3).max(500).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.decision === 'rejected' && !data.review_note) {
      ctx.addIssue({
        code: 'custom',
        path: ['review_note'],
        message: 'review_note is required when rejecting a seller store',
      });
    }
  });

export type VerifySellerInput = z.infer<typeof verifySellerSchema>;

export class VerifySellerDto {
  @ApiProperty({ example: 'approved', enum: ['approved', 'rejected'] })
  decision!: 'approved' | 'rejected';

  @ApiPropertyOptional({ example: false })
  payout_hold?: boolean;

  @ApiPropertyOptional({ example: 'Verified trade license and tax registration' })
  review_note?: string;
}

export const updateSellerMemberSchema = z
  .object({
    role_code: z.enum(['seller_owner', 'seller_manager', 'seller_staff']).optional(),
    status: z.enum(['active', 'inactive', 'suspended']).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  });

export type UpdateSellerMemberInput = z.infer<typeof updateSellerMemberSchema>;

export class UpdateSellerMemberDto {
  @ApiPropertyOptional({
    example: 'seller_manager',
    enum: ['seller_owner', 'seller_manager', 'seller_staff'],
  })
  role_code?: 'seller_owner' | 'seller_manager' | 'seller_staff';

  @ApiPropertyOptional({ example: 'active', enum: ['active', 'inactive', 'suspended'] })
  status?: 'active' | 'inactive' | 'suspended';
}

export const createSellerInvitationSchema = z
  .object({
    email: z.email().trim().toLowerCase().optional(),
    phone: z
      .string()
      .trim()
      .transform((val) => val.replace(/[\s()-]/g, ''))
      .refine((val) => /^\+?[1-9]\d{6,14}$/.test(val), 'Invalid phone number format')
      .optional(),
    role_code: z.enum(['seller_owner', 'seller_manager', 'seller_staff']).default('seller_staff'),
    expires_in_hours: z.coerce.number().int().min(1).max(720).default(72),
  })
  .superRefine((data, ctx) => {
    if (!data.email && !data.phone) {
      ctx.addIssue({
        code: 'custom',
        path: ['email'],
        message: 'Either email or phone must be provided for a seller invitation',
      });
    }
  });

export type CreateSellerInvitationInput = z.infer<typeof createSellerInvitationSchema>;

export class CreateSellerInvitationDto {
  @ApiPropertyOptional({ example: 'manager@dhakasupply.com' })
  email?: string;

  @ApiPropertyOptional({ example: '+8801712345679' })
  phone?: string;

  @ApiPropertyOptional({
    example: 'seller_manager',
    enum: ['seller_owner', 'seller_manager', 'seller_staff'],
  })
  role_code?: 'seller_owner' | 'seller_manager' | 'seller_staff';

  @ApiPropertyOptional({ example: 72 })
  expires_in_hours?: number;
}

export const previewSellerInvitationQuerySchema = z.object({
  token: z.string().trim().min(16, 'Invalid invitation token').max(256),
});

export type PreviewSellerInvitationQuery = z.infer<typeof previewSellerInvitationQuerySchema>;

export const onboardSellerInvitationSchema = z.object({
  token: z.string().trim().min(16, 'Invalid invitation token').max(256),
  full_name: z.string().trim().min(2).max(120),
  password: passwordPolicySchema,
  locale: z.enum(['en', 'bn']).default('en'),
  terms_accepted: z
    .boolean()
    .default(true)
    .refine((value) => value === true, 'Terms of service must be accepted'),
});

export type OnboardSellerInvitationInput = z.infer<typeof onboardSellerInvitationSchema>;

export class OnboardSellerInvitationDto {
  @ApiProperty({ example: 'd41d8cd98f00b204e9800998ecf8427e...' })
  token!: string;

  @ApiProperty({ example: 'Tariq Rahman' })
  full_name!: string;

  @ApiProperty({ example: 'StrongPass123!', minLength: 8 })
  password!: string;

  @ApiPropertyOptional({ example: 'en', enum: ['en', 'bn'] })
  locale?: 'en' | 'bn';

  @ApiPropertyOptional({ example: true })
  terms_accepted?: boolean;

  @ApiPropertyOptional({
    type: 'string',
    format: 'binary',
    description: 'Trade license PDF or image (seller_trade_license)',
  })
  trade_license?: unknown;

  @ApiPropertyOptional({
    type: 'string',
    format: 'binary',
    description: 'TIN / tax certificate PDF or image (seller_tax_certificate)',
  })
  tax_certificate?: unknown;

  @ApiPropertyOptional({
    type: 'string',
    format: 'binary',
    description: 'Owner NID or passport PDF/image (seller_owner_id)',
  })
  owner_id?: unknown;

  @ApiPropertyOptional({
    type: 'string',
    format: 'binary',
    description: 'Bank / MFS ownership proof PDF/image (seller_bank_proof)',
  })
  bank_proof?: unknown;
}

export const createSellerPayoutMethodSchema = z.object({
  type: z.enum(['bank', 'mfs']),
  provider_name: z.string().trim().min(2).max(120),
  account_holder_name: z.string().trim().min(2).max(160),
  account_number: z.string().trim().min(4).max(64),
  branch_name: z.string().trim().min(2).max(120).optional(),
  bank_name: z.string().trim().min(2).max(120).optional(),
  iban: z.string().trim().min(8).max(34).optional(),
  swift_bic: z.string().trim().min(8).max(11).optional(),
  bank_country_code: z.string().trim().toUpperCase().length(2).optional(),
  account_currency_code: z.string().trim().toUpperCase().length(3),
  is_default: z.boolean().default(false),
});

export type CreateSellerPayoutMethodInput = z.infer<typeof createSellerPayoutMethodSchema>;

export class CreateSellerPayoutMethodDto {
  @ApiProperty({ example: 'bank', enum: ['bank', 'mfs'] })
  type!: 'bank' | 'mfs';

  @ApiProperty({ example: 'BRAC Bank' })
  provider_name!: string;

  @ApiProperty({ example: 'Dhaka Wholesale & Retail Ltd.' })
  account_holder_name!: string;

  @ApiProperty({ example: '1501204455660001' })
  account_number!: string;

  @ApiPropertyOptional({ example: 'Banani Branch' })
  branch_name?: string;

  @ApiPropertyOptional({ example: 'BRAC Bank PLC' })
  bank_name?: string;

  @ApiPropertyOptional({ example: 'GB29NWBK60161331926819' })
  iban?: string;

  @ApiPropertyOptional({ example: 'BRAKBDDH' })
  swift_bic?: string;

  @ApiPropertyOptional({ example: 'BD' })
  bank_country_code?: string;

  @ApiProperty({ example: 'USD' })
  account_currency_code!: string;

  @ApiPropertyOptional({ example: true })
  is_default?: boolean;
}

export const updateSellerPayoutMethodSchema = z
  .object({
    type: z.enum(['bank', 'mfs']).optional(),
    provider_name: z.string().trim().min(2).max(120).optional(),
    account_holder_name: z.string().trim().min(2).max(160).optional(),
    account_number: z.string().trim().min(4).max(64).optional(),
    branch_name: z.string().trim().min(2).max(120).nullable().optional(),
    bank_name: z.string().trim().min(2).max(120).nullable().optional(),
    iban: z.string().trim().min(8).max(34).nullable().optional(),
    swift_bic: z.string().trim().min(8).max(11).nullable().optional(),
    bank_country_code: z.string().trim().toUpperCase().length(2).nullable().optional(),
    account_currency_code: z.string().trim().toUpperCase().length(3).optional(),
    is_default: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  });

export type UpdateSellerPayoutMethodInput = z.infer<typeof updateSellerPayoutMethodSchema>;

export class UpdateSellerPayoutMethodDto {
  @ApiPropertyOptional({ example: 'bank', enum: ['bank', 'mfs'] })
  type?: 'bank' | 'mfs';

  @ApiPropertyOptional()
  provider_name?: string;

  @ApiPropertyOptional()
  account_holder_name?: string;

  @ApiPropertyOptional()
  account_number?: string;

  @ApiPropertyOptional({ nullable: true })
  branch_name?: string | null;

  @ApiPropertyOptional({ nullable: true })
  bank_name?: string | null;

  @ApiPropertyOptional({ nullable: true })
  iban?: string | null;

  @ApiPropertyOptional({ nullable: true })
  swift_bic?: string | null;

  @ApiPropertyOptional({ nullable: true })
  bank_country_code?: string | null;

  @ApiPropertyOptional({ example: 'USD' })
  account_currency_code?: string;

  @ApiPropertyOptional({ example: true })
  is_default?: boolean;
}

const isoDateOnlySchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'expires_on must be YYYY-MM-DD');

export const createSellerTaxRegistrationSchema = z.object({
  country_code: z.string().trim().toUpperCase().length(2),
  tax_type: z.string().trim().toUpperCase().min(2).max(20).default('VAT'),
  tax_id: z.string().trim().min(2).max(64),
  is_primary: z.boolean().default(false),
  expires_on: z.preprocess(emptyToUndefined, isoDateOnlySchema.optional()),
});

export type CreateSellerTaxRegistrationInput = z.infer<typeof createSellerTaxRegistrationSchema>;

export class CreateSellerTaxRegistrationDto {
  @ApiProperty({ example: 'DE' })
  country_code!: string;

  @ApiPropertyOptional({ example: 'VAT' })
  tax_type?: string;

  @ApiProperty({ example: 'DE123456789' })
  tax_id!: string;

  @ApiPropertyOptional({ example: true })
  is_primary?: boolean;

  @ApiPropertyOptional({ example: '2028-12-31' })
  expires_on?: string;
}

export const updateSellerTaxRegistrationSchema = z
  .object({
    country_code: z.string().trim().toUpperCase().length(2).optional(),
    tax_type: z.string().trim().toUpperCase().min(2).max(20).optional(),
    tax_id: z.string().trim().min(2).max(64).optional(),
    is_primary: z.boolean().optional(),
    expires_on: isoDateOnlySchema.nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  });

export type UpdateSellerTaxRegistrationInput = z.infer<typeof updateSellerTaxRegistrationSchema>;

export class UpdateSellerTaxRegistrationDto {
  @ApiPropertyOptional({ example: 'DE' })
  country_code?: string;

  @ApiPropertyOptional({ example: 'VAT' })
  tax_type?: string;

  @ApiPropertyOptional({ example: 'DE123456789' })
  tax_id?: string;

  @ApiPropertyOptional({ example: true })
  is_primary?: boolean;

  @ApiPropertyOptional({ example: '2028-12-31', nullable: true })
  expires_on?: string | null;
}

export const createSellerPolicySchema = z.object({
  type: z.enum(['return', 'shipping', 'warranty', 'b2b_terms']),
  content: z.string().trim().min(10).max(10000),
  return_window_days: z.coerce.number().int().min(0).max(365).optional(),
});

export type CreateSellerPolicyInput = z.infer<typeof createSellerPolicySchema>;

export class CreateSellerPolicyDto {
  @ApiProperty({ example: 'return', enum: ['return', 'shipping', 'warranty', 'b2b_terms'] })
  type!: 'return' | 'shipping' | 'warranty' | 'b2b_terms';

  @ApiProperty({ example: 'Returns accepted within 7 days in original unopened packaging.' })
  content!: string;

  @ApiPropertyOptional({ example: 7 })
  return_window_days?: number;
}

export class SellerDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty()
  legal_name!: string;

  @ApiProperty()
  store_name!: string;

  @ApiProperty()
  store_slug!: string;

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

  @ApiPropertyOptional({ nullable: true })
  address_line1!: string | null;

  @ApiPropertyOptional({ nullable: true })
  address_line2!: string | null;

  @ApiPropertyOptional({ nullable: true })
  city!: string | null;

  @ApiPropertyOptional({ nullable: true })
  region!: string | null;

  @ApiPropertyOptional({ nullable: true })
  postal_code!: string | null;

  @ApiProperty({ example: 'BD' })
  country_code!: string;

  @ApiProperty({ example: 'BDT' })
  default_currency_code!: string;

  @ApiPropertyOptional({ nullable: true })
  default_locale!: string | null;

  @ApiPropertyOptional({ nullable: true })
  timezone!: string | null;

  @ApiPropertyOptional({ nullable: true })
  logo_url!: string | null;

  @ApiPropertyOptional({ nullable: true })
  banner_url!: string | null;

  @ApiPropertyOptional({ nullable: true })
  description!: string | null;

  @ApiProperty({ example: '0.00' })
  b2b_min_order_value!: string;

  @ApiProperty({ example: 'BDT' })
  b2b_min_order_currency_code!: string;

  @ApiProperty({ example: false })
  payout_hold!: boolean;

  @ApiProperty({ example: 'pending', enum: ['pending', 'approved', 'rejected'] })
  verification_status!: string;

  @ApiPropertyOptional({ nullable: true })
  rejection_reason!: string | null;

  @ApiPropertyOptional({ nullable: true })
  approved_at!: string | null;

  @ApiProperty({ example: '1' })
  created_by_user_id!: string;

  @ApiProperty()
  created_at!: string;

  @ApiProperty()
  updated_at!: string;

  @ApiPropertyOptional({ type: [DocumentDto] })
  documents?: DocumentDto[];
}

export class SellerWithMembershipDto extends SellerDto {
  @ApiProperty({ example: 'seller_owner' })
  my_role!: string;

  @ApiProperty({ example: 'active' })
  member_status!: string;
}

export class SellerVerificationDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ example: '1' })
  seller_id!: string;

  @ApiProperty({ example: 'pending', enum: ['pending', 'approved', 'rejected'] })
  status!: string;

  @ApiProperty()
  submitted_at!: string;

  @ApiPropertyOptional({ nullable: true })
  reviewed_at!: string | null;

  @ApiPropertyOptional({ nullable: true })
  review_note!: string | null;
}

export class SellerMemberDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ example: '1' })
  seller_id!: string;

  @ApiProperty({ example: '2' })
  user_id!: string;

  @ApiProperty()
  full_name!: string;

  @ApiPropertyOptional({ nullable: true })
  email!: string | null;

  @ApiPropertyOptional({ nullable: true })
  phone!: string | null;

  @ApiProperty({ example: 'seller_owner' })
  role_code!: string;

  @ApiProperty({ example: 'Seller Owner' })
  role_name!: string;

  @ApiProperty({ example: 'active' })
  status!: string;

  @ApiProperty()
  created_at!: string;
}

export class SellerInvitationDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ example: '1' })
  seller_id!: string;

  @ApiProperty({ example: 'seller_manager' })
  role_code!: string;

  @ApiPropertyOptional({ nullable: true })
  email!: string | null;

  @ApiPropertyOptional({ nullable: true })
  phone!: string | null;

  @ApiProperty()
  expires_at!: string;

  @ApiPropertyOptional({ nullable: true })
  accepted_at!: string | null;

  @ApiPropertyOptional({ nullable: true })
  revoked_at!: string | null;

  @ApiProperty()
  created_at!: string;
}

export class SellerInvitationPreviewDto {
  @ApiProperty({ example: 'Dhaka Supply Hub' })
  store_name!: string;

  @ApiPropertyOptional({
    example: 'dhaka-supply-hub',
    description: 'Optional URL slug; auto-generated from store_name when omitted',
  })
  store_slug?: string;

  @ApiProperty({ example: 'seller_staff' })
  role_code!: string;

  @ApiProperty({ example: 'Seller Staff' })
  role_name!: string;

  @ApiPropertyOptional({ example: 'staff@dhakasupply.com', nullable: true })
  email!: string | null;

  @ApiPropertyOptional({ example: '+8801712345679', nullable: true })
  phone!: string | null;

  @ApiProperty({ example: false })
  account_exists!: boolean;

  @ApiProperty()
  expires_at!: string;
}

export class OnboardSellerInvitationResponseDto {
  @ApiProperty({ type: UserProfileDto })
  user!: UserProfileDto;

  @ApiProperty({ type: AuthTokensDto })
  tokens!: AuthTokensDto;

  @ApiProperty({ type: SellerDto })
  seller!: SellerDto;

  @ApiProperty({ type: SellerMemberDto })
  member!: SellerMemberDto;
}

export class SellerPayoutMethodDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ example: '1' })
  seller_id!: string;

  @ApiProperty({ example: 'bank' })
  type!: string;

  @ApiProperty({ example: 'BRAC Bank' })
  provider_name!: string;

  @ApiProperty({ example: 'Dhaka Wholesale & Retail Ltd.' })
  account_holder_name!: string;

  @ApiProperty({ example: '0001' })
  account_last4!: string;

  @ApiPropertyOptional({ nullable: true })
  branch_name!: string | null;

  @ApiPropertyOptional({ nullable: true })
  bank_name!: string | null;

  @ApiPropertyOptional({ nullable: true })
  iban!: string | null;

  @ApiPropertyOptional({ nullable: true })
  swift_bic!: string | null;

  @ApiPropertyOptional({ nullable: true })
  bank_country_code!: string | null;

  @ApiProperty({ example: 'BDT' })
  account_currency_code!: string;

  @ApiProperty({ example: true })
  is_default!: boolean;

  @ApiPropertyOptional({ nullable: true })
  verified_at!: string | null;

  @ApiProperty()
  created_at!: string;
}

export class SellerPolicyDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ example: '1' })
  seller_id!: string;

  @ApiProperty({ example: 'return' })
  type!: string;

  @ApiProperty({ example: 1 })
  version!: number;

  @ApiProperty()
  content!: string;

  @ApiPropertyOptional({ nullable: true })
  return_window_days!: number | null;

  @ApiProperty()
  effective_from!: string;

  @ApiProperty()
  created_at!: string;
}

export class SellerTaxRegistrationDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ example: '1' })
  seller_id!: string;

  @ApiProperty({ example: 'DE' })
  country_code!: string;

  @ApiProperty({ example: 'VAT' })
  tax_type!: string;

  @ApiProperty({ example: 'DE123456789' })
  tax_id!: string;

  @ApiProperty({ example: true })
  is_primary!: boolean;

  @ApiProperty({ example: 'pending', enum: ['pending', 'verified', 'rejected'] })
  status!: string;

  @ApiPropertyOptional({ nullable: true })
  rejection_reason!: string | null;

  @ApiPropertyOptional({ nullable: true })
  verified_at!: string | null;

  @ApiPropertyOptional({ nullable: true })
  expires_on!: string | null;

  @ApiProperty()
  created_at!: string;

  @ApiProperty()
  updated_at!: string;
}

export const listSellersQuerySchema = z.object({
  ...paginationQueryFields,
  search: z.preprocess(emptyToUndefined, z.string().trim().min(1).max(100).optional()),
  verification_status: z.preprocess(
    emptyToUndefined,
    z.enum(['pending', 'approved', 'rejected']).optional(),
  ),
  country_code: z.preprocess(
    emptyToUndefined,
    z.string().trim().toUpperCase().length(2).optional(),
  ),
  payout_hold: optionalBooleanQuerySchema,
});

export type ListSellersQuery = z.infer<typeof listSellersQuerySchema>;

export class PaginatedSellersResponseDto {
  @ApiProperty({ type: [SellerDto] })
  items!: SellerDto[];

  @ApiProperty({
    example: { page: 1, limit: 20, total: 1, total_pages: 1 },
  })
  meta!: PaginationMeta;
}

export class SellerActionResponseDto {
  @ApiProperty({ example: true })
  success!: true;

  @ApiProperty({ example: 'Operation completed successfully' })
  message!: string;
}
