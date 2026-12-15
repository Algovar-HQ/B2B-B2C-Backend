import { jest } from '@jest/globals';
import { HttpStatus } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppException } from '../../common/errors/app.exception';
import { PrismaService } from '../../database/prisma.service';
import { AuditLogService } from '../audit/audit-log.service';
import { SellerMasterDataService } from './seller-master-data.service';

describe('SellerMasterDataService', () => {
  let service: SellerMasterDataService;

  const warehouses: Array<Record<string, unknown>> = [];
  const suppliers: Array<Record<string, unknown>> = [];
  let whSeq = 1n;
  let supSeq = 1n;

  const mockPrisma = {
    $transaction: jest.fn((cb: (tx: unknown) => Promise<unknown>) => cb(mockPrisma)),
    country: {
      findUnique: jest.fn(({ where }: { where: { code: string } }) =>
        Promise.resolve({ code: where.code, isActive: true }),
      ),
    },
    warehouse: {
      findMany: jest.fn(({ where }: { where: { sellerId: bigint } }) =>
        Promise.resolve(warehouses.filter((w) => w.sellerId === where.sellerId)),
      ),
      count: jest.fn(({ where }: { where: { sellerId: bigint } }) =>
        Promise.resolve(warehouses.filter((w) => w.sellerId === where.sellerId).length),
      ),
      findFirst: jest.fn(
        ({
          where,
        }: {
          where: {
            id?: bigint | { not?: bigint };
            sellerId?: bigint;
            code?: string;
            name?: string;
          };
        }) => {
          const found = warehouses.find((w) => {
            if (typeof where.id === 'bigint' && w.id !== where.id) return false;
            if (
              typeof where.id === 'object' &&
              where.id?.not !== undefined &&
              w.id === where.id.not
            ) {
              return false;
            }
            if (where.sellerId !== undefined && w.sellerId !== where.sellerId) return false;
            if (where.code !== undefined && w.code !== where.code) return false;
            if (where.name !== undefined && w.name !== where.name) return false;
            return true;
          });
          return Promise.resolve(found ?? null);
        },
      ),
      updateMany: jest.fn(
        ({
          where,
          data,
        }: {
          where: { sellerId: bigint; isDefault: boolean; id?: { not?: bigint } };
          data: Record<string, unknown>;
        }) => {
          for (const w of warehouses) {
            if (
              w.sellerId === where.sellerId &&
              w.isDefault === where.isDefault &&
              (where.id?.not === undefined || w.id !== where.id.not)
            ) {
              Object.assign(w, data);
            }
          }
          return Promise.resolve({ count: 1 });
        },
      ),
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        const now = new Date();
        const created = { id: whSeq++, ...data, createdAt: now, updatedAt: now };
        warehouses.push(created);
        return Promise.resolve(created);
      }),
      update: jest.fn(
        ({ where, data }: { where: { id: bigint }; data: Record<string, unknown> }) => {
          const w = warehouses.find((x) => x.id === where.id);
          if (!w) throw new Error('Not found');
          Object.assign(w, data, { updatedAt: new Date() });
          return Promise.resolve(w);
        },
      ),
      delete: jest.fn(({ where }: { where: { id: bigint } }) => {
        const idx = warehouses.findIndex((x) => x.id === where.id);
        const [removed] = warehouses.splice(idx, 1);
        return Promise.resolve(removed);
      }),
    },
    supplier: {
      findMany: jest.fn(({ where }: { where: { sellerId: bigint } }) =>
        Promise.resolve(suppliers.filter((s) => s.sellerId === where.sellerId)),
      ),
      count: jest.fn(({ where }: { where: { sellerId: bigint } }) =>
        Promise.resolve(suppliers.filter((s) => s.sellerId === where.sellerId).length),
      ),
      findFirst: jest.fn(
        ({
          where,
        }: {
          where: {
            id?: bigint | { not?: bigint };
            sellerId?: bigint;
            name?: string;
            countryCode?: string;
            taxId?: string;
          };
        }) => {
          const found = suppliers.find((s) => {
            if (typeof where.id === 'bigint' && s.id !== where.id) return false;
            if (
              typeof where.id === 'object' &&
              where.id?.not !== undefined &&
              s.id === where.id.not
            ) {
              return false;
            }
            if (where.sellerId !== undefined && s.sellerId !== where.sellerId) return false;
            if (where.name !== undefined && s.name !== where.name) return false;
            if (where.countryCode !== undefined && s.countryCode !== where.countryCode)
              return false;
            if (where.taxId !== undefined && s.taxId !== where.taxId) return false;
            return true;
          });
          return Promise.resolve(found ?? null);
        },
      ),
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        const now = new Date();
        const created = { id: supSeq++, ...data, createdAt: now, updatedAt: now };
        suppliers.push(created);
        return Promise.resolve(created);
      }),
      update: jest.fn(
        ({ where, data }: { where: { id: bigint }; data: Record<string, unknown> }) => {
          const s = suppliers.find((x) => x.id === where.id);
          if (!s) throw new Error('Not found');
          Object.assign(s, data, { updatedAt: new Date() });
          return Promise.resolve(s);
        },
      ),
      delete: jest.fn(({ where }: { where: { id: bigint } }) => {
        const idx = suppliers.findIndex((x) => x.id === where.id);
        const [removed] = suppliers.splice(idx, 1);
        return Promise.resolve(removed);
      }),
    },
  };

  beforeEach(async () => {
    warehouses.length = 0;
    suppliers.length = 0;
    whSeq = 1n;
    supSeq = 1n;

    const moduleRef = await Test.createTestingModule({
      providers: [
        SellerMasterDataService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: AuditLogService, useValue: { record: jest.fn() } },
      ],
    }).compile();

    service = moduleRef.get(SellerMasterDataService);
  });

  it('creates, updates, sets default, and deletes warehouses with unique code enforcement', async () => {
    const wh1 = await service.createWarehouse('10', '1', {
      name: 'East Hub',
      code: 'WH-EAST-01',
      line1: '100 Port Rd',
      city: 'Newark',
      region: 'NJ',
      country_code: 'US',
      is_default: true,
      is_active: true,
    });
    expect(wh1.is_default).toBe(true);

    await expect(
      service.createWarehouse('11', '2', {
        name: 'Other Hub',
        code: 'WH-EAST-01',
        line1: '200 Port Rd',
        city: 'Austin',
        country_code: 'US',
        is_default: false,
        is_active: true,
      }),
    ).rejects.toMatchObject({ status: HttpStatus.CONFLICT });

    const wh2 = await service.createWarehouse('10', '1', {
      name: 'West Hub',
      code: 'WH-WEST-01',
      line1: '500 Dock Ave',
      city: 'Oakland',
      country_code: 'US',
      is_default: false,
      is_active: true,
    });

    const defaulted = await service.setDefaultWarehouse('10', wh2.id, '1');
    expect(defaulted.is_default).toBe(true);

    const page = await service.listWarehouses('10', { page: 1, limit: 15 });
    expect(page.total).toBe(2);

    await expect(service.deleteWarehouse('99', wh2.id, '1')).rejects.toBeInstanceOf(AppException);
    const del = await service.deleteWarehouse('10', wh2.id, '1');
    expect(del.success).toBe(true);
  });

  it('creates, updates, and deletes suppliers with country-scoped tax_id uniqueness', async () => {
    const s1 = await service.createSupplier('10', '1', {
      name: 'Apex Components',
      country_code: 'DE',
      region: 'Bavaria',
      tax_id: 'DE99887766',
      is_active: true,
    });
    expect(s1.country_code).toBe('DE');

    await expect(
      service.createSupplier('10', '1', {
        name: 'Duplicate Tax Supplier',
        country_code: 'DE',
        tax_id: 'DE99887766',
        is_active: true,
      }),
    ).rejects.toMatchObject({ status: HttpStatus.CONFLICT });

    const updated = await service.updateSupplier('10', s1.id, '1', {
      contact_name: 'Hans Mueller',
    });
    expect(updated.contact_name).toBe('Hans Mueller');

    const list = await service.listSuppliers('10', { page: 1, limit: 15 });
    expect(list.total).toBe(1);

    const del = await service.deleteSupplier('10', s1.id, '1');
    expect(del.success).toBe(true);
  });
});
