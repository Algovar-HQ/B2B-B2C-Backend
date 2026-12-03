import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';
import { UserProfileDto } from '../../users/dto/user.dto';

export const registerSchema = z.object({
  email: z.email().trim().toLowerCase(),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters long')
    .max(128, 'Password must be at most 128 characters long'),
  full_name: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(6).max(30).optional(),
  account_type: z.enum(['customer', 'b2b_buyer']).default('customer'),
  marketing_opt_in: z.boolean().default(false),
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

  @ApiPropertyOptional({ example: 'customer', enum: ['customer', 'b2b_buyer'] })
  account_type?: 'customer' | 'b2b_buyer';

  @ApiPropertyOptional({ example: false })
  marketing_opt_in?: boolean;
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

export const refreshTokenSchema = z.object({
  refresh_token: z.string().trim().min(1, 'refresh_token is required'),
});

export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>;

export class RefreshTokenDto {
  @ApiProperty({ example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' })
  refresh_token!: string;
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
  @ApiProperty({ type: UserProfileDto })
  user!: UserProfileDto;

  @ApiProperty({ type: AuthTokensDto })
  tokens!: AuthTokensDto;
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
