import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

const mfaCodeSchema = z
  .string()
  .trim()
  .min(6, 'Verification code must be at least 6 characters')
  .max(16, 'Verification code is too long');

export const mfaCodeBodySchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'TOTP code must be a 6-digit number'),
});

export type MfaCodeBodyInput = z.infer<typeof mfaCodeBodySchema>;

export class MfaCodeBodyDto {
  @ApiProperty({ example: '123456' })
  code!: string;
}

export const mfaDisableSchema = z.object({
  code: mfaCodeSchema,
  password: z.string().min(1).max(128).optional(),
});

export type MfaDisableInput = z.infer<typeof mfaDisableSchema>;

export class MfaDisableDto {
  @ApiProperty({ example: '123456', description: 'Current 6-digit TOTP code or backup code' })
  code!: string;

  @ApiPropertyOptional({
    example: 'StrongPass123!',
    description: 'Required when the account has a password configured',
  })
  password?: string;
}

export const mfaVerifyChallengeSchema = z.object({
  mfa_token: z.string().trim().min(1, 'mfa_token is required'),
  code: mfaCodeSchema,
});

export type MfaVerifyChallengeInput = z.infer<typeof mfaVerifyChallengeSchema>;

export class MfaVerifyChallengeDto {
  @ApiProperty({ example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' })
  mfa_token!: string;

  @ApiProperty({ example: '123456', description: '6-digit TOTP code or backup recovery code' })
  code!: string;
}

export class MfaSetupResponseDto {
  @ApiProperty({ example: 'JBSWY3DPEHPK3PXP' })
  secret!: string;

  @ApiProperty({
    example: 'otpauth://totp/B2B-B2C%20Backend%20API:user%40example.com?secret=...',
  })
  otpauth_uri!: string;
}

export class MfaEnableResponseDto {
  @ApiProperty({ example: true })
  success!: true;

  @ApiProperty({ example: 'MFA enabled successfully' })
  message!: string;

  @ApiProperty({
    example: ['A1B2-C3D4', 'E5F6-G7H8'],
    type: [String],
    description: 'Single-use backup recovery codes; store securely now (shown only once)',
  })
  backup_codes!: string[];
}
