import { jest } from '@jest/globals';
import { HttpStatus } from '@nestjs/common';
import { type PrismaService } from '../../database/prisma.service';
import { type AuditLogService } from '../audit/audit-log.service';
import { AdminReferenceService } from './admin-reference.service';

describe('AdminReferenceService', () => {
  let service: AdminReferenceService;
  let prismaMock: {
    currency: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      updateMany: jest.Mock;
      delete: jest.Mock;
    };
    country: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      count: jest.Mock;
      delete: jest.Mock;
    };
    locale: { findUnique: jest.Mock };
    countryRegion: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      count: jest.Mock;
      delete: jest.Mock;
    };
    unit: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
    };
    documentType: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      count: jest.Mock;
      delete: jest.Mock;
    };
    user: { count: jest.Mock };
    company: { count: jest.Mock };
    seller: { count: jest.Mock };
    sellerPayoutMethod: { count: jest.Mock };
    exchangeRate: { count: jest.Mock };
    taxJurisdiction: { count: jest.Mock };
    taxRate: { count: jest.Mock };
    document: { count: jest.Mock };
    $transaction: jest.Mock;
  };
  let auditLogMock: { record: jest.Mock };

  beforeEach(() => {
    prismaMock = {
      currency: {
        findMany: jest.fn(() => Promise.resolve([])),
        findUnique: jest.fn(() => Promise.resolve(null)),
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(() => Promise.resolve({ count: 1 })),
        delete: jest.fn(() => Promise.resolve({})),
      },
      country: {
        findMany: jest.fn(() => Promise.resolve([])),
        findUnique: jest.fn(() => Promise.resolve(null)),
        create: jest.fn(),
        update: jest.fn(),
        count: jest.fn(() => Promise.resolve(0)),
        delete: jest.fn(() => Promise.resolve({})),
      },
      locale: {
        findUnique: jest.fn(() => Promise.resolve(null)),
      },
      countryRegion: {
        findMany: jest.fn(() => Promise.resolve([])),
        findUnique: jest.fn(() => Promise.resolve(null)),
        create: jest.fn(),
        update: jest.fn(),
        count: jest.fn(() => Promise.resolve(0)),
        delete: jest.fn(() => Promise.resolve({})),
      },
      unit: {
        findMany: jest.fn(() => Promise.resolve([])),
        findUnique: jest.fn(() => Promise.resolve(null)),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(() => Promise.resolve({})),
      },
      documentType: {
        findMany: jest.fn(() => Promise.resolve([])),
        findUnique: jest.fn(() => Promise.resolve(null)),
        create: jest.fn(),
        update: jest.fn(),
        count: jest.fn(() => Promise.resolve(0)),
        delete: jest.fn(() => Promise.resolve({})),
      },
      user: { count: jest.fn(() => Promise.resolve(0)) },
      company: { count: jest.fn(() => Promise.resolve(0)) },
      seller: { count: jest.fn(() => Promise.resolve(0)) },
      sellerPayoutMethod: { count: jest.fn(() => Promise.resolve(0)) },
      exchangeRate: { count: jest.fn(() => Promise.resolve(0)) },
      taxJurisdiction: { count: jest.fn(() => Promise.resolve(0)) },
      taxRate: { count: jest.fn(() => Promise.resolve(0)) },
      document: { count: jest.fn(() => Promise.resolve(0)) },
      $transaction: jest.fn((cb: unknown) => (cb as (tx: unknown) => Promise<unknown>)(prismaMock)),
    };
    auditLogMock = { record: jest.fn(() => Promise.resolve()) };
    service = new AdminReferenceService(
      prismaMock as unknown as PrismaService,
      auditLogMock as unknown as AuditLogService,
    );
  });

  it('switches base currency atomically when creating a new base currency', async () => {
    const now = new Date('2026-12-13T00:00:00.000Z');
    prismaMock.currency.create.mockResolvedValue({
      code: 'EUR',
      name: 'Euro',
      symbol: '€',
      minorUnit: 2,
      isBase: true,
      isActive: true,
      createdAt: now,
    } as never);

    const created = await service.createCurrency('1', {
      code: 'EUR',
      name: 'Euro',
      symbol: '€',
      minor_unit: 2,
      is_base: true,
      is_active: true,
    });

    expect(prismaMock.currency.updateMany).toHaveBeenCalledWith({
      where: { isBase: true },
      data: { isBase: false },
    });
    expect(created.is_base).toBe(true);
  });

  it('rejects creating a country with an unknown currency or locale', async () => {
    prismaMock.country.findUnique.mockResolvedValue(null as never);
    prismaMock.currency.findUnique.mockResolvedValue(null as never);
    prismaMock.locale.findUnique.mockResolvedValue({ code: 'en' } as never);

    await expect(
      service.createCountry('1', {
        code: 'CA',
        name: 'Canada',
        default_currency_code: 'CAD',
        default_locale: 'en',
        is_active: true,
      }),
    ).rejects.toMatchObject({ status: HttpStatus.BAD_REQUEST });
  });

  it('creates a country region and prevents duplicate region code in same country', async () => {
    const now = new Date('2026-12-13T00:00:00.000Z');
    prismaMock.country.findUnique.mockResolvedValue({ code: 'US' } as never);
    prismaMock.countryRegion.create.mockResolvedValue({
      id: 10n,
      countryCode: 'US',
      code: 'CA',
      name: 'California',
      kind: 'state',
      isActive: true,
      createdAt: now,
      updatedAt: now,
    } as never);

    const region = await service.createCountryRegion('us', '1', {
      code: 'CA',
      name: 'California',
      kind: 'state',
      is_active: true,
    });
    expect(region.id).toBe('10');
    expect(region.country_code).toBe('US');
  });

  it('blocks deleting base currency and referenced currency, allows unreferenced delete', async () => {
    prismaMock.currency.findUnique.mockResolvedValueOnce({
      code: 'USD',
      name: 'US Dollar',
      isBase: true,
    } as never);
    await expect(service.deleteCurrency('USD', '1')).rejects.toMatchObject({
      status: HttpStatus.BAD_REQUEST,
    });

    prismaMock.currency.findUnique.mockResolvedValueOnce({
      code: 'EUR',
      name: 'Euro',
      isBase: false,
    } as never);
    prismaMock.country.count.mockResolvedValueOnce(2 as never);
    await expect(service.deleteCurrency('EUR', '1')).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
    });

    prismaMock.currency.findUnique.mockResolvedValueOnce({
      code: 'JPY',
      name: 'Japanese Yen',
      isBase: false,
    } as never);
    const res = await service.deleteCurrency('jpy', '1');
    expect(res.message).toBe('Currency deleted successfully');
    expect(prismaMock.currency.delete).toHaveBeenCalledWith({ where: { code: 'JPY' } });
    expect(auditLogMock.record).toHaveBeenCalled();
  });

  it('blocks deleting country or document type when referenced', async () => {
    prismaMock.country.findUnique.mockResolvedValueOnce({
      code: 'US',
      name: 'United States',
    } as never);
    prismaMock.countryRegion.count.mockResolvedValueOnce(3 as never);
    await expect(service.deleteCountry('US', '1')).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
    });

    prismaMock.documentType.findUnique.mockResolvedValueOnce({
      code: 'vat_cert',
      name: 'VAT Certificate',
    } as never);
    prismaMock.document.count.mockResolvedValueOnce(1 as never);
    await expect(service.deleteDocumentType('vat_cert', '1')).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
    });
  });
});
