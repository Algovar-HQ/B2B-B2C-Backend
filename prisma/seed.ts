import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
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

    console.log('Seeded baseline roles and permissions successfully.');
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

void main();
