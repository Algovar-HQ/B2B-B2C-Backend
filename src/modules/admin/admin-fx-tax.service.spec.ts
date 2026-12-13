import { jest } from '@jest/globals';
import { HttpStatus } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { type PrismaService } from '../../database/prisma.service';
import { type AuditLogService } from '../audit/audit-log.service';
import { AdminFxTaxService } from './admin-fx-tax.service';

describe('AdminFxTaxService', () => {
  let service: AdminFxTaxService;
  let prismaMock: {
    currency: { findUnique: jest.Mock };
    country: { findUnique: jest.Mock };
    countryRegion: { findUnique: jest.Mock };
    exchangeRate: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
    };
    taxCategory: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
    };
    taxJurisdiction: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
    };
    taxRate: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      count: jest.Mock;
      delete: jest.Mock;
    };
    $transaction: jest.Mock;
  };
  let auditLogMock: { record: jest.Mock };

  beforeEach(() => {
    prismaMock = {
      currency: { findUnique: jest.fn(() => Promise.resolve(null)) },
      country: { findUnique: jest.fn(() => Promise.resolve(null)) },
      countryRegion: { findUnique: jest.fn(() => Promise.resolve(null)) },
      exchangeRate: {
        findMany: jest.fn(() => Promise.resolve([])),
        findUnique: jest.fn(() => Promise.resolve(null)),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(() => Promise.resolve({})),
      },
      taxCategory: {
        findMany: jest.fn(() => Promise.resolve([])),
        findUnique: jest.fn(() => Promise.resolve(null)),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(() => Promise.resolve({})),
      },
      taxJurisdiction: {
        findMany: jest.fn(() => Promise.resolve([])),
        findUnique: jest.fn(() => Promise.resolve(null)),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(() => Promise.resolve({})),
      },
      taxRate: {
        findMany: jest.fn(() => Promise.resolve([])),
        findUnique: jest.fn(() => Promise.resolve(null)),
        create: jest.fn(),
        update: jest.fn(),
        count: jest.fn(() => Promise.resolve(0)),
        delete: jest.fn(() => Promise.resolve({})),
      },
      $transaction: jest.fn((cb: unknown) => (cb as (tx: unknown) => Promise<unknown>)(prismaMock)),
    };
    auditLogMock = { record: jest.fn(() => Promise.resolve()) };
    service = new AdminFxTaxService(
      prismaMock as unknown as PrismaService,
      auditLogMock as unknown as AuditLogService,
    );
  });

  it('creates an exchange rate entry when currencies exist', async () => {
    const now = new Date('2026-12-13T00:00:00.000Z');
    prismaMock.currency.findUnique
      .mockResolvedValueOnce({ code: 'USD' } as never)
      .mockResolvedValueOnce({ code: 'EUR' } as never);
    prismaMock.exchangeRate.create.mockResolvedValue({
      id: 1n,
      baseCurrencyCode: 'USD',
      quoteCurrencyCode: 'EUR',
      rate: new Prisma.Decimal('0.92'),
      effectiveAt: now,
      source: 'ECB',
      createdAt: now,
    } as never);

    const created = await service.createExchangeRate('1', {
      base_currency_code: 'USD',
      quote_currency_code: 'EUR',
      rate: 0.92,
      effective_at: now.toISOString(),
      source: 'ECB',
    });

    expect(created.id).toBe('1');
    expect(created.rate).toBe('0.92');
  });

  it('rejects tax jurisdiction if region belongs to another country', async () => {
    prismaMock.country.findUnique.mockResolvedValue({ code: 'US' } as never);
    prismaMock.countryRegion.findUnique.mockResolvedValue({
      id: 5n,
      countryCode: 'CA',
    } as never);

    await expect(
      service.createTaxJurisdiction('1', {
        country_code: 'US',
        region_id: '5',
        code: 'US-CA',
        name: 'California',
        is_active: true,
      }),
    ).rejects.toMatchObject({ status: HttpStatus.BAD_REQUEST });
  });

  it('creates a tax rate inheriting country_code from its jurisdiction', async () => {
    const now = new Date('2026-12-13T00:00:00.000Z');
    prismaMock.taxCategory.findUnique.mockResolvedValue({ id: 1n, code: 'standard' } as never);
    prismaMock.taxJurisdiction.findUnique.mockResolvedValue({
      id: 2n,
      code: 'US-CA',
      countryCode: 'US',
    } as never);
    prismaMock.taxRate.create.mockResolvedValue({
      id: 10n,
      taxCategoryId: 1n,
      countryCode: 'US',
      jurisdictionId: 2n,
      taxType: 'SALES_TAX',
      rate: new Prisma.Decimal('0.0725'),
      isInclusive: false,
      reverseCharge: false,
      validFrom: new Date('2026-01-01'),
      validTo: null,
      isActive: true,
      createdAt: now,
      taxCategory: { code: 'standard' },
      jurisdiction: { code: 'US-CA' },
    } as never);

    const rate = await service.createTaxRate('1', {
      tax_category_id: '1',
      jurisdiction_id: '2',
      tax_type: 'SALES_TAX',
      rate: 0.0725,
      is_inclusive: false,
      reverse_charge: false,
      valid_from: '2026-01-01',
      is_active: true,
    });

    expect(rate.country_code).toBe('US');
    expect(rate.tax_type).toBe('SALES_TAX');
  });

  it('updates and deletes an exchange rate', async () => {
    const now = new Date('2026-12-13T00:00:00.000Z');
    prismaMock.exchangeRate.findUnique.mockResolvedValue({
      id: 1n,
      baseCurrencyCode: 'USD',
      quoteCurrencyCode: 'EUR',
      rate: new Prisma.Decimal('0.92'),
      effectiveAt: now,
      source: 'ECB',
      createdAt: now,
    } as never);
    prismaMock.exchangeRate.update.mockResolvedValue({
      id: 1n,
      baseCurrencyCode: 'USD',
      quoteCurrencyCode: 'EUR',
      rate: new Prisma.Decimal('0.95'),
      effectiveAt: now,
      source: 'Manual',
      createdAt: now,
    } as never);

    const updated = await service.updateExchangeRate('1', '1', {
      rate: 0.95,
      source: 'Manual',
    });
    expect(updated.rate).toBe('0.95');
    expect(updated.source).toBe('Manual');

    const deleted = await service.deleteExchangeRate('1', '1');
    expect(deleted.message).toBe('Exchange rate deleted successfully');
    expect(prismaMock.exchangeRate.delete).toHaveBeenCalledWith({ where: { id: 1n } });
  });

  it('blocks deleting tax category or jurisdiction when tax rates reference them', async () => {
    prismaMock.taxCategory.findUnique.mockResolvedValueOnce({
      id: 1n,
      code: 'standard',
      name: 'Standard',
    } as never);
    prismaMock.taxRate.count.mockResolvedValueOnce(2 as never);
    await expect(service.deleteTaxCategory('1', '1')).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
    });

    prismaMock.taxJurisdiction.findUnique.mockResolvedValueOnce({
      id: 2n,
      code: 'US-CA',
      name: 'California',
    } as never);
    prismaMock.taxRate.count.mockResolvedValueOnce(1 as never);
    await expect(service.deleteTaxJurisdiction('2', '1')).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
    });
  });

  it('deletes unreferenced tax category, jurisdiction, and tax rate', async () => {
    prismaMock.taxCategory.findUnique.mockResolvedValueOnce({
      id: 1n,
      code: 'reduced',
      name: 'Reduced',
    } as never);
    await service.deleteTaxCategory('1', '1');
    expect(prismaMock.taxCategory.delete).toHaveBeenCalledWith({ where: { id: 1n } });

    prismaMock.taxJurisdiction.findUnique.mockResolvedValueOnce({
      id: 2n,
      code: 'US-NY',
      name: 'New York',
    } as never);
    await service.deleteTaxJurisdiction('2', '1');
    expect(prismaMock.taxJurisdiction.delete).toHaveBeenCalledWith({ where: { id: 2n } });

    prismaMock.taxRate.findUnique.mockResolvedValueOnce({
      id: 10n,
      countryCode: 'US',
      taxType: 'SALES_TAX',
    } as never);
    await service.deleteTaxRate('10', '1');
    expect(prismaMock.taxRate.delete).toHaveBeenCalledWith({ where: { id: 10n } });
  });
});
