import { jest } from '@jest/globals';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { PrismaService } from '../../database/prisma.service';
import { SellerPricingService } from './seller-pricing.service';

describe('SellerPricingService', () => {
  const now = new Date('2026-12-13T12:00:00.000Z');

  function createService() {
    const fn = () => jest.fn<(...args: unknown[]) => Promise<unknown>>();
    const tx = {
      priceTier: {
        deleteMany: fn(),
        createMany: fn(),
        findMany: fn(),
      },
      priceListItem: {
        deleteMany: fn(),
        createMany: fn(),
      },
    };
    const prisma = {
      listingVariant: {
        findFirst: fn(),
        findMany: fn(),
      },
      priceTier: {
        findMany: fn(),
      },
      priceList: {
        findUnique: fn(),
        findFirst: fn(),
        findMany: fn(),
        count: fn(),
        create: fn(),
        update: fn(),
        delete: fn(),
      },
      priceListCompany: {
        upsert: fn(),
        deleteMany: fn(),
      },
      currency: { findUnique: fn(), findMany: fn() },
      country: { findUnique: fn(), findMany: fn() },
      company: { findUnique: fn(), findMany: fn() },
      $transaction: jest.fn(async (cb: (client: typeof tx) => Promise<unknown>) => cb(tx)),
    };

    return {
      service: new SellerPricingService(prisma as unknown as PrismaService),
      prisma,
      tx,
    };
  }

  it('rejects price tiers with mismatched currency', async () => {
    const { service, prisma } = createService();
    prisma.listingVariant.findFirst.mockResolvedValue({
      id: 10n,
      currencyCode: 'USD',
      currency: { code: 'USD', minorUnit: 2 },
      unit: { code: 'pcs', allowsFraction: false },
    });

    await expect(
      service.replacePriceTiers('5', '10', {
        tiers: [{ min_qty: '10', unit_price: '99.00', currency_code: 'EUR' }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects price tiers that are not strictly ascending by min_qty', async () => {
    const { service, prisma } = createService();
    prisma.listingVariant.findFirst.mockResolvedValue({
      id: 10n,
      currencyCode: 'USD',
      currency: { code: 'USD', minorUnit: 2 },
      unit: { code: 'pcs', allowsFraction: false },
    });

    await expect(
      service.replacePriceTiers('5', '10', {
        tiers: [
          { min_qty: '50', unit_price: '90.00' },
          { min_qty: '10', unit_price: '100.00' },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('replaces price tiers atomically inside a transaction', async () => {
    const { service, prisma, tx } = createService();
    prisma.listingVariant.findFirst.mockResolvedValue({
      id: 10n,
      currencyCode: 'USD',
      currency: { code: 'USD', minorUnit: 2 },
      unit: { code: 'pcs', allowsFraction: false },
    });
    tx.priceTier.findMany.mockResolvedValue([
      {
        id: 1n,
        listingVariantId: 10n,
        currencyCode: 'USD',
        minQty: new Prisma.Decimal('10'),
        unitPrice: new Prisma.Decimal('120'),
        createdAt: now,
      },
      {
        id: 2n,
        listingVariantId: 10n,
        currencyCode: 'USD',
        minQty: new Prisma.Decimal('50'),
        unitPrice: new Prisma.Decimal('105.5'),
        createdAt: now,
      },
    ]);

    const result = await service.replacePriceTiers('5', '10', {
      tiers: [
        { min_qty: '10', unit_price: '120.00' },
        { min_qty: '50', unit_price: '105.50' },
      ],
    });

    expect(tx.priceTier.deleteMany).toHaveBeenCalledWith({ where: { listingVariantId: 10n } });
    expect(tx.priceTier.createMany).toHaveBeenCalledTimes(1);
    expect(result).toHaveLength(2);
    expect(result[0].unit_price).toBe('120.00');
    expect(result[1].unit_price).toBe('105.50');
  });

  it('rejects duplicate price list name for the same seller', async () => {
    const { service, prisma } = createService();
    prisma.priceList.findUnique.mockResolvedValue({ id: 99n });
    prisma.currency.findUnique.mockResolvedValue({ code: 'USD', isActive: true });

    await expect(
      service.createPriceList('5', {
        name: 'VIP Buyers',
        currency_code: 'USD',
        priority: 10,
        is_active: true,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects price list items referencing a variant owned by another seller', async () => {
    const { service, prisma } = createService();
    prisma.priceList.findFirst.mockResolvedValue({
      id: 7n,
      currencyCode: 'USD',
      currency: { minorUnit: 2 },
    });
    prisma.listingVariant.findMany.mockResolvedValue([]);

    await expect(
      service.replacePriceListItems('5', '7', {
        items: [{ listing_variant_id: '999', min_qty: '10', unit_price: '50.00' }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects price list items with currency mismatch', async () => {
    const { service, prisma } = createService();
    prisma.priceList.findFirst.mockResolvedValue({
      id: 7n,
      currencyCode: 'USD',
      currency: { minorUnit: 2 },
    });
    prisma.listingVariant.findMany.mockResolvedValue([
      { id: 10n, sku: 'SKU-1', unitCode: 'pcs', unit: { allowsFraction: false } },
    ]);

    await expect(
      service.replacePriceListItems('5', '7', {
        items: [
          {
            listing_variant_id: '10',
            min_qty: '10',
            unit_price: '50.00',
            currency_code: 'GBP',
          },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
