import { describe, expect, it, jest } from '@jest/globals';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { PrismaService } from '../../database/prisma.service';
import { SellerPromotionsService } from './seller-promotions.service';

describe('SellerPromotionsService', () => {
  const now = new Date('2026-12-13T10:00:00.000Z');

  const createMockPrisma = () => {
    const tx = {
      promotionTarget: {
        deleteMany: jest.fn<() => Promise<{ count: number }>>().mockResolvedValue({ count: 0 }),
        createMany: jest.fn<() => Promise<{ count: number }>>().mockResolvedValue({ count: 1 }),
      },
    };

    const mock = {
      promotion: {
        findMany: jest.fn<() => Promise<unknown[]>>(),
        findFirst: jest.fn<() => Promise<unknown>>(),
        count: jest.fn<() => Promise<number>>(),
        create: jest.fn<() => Promise<unknown>>(),
        update: jest.fn<() => Promise<unknown>>(),
        delete: jest.fn<() => Promise<unknown>>(),
      },
      currency: {
        findUnique: jest.fn<() => Promise<unknown>>(),
        findMany: jest.fn<() => Promise<unknown[]>>(),
      },
      country: {
        findUnique: jest.fn<() => Promise<unknown>>(),
        findMany: jest.fn<() => Promise<unknown[]>>(),
      },
      listing: {
        findMany: jest.fn<() => Promise<unknown[]>>(),
      },
      product: {
        findMany: jest.fn<() => Promise<unknown[]>>(),
      },
      category: {
        findMany: jest.fn<() => Promise<unknown[]>>(),
      },
      $transaction: jest
        .fn<(cb: (client: typeof tx) => Promise<unknown>) => Promise<unknown>>()
        .mockImplementation((cb) => cb(tx)),
      __tx: tx,
    };

    return mock;
  };

  it('creates a fixed promotion with minor-unit validation', async () => {
    const prisma = createMockPrisma();
    prisma.promotion.findFirst.mockResolvedValueOnce(null);
    prisma.currency.findUnique.mockResolvedValueOnce({ code: 'USD', minorUnit: 2, isActive: true });
    prisma.promotion.create.mockResolvedValueOnce({
      id: 10n,
      sellerId: 1n,
      name: 'Holiday $10 Off',
      code: 'HOLIDAY10',
      type: 'fixed',
      value: new Prisma.Decimal('10.00'),
      channel: 'b2c',
      currencyCode: 'USD',
      countryCode: null,
      minOrderAmount: new Prisma.Decimal('50.00'),
      maxDiscountAmount: null,
      usageLimit: 100,
      usageLimitPerUser: 1,
      isStackable: false,
      startsAt: now,
      endsAt: null,
      isActive: true,
      targets: [],
      createdAt: now,
      updatedAt: now,
    });

    const service = new SellerPromotionsService(prisma as unknown as PrismaService);
    const result = await service.createPromotion('1', '5', {
      name: 'Holiday $10 Off',
      code: 'HOLIDAY10',
      type: 'fixed',
      value: '10.00',
      channel: 'b2c',
      currency_code: 'USD',
      min_order_amount: '50.00',
      usage_limit: 100,
      usage_limit_per_user: 1,
      is_stackable: false,
      is_active: true,
    });

    expect(result.id).toBe('10');
    expect(result.code).toBe('HOLIDAY10');
    expect(result.value).toBe('10');
    expect(result.currency_code).toBe('USD');
  });

  it('rejects duplicate promotion code with ConflictException', async () => {
    const prisma = createMockPrisma();
    prisma.promotion.findFirst.mockResolvedValueOnce({ id: 99n });

    const service = new SellerPromotionsService(prisma as unknown as PrismaService);
    await expect(
      service.createPromotion('1', '5', {
        name: 'Duplicate',
        code: 'SUMMER15',
        type: 'percent',
        value: '15',
        channel: 'all',
        min_order_amount: '0',
        is_stackable: false,
        is_active: true,
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects fixed value exceeding currency minor_unit scale', async () => {
    const prisma = createMockPrisma();
    prisma.promotion.findFirst.mockResolvedValueOnce(null);
    prisma.currency.findUnique.mockResolvedValueOnce({ code: 'JPY', minorUnit: 0, isActive: true });

    const service = new SellerPromotionsService(prisma as unknown as PrismaService);
    await expect(
      service.createPromotion('1', '5', {
        name: 'Yen Off',
        type: 'fixed',
        value: '100.5',
        channel: 'all',
        currency_code: 'JPY',
        min_order_amount: '0',
        is_stackable: false,
        is_active: true,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects listing targets belonging to another seller', async () => {
    const prisma = createMockPrisma();
    prisma.promotion.findFirst.mockResolvedValueOnce({ id: 10n });
    prisma.listing.findMany.mockResolvedValueOnce([]);

    const service = new SellerPromotionsService(prisma as unknown as PrismaService);
    await expect(
      service.replaceTargets('1', '10', {
        targets: [{ listing_id: '77' }],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('replaces promotion targets atomically when valid', async () => {
    const prisma = createMockPrisma();
    prisma.promotion.findFirst.mockResolvedValueOnce({ id: 10n }).mockResolvedValueOnce({
      id: 10n,
      sellerId: 1n,
      name: 'Flash Promo',
      code: 'FLASH',
      type: 'percent',
      value: new Prisma.Decimal('20'),
      channel: 'all',
      currencyCode: null,
      countryCode: null,
      minOrderAmount: new Prisma.Decimal('0'),
      maxDiscountAmount: null,
      usageLimit: null,
      usageLimitPerUser: null,
      isStackable: false,
      startsAt: now,
      endsAt: null,
      isActive: true,
      targets: [
        {
          id: 1n,
          promotionId: 10n,
          listingId: 5n,
          productId: null,
          categoryId: null,
          listing: { id: 5n, product: { name: 'Cotton T-Shirt' } },
          product: null,
          category: null,
          createdAt: now,
        },
      ],
      createdAt: now,
      updatedAt: now,
    });
    prisma.listing.findMany.mockResolvedValueOnce([{ id: 5n }]);

    const service = new SellerPromotionsService(prisma as unknown as PrismaService);
    const targets = await service.replaceTargets('1', '10', {
      targets: [{ listing_id: '5' }],
    });

    expect(prisma.__tx.promotionTarget.deleteMany).toHaveBeenCalledTimes(1);
    expect(prisma.__tx.promotionTarget.createMany).toHaveBeenCalledTimes(1);
    expect(targets).toHaveLength(1);
    expect(targets[0].target_type).toBe('listing');
    expect(targets[0].listing_name).toBe('Cotton T-Shirt');
  });

  it('throws NotFoundException when updating a missing promotion', async () => {
    const prisma = createMockPrisma();
    prisma.promotion.findFirst.mockResolvedValueOnce(null);

    const service = new SellerPromotionsService(prisma as unknown as PrismaService);
    await expect(service.updatePromotion('1', '999', { is_active: false })).rejects.toThrow(
      NotFoundException,
    );
  });
});
