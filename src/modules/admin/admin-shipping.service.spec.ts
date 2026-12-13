import { jest } from '@jest/globals';
import { Prisma } from '@prisma/client';
import { AdminShippingService } from './admin-shipping.service';

describe('AdminShippingService', () => {
  const now = new Date('2026-12-13T00:00:00.000Z');

  function makeService() {
    const prismaMock = {
      carrier: {
        findUnique: jest.fn(),
        create: jest.fn(),
        delete: jest.fn(),
      },
      shippingZone: { findUnique: jest.fn() },
      shippingMethod: { findFirst: jest.fn() },
      currency: { findUnique: jest.fn() },
      shippingRate: {
        findUnique: jest.fn(),
        create: jest.fn(),
      },
    };
    const auditLog = { record: jest.fn(() => Promise.resolve()) };
    const service = new AdminShippingService(prismaMock as never, auditLog as never);
    return { service, prismaMock, auditLog };
  }

  it('creates a global carrier and logs audit record', async () => {
    const { service, prismaMock, auditLog } = makeService();
    prismaMock.carrier.findUnique.mockResolvedValue(null as never);
    prismaMock.carrier.create.mockResolvedValue({
      id: 1n,
      code: 'dhl_express',
      name: 'DHL Express',
      trackingUrlTemplate: 'https://www.dhl.com/track?id={tracking_number}',
      isActive: true,
      createdAt: now,
      updatedAt: now,
      _count: { shippingMethods: 0 },
    } as never);

    const res = await service.createCarrier('1', {
      code: 'dhl_express',
      name: 'DHL Express',
      tracking_url_template: 'https://www.dhl.com/track?id={tracking_number}',
      is_active: true,
    });

    expect(res.code).toBe('dhl_express');
    expect(auditLog.record).toHaveBeenCalledTimes(1);
  });

  it('blocks deleting a carrier assigned to shipping methods', async () => {
    const { service, prismaMock } = makeService();
    prismaMock.carrier.findUnique.mockResolvedValue({
      id: 1n,
      code: 'dhl_express',
      name: 'DHL Express',
      _count: { shippingMethods: 2 },
    } as never);

    await expect(service.deleteCarrier('1', '1')).rejects.toThrow(
      'Cannot delete carrier assigned to shipping methods',
    );
  });

  it('creates a shipping rate for platform method and zone', async () => {
    const { service, prismaMock, auditLog } = makeService();
    prismaMock.shippingMethod.findFirst.mockResolvedValue({ id: 2n, name: 'Air Express' } as never);
    prismaMock.shippingZone.findUnique.mockResolvedValue({ id: 3n, name: 'EU Zone' } as never);
    prismaMock.currency.findUnique.mockResolvedValue({ code: 'USD' } as never);
    prismaMock.shippingRate.findUnique.mockResolvedValue(null as never);
    prismaMock.shippingRate.create.mockResolvedValue({
      id: 9n,
      shippingMethodId: 2n,
      zoneId: 3n,
      currencyCode: 'USD',
      baseFee: new Prisma.Decimal('15.0000'),
      feePerKg: new Prisma.Decimal('2.5000'),
      freeShippingMinAmount: new Prisma.Decimal('200.0000'),
      minDays: 1,
      maxDays: 3,
      createdAt: now,
      shippingMethod: { name: 'Air Express' },
      zone: { name: 'EU Zone' },
    } as never);

    const res = await service.createRate('1', {
      shipping_method_id: '2',
      zone_id: '3',
      currency_code: 'USD',
      base_fee: 15,
      fee_per_kg: 2.5,
      free_shipping_min_amount: 200,
      min_days: 1,
      max_days: 3,
    });

    expect(res.id).toBe('9');
    expect(res.base_fee).toBe('15');
    expect(auditLog.record).toHaveBeenCalledTimes(1);
  });
});
