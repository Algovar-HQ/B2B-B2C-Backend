import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

const numericIdSchema = z.string().trim().regex(/^\d+$/, 'Invalid ID format');

const optionalSpendingLimitSchema = z
  .union([
    z.number().nonnegative(),
    z
      .string()
      .trim()
      .regex(/^\d+(\.\d{1,2})?$/),
  ])
  .nullable()
  .optional()
  .transform((val) => {
    if (val === undefined) return undefined;
    if (val === null) return null;
    return typeof val === 'number' ? val.toFixed(2) : val;
  });

export const createOrganizationSchema = z.object({
  legal_name: z.string().trim().min(2).max(160),
  trading_name: z.string().trim().min(2).max(160).optional(),
  tax_id: z.string().trim().min(2).max(64).optional(),
  vat_number: z.string().trim().min(2).max(64).optional(),
  trade_license_number: z.string().trim().min(2).max(80).optional(),
  email: z.email().trim().toLowerCase().optional(),
  phone: z.string().trim().min(6).max(30).optional(),
  branch_name: z.string().trim().min(2).max(120).optional(),
});

export type CreateOrganizationInput = z.infer<typeof createOrganizationSchema>;

export class CreateOrganizationDto {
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

  @ApiPropertyOptional({ example: 'Dhaka HQ' })
  branch_name?: string;
}

export const updateOrganizationSchema = z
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

export type UpdateOrganizationInput = z.infer<typeof updateOrganizationSchema>;

export class UpdateOrganizationDto {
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

export const verifyOrganizationSchema = z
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
        message: 'rejection_reason is required when rejecting an organization',
      });
    }
  });

export type VerifyOrganizationInput = z.infer<typeof verifyOrganizationSchema>;

export class VerifyOrganizationDto {
  @ApiProperty({ example: 'verified', enum: ['verified', 'rejected'] })
  decision!: 'verified' | 'rejected';

  @ApiPropertyOptional({ example: false })
  is_tax_exempt?: boolean;

  @ApiPropertyOptional({ example: 'Trade license document expired' })
  rejection_reason?: string;
}

export const createBranchSchema = z.object({
  name: z.string().trim().min(2).max(120),
});

export type CreateBranchInput = z.infer<typeof createBranchSchema>;

export class CreateBranchDto {
  @ApiProperty({ example: 'Chattogram Warehouse' })
  name!: string;
}

export const updateBranchSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    is_active: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  });

export type UpdateBranchInput = z.infer<typeof updateBranchSchema>;

export class UpdateBranchDto {
  @ApiPropertyOptional({ example: 'Chattogram Central Depot' })
  name?: string;

  @ApiPropertyOptional({ example: true })
  is_active?: boolean;
}

export const updateMemberSchema = z
  .object({
    role_code: z.enum(['org_admin', 'b2b_approver', 'b2b_buyer']).optional(),
    branch_id: numericIdSchema.nullable().optional(),
    spending_limit: optionalSpendingLimitSchema,
    status: z.enum(['active', 'inactive']).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  });

export type UpdateMemberInput = z.infer<typeof updateMemberSchema>;

export class UpdateMemberDto {
  @ApiPropertyOptional({
    example: 'b2b_approver',
    enum: ['org_admin', 'b2b_approver', 'b2b_buyer'],
  })
  role_code?: 'org_admin' | 'b2b_approver' | 'b2b_buyer';

  @ApiPropertyOptional({ example: '1', nullable: true })
  branch_id?: string | null;

  @ApiPropertyOptional({ example: '50000.00', nullable: true })
  spending_limit?: string | null;

  @ApiPropertyOptional({ example: 'active', enum: ['active', 'inactive'] })
  status?: 'active' | 'inactive';
}

export const createInvitationSchema = z
  .object({
    email: z.email().trim().toLowerCase().optional(),
    phone: z
      .string()
      .trim()
      .transform((val) => val.replace(/[\s()-]/g, ''))
      .refine((val) => /^\+?[1-9]\d{6,14}$/.test(val), 'Invalid phone number format')
      .optional(),
    role_code: z.enum(['org_admin', 'b2b_approver', 'b2b_buyer']).default('b2b_buyer'),
    branch_id: numericIdSchema.optional(),
    spending_limit: optionalSpendingLimitSchema,
    expires_in_hours: z.coerce.number().int().min(1).max(720).default(72),
  })
  .superRefine((data, ctx) => {
    if (!data.email && !data.phone) {
      ctx.addIssue({
        code: 'custom',
        path: ['email'],
        message: 'Either email or phone must be provided for an invitation',
      });
    }
  });

export type CreateInvitationInput = z.infer<typeof createInvitationSchema>;

export class CreateInvitationDto {
  @ApiPropertyOptional({ example: 'buyer2@apex.com' })
  email?: string;

  @ApiPropertyOptional({ example: '+8801712345679' })
  phone?: string;

  @ApiPropertyOptional({
    example: 'b2b_buyer',
    enum: ['org_admin', 'b2b_approver', 'b2b_buyer'],
  })
  role_code?: 'org_admin' | 'b2b_approver' | 'b2b_buyer';

  @ApiPropertyOptional({ example: '1' })
  branch_id?: string;

  @ApiPropertyOptional({ example: '25000.00' })
  spending_limit?: string;

  @ApiPropertyOptional({ example: 72 })
  expires_in_hours?: number;
}

export const acceptInvitationSchema = z.object({
  token: z.string().trim().min(16, 'Invalid invitation token').max(256),
});

export type AcceptInvitationInput = z.infer<typeof acceptInvitationSchema>;

export class AcceptInvitationDto {
  @ApiProperty({ example: 'd41d8cd98f00b204e9800998ecf8427e...' })
  token!: string;
}

export class OrganizationDto {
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

export class OrganizationSummaryDto extends OrganizationDto {
  @ApiProperty({ example: 'org_admin' })
  my_role!: string;

  @ApiProperty({ example: 'active' })
  member_status!: string;

  @ApiPropertyOptional({ nullable: true })
  my_branch_id!: string | null;

  @ApiPropertyOptional({ nullable: true })
  my_spending_limit!: string | null;
}

export class OrganizationBranchDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ example: '1' })
  organization_id!: string;

  @ApiProperty({ example: 'Dhaka HQ' })
  name!: string;

  @ApiProperty({ example: true })
  is_active!: boolean;

  @ApiProperty()
  created_at!: string;

  @ApiProperty()
  updated_at!: string;
}

export class OrganizationMemberDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ example: '1' })
  organization_id!: string;

  @ApiProperty({ example: '2' })
  user_id!: string;

  @ApiProperty({ example: 'Tariq Hasan' })
  full_name!: string;

  @ApiPropertyOptional({ nullable: true })
  email!: string | null;

  @ApiPropertyOptional({ nullable: true })
  phone!: string | null;

  @ApiProperty({ example: 'org_admin' })
  role_code!: string;

  @ApiProperty({ example: 'Organization Admin' })
  role_name!: string;

  @ApiPropertyOptional({ nullable: true })
  branch_id!: string | null;

  @ApiPropertyOptional({ nullable: true })
  spending_limit!: string | null;

  @ApiProperty({ example: 'active' })
  status!: string;

  @ApiProperty()
  joined_at!: string;
}

export class InvitationDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiProperty({ example: '1' })
  organization_id!: string;

  @ApiPropertyOptional({ nullable: true })
  branch_id!: string | null;

  @ApiProperty({ example: 'b2b_buyer' })
  role_code!: string;

  @ApiPropertyOptional({ nullable: true })
  email!: string | null;

  @ApiPropertyOptional({ nullable: true })
  phone!: string | null;

  @ApiPropertyOptional({ nullable: true })
  spending_limit!: string | null;

  @ApiProperty()
  expires_at!: string;

  @ApiPropertyOptional({ nullable: true })
  accepted_at!: string | null;

  @ApiPropertyOptional({ nullable: true })
  revoked_at!: string | null;

  @ApiProperty()
  created_at!: string;
}

export class AcceptInvitationResponseDto {
  @ApiProperty({ type: OrganizationDto })
  organization!: OrganizationDto;

  @ApiProperty({ type: OrganizationMemberDto })
  member!: OrganizationMemberDto;
}

export class OrganizationActionResponseDto {
  @ApiProperty({ example: true })
  success!: true;

  @ApiProperty({ example: 'Operation completed successfully' })
  message!: string;
}
