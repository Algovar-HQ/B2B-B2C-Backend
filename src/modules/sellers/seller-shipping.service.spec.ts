import { jest } from '@jest/globals';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { PrismaService } from '../../database/prisma.service';
import { SellerShippingService } from './seller-shipping.service';

describe('SellerShippingService', () => {
  const now = new Date('2026-12-13T12:00:00.000Z');

  function createService() {
    const fn = () => jest.fn<(...args: unknown[]) => Promise<unknown>>();
    const tx = {
      shippingMethodCountry: { deleteMany: fn(), createMany: fn() },
      shippingRate: { deleteMany: fn(), createMany: fn() },
    };
    const prisma = {
      carrier: { findUnique: fn(), findMany: fn() },
      shippingZone: { findMany: fn() },
      country: { findMany: fn() },
      currency: { findMany: fn() },
      shippingMethod: { findFirst: fn(), findMany: fn(), count: fn(), create: fn(), update: fn() },
      $transaction: jest.fn(async (cb: (client: typeof tx) => Promise<unknown>) => cb(tx)),
    };
    return {
      service: new SellerShippingService(prisma as unknown as PrismaService),
      prisma,
      tx,
    };
  }

  it('rejects creating a shipping method with an inactive carrier', async () => {
    const { service, prisma } = createService();
    prisma.carrier.findUnique.mockResolvedValue({ id: 2n, isActive: false });

    await expect(
      service.createMethod('5', {
        carrier_id: '2',
        name: 'Slow Express',
        type: 'courier',
        supports_cod: true,
        is_active: true,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects replacing countries for a method belonging to another seller', async () => {
    const { service, prisma } = createService();
    prisma.shippingMethod.findFirst.mockResolvedValue(null);

    await expect(
      service.replaceCountries('5', '999', {
        countries: [{ country_code: 'US', is_active: true }],
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects shipping rates exceeding currency minor-unit scale', async () => {
    const { service, prisma } = createService();
    prisma.shippingMethod.findFirst.mockResolvedValue({ id: 10n });
    prisma.shippingZone.findMany.mockResolvedValue([{ id: 1n }]);
    prisma.currency.findMany.mockResolvedValue([{ code: 'JPY', minorUnit: 0 }]);

    await expect(
      service.replaceRates('5', '10', {
        rates: [
          {
            zone_id: '1',
            currency_code: 'JPY',
            base_fee: '500.5',
            fee_per_kg: '0',
            min_days: 2,
            max_days: 4,
          },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('replaces shipping rates atomically inside a transaction', async () => {
    const { service, prisma, tx } = createService();
    prisma.shippingMethod.findFirst.mockResolvedValue({
      id: 10n,
      sellerId: 5n,
      carrierId: 1n,
      carrier: { id: 1n, name: 'DHL Express' },
      name: 'Seller DHL',
      type: 'courier',
      supportsCod: false,
      isActive: true,
      createdAt: now,
      updatedAt: now,
      countries: [],
      rates: [
        {
          id: 77n,
          zoneId: 1n,
          zone: { id: 1n, name: 'North America' },
          currencyCode: 'USD',
          baseFee: new Prisma.Decimal('15'),
          feePerKg: new Prisma.Decimal('2.5'),
          freeShippingMinAmount: new Prisma.Decimal('200'),
          minDays: 2,
          maxDays: 5,
        },
      ],
    });
    prisma.shippingZone.findMany.mockResolvedValue([{ id: 1n }]);
    prisma.currency.findMany.mockResolvedValue([{ code: 'USD', minorUnit: 2 }]);

    const rates = await service.replaceRates('5', '10', {
      rates: [
        {
          zone_id: '1',
          currency_code: 'USD',
          base_fee: '15.00',
          fee_per_kg: '2.50',
          free_shipping_min_amount: '200.00',
          min_days: 2,
          max_days: 5,
        },
      ],
    });

    expect(tx.shippingRate.deleteMany).toHaveBeenCalledWith({ where: { shippingMethodId: 10n } });
    expect(tx.shippingRate.createMany).toHaveBeenCalledTimes(1);
    expect(rates).toHaveLength(1);
    expect(rates[0].base_fee).toBe('15');
  });
});
