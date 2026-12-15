import {
  computePriceTierRanges,
  resolveVariantPrice,
  type VariantPricingInput,
} from './pricing.calculator';

describe('pricing.calculator', () => {
  const hybridVariant: VariantPricingInput = {
    listingVariantId: '101',
    listingStatus: 'active',
    listingVisibility: 'public',
    sellsB2c: true,
    sellsB2b: true,
    sellerVerificationStatus: 'approved',
    variantIsActive: true,
    unitCode: 'pcs',
    allowsFraction: false,
    currencyCode: 'USD',
    currencyMinorUnit: 2,
    taxInclusive: false,
    retailPrice: '160.0000',
    compareAtPrice: '200.0000',
    wholesalePrice: '146.0000',
    b2cMinOrderQty: '1.000',
    b2cMaxOrderQty: '10.000',
    b2cOrderIncrement: '1.000',
    b2bMinOrderQty: '1.000',
    b2bMaxOrderQty: null,
    b2bOrderIncrement: '1.000',
    priceTiers: [
      { minQty: '20.000', unitPrice: '128.0000', currencyCode: 'USD' },
      { minQty: '1.000', unitPrice: '146.0000', currencyCode: 'USD' },
      { minQty: '5.000', unitPrice: '137.0000', currencyCode: 'USD' },
    ],
  };

  it('computes 1-4, 5-19, and open-ended >=20 discrete price tier ranges', () => {
    const ranges = computePriceTierRanges(hybridVariant.priceTiers, false, 2);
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

  it('resolves retail price and hides B2B tiers for guests and retail customers', () => {
    const resolved = resolveVariantPrice(hybridVariant, '3', {
      isAuthenticated: false,
      isVerifiedB2bBuyer: false,
    });

    expect(resolved.purchasable).toBe(true);
    expect(resolved.channel_applied).toBe('b2c');
    expect(resolved.pricing_source).toBe('retail');
    expect(b2bVisible(resolved)).toBe(false);
    expect(resolved.unit_price).toBe('160.00');
    expect(resolved.compare_at_price).toBe('200.00');
    expect(resolved.discount_percent).toBe(20);
    expect(resolved.line_subtotal).toBe('480.00');
    expect(resolved.price_tiers).toEqual([]);
  });

  it('resolves matching B2B quantity tier, next_tier, and exact subtotal for verified B2B buyers', () => {
    const tier2 = resolveVariantPrice(hybridVariant, '7', {
      isAuthenticated: true,
      isVerifiedB2bBuyer: true,
    });

    expect(tier2.purchasable).toBe(true);
    expect(tier2.channel_applied).toBe('b2b');
    expect(tier2.pricing_source).toBe('tier');
    expect(tier2.b2b_pricing_visible).toBe(true);
    expect(tier2.unit_price).toBe('137.00');
    expect(tier2.line_subtotal).toBe('959.00');
    expect(tier2.applied_tier).toMatchObject({ min_qty: '5', max_qty: '19', unit_price: '137.00' });
    expect(tier2.next_tier).toMatchObject({ min_qty: '20', max_qty: null, unit_price: '128.00' });
    expect(tier2.price_tiers).toHaveLength(3);

    const tier3 = resolveVariantPrice(hybridVariant, '25', {
      isAuthenticated: true,
      isVerifiedB2bBuyer: true,
    });
    expect(tier3.unit_price).toBe('128.00');
    expect(tier3.line_subtotal).toBe('3200.00');
    expect(tier3.next_tier).toBeNull();
  });

  it('blocks b2b_only listings for guests and unverified B2B buyers', () => {
    const b2bOnly: VariantPricingInput = {
      ...hybridVariant,
      listingVisibility: 'b2b_only',
      sellsB2c: false,
      retailPrice: null,
    };

    const unverified = resolveVariantPrice(b2bOnly, '5', {
      isAuthenticated: true,
      isVerifiedB2bBuyer: false,
    });

    expect(unverified.purchasable).toBe(false);
    expect(unverified.price_visible).toBe(false);
    expect(unverified.unit_price).toBeNull();
    expect(unverified.validation_errors[0]?.code).toBe('B2B_VERIFICATION_REQUIRED');
  });

  it('validates MOQ, order increment, and non-fractional UOM rules', () => {
    const moqVariant: VariantPricingInput = {
      ...hybridVariant,
      b2bMinOrderQty: '10.000',
      b2bOrderIncrement: '5.000',
    };

    const belowMoq = resolveVariantPrice(moqVariant, '5', {
      isAuthenticated: true,
      isVerifiedB2bBuyer: true,
    });
    expect(belowMoq.purchasable).toBe(false);
    expect(belowMoq.validation_errors.map((e) => e.code)).toContain('BELOW_MOQ');

    const badStep = resolveVariantPrice(moqVariant, '12', {
      isAuthenticated: true,
      isVerifiedB2bBuyer: true,
    });
    expect(badStep.purchasable).toBe(false);
    expect(badStep.validation_errors.map((e) => e.code)).toContain('INVALID_INCREMENT');

    const fractional = resolveVariantPrice(moqVariant, '10.5', {
      isAuthenticated: true,
      isVerifiedB2bBuyer: true,
    });
    expect(fractional.purchasable).toBe(false);
    expect(fractional.validation_errors.map((e) => e.code)).toContain('FRACTION_NOT_ALLOWED');
  });

  it('attaches FX converted estimate when target currency rate is supplied', () => {
    const resolved = resolveVariantPrice(
      hybridVariant,
      '5',
      { isAuthenticated: true, isVerifiedB2bBuyer: true },
      {
        baseCurrencyCode: 'USD',
        quoteCurrencyCode: 'BDT',
        quoteMinorUnit: 2,
        rate: '120.5000000000',
        effectiveAt: '2026-12-14T00:00:00.000Z',
      },
    );

    expect(resolved.currency_code).toBe('USD');
    expect(resolved.unit_price).toBe('137.00');
    expect(resolved.line_subtotal).toBe('685.00');
    expect(resolved.converted_estimate).toEqual({
      currency_code: 'BDT',
      unit_price: '16508.50',
      line_subtotal: '82542.50',
      exchange_rate: '120.5000000000',
      effective_at: '2026-12-14T00:00:00.000Z',
      is_estimate: true,
    });
  });
});

function b2bVisible(r: { b2b_pricing_visible: boolean }): boolean {
  return r.b2b_pricing_visible;
}
