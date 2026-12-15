import { jest } from '@jest/globals';
import { type AuthenticatedUser } from '../../common/types/auth-user.type';
import { type PrismaService } from '../../database/prisma.service';
import { PricingService } from './pricing.service';

describe('PricingService', () => {
  const verifiedBuyer: AuthenticatedUser = {
    id: '10',
    email: 'buyer@apex.com',
    fullName: 'Apex Buyer',
    roles: ['b2b_buyer'],
    permissions: ['company:read'],
    sessionId: '1',
  };

  const sampleVariantRow = {
    id: 101n,
    isActive: true,
    taxInclusive: false,
    retailPrice: '160.0000',
    compareAtPrice: null,
    wholesalePrice: '146.0000',
    minOrderQty: '1.000',
    maxOrderQty: null,
    orderIncrement: '1.000',
    listing: {
      status: 'approved',
      visibility: 'public',
      sellsB2c: true,
      sellsB2b: true,
      seller: { verificationStatus: 'approved' },
    },
    unit: { code: 'pcs', allowsFraction: false },
    currency: { code: 'USD', minorUnit: 2 },
    priceTiers: [
      { minQty: '1.000', unitPrice: '146.0000', currencyCode: 'USD' },
      { minQty: '5.000', unitPrice: '137.0000', currencyCode: 'USD' },
    ],
  };

  it('batch-resolves variants for verified B2B buyer and reports VARIANT_NOT_FOUND per missing item', async () => {
    const prisma = {
      company: {
        findUnique: jest
          .fn<() => Promise<unknown>>()
          .mockResolvedValue({ id: 55n, verificationStatus: 'verified' }),
      },
      priceListItem: {
        findMany: jest.fn<() => Promise<unknown[]>>().mockResolvedValue([]),
      },
      listingVariant: {
        findMany: jest.fn<() => Promise<unknown[]>>().mockResolvedValue([sampleVariantRow]),
      },
    } as unknown as PrismaService;

    const service = new PricingService(prisma);
    const result = await service.resolvePrices(
      {
        items: [
          { listing_variant_id: '101', quantity: '5' },
          { listing_variant_id: '999', quantity: '2' },
        ],
      },
      verifiedBuyer,
    );

    expect(result.viewer_tier).toBe('b2b_verified');
    expect(result.items).toHaveLength(2);
    expect(result.items[0]).toMatchObject({
      listing_variant_id: '101',
      purchasable: true,
      pricing_source: 'tier',
      unit_price: '137.00',
      line_subtotal: '685.00',
    });
    expect(result.items[1]).toMatchObject({
      listing_variant_id: '999',
      purchasable: false,
      pricing_source: 'unavailable',
    });
    expect(result.items[1].validation_errors[0]?.code).toBe('VARIANT_NOT_FOUND');
  });

  it('prefers higher-priority active company PriceList contract pricing over generic tiers', async () => {
    const prisma = {
      company: {
        findUnique: jest
          .fn<() => Promise<unknown>>()
          .mockResolvedValue({ id: 55n, verificationStatus: 'verified' }),
      },
      priceListItem: {
        findMany: jest.fn<() => Promise<unknown[]>>().mockResolvedValue([
          {
            listingVariantId: 101n,
            currencyCode: 'USD',
            minQty: '1.000',
            unitPrice: '130.0000',
            priceListBySeller: { id: 1n, priority: 5 },
          },
          {
            listingVariantId: 101n,
            currencyCode: 'USD',
            minQty: '1.000',
            unitPrice: '120.0000',
            priceListBySeller: { id: 2n, priority: 20 },
          },
          {
            listingVariantId: 101n,
            currencyCode: 'USD',
            minQty: '10.000',
            unitPrice: '110.0000',
            priceListBySeller: { id: 2n, priority: 20 },
          },
        ]),
      },
      listingVariant: {
        findMany: jest.fn<() => Promise<unknown[]>>().mockResolvedValue([sampleVariantRow]),
      },
    } as unknown as PrismaService;

    const service = new PricingService(prisma);
    const result = await service.resolvePrices(
      { items: [{ listing_variant_id: '101', quantity: '10' }] },
      verifiedBuyer,
    );

    expect(result.items[0]).toMatchObject({
      purchasable: true,
      channel_applied: 'b2b',
      pricing_source: 'price_list',
      unit_price: '110.00',
      line_subtotal: '1100.00',
      applied_tier: { min_qty: '10', max_qty: null, unit_price: '110.00' },
    });
  });
});
