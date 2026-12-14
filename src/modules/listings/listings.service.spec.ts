import { jest } from '@jest/globals';
import { HttpStatus } from '@nestjs/common';
import { type AppConfigService } from '../../common/config/app-config.service';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { type PrismaService } from '../../database/prisma.service';
import { ListingsService } from './listings.service';

describe('ListingsService', () => {
  const config = {
    apiPrefix: 'api/v1',
    documentMaxFileBytes: 5 * 1024 * 1024,
  } as AppConfigService;

  const basePayload = {
    category_id: '1',
    tax_category_code: 'standard',
    name: 'Safety Helmet',
    attributes: [],
    sells_b2c: true,
    sells_b2b: true,
    visibility: 'public' as const,
    dispatch_days: 1,
    submit_for_review: true,
    variants: [
      {
        name: 'Yellow / Standard',
        sku: 'HLM-001',
        unit_code: 'pcs',
        currency_code: 'USD',
        retail_price: '160.00',
        wholesale_price: '146.00',
        tax_inclusive: false,
        b2c_min_order_qty: '1',
        b2c_order_increment: '1',
        b2b_min_order_qty: '1',
        b2b_order_increment: '1',
        track_inventory: true,
        is_active: true,
        attributes: [],
        price_tiers: [
          { min_qty: '1', unit_price: '146.00' },
          { min_qty: '5', unit_price: '137.00' },
        ],
      },
    ],
  };

  it('rejects submit_for_review when seller store is not approved (403 FORBIDDEN)', async () => {
    const prisma = {
      seller: {
        findUnique: jest.fn<() => Promise<unknown>>().mockResolvedValue({
          id: 10n,
          verificationStatus: 'pending',
          countryCode: 'BD',
        }),
      },
    } as unknown as PrismaService;

    const service = new ListingsService(prisma, config);
    try {
      await service.createSellerProduct('10', '1', basePayload);
      fail('Expected FORBIDDEN');
    } catch (error) {
      expect(error).toBeInstanceOf(AppException);
      expect((error as AppException).getStatus()).toBe(HttpStatus.FORBIDDEN);
      expect((error as AppException).code).toBe(ErrorCode.FORBIDDEN);
    }
  });

  it('rejects duplicate or below-MOQ price tiers in replaceVariantPriceTiers', async () => {
    const prisma = {
      listingVariant: {
        findFirst: jest.fn<() => Promise<unknown>>().mockResolvedValue({
          id: 101n,
          currencyCode: 'USD',
          b2bMinOrderQty: '5.000',
          unit: { allowsFraction: false },
          currency: { minorUnit: 2 },
        }),
      },
    } as unknown as PrismaService;

    const service = new ListingsService(prisma, config);

    await expect(
      service.replaceVariantPriceTiers('10', '1', '101', '1', [
        { min_qty: '2', unit_price: '146.00' },
      ]),
    ).rejects.toMatchObject({ code: ErrorCode.BAD_REQUEST });

    await expect(
      service.replaceVariantPriceTiers('10', '1', '101', '1', [
        { min_qty: '5', unit_price: '146.00' },
        { min_qty: '5', unit_price: '140.00' },
      ]),
    ).rejects.toMatchObject({ code: ErrorCode.BAD_REQUEST });
  });

  it('replaces price tiers and returns computed ranges (1-4, 5-19, >=20)', async () => {
    const tx = {
      priceTier: {
        deleteMany: jest.fn<() => Promise<unknown>>().mockResolvedValue({ count: 0 }),
        createMany: jest.fn<() => Promise<unknown>>().mockResolvedValue({ count: 3 }),
        findMany: jest.fn<() => Promise<unknown[]>>().mockResolvedValue([
          { minQty: '1.000', unitPrice: '146.0000', currencyCode: 'USD' },
          { minQty: '5.000', unitPrice: '137.0000', currencyCode: 'USD' },
          { minQty: '20.000', unitPrice: '128.0000', currencyCode: 'USD' },
        ]),
      },
    };

    const prisma = {
      listingVariant: {
        findFirst: jest.fn<() => Promise<unknown>>().mockResolvedValue({
          id: 101n,
          currencyCode: 'USD',
          b2bMinOrderQty: '1.000',
          unit: { allowsFraction: false },
          currency: { minorUnit: 2 },
        }),
      },
      $transaction: jest.fn((cb: (client: typeof tx) => Promise<unknown>) => cb(tx)),
    } as unknown as PrismaService;

    const service = new ListingsService(prisma, config);
    const ranges = await service.replaceVariantPriceTiers('10', '1', '101', '1', [
      { min_qty: '20', unit_price: '128.00' },
      { min_qty: '1', unit_price: '146.00' },
      { min_qty: '5', unit_price: '137.00' },
    ]);

    expect(ranges).toEqual([
      {
        min_qty: '1',
        max_qty: '4',
        upper_bound_exclusive: null,
        unit_price: '146.00',
        currency_code: 'USD',
      },
      {
        min_qty: '5',
        max_qty: '19',
        upper_bound_exclusive: null,
        unit_price: '137.00',
        currency_code: 'USD',
      },
      {
        min_qty: '20',
        max_qty: null,
        upper_bound_exclusive: null,
        unit_price: '128.00',
        currency_code: 'USD',
      },
    ]);
  });

  it('prevents setting on_hand stock lower than currently reserved quantity', async () => {
    const tx = {
      warehouse: {
        findFirst: jest.fn<() => Promise<unknown>>().mockResolvedValue({ id: 5n, sellerId: 10n }),
      },
      inventoryLevel: {
        findUnique: jest.fn<() => Promise<unknown>>().mockResolvedValue({
          id: 1n,
          onHand: '20.000',
          reserved: '10.000',
        }),
        upsert: jest.fn(),
      },
    };

    const prisma = {
      listingVariant: {
        findFirst: jest.fn<() => Promise<unknown>>().mockResolvedValue({
          id: 101n,
          unit: { allowsFraction: false },
          listing: {
            seller: {
              id: 10n,
              addressLine1: '10 Rd',
              city: 'Dhaka',
              countryCode: 'BD',
              phone: null,
            },
          },
        }),
      },
      $transaction: jest.fn((cb: (client: typeof tx) => Promise<unknown>) => cb(tx)),
    } as unknown as PrismaService;

    const service = new ListingsService(prisma, config);
    await expect(
      service.updateVariantStock('10', '1', '101', '1', { on_hand: '5' }),
    ).rejects.toMatchObject({ code: ErrorCode.BAD_REQUEST });
    expect(tx.inventoryLevel.upsert).not.toHaveBeenCalled();
  });
});
