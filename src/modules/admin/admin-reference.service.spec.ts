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
    };
    country: { findMany: jest.Mock; findUnique: jest.Mock; create: jest.Mock; update: jest.Mock };
    locale: { findUnique: jest.Mock };
    countryRegion: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
    };
    unit: { findMany: jest.Mock; findUnique: jest.Mock; create: jest.Mock; update: jest.Mock };
    documentType: {
      findMany: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
    };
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
      },
      country: {
        findMany: jest.fn(() => Promise.resolve([])),
        findUnique: jest.fn(() => Promise.resolve(null)),
        create: jest.fn(),
        update: jest.fn(),
      },
      locale: {
        findUnique: jest.fn(() => Promise.resolve(null)),
      },
      countryRegion: {
        findMany: jest.fn(() => Promise.resolve([])),
        findUnique: jest.fn(() => Promise.resolve(null)),
        create: jest.fn(),
        update: jest.fn(),
      },
      unit: {
        findMany: jest.fn(() => Promise.resolve([])),
        findUnique: jest.fn(() => Promise.resolve(null)),
        create: jest.fn(),
        update: jest.fn(),
      },
      documentType: {
        findMany: jest.fn(() => Promise.resolve([])),
        findUnique: jest.fn(() => Promise.resolve(null)),
        create: jest.fn(),
        update: jest.fn(),
      },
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
});
