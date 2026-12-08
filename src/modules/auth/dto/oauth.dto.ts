import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

const optionalBooleanQuerySchema = z
  .union([z.boolean(), z.string()])
  .optional()
  .transform((val, ctx) => {
    if (val === undefined) return false;
    if (typeof val === 'boolean') return val;
    const normalized = val.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1') return true;
    if (normalized === 'false' || normalized === '0' || normalized === '') return false;
    ctx.addIssue({
      code: 'custom',
      message: `Invalid boolean query value: "${val}"`,
    });
    return z.NEVER;
  });

export const googleOAuthStartQuerySchema = z.object({
  account_type: z.enum(['customer', 'b2b_buyer', 'seller']).default('customer'),
  locale: z.enum(['en', 'bn']).default('en'),
  referral_code: z.string().trim().min(4).max(32).optional(),
  marketing_opt_in: optionalBooleanQuerySchema,
  response_mode: z.enum(['redirect', 'json']).default('redirect'),
});

export type GoogleOAuthStartQuery = z.infer<typeof googleOAuthStartQuerySchema>;

export class GoogleOAuthStartQueryDto {
  @ApiPropertyOptional({ example: 'customer', enum: ['customer', 'b2b_buyer', 'seller'] })
  account_type?: 'customer' | 'b2b_buyer' | 'seller';

  @ApiPropertyOptional({ example: 'en', enum: ['en', 'bn'] })
  locale?: 'en' | 'bn';

  @ApiPropertyOptional({ example: 'USR-AB12CD34' })
  referral_code?: string;

  @ApiPropertyOptional({ example: false })
  marketing_opt_in?: boolean;

  @ApiPropertyOptional({ example: 'redirect', enum: ['redirect', 'json'] })
  response_mode?: 'redirect' | 'json';
}

export const googleOAuthCallbackQuerySchema = z.object({
  code: z.string().trim().min(1).optional(),
  state: z.string().trim().min(1).optional(),
  error: z.string().trim().min(1).optional(),
  error_description: z.string().trim().optional(),
});

export type GoogleOAuthCallbackQuery = z.infer<typeof googleOAuthCallbackQuerySchema>;

export class GoogleOAuthCallbackQueryDto {
  @ApiPropertyOptional()
  code?: string;

  @ApiPropertyOptional()
  state?: string;

  @ApiPropertyOptional()
  error?: string;

  @ApiPropertyOptional()
  error_description?: string;
}

export const googleOAuthLoginSchema = z
  .object({
    id_token: z.string().trim().min(1).optional(),
    code: z.string().trim().min(1).optional(),
    code_verifier: z.string().trim().min(43).max(128).optional(),
    redirect_uri: z.string().trim().min(1).optional(),
    account_type: z.enum(['customer', 'b2b_buyer', 'seller']).default('customer'),
    locale: z.enum(['en', 'bn']).default('en'),
    referral_code: z.string().trim().min(4).max(32).optional(),
    marketing_opt_in: z.boolean().default(false),
    terms_accepted: z
      .boolean()
      .default(true)
      .refine((value) => value === true, 'Terms of service must be accepted'),
  })
  .superRefine((data, ctx) => {
    if (!data.id_token && !data.code) {
      ctx.addIssue({
        code: 'custom',
        path: ['id_token'],
        message: 'Either id_token or authorization code is required',
      });
    }
  });

export type GoogleOAuthLoginInput = z.infer<typeof googleOAuthLoginSchema>;

export class GoogleOAuthLoginDto {
  @ApiPropertyOptional({
    description: 'Google OIDC ID token from Google Identity Services / mobile SDK',
  })
  id_token?: string;

  @ApiPropertyOptional({
    description: 'Google OAuth2 authorization code (alternative to id_token)',
  })
  code?: string;

  @ApiPropertyOptional({
    description: 'PKCE code_verifier if authorization code was generated with PKCE',
  })
  code_verifier?: string;

  @ApiPropertyOptional({
    description: 'Redirect URI used when obtaining the authorization code (e.g. postmessage)',
  })
  redirect_uri?: string;

  @ApiPropertyOptional({ example: 'customer', enum: ['customer', 'b2b_buyer', 'seller'] })
  account_type?: 'customer' | 'b2b_buyer' | 'seller';

  @ApiPropertyOptional({ example: 'en', enum: ['en', 'bn'] })
  locale?: 'en' | 'bn';

  @ApiPropertyOptional({ example: 'USR-AB12CD34' })
  referral_code?: string;

  @ApiPropertyOptional({ example: false })
  marketing_opt_in?: boolean;

  @ApiPropertyOptional({ example: true })
  terms_accepted?: boolean;
}

export const googleOAuthLinkSchema = z
  .object({
    id_token: z.string().trim().min(1).optional(),
    code: z.string().trim().min(1).optional(),
    code_verifier: z.string().trim().min(43).max(128).optional(),
    redirect_uri: z.string().trim().min(1).optional(),
  })
  .superRefine((data, ctx) => {
    if (!data.id_token && !data.code) {
      ctx.addIssue({
        code: 'custom',
        path: ['id_token'],
        message: 'Either id_token or authorization code is required',
      });
    }
  });

export type GoogleOAuthLinkInput = z.infer<typeof googleOAuthLinkSchema>;

export class GoogleOAuthLinkDto {
  @ApiPropertyOptional()
  id_token?: string;

  @ApiPropertyOptional()
  code?: string;

  @ApiPropertyOptional()
  code_verifier?: string;

  @ApiPropertyOptional()
  redirect_uri?: string;
}

export const oauthExchangeSchema = z.object({
  code: z.string().trim().min(1, 'OAuth exchange code is required'),
});

export type OAuthExchangeInput = z.infer<typeof oauthExchangeSchema>;

export class OAuthExchangeDto {
  @ApiProperty({ example: '9b4e1e6c-...' })
  code!: string;
}

export class OAuthAuthorizeUrlResponseDto {
  @ApiProperty({ example: 'https://accounts.google.com/o/oauth2/v2/auth?...' })
  authorization_url!: string;

  @ApiProperty()
  state!: string;

  @ApiProperty({ example: 600 })
  expires_in_seconds!: number;
}

export class OAuthProviderSummaryDto {
  @ApiProperty({ example: 'google' })
  provider!: string;

  @ApiPropertyOptional({ example: 'buyer@gmail.com', nullable: true })
  provider_email!: string | null;

  @ApiProperty({ example: true })
  email_verified!: boolean;

  @ApiPropertyOptional({ example: 'Tariq Hasan', nullable: true })
  display_name!: string | null;

  @ApiPropertyOptional({ nullable: true })
  avatar_url!: string | null;

  @ApiPropertyOptional({ nullable: true })
  last_login_at!: string | null;

  @ApiProperty()
  created_at!: string;
}

export class OAuthProvidersResponseDto {
  @ApiProperty({ example: true })
  has_password!: boolean;

  @ApiProperty({ type: [OAuthProviderSummaryDto] })
  identities!: OAuthProviderSummaryDto[];
}
