import { jest } from '@jest/globals';
import { HttpStatus } from '@nestjs/common';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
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

  it('batch-resolves variants for verified B2B buyer and reports VARIANT_NOT_FOUND per missing item', async () => {
    const prisma = {
      company: {
        findUnique: jest
          .fn<() => Promise<unknown>>()
          .mockResolvedValue({ verificationStatus: 'verified' }),
      },
      listingVariant: {
        findMany: jest.fn<() => Promise<unknown[]>>().mockResolvedValue([
          {
            id: 101n,
            isActive: true,
            taxInclusive: false,
            retailPrice: '160.0000',
            compareAtPrice: null,
            wholesalePrice: '146.0000',
            b2cMinOrderQty: '1.000',
            b2cMaxOrderQty: null,
            b2cOrderIncrement: '1.000',
            b2bMinOrderQty: '1.000',
            b2bMaxOrderQty: null,
            b2bOrderIncrement: '1.000',
            listing: {
              status: 'active',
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
          },
        ]),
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

  it('rejects creating exchange rate when currency is inactive or missing', async () => {
    const prisma = {
      currency: {
        findMany: jest.fn<() => Promise<unknown[]>>().mockResolvedValue([{ code: 'USD' }]),
      },
    } as unknown as PrismaService;

    const service = new PricingService(prisma);
    try {
      await service.createExchangeRate('1', {
        base_currency_code: 'USD',
        quote_currency_code: 'EUR',
        rate: '0.920000',
      });
      fail('Expected BAD_REQUEST');
    } catch (error) {
      expect(error).toBeInstanceOf(AppException);
      expect((error as AppException).getStatus()).toBe(HttpStatus.BAD_REQUEST);
      expect((error as AppException).code).toBe(ErrorCode.BAD_REQUEST);
    }
  });
});
