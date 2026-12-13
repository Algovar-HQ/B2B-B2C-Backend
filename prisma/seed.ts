import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { Pool } from 'pg';
import worldCountries from 'world-countries';

const ZERO_DECIMAL_CURRENCIES = new Set([
  'BIF',
  'CLP',
  'DJF',
  'GNF',
  'ISK',
  'JPY',
  'KMF',
  'KRW',
  'PYG',
  'RWF',
  'UGX',
  'VND',
  'VUV',
  'XAF',
  'XOF',
  'XPF',
]);

const THREE_DECIMAL_CURRENCIES = new Set(['BHD', 'IQD', 'JOD', 'KWD', 'LYD', 'OMR', 'TND']);

function getCurrencyMinorUnit(code: string): number {
  if (ZERO_DECIMAL_CURRENCIES.has(code)) return 0;
  if (THREE_DECIMAL_CURRENCIES.has(code)) return 3;
  return 2;
}

function getPrimaryPhoneCode(
  idd: { root?: string; suffixes?: string[] } | undefined,
): string | null {
  if (!idd?.root) return null;
  if (idd.root === '+1') return '+1';
  const suffix = idd.suffixes && idd.suffixes.length === 1 ? idd.suffixes[0] : '';
  return `${idd.root}${suffix}`;
}

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL environment variable is required for seeding');
  }

  const pool = new Pool({ connectionString: databaseUrl });
  const adapter = new PrismaPg(pool);
  const prisma = new PrismaClient({ adapter });

  try {
    const locales = [
      { code: 'en', name: 'English', isActive: true, isDefault: true },
      { code: 'bn', name: 'Bengali', isActive: true, isDefault: false },
    ];
    for (const loc of locales) {
      await prisma.locale.upsert({
        where: { code: loc.code },
        update: { name: loc.name, isActive: loc.isActive },
        create: loc,
      });
    }
    const hasDefaultLocale = await prisma.locale.findFirst({
      where: { isDefault: true },
      select: { code: true },
    });
    if (!hasDefaultLocale) {
      await prisma.locale.update({
        where: { code: 'en' },
        data: { isDefault: true, isActive: true },
      });
    }

    const currencyMap = new Map<
      string,
      { code: string; name: string; symbol: string; minorUnit: number; isBase: boolean }
    >();
    currencyMap.set('USD', {
      code: 'USD',
      name: 'US Dollar',
      symbol: '$',
      minorUnit: 2,
      isBase: true,
    });

    for (const country of worldCountries) {
      for (const [rawCode, info] of Object.entries(country.currencies ?? {})) {
        const code = rawCode.trim().toUpperCase();
        if (!/^[A-Z]{3}$/.test(code) || currencyMap.has(code)) continue;
        currencyMap.set(code, {
          code,
          name: info.name || code,
          symbol: info.symbol || code,
          minorUnit: getCurrencyMinorUnit(code),
          isBase: false,
        });
      }
    }

    for (const curr of currencyMap.values()) {
      await prisma.currency.upsert({
        where: { code: curr.code },
        update: {
          name: curr.name,
          symbol: curr.symbol,
          minorUnit: curr.minorUnit,
          isBase: curr.isBase,
        },
        create: curr,
      });
    }

    for (const country of worldCountries) {
      const code = country.cca2?.trim().toUpperCase();
      if (!code || !/^[A-Z]{2}$/.test(code)) continue;
      const currencyCodes = Object.keys(country.currencies ?? {}).map((c) => c.toUpperCase());
      const defaultCurrencyCode = currencyCodes.find((c) => currencyMap.has(c)) ?? 'USD';

      await prisma.country.upsert({
        where: { code },
        update: {
          name: country.name.common,
          defaultCurrencyCode,
          defaultLocale: 'en',
          phoneCode: getPrimaryPhoneCode(country.idd),
          isActive: true,
        },
        create: {
          code,
          name: country.name.common,
          defaultCurrencyCode,
          defaultLocale: 'en',
          phoneCode: getPrimaryPhoneCode(country.idd),
          isActive: true,
        },
      });
    }

    const permissions = [
      {
        code: 'users:read',
        description: 'Read user profiles and user lists',
        allowedScopes: ['platform'],
      },
      {
        code: 'users:write',
        description: 'Manage user accounts and role assignments',
        allowedScopes: ['platform'],
      },
      {
        code: 'roles:read',
        description: 'Read roles and permissions',
        allowedScopes: ['platform'],
      },
      {
        code: 'roles:write',
        description: 'Manage roles and permissions',
        allowedScopes: ['platform'],
      },
      {
        code: 'company:read',
        description: 'Read company profile details',
        allowedScopes: ['platform', 'company'],
      },
      {
        code: 'company:write',
        description: 'Manage company profile and verification',
        allowedScopes: ['platform', 'company'],
      },
      {
        code: 'po:create',
        description: 'Create B2B purchase orders',
        allowedScopes: ['company'],
      },
      {
        code: 'rfq:create',
        description: 'Create B2B requests for quotation',
        allowedScopes: ['company'],
      },
      {
        code: 'seller:read',
        description: 'Read seller store details, KYC, and members',
        allowedScopes: ['platform', 'seller'],
      },
      {
        code: 'seller:write',
        description: 'Manage seller store profile, KYC, and policies',
        allowedScopes: ['platform', 'seller'],
      },
      {
        code: 'staff:read',
        description: 'Read platform staff members and invitations',
        allowedScopes: ['platform'],
      },
      {
        code: 'staff:write',
        description: 'Manage platform staff members and invitations',
        allowedScopes: ['platform'],
      },
      {
        code: 'documents:read',
        description: 'Read KYC and verification documents',
        allowedScopes: ['platform'],
      },
      {
        code: 'documents:write',
        description: 'Review, approve, or reject KYC documents',
        allowedScopes: ['platform'],
      },
      {
        code: 'tax_registrations:read',
        description: 'Read seller and company tax registrations',
        allowedScopes: ['platform'],
      },
      {
        code: 'tax_registrations:write',
        description: 'Verify or reject tax registrations',
        allowedScopes: ['platform'],
      },
      {
        code: 'taxonomy:read',
        description: 'Read catalog categories, brands, and attributes',
        allowedScopes: ['platform'],
      },
      {
        code: 'taxonomy:write',
        description: 'Manage catalog categories, brands, and attributes',
        allowedScopes: ['platform'],
      },
      {
        code: 'settings:read',
        description: 'Read platform settings',
        allowedScopes: ['platform'],
      },
      {
        code: 'settings:write',
        description: 'Update platform settings',
        allowedScopes: ['platform'],
      },
      {
        code: 'locales:read',
        description: 'Read supported languages and locales',
        allowedScopes: ['platform'],
      },
      {
        code: 'locales:write',
        description: 'Manage supported languages and default locale',
        allowedScopes: ['platform'],
      },
      {
        code: 'translations:read',
        description: 'Read platform translation overrides',
        allowedScopes: ['platform'],
      },
      {
        code: 'translations:write',
        description: 'Manage platform translation overrides',
        allowedScopes: ['platform'],
      },
      {
        code: 'notifications:read',
        description: 'Read notification templates',
        allowedScopes: ['platform'],
      },
      {
        code: 'notifications:write',
        description: 'Manage and preview notification templates',
        allowedScopes: ['platform'],
      },
      {
        code: 'reference:read',
        description: 'Read reference data (currencies, countries, units, document types)',
        allowedScopes: ['platform'],
      },
      {
        code: 'reference:write',
        description: 'Manage reference data (currencies, countries, units, document types)',
        allowedScopes: ['platform'],
      },
      {
        code: 'fx_tax:read',
        description: 'Read FX rates, tax categories, jurisdictions, and tax rates',
        allowedScopes: ['platform'],
      },
      {
        code: 'fx_tax:write',
        description: 'Manage FX rates, tax categories, jurisdictions, and tax rates',
        allowedScopes: ['platform'],
      },
      {
        code: 'audit_logs:read',
        description: 'Read platform audit logs',
        allowedScopes: ['platform'],
      },
      {
        code: 'moderation:read',
        description: 'Read seller listings, product Q&A, and review moderation queues',
        allowedScopes: ['platform'],
      },
      {
        code: 'moderation:write',
        description: 'Moderate seller listings, product Q&A, and customer reviews',
        allowedScopes: ['platform'],
      },
      {
        code: 'shipping:read',
        description: 'Read global carriers, shipping zones, methods, and rates',
        allowedScopes: ['platform'],
      },
      {
        code: 'shipping:write',
        description: 'Manage global carriers, shipping zones, methods, and rates',
        allowedScopes: ['platform'],
      },
      {
        code: 'seller_members:write',
        description: 'Manage seller store team members and roles',
        allowedScopes: ['seller'],
      },
      {
        code: 'seller_invitations:write',
        description: 'Send and revoke seller invitations',
        allowedScopes: ['seller'],
      },
      {
        code: 'seller_payouts:write',
        description: 'Manage seller payout methods',
        allowedScopes: ['seller'],
      },
      {
        code: 'listings:write',
        description: 'Create and manage B2B/B2C product listings',
        allowedScopes: ['seller'],
      },
      {
        code: 'seller_orders:write',
        description: 'Manage incoming B2B/B2C seller orders',
        allowedScopes: ['seller'],
      },
    ];

    for (const perm of permissions) {
      await prisma.permission.upsert({
        where: { code: perm.code },
        update: {
          description: perm.description,
          allowedScopes: perm.allowedScopes,
        },
        create: perm,
      });
    }

    const roles = [
      {
        scope: 'platform',
        code: 'super_admin',
        name: 'Super Admin',
        description: 'Full platform administration access',
        isSystem: true,
        permissions: [
          'users:read',
          'users:write',
          'roles:read',
          'roles:write',
          'staff:read',
          'staff:write',
          'company:read',
          'company:write',
          'seller:read',
          'seller:write',
          'documents:read',
          'documents:write',
          'tax_registrations:read',
          'tax_registrations:write',
          'taxonomy:read',
          'taxonomy:write',
          'settings:read',
          'settings:write',
          'locales:read',
          'locales:write',
          'translations:read',
          'translations:write',
          'notifications:read',
          'notifications:write',
          'reference:read',
          'reference:write',
          'fx_tax:read',
          'fx_tax:write',
          'audit_logs:read',
          'moderation:read',
          'moderation:write',
          'shipping:read',
          'shipping:write',
        ],
      },
      {
        scope: 'platform',
        code: 'platform_admin',
        name: 'Platform Admin',
        description: 'Platform operations and user management',
        isSystem: true,
        permissions: [
          'users:read',
          'users:write',
          'roles:read',
          'staff:read',
          'company:read',
          'company:write',
          'seller:read',
          'seller:write',
          'documents:read',
          'documents:write',
          'tax_registrations:read',
          'tax_registrations:write',
          'taxonomy:read',
          'taxonomy:write',
          'settings:read',
          'settings:write',
          'locales:read',
          'locales:write',
          'translations:read',
          'translations:write',
          'notifications:read',
          'notifications:write',
          'reference:read',
          'reference:write',
          'fx_tax:read',
          'fx_tax:write',
          'audit_logs:read',
          'moderation:read',
          'moderation:write',
          'shipping:read',
          'shipping:write',
        ],
      },
      {
        scope: 'customer',
        code: 'customer',
        name: 'Customer',
        description: 'Default B2C customer role',
        isSystem: true,
        permissions: [],
      },
      {
        scope: 'company',
        code: 'b2b_buyer',
        name: 'B2B Buyer',
        description: 'B2B company owner and buyer role',
        isSystem: true,
        permissions: ['company:read', 'company:write', 'po:create', 'rfq:create'],
      },
      {
        scope: 'seller',
        code: 'seller',
        name: 'Seller',
        description: 'Default seller account role prior to or alongside store onboarding',
        isSystem: true,
        permissions: ['seller:read'],
      },
      {
        scope: 'seller',
        code: 'seller_owner',
        name: 'Seller Owner',
        description: 'Seller store owner and administrator',
        isSystem: true,
        permissions: [
          'seller:read',
          'seller:write',
          'seller_members:write',
          'seller_invitations:write',
          'seller_payouts:write',
          'listings:write',
          'seller_orders:write',
        ],
      },
      {
        scope: 'seller',
        code: 'seller_manager',
        name: 'Seller Manager',
        description: 'Seller store manager for catalog and orders',
        isSystem: true,
        permissions: ['seller:read', 'listings:write', 'seller_orders:write'],
      },
      {
        scope: 'seller',
        code: 'seller_staff',
        name: 'Seller Staff',
        description: 'Seller store operations staff',
        isSystem: true,
        permissions: ['seller:read', 'seller_orders:write'],
      },
    ];

    for (const roleDef of roles) {
      const role = await prisma.role.upsert({
        where: {
          scope_code: {
            scope: roleDef.scope,
            code: roleDef.code,
          },
        },
        update: {
          name: roleDef.name,
          description: roleDef.description,
          isSystem: roleDef.isSystem,
        },
        create: {
          scope: roleDef.scope,
          code: roleDef.code,
          name: roleDef.name,
          description: roleDef.description,
          isSystem: roleDef.isSystem,
        },
      });

      if (roleDef.permissions.length > 0) {
        const permRows = await prisma.permission.findMany({
          where: { code: { in: roleDef.permissions } },
        });
        for (const perm of permRows) {
          await prisma.rolePermission.upsert({
            where: {
              roleId_permissionId: {
                roleId: role.id,
                permissionId: perm.id,
              },
            },
            update: {},
            create: {
              roleId: role.id,
              permissionId: perm.id,
            },
          });
        }
      }
    }

    const documentTypes = [
      {
        code: 'seller_trade_license',
        name: 'Trade License / Business Registration',
        appliesTo: 'seller',
        countryCode: null,
        isRequired: true,
        hasExpiry: true,
        isActive: true,
      },
      {
        code: 'seller_tax_certificate',
        name: 'Tax Identification Certificate (TIN)',
        appliesTo: 'seller',
        countryCode: null,
        isRequired: true,
        hasExpiry: false,
        isActive: true,
      },
      {
        code: 'seller_owner_id',
        name: 'Owner / Authorized Signatory ID (NID / Passport)',
        appliesTo: 'seller',
        countryCode: null,
        isRequired: true,
        hasExpiry: true,
        isActive: true,
      },
      {
        code: 'seller_bank_proof',
        name: 'Bank Account / MFS Ownership Proof',
        appliesTo: 'seller',
        countryCode: null,
        isRequired: true,
        hasExpiry: false,
        isActive: true,
      },
      {
        code: 'company_trade_license',
        name: 'Company Trade License / Certificate of Incorporation',
        appliesTo: 'company',
        countryCode: null,
        isRequired: true,
        hasExpiry: true,
        isActive: true,
      },
      {
        code: 'company_tax_certificate',
        name: 'Company Tax Registration (TIN)',
        appliesTo: 'company',
        countryCode: null,
        isRequired: true,
        hasExpiry: false,
        isActive: true,
      },
      {
        code: 'company_vat_certificate',
        name: 'VAT / BIN Registration Certificate',
        appliesTo: 'company',
        countryCode: null,
        isRequired: false,
        hasExpiry: false,
        isActive: true,
      },
      {
        code: 'company_tax_exemption_certificate',
        name: 'Tax Exemption Certificate',
        appliesTo: 'company',
        countryCode: null,
        isRequired: false,
        hasExpiry: true,
        isActive: true,
      },
    ];

    for (const docType of documentTypes) {
      await prisma.documentType.upsert({
        where: { code: docType.code },
        update: {
          name: docType.name,
          appliesTo: docType.appliesTo,
          countryCode: docType.countryCode,
          isRequired: docType.isRequired,
          hasExpiry: docType.hasExpiry,
          isActive: docType.isActive,
        },
        create: docType,
      });
    }

    const units = [
      { code: 'pcs', name: 'Pieces', allowsFraction: false },
      { code: 'kg', name: 'Kilograms', allowsFraction: true },
      { code: 'g', name: 'Grams', allowsFraction: true },
      { code: 'l', name: 'Liters', allowsFraction: true },
      { code: 'ml', name: 'Milliliters', allowsFraction: true },
      { code: 'box', name: 'Boxes', allowsFraction: false },
      { code: 'pack', name: 'Packs', allowsFraction: false },
      { code: 'carton', name: 'Cartons', allowsFraction: false },
      { code: 'm', name: 'Meters', allowsFraction: true },
      { code: 'set', name: 'Sets', allowsFraction: false },
    ];
    for (const unit of units) {
      await prisma.unit.upsert({
        where: { code: unit.code },
        update: { name: unit.name, allowsFraction: unit.allowsFraction },
        create: unit,
      });
    }

    const taxCategories = [
      { code: 'standard', name: 'Standard Rate' },
      { code: 'reduced', name: 'Reduced Rate' },
      { code: 'zero', name: 'Zero Rated' },
      { code: 'exempt', name: 'Tax Exempt' },
    ];
    for (const category of taxCategories) {
      await prisma.taxCategory.upsert({
        where: { code: category.code },
        update: { name: category.name },
        create: category,
      });
    }

    const defaultPlatformSettings = [
      {
        key: 'site.general',
        description: 'Platform branding, name, and support contact details',
        value: {
          platform_name: 'Global B2B & B2C Marketplace',
          support_email: 'support@marketplace.local',
          support_phone: '+1 555 010 0000',
          logo_url: null,
          favicon_url: null,
        },
      },
      {
        key: 'site.localization',
        description: 'Default base currency, locale, and supported countries policy',
        value: {
          default_base_currency: 'USD',
          default_locale: 'en',
          supported_countries_policy: 'all',
          supported_country_codes: [],
        },
      },
      {
        key: 'commerce.checkout',
        description: 'Order unpaid auto-cancel TTL, B2B quote validity, and checkout limits',
        value: {
          unpaid_order_cancel_ttl_minutes: 60,
          default_b2b_quote_validity_days: 14,
          b2c_max_cart_items: 50,
          guest_checkout_enabled: false,
        },
      },
      {
        key: 'finance.settlement',
        description: 'Default commission rate, payout hold period, and minimum payout threshold',
        value: {
          default_commission_rate_pct: 5,
          payout_hold_days: 7,
          minimum_payout_threshold: 50,
          settlement_currency_code: 'USD',
        },
      },
      {
        key: 'security.policy',
        description: 'Login lockout thresholds and platform staff MFA policy',
        value: {
          max_failed_login_attempts: 5,
          lockout_duration_minutes: 15,
          require_mfa_for_staff: false,
        },
      },
      {
        key: 'system.maintenance',
        description: 'Global maintenance mode toggle and public notice message',
        value: {
          maintenance_mode: false,
          maintenance_message: 'Scheduled maintenance in progress. Please check back shortly.',
        },
      },
    ];

    for (const setting of defaultPlatformSettings) {
      await prisma.platformSetting.upsert({
        where: { key: setting.key },
        update: {},
        create: setting,
      });
    }

    console.log('Seeded baseline roles, permissions, and document types successfully.');

    const isProd = process.env.NODE_ENV === 'production';
    const seedAdminEmail =
      process.env.SEED_SUPER_ADMIN_EMAIL?.trim().toLowerCase() ||
      (isProd ? undefined : 'admin@gmail.com');
    const seedAdminPassword =
      process.env.SEED_SUPER_ADMIN_PASSWORD?.trim() || (isProd ? undefined : 'password');
    const seedAdminName = process.env.SEED_SUPER_ADMIN_FULL_NAME?.trim() || 'Platform Super Admin';

    if (seedAdminEmail || seedAdminPassword) {
      if (!seedAdminEmail || !seedAdminPassword || seedAdminPassword.length < 8) {
        throw new Error(
          'Both SEED_SUPER_ADMIN_EMAIL and SEED_SUPER_ADMIN_PASSWORD (min 8 chars) must be set together',
        );
      }

      const superAdminRole = await prisma.role.findUniqueOrThrow({
        where: { scope_code: { scope: 'platform', code: 'super_admin' } },
      });

      const passwordHash = await argon2.hash(seedAdminPassword, { type: argon2.argon2id });
      const now = new Date();

      await prisma.$transaction(async (tx) => {
        const adminUser = await tx.user.upsert({
          where: { email: seedAdminEmail },
          update: {
            fullName: seedAdminName,
            passwordHash,
            emailVerifiedAt: now,
            isActive: true,
          },
          create: {
            email: seedAdminEmail,
            passwordHash,
            fullName: seedAdminName,
            locale: 'en',
            emailVerifiedAt: now,
            termsAcceptedAt: now,
            isActive: true,
          },
        });

        await tx.platformStaff.upsert({
          where: { userId: adminUser.id },
          update: {
            roleId: superAdminRole.id,
            roleScope: 'platform',
            status: 'active',
          },
          create: {
            userId: adminUser.id,
            roleId: superAdminRole.id,
            roleScope: 'platform',
            status: 'active',
          },
        });

        await tx.userRole.upsert({
          where: {
            userId_roleId: {
              userId: adminUser.id,
              roleId: superAdminRole.id,
            },
          },
          update: {},
          create: {
            userId: adminUser.id,
            roleId: superAdminRole.id,
          },
        });
      });

      console.log(`Bootstrapped super_admin account for ${seedAdminEmail}.`);
    }

    const seedSellerEmail =
      process.env.SEED_SELLER_EMAIL?.trim().toLowerCase() ||
      (isProd ? undefined : 'seller@gmail.com');
    const seedSellerPassword =
      process.env.SEED_SELLER_PASSWORD?.trim() || (isProd ? undefined : 'password');
    const seedSellerName = process.env.SEED_SELLER_FULL_NAME?.trim() || 'Demo Wholesale Seller';

    if (seedSellerEmail || seedSellerPassword) {
      if (!seedSellerEmail || !seedSellerPassword || seedSellerPassword.length < 8) {
        throw new Error(
          'Both SEED_SELLER_EMAIL and SEED_SELLER_PASSWORD (min 8 chars) must be set together',
        );
      }

      const sellerRole = await prisma.role.findUniqueOrThrow({
        where: { scope_code: { scope: 'seller', code: 'seller' } },
      });
      const sellerOwnerRole = await prisma.role.findUniqueOrThrow({
        where: { scope_code: { scope: 'seller', code: 'seller_owner' } },
      });

      const sellerPasswordHash = await argon2.hash(seedSellerPassword, { type: argon2.argon2id });
      const now = new Date();

      await prisma.$transaction(async (tx) => {
        const sellerUser = await tx.user.upsert({
          where: { email: seedSellerEmail },
          update: {
            fullName: seedSellerName,
            passwordHash: sellerPasswordHash,
            emailVerifiedAt: now,
            isActive: true,
          },
          create: {
            email: seedSellerEmail,
            passwordHash: sellerPasswordHash,
            fullName: seedSellerName,
            locale: 'en',
            countryCode: 'BD',
            emailVerifiedAt: now,
            termsAcceptedAt: now,
            isActive: true,
          },
        });

        for (const role of [sellerRole, sellerOwnerRole]) {
          await tx.userRole.upsert({
            where: {
              userId_roleId: {
                userId: sellerUser.id,
                roleId: role.id,
              },
            },
            update: {},
            create: {
              userId: sellerUser.id,
              roleId: role.id,
            },
          });
        }

        const seller = await tx.seller.upsert({
          where: { createdByUserId: sellerUser.id },
          update: {
            storeName: 'Demo Wholesale Store',
            verificationStatus: 'approved',
            approvedAt: now,
          },
          create: {
            legalName: 'Demo Wholesale Trading Ltd.',
            email: seedSellerEmail,
            countryCode: 'BD',
            defaultCurrencyCode: 'BDT',
            defaultLocale: 'en',
            b2bMinOrderCurrencyCode: 'BDT',
            storeName: 'Demo Wholesale Store',
            storeSlug: 'demo-wholesale-store',
            description: 'Seeded wholesale and retail seller store for local development',
            verificationStatus: 'approved',
            termsAcceptedAt: now,
            approvedAt: now,
            createdByUserId: sellerUser.id,
          },
        });

        await tx.sellerMember.upsert({
          where: { userId: sellerUser.id },
          update: {
            sellerId: seller.id,
            roleId: sellerOwnerRole.id,
            roleScope: 'seller',
            status: 'active',
          },
          create: {
            sellerId: seller.id,
            userId: sellerUser.id,
            roleId: sellerOwnerRole.id,
            roleScope: 'seller',
            status: 'active',
          },
        });

        await tx.taxRegistration.upsert({
          where: {
            countryCode_taxType_taxId: {
              countryCode: 'BD',
              taxType: 'VAT',
              taxId: 'BD-VAT-100200',
            },
          },
          update: {},
          create: {
            sellerId: seller.id,
            countryCode: 'BD',
            taxType: 'VAT',
            taxId: 'BD-VAT-100200',
            isPrimary: true,
            status: 'pending',
          },
        });
      });

      console.log(`Bootstrapped seller_owner account for ${seedSellerEmail}.`);
    }

    // Baseline Catalog Taxonomy (Step 9)
    const electronics = await prisma.category.upsert({
      where: { slug: 'electronics' },
      update: {},
      create: { name: 'Electronics', slug: 'electronics', sortOrder: 1, isActive: true },
    });
    await prisma.category.upsert({
      where: { slug: 'industrial-electronics' },
      update: {},
      create: {
        parentId: electronics.id,
        name: 'Industrial Electronics',
        slug: 'industrial-electronics',
        sortOrder: 1,
        isActive: true,
      },
    });
    await prisma.category.upsert({
      where: { slug: 'apparel-textiles' },
      update: {},
      create: { name: 'Apparel & Textiles', slug: 'apparel-textiles', sortOrder: 2, isActive: true },
    });

    for (const brand of [
      { name: 'Generic / OEM', slug: 'generic-oem', isActive: true },
      { name: 'Apex Industrial', slug: 'apex-industrial', isActive: true },
    ]) {
      await prisma.brand.upsert({
        where: { slug: brand.slug },
        update: {},
        create: brand,
      });
    }

    const colorAttr = await prisma.attribute.upsert({
      where: { code: 'color' },
      update: {},
      create: { code: 'color', name: 'Color', inputType: 'select' },
    });
    for (const [idx, value] of ['Black', 'White', 'Blue', 'Red'].entries()) {
      await prisma.attributeOption.upsert({
        where: { attributeId_value: { attributeId: colorAttr.id, value } },
        update: {},
        create: { attributeId: colorAttr.id, value, sortOrder: idx },
      });
    }

    const sizeAttr = await prisma.attribute.upsert({
      where: { code: 'size' },
      update: {},
      create: { code: 'size', name: 'Size', inputType: 'select' },
    });
    for (const [idx, value] of ['S', 'M', 'L', 'XL'].entries()) {
      await prisma.attributeOption.upsert({
        where: { attributeId_value: { attributeId: sizeAttr.id, value } },
        update: {},
        create: { attributeId: sizeAttr.id, value, sortOrder: idx },
      });
    }

    // Baseline Notification Templates (Step 7)
    for (const tpl of [
      {
        code: 'otp_verification',
        channel: 'email',
        locale: 'en',
        subject: 'Your verification code: {{otp}}',
        body: 'Hello {{name}},\n\nYour one-time verification code is {{otp}}. It expires in {{minutes}} minutes.',
        isActive: true,
      },
      {
        code: 'staff_invitation',
        channel: 'email',
        locale: 'en',
        subject: 'You are invited to {{platform_name}}',
        body: 'Hello,\n\nYou have been invited as {{role_name}}. Accept your invitation here: {{invite_url}}',
        isActive: true,
      },
      {
        code: 'kyc_approved',
        channel: 'email',
        locale: 'en',
        subject: 'Your {{entity_type}} verification has been approved',
        body: 'Hello {{name}},\n\nYour {{entity_type}} ({{entity_name}}) has been verified and approved.',
        isActive: true,
      },
    ]) {
      await prisma.notificationTemplate.upsert({
        where: {
          code_channel_locale: {
            code: tpl.code,
            channel: tpl.channel,
            locale: tpl.locale,
          },
        },
        update: {},
        create: tpl,
      });
    }
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

void main();
