import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';
import { passwordPolicySchema } from '../../../common/validation/password-policy.schema';
import { UserProfileDto } from '../../users/dto/user.dto';

export const registerSchema = z.object({
  email: z.email().trim().toLowerCase(),
  password: passwordPolicySchema,
  full_name: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(6).max(30).optional(),
  locale: z.enum(['en', 'bn']).default('en'),
  account_type: z.enum(['customer', 'b2b_buyer', 'seller']).default('customer'),
  marketing_opt_in: z.boolean().default(false),
  terms_accepted: z
    .boolean()
    .default(true)
    .refine((value) => value === true, 'Terms of service must be accepted'),
  referral_code: z.string().trim().min(4).max(32).optional(),
});

export type RegisterInput = z.infer<typeof registerSchema>;

export class RegisterDto {
  @ApiProperty({ example: 'buyer@company.com' })
  email!: string;

  @ApiProperty({ example: 'StrongPass123!', minLength: 8 })
  password!: string;

  @ApiProperty({ example: 'Tariq Hasan' })
  full_name!: string;

  @ApiPropertyOptional({ example: '+8801712345678' })
  phone?: string;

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

export const verifyRegistrationSchema = z.object({
  email: z.email().trim().toLowerCase(),
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Verification code must be a 6-digit number'),
});

export type VerifyRegistrationInput = z.infer<typeof verifyRegistrationSchema>;

export class VerifyRegistrationDto {
  @ApiProperty({ example: 'buyer@company.com' })
  email!: string;

  @ApiProperty({ example: '123456' })
  code!: string;
}

export const resendRegistrationSchema = z.object({
  email: z.email().trim().toLowerCase(),
});

export type ResendRegistrationInput = z.infer<typeof resendRegistrationSchema>;

export class ResendRegistrationDto {
  @ApiProperty({ example: 'buyer@company.com' })
  email!: string;
}

export class RegisterPendingResponseDto {
  @ApiProperty({
    example: 'Verification code sent to your email. Verify it to complete account creation.',
  })
  message!: string;

  @ApiProperty({ example: 'buyer@company.com' })
  email!: string;

  @ApiProperty({ example: 300 })
  expires_in_seconds!: number;
}

export const loginSchema = z.object({
  email: z.email().trim().toLowerCase(),
  password: z.string().min(1, 'Password is required').max(128),
});

export type LoginInput = z.infer<typeof loginSchema>;

export class LoginDto {
  @ApiProperty({ example: 'buyer@company.com' })
  email!: string;

  @ApiProperty({ example: 'StrongPass123!' })
  password!: string;
}

export const refreshTokenSchema = z
  .object({
    refresh_token: z.string().trim().min(1).optional(),
  })
  .default({});

export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>;

export class RefreshTokenDto {
  @ApiPropertyOptional({
    example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
    description: 'Optional when sent via HttpOnly refresh_token cookie',
  })
  refresh_token?: string;
}

export const logoutSchema = z
  .object({
    refresh_token: z.string().trim().min(1).optional(),
  })
  .default({});

export type LogoutInput = z.infer<typeof logoutSchema>;

export class LogoutDto {
  @ApiPropertyOptional({ example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' })
  refresh_token?: string;
}

export class AuthTokensDto {
  @ApiProperty()
  access_token!: string;

  @ApiProperty()
  refresh_token!: string;

  @ApiProperty({ example: 'Bearer' })
  token_type!: 'Bearer';

  @ApiProperty({ example: 900 })
  expires_in!: number;
}

export class AuthResponseDto {
  @ApiPropertyOptional({ type: UserProfileDto, nullable: true })
  user!: UserProfileDto | null;

  @ApiPropertyOptional({ type: AuthTokensDto, nullable: true })
  tokens!: AuthTokensDto | null;

  @ApiPropertyOptional({ example: false })
  mfa_required?: boolean;

  @ApiPropertyOptional({ example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' })
  mfa_token?: string;
}

export class SessionSummaryDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiPropertyOptional({ nullable: true })
  ip_address!: string | null;

  @ApiPropertyOptional({ nullable: true })
  user_agent!: string | null;

  @ApiPropertyOptional({ nullable: true })
  last_used_at!: string | null;

  @ApiProperty()
  expires_at!: string;

  @ApiProperty()
  created_at!: string;

  @ApiProperty({ example: true })
  is_current!: boolean;
}

export class LogoutResponseDto {
  @ApiProperty({ example: true })
  success!: true;

  @ApiProperty({ example: 'Logged out successfully' })
  message!: string;
}
