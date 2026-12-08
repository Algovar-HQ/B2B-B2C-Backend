import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';
import { passwordPolicySchema } from '../../../common/validation/password-policy.schema';

const otpCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{6}$/, 'Verification code must be a 6-digit number');

function validateIdentifierForChannel(
  channel: 'phone' | 'email',
  identifier: string,
  ctx: z.RefinementCtx,
): void {
  if (channel === 'email') {
    const emailResult = z.email().safeParse(identifier.trim().toLowerCase());
    if (!emailResult.success) {
      ctx.addIssue({
        code: 'custom',
        path: ['identifier'],
        message: 'Invalid email address',
      });
    }
    return;
  }

  const normalizedPhone = identifier.trim().replace(/[\s()-]/g, '');
  if (!/^\+?[1-9]\d{6,14}$/.test(normalizedPhone)) {
    ctx.addIssue({
      code: 'custom',
      path: ['identifier'],
      message: 'Invalid phone number format (expected E.164 or 7-15 digits)',
    });
  }
}

export const otpRequestSchema = z
  .object({
    channel: z.enum(['phone', 'email']).default('phone'),
    purpose: z.enum(['login', 'register']),
    identifier: z.string().trim().min(3).max(160),
  })
  .superRefine((data, ctx) => {
    validateIdentifierForChannel(data.channel, data.identifier, ctx);
  });

export type OtpRequestInput = z.infer<typeof otpRequestSchema>;

export class OtpRequestDto {
  @ApiPropertyOptional({ example: 'phone', enum: ['phone', 'email'] })
  channel?: 'phone' | 'email';

  @ApiProperty({ example: 'login', enum: ['login', 'register'] })
  purpose!: 'login' | 'register';

  @ApiProperty({ example: '+8801712345678' })
  identifier!: string;
}

export const otpVerifySchema = z
  .object({
    channel: z.enum(['phone', 'email']).default('phone'),
    purpose: z.enum(['login', 'register']),
    identifier: z.string().trim().min(3).max(160),
    code: otpCodeSchema,
    full_name: z.string().trim().min(2).max(120).optional(),
    locale: z.enum(['en', 'bn']).default('en'),
    account_type: z.enum(['customer', 'b2b_buyer', 'seller']).default('customer'),
    marketing_opt_in: z.boolean().default(false),
    terms_accepted: z
      .boolean()
      .default(true)
      .refine((value) => value === true, 'Terms of service must be accepted'),
    referral_code: z.string().trim().min(4).max(32).optional(),
  })
  .superRefine((data, ctx) => {
    validateIdentifierForChannel(data.channel, data.identifier, ctx);
    if (data.purpose === 'register' && !data.full_name) {
      ctx.addIssue({
        code: 'custom',
        path: ['full_name'],
        message: 'full_name is required for OTP registration',
      });
    }
  });

export type OtpVerifyInput = z.infer<typeof otpVerifySchema>;

export class OtpVerifyDto {
  @ApiPropertyOptional({ example: 'phone', enum: ['phone', 'email'] })
  channel?: 'phone' | 'email';

  @ApiProperty({ example: 'register', enum: ['login', 'register'] })
  purpose!: 'login' | 'register';

  @ApiProperty({ example: '+8801712345678' })
  identifier!: string;

  @ApiProperty({ example: '123456' })
  code!: string;

  @ApiPropertyOptional({ example: 'Tariq Hasan' })
  full_name?: string;

  @ApiPropertyOptional({ example: 'en', enum: ['en', 'bn'] })
  locale?: 'en' | 'bn';

  @ApiPropertyOptional({ example: 'customer', enum: ['customer', 'b2b_buyer', 'seller'] })
  account_type?: 'customer' | 'b2b_buyer' | 'seller';

  @ApiPropertyOptional({ example: false })
  marketing_opt_in?: boolean;

  @ApiPropertyOptional({ example: true })
  terms_accepted?: boolean;

  @ApiPropertyOptional({ example: 'USR-AB12CD34' })
  referral_code?: string;
}

export const verifyCodeConfirmSchema = z.object({
  code: otpCodeSchema,
});

export type VerifyCodeConfirmInput = z.infer<typeof verifyCodeConfirmSchema>;

export class VerifyCodeConfirmDto {
  @ApiProperty({ example: '123456' })
  code!: string;
}

export const forgotPasswordSchema = z.object({
  email: z.email().trim().toLowerCase(),
});

export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export class ForgotPasswordDto {
  @ApiProperty({ example: 'buyer@company.com' })
  email!: string;
}

export const resetPasswordSchema = z.object({
  email: z.email().trim().toLowerCase(),
  code: otpCodeSchema,
  new_password: passwordPolicySchema,
});

export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export class ResetPasswordDto {
  @ApiProperty({ example: 'buyer@company.com' })
  email!: string;

  @ApiProperty({ example: '123456' })
  code!: string;

  @ApiProperty({ example: 'NewStrongPass123!' })
  new_password!: string;
}

export const changePasswordSchema = z.object({
  current_password: z.string().min(1).max(128).optional(),
  new_password: passwordPolicySchema,
});

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export class ChangePasswordDto {
  @ApiPropertyOptional({
    example: 'StrongPass123!',
    description: 'Required when the account already has a password',
  })
  current_password?: string;

  @ApiProperty({ example: 'NewStrongPass123!' })
  new_password!: string;
}

export const requestEmailChangeSchema = z.object({
  new_email: z.email().trim().toLowerCase(),
  current_password: z.string().min(1).max(128).optional(),
});

export type RequestEmailChangeInput = z.infer<typeof requestEmailChangeSchema>;

export class RequestEmailChangeDto {
  @ApiProperty({ example: 'new.email@company.com' })
  new_email!: string;

  @ApiPropertyOptional({ example: 'StrongPass123!' })
  current_password?: string;
}

export const confirmEmailChangeSchema = z.object({
  code: otpCodeSchema,
});

export type ConfirmEmailChangeInput = z.infer<typeof confirmEmailChangeSchema>;

export class ConfirmEmailChangeDto {
  @ApiProperty({ example: '123456' })
  code!: string;
}

export class OtpDispatchResponseDto {
  @ApiProperty({ example: true })
  success!: true;

  @ApiProperty({ example: 'Verification code sent' })
  message!: string;

  @ApiProperty({ example: 300 })
  expires_in_seconds!: number;
}
