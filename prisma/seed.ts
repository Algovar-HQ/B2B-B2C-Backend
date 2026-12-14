import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { Pool } from 'pg';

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
      { code: 'en', name: 'English', isActive: true },
      { code: 'bn', name: 'Bengali', isActive: true },
    ];
    for (const loc of locales) {
      await prisma.locale.upsert({
        where: { code: loc.code },
        update: { name: loc.name, isActive: loc.isActive },
        create: loc,
      });
    }

    const currencies = [
      { code: 'BDT', name: 'Bangladeshi Taka', symbol: '৳', minorUnit: 2, isBase: true },
      { code: 'USD', name: 'US Dollar', symbol: '$', minorUnit: 2, isBase: false },
    ];
    for (const curr of currencies) {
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

    const countries = [
      {
        code: 'BD',
        name: 'Bangladesh',
        defaultCurrencyCode: 'BDT',
        defaultLocale: 'en',
        phoneCode: '+880',
      },
      {
        code: 'US',
        name: 'United States',
        defaultCurrencyCode: 'USD',
        defaultLocale: 'en',
        phoneCode: '+1',
      },
    ];
    for (const country of countries) {
      await prisma.country.upsert({
        where: { code: country.code },
        update: {
          name: country.name,
          defaultCurrencyCode: country.defaultCurrencyCode,
          defaultLocale: country.defaultLocale,
          phoneCode: country.phoneCode,
        },
        create: country,
      });
    }

    const permissions = [
      { code: 'users:read', description: 'Read user profiles and user lists' },
      { code: 'users:write', description: 'Manage user accounts and role assignments' },
      { code: 'roles:read', description: 'Read roles and permissions' },
      { code: 'roles:write', description: 'Manage roles and permissions' },
      { code: 'company:read', description: 'Read company profile details' },
      { code: 'company:write', description: 'Manage company profile and verification' },
      { code: 'po:create', description: 'Create B2B purchase orders' },
      { code: 'rfq:create', description: 'Create B2B requests for quotation' },
      { code: 'seller:read', description: 'Read seller store details, KYC, and members' },
      { code: 'seller:write', description: 'Manage seller store profile, KYC, and policies' },
      { code: 'seller_members:write', description: 'Manage seller store team members and roles' },
      { code: 'seller_invitations:write', description: 'Send and revoke seller invitations' },
      { code: 'seller_payouts:write', description: 'Manage seller payout methods' },
      { code: 'listings:write', description: 'Create and manage B2B/B2C product listings' },
      { code: 'seller_orders:write', description: 'Manage incoming B2B/B2C seller orders' },
      { code: 'catalog:read', description: 'Read categories, brands, attributes, and products' },
      {
        code: 'catalog:write',
        description: 'Manage categories, brands, attributes, products, and exchange rates',
      },
    ];

    for (const perm of permissions) {
      await prisma.permission.upsert({
        where: { code: perm.code },
        update: { description: perm.description },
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
          'company:read',
          'company:write',
          'seller:read',
          'seller:write',
          'catalog:read',
          'catalog:write',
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
          'company:read',
          'company:write',
          'seller:read',
          'seller:write',
          'catalog:read',
          'catalog:write',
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
      { code: 'pcs', name: 'Piece', allowsFraction: false, isActive: true },
      { code: 'set', name: 'Set', allowsFraction: false, isActive: true },
      { code: 'pack', name: 'Pack', allowsFraction: false, isActive: true },
      { code: 'box', name: 'Box', allowsFraction: false, isActive: true },
      { code: 'carton', name: 'Carton', allowsFraction: false, isActive: true },
      { code: 'kg', name: 'Kilogram', allowsFraction: true, isActive: true },
      { code: 'm', name: 'Meter', allowsFraction: true, isActive: true },
    ];

    for (const unit of units) {
      await prisma.unit.upsert({
        where: { code: unit.code },
        update: {
          name: unit.name,
          allowsFraction: unit.allowsFraction,
          isActive: unit.isActive,
        },
        create: unit,
      });
    }

    const taxCategories = [
      { code: 'standard', name: 'Standard Rate', isActive: true },
      { code: 'reduced', name: 'Reduced Rate', isActive: true },
      { code: 'zero_rated', name: 'Zero Rated', isActive: true },
      { code: 'exempt', name: 'Tax Exempt', isActive: true },
    ];

    for (const taxCategory of taxCategories) {
      await prisma.taxCategory.upsert({
        where: { code: taxCategory.code },
        update: {
          name: taxCategory.name,
          isActive: taxCategory.isActive,
        },
        create: taxCategory,
      });
    }

    console.log(
      'Seeded baseline roles, permissions, document types, units, and tax categories successfully.',
    );

    const seedAdminEmail = process.env.SEED_SUPER_ADMIN_EMAIL?.trim().toLowerCase();
    const seedAdminPassword = process.env.SEED_SUPER_ADMIN_PASSWORD?.trim();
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
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

void main();
