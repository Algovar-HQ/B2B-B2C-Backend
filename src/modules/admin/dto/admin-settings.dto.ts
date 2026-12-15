import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

export const PLATFORM_SETTING_KEYS = [
  'site.general',
  'site.localization',
  'commerce.checkout',
  'finance.settlement',
  'security.policy',
  'system.maintenance',
] as const;

export type PlatformSettingKey = (typeof PLATFORM_SETTING_KEYS)[number];

export const platformSettingKeySchema = z.enum(PLATFORM_SETTING_KEYS);

export const siteGeneralSettingSchema = z.object({
  platform_name: z.string().trim().min(2).max(120),
  support_email: z.string().trim().email(),
  support_phone: z.string().trim().min(4).max(32),
  logo_url: z.string().trim().url().nullable().optional(),
  favicon_url: z.string().trim().url().nullable().optional(),
});

export const siteLocalizationSettingSchema = z.object({
  default_base_currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, 'Must be an ISO 4217 3-letter currency code'),
  default_locale: z.string().trim().min(2).max(16),
  supported_countries_policy: z.enum(['all', 'allowlist']),
  supported_country_codes: z
    .array(
      z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^[A-Z]{2}$/, 'Must be an ISO 3166-1 alpha-2 country code'),
    )
    .max(250),
});

export const commerceCheckoutSettingSchema = z.object({
  unpaid_order_cancel_ttl_minutes: z.number().int().min(5).max(10080),
  default_b2b_quote_validity_days: z.number().int().min(1).max(180),
  b2c_max_cart_items: z.number().int().min(1).max(500),
  guest_checkout_enabled: z.boolean(),
});

export const financeSettlementSettingSchema = z.object({
  default_commission_rate_pct: z.number().min(0).max(50),
  payout_hold_days: z.number().int().min(0).max(90),
  minimum_payout_threshold: z.number().min(0).max(1_000_000),
  settlement_currency_code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, 'Must be an ISO 4217 3-letter currency code'),
});

export const securityPolicySettingSchema = z.object({
  max_failed_login_attempts: z.number().int().min(3).max(20),
  lockout_duration_minutes: z.number().int().min(1).max(1440),
  require_mfa_for_staff: z.boolean(),
});

export const systemMaintenanceSettingSchema = z.object({
  maintenance_mode: z.boolean(),
  maintenance_message: z.string().trim().min(1).max(500),
});

export const SETTING_VALUE_SCHEMAS: Record<PlatformSettingKey, z.ZodTypeAny> = {
  'site.general': siteGeneralSettingSchema,
  'site.localization': siteLocalizationSettingSchema,
  'commerce.checkout': commerceCheckoutSettingSchema,
  'finance.settlement': financeSettlementSettingSchema,
  'security.policy': securityPolicySettingSchema,
  'system.maintenance': systemMaintenanceSettingSchema,
};

export const DEFAULT_PLATFORM_SETTINGS: Record<
  PlatformSettingKey,
  { description: string; value: Record<string, unknown> }
> = {
  'site.general': {
    description: 'Platform branding, name, and support contact details',
    value: {
      platform_name: 'Global B2B & B2C Marketplace',
      support_email: 'support@marketplace.local',
      support_phone: '+1 555 010 0000',
      logo_url: null,
      favicon_url: null,
    },
  },
  'site.localization': {
    description: 'Default base currency, locale, and supported countries policy',
    value: {
      default_base_currency: 'USD',
      default_locale: 'en',
      supported_countries_policy: 'all',
      supported_country_codes: [],
    },
  },
  'commerce.checkout': {
    description: 'Order unpaid auto-cancel TTL, B2B quote validity, and checkout limits',
    value: {
      unpaid_order_cancel_ttl_minutes: 60,
      default_b2b_quote_validity_days: 14,
      b2c_max_cart_items: 50,
      guest_checkout_enabled: false,
    },
  },
  'finance.settlement': {
    description: 'Default commission rate, payout hold period, and minimum payout threshold',
    value: {
      default_commission_rate_pct: 5,
      payout_hold_days: 7,
      minimum_payout_threshold: 50,
      settlement_currency_code: 'USD',
    },
  },
  'security.policy': {
    description: 'Login lockout thresholds and platform staff MFA policy',
    value: {
      max_failed_login_attempts: 5,
      lockout_duration_minutes: 15,
      require_mfa_for_staff: false,
    },
  },
  'system.maintenance': {
    description: 'Global maintenance mode toggle and public notice message',
    value: {
      maintenance_mode: false,
      maintenance_message: 'Scheduled maintenance in progress. Please check back shortly.',
    },
  },
};

export const upsertPlatformSettingSchema = z.object({
  value: z.record(z.string(), z.unknown()),
  description: z.string().trim().max(255).nullable().optional(),
});

export type UpsertPlatformSettingInput = z.infer<typeof upsertPlatformSettingSchema>;

export const bulkUpdatePlatformSettingsSchema = z.object({
  settings: z
    .array(
      z.object({
        key: platformSettingKeySchema,
        value: z.record(z.string(), z.unknown()),
        description: z.string().trim().max(255).nullable().optional(),
      }),
    )
    .min(1)
    .max(20),
});

export type BulkUpdatePlatformSettingsInput = z.infer<typeof bulkUpdatePlatformSettingsSchema>;

export class PlatformSettingDto {
  @ApiProperty({ example: 'site.general', enum: PLATFORM_SETTING_KEYS })
  key!: PlatformSettingKey;

  @ApiProperty({ example: { platform_name: 'Global B2B & B2C Marketplace' } })
  value!: Record<string, unknown>;

  @ApiPropertyOptional({ example: 'Platform branding and support details', nullable: true })
  description!: string | null;

  @ApiPropertyOptional({ example: '1', nullable: true })
  updated_by_user_id!: string | null;

  @ApiProperty({ example: '2026-12-12T23:00:00.000Z' })
  updated_at!: string;
}

export class UpsertPlatformSettingDto {
  @ApiProperty({ example: { platform_name: 'Global Marketplace' } })
  value!: Record<string, unknown>;

  @ApiPropertyOptional({ example: 'Updated branding', nullable: true })
  description?: string | null;
}

export class BulkUpdatePlatformSettingsItemDto {
  @ApiProperty({ example: 'site.general', enum: PLATFORM_SETTING_KEYS })
  key!: PlatformSettingKey;

  @ApiProperty({ example: { platform_name: 'Global Marketplace' } })
  value!: Record<string, unknown>;

  @ApiPropertyOptional({ nullable: true })
  description?: string | null;
}

export class BulkUpdatePlatformSettingsDto {
  @ApiProperty({ type: [BulkUpdatePlatformSettingsItemDto] })
  settings!: BulkUpdatePlatformSettingsItemDto[];
}
