export type PricingChannel = 'b2c' | 'b2b';

export type PricingSource = 'price_list' | 'tier' | 'wholesale' | 'retail' | 'unavailable';

export interface PricingValidationError {
  code:
    | 'VARIANT_NOT_FOUND'
    | 'LISTING_UNAVAILABLE'
    | 'B2B_VERIFICATION_REQUIRED'
    | 'CHANNEL_UNAVAILABLE'
    | 'PRICE_UNAVAILABLE'
    | 'FRACTION_NOT_ALLOWED'
    | 'INVALID_QUANTITY'
    | 'BELOW_MOQ'
    | 'EXCEEDS_MAX_ORDER_QTY'
    | 'INVALID_INCREMENT';
  message: string;
}

export interface RawPriceTierInput {
  minQty: string;
  unitPrice: string;
  currencyCode: string;
}

export interface PriceTierRangeOutput {
  min_qty: string;
  max_qty: string | null;
  upper_bound_exclusive: string | null;
  unit_price: string;
  currency_code: string;
}

export interface ConvertedEstimateOutput {
  currency_code: string;
  unit_price: string;
  line_subtotal: string;
  exchange_rate: string;
  effective_at: string;
  is_estimate: true;
}

export interface ResolvedVariantPrice {
  listing_variant_id: string;
  quantity: string;
  purchasable: boolean;
  price_visible: boolean;
  b2b_pricing_visible: boolean;
  channel_applied: PricingChannel | null;
  pricing_source: PricingSource;
  currency_code: string;
  unit_price: string | null;
  compare_at_price: string | null;
  discount_percent: number | null;
  line_subtotal: string | null;
  tax_inclusive: boolean;
  unit_code: string;
  min_order_qty: string | null;
  max_order_qty: string | null;
  order_increment: string | null;
  applied_tier: PriceTierRangeOutput | null;
  next_tier: PriceTierRangeOutput | null;
  price_tiers: PriceTierRangeOutput[];
  validation_errors: PricingValidationError[];
  converted_estimate: ConvertedEstimateOutput | null;
}

export interface VariantPricingInput {
  listingVariantId: string;
  listingStatus: string;
  listingVisibility: string;
  sellsB2c: boolean;
  sellsB2b: boolean;
  sellerVerificationStatus: string;
  variantIsActive: boolean;
  unitCode: string;
  allowsFraction: boolean;
  currencyCode: string;
  currencyMinorUnit: number;
  taxInclusive: boolean;
  retailPrice: string | null;
  compareAtPrice: string | null;
  wholesalePrice: string | null;
  b2cMinOrderQty: string;
  b2cMaxOrderQty: string | null;
  b2cOrderIncrement: string;
  b2bMinOrderQty: string;
  b2bMaxOrderQty: string | null;
  b2bOrderIncrement: string;
  priceTiers: RawPriceTierInput[];
  priceListTiers?: RawPriceTierInput[];
}

export interface ViewerPricingContext {
  isAuthenticated: boolean;
  isVerifiedB2bBuyer: boolean;
  preferredChannel?: PricingChannel;
}

export interface ExchangeRateSnapshot {
  baseCurrencyCode: string;
  quoteCurrencyCode: string;
  quoteMinorUnit: number;
  rate: string;
  effectiveAt: string;
}

const QTY_SCALE = 3;
const PRICE_SCALE = 4;
const RATE_SCALE = 10;

export function parseDecimalToScaled(raw: string, scale: number): bigint {
  const trimmed = raw.trim();
  if (!/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
    throw new Error(`Invalid decimal value: "${raw}"`);
  }
  const negative = trimmed.startsWith('-');
  const unsigned = negative ? trimmed.slice(1) : trimmed;
  const [intPart, fracPart = ''] = unsigned.split('.');
  const paddedFrac = fracPart.slice(0, scale).padEnd(scale, '0');
  const scaled = BigInt(`${intPart}${paddedFrac}`);
  return negative ? -scaled : scaled;
}

export function formatScaled(value: bigint, scale: number, trimTrailingZeros = false): string {
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const divisor = 10n ** BigInt(scale);
  const intPart = abs / divisor;
  if (scale === 0) {
    return `${negative ? '-' : ''}${intPart.toString()}`;
  }
  const fracRaw = (abs % divisor).toString().padStart(scale, '0');
  const fracPart = trimTrailingZeros ? fracRaw.replace(/0+$/, '') : fracRaw;
  if (!fracPart) {
    return `${negative ? '-' : ''}${intPart.toString()}`;
  }
  return `${negative ? '-' : ''}${intPart.toString()}.${fracPart}`;
}

function pow10(exp: number): bigint {
  return 10n ** BigInt(exp);
}

/** Rounds `numerator / denominator` half-up for non-negative integers. */
function divideRoundHalfUp(numerator: bigint, denominator: bigint): bigint {
  const quotient = numerator / denominator;
  const remainder = numerator % denominator;
  if (remainder * 2n >= denominator) {
    return quotient + 1n;
  }
  return quotient;
}

export function computePriceTierRanges(
  tiers: RawPriceTierInput[],
  allowsFraction: boolean,
  currencyMinorUnit: number,
): PriceTierRangeOutput[] {
  const sorted = [...tiers].sort((a, b) => {
    const diff =
      parseDecimalToScaled(a.minQty, QTY_SCALE) - parseDecimalToScaled(b.minQty, QTY_SCALE);
    return diff < 0n ? -1 : diff > 0n ? 1 : 0;
  });

  return sorted.map((tier, index) => {
    const next = sorted[index + 1];
    const minScaled = parseDecimalToScaled(tier.minQty, QTY_SCALE);
    const nextMinScaled = next ? parseDecimalToScaled(next.minQty, QTY_SCALE) : null;

    let maxQty: string | null = null;
    let upperBoundExclusive: string | null = null;

    if (nextMinScaled !== null) {
      if (!allowsFraction) {
        const maxDiscrete = nextMinScaled - pow10(QTY_SCALE);
        maxQty = formatScaled(maxDiscrete > minScaled ? maxDiscrete : minScaled, QTY_SCALE, true);
      } else {
        upperBoundExclusive = formatScaled(nextMinScaled, QTY_SCALE, true);
      }
    }

    const priceScaled = parseDecimalToScaled(tier.unitPrice, PRICE_SCALE);
    const formattedPrice = formatMoneyScaled(priceScaled, currencyMinorUnit);

    return {
      min_qty: formatScaled(minScaled, QTY_SCALE, true),
      max_qty: maxQty,
      upper_bound_exclusive: upperBoundExclusive,
      unit_price: formattedPrice,
      currency_code: tier.currencyCode,
    };
  });
}

function formatMoneyScaled(priceScaled4: bigint, minorUnit: number): string {
  const clampedMinor = Math.max(0, Math.min(4, minorUnit));
  const dropDigits = PRICE_SCALE - clampedMinor;
  if (dropDigits === 0) {
    return formatScaled(priceScaled4, PRICE_SCALE, false);
  }
  const factor = pow10(dropDigits);
  const rounded = divideRoundHalfUp(priceScaled4, factor);
  return formatScaled(rounded, clampedMinor, false);
}

function computeLineSubtotal(
  unitPriceScaled4: bigint,
  qtyScaled3: bigint,
  minorUnit: number,
): string {
  const clampedMinor = Math.max(0, Math.min(4, minorUnit));
  // unitPriceScaled4 * qtyScaled3 has scale 4 + 3 = 7. Convert to `clampedMinor`.
  const dropDigits = PRICE_SCALE + QTY_SCALE - clampedMinor;
  const rounded = divideRoundHalfUp(unitPriceScaled4 * qtyScaled3, pow10(dropDigits));
  return formatScaled(rounded, clampedMinor, false);
}

function computeConvertedEstimate(
  unitPriceScaled4: bigint,
  qtyScaled3: bigint,
  fx: ExchangeRateSnapshot,
): ConvertedEstimateOutput {
  const rateScaled10 = parseDecimalToScaled(fx.rate, RATE_SCALE);
  const minor = Math.max(0, Math.min(4, fx.quoteMinorUnit));

  // unitPriceScaled4 * rateScaled10 has scale 4 + 10 = 14 -> scale to `minor`.
  const unitDrop = PRICE_SCALE + RATE_SCALE - minor;
  const convertedUnitMinor = divideRoundHalfUp(unitPriceScaled4 * rateScaled10, pow10(unitDrop));

  // unitPriceScaled4 * qtyScaled3 * rateScaled10 has scale 4 + 3 + 10 = 17 -> scale to `minor`.
  const lineDrop = PRICE_SCALE + QTY_SCALE + RATE_SCALE - minor;
  const convertedLineMinor = divideRoundHalfUp(
    unitPriceScaled4 * qtyScaled3 * rateScaled10,
    pow10(lineDrop),
  );

  return {
    currency_code: fx.quoteCurrencyCode,
    unit_price: formatScaled(convertedUnitMinor, minor, false),
    line_subtotal: formatScaled(convertedLineMinor, minor, false),
    exchange_rate: fx.rate,
    effective_at: fx.effectiveAt,
    is_estimate: true,
  };
}

function validateQuantity(
  rawQuantity: string,
  allowsFraction: boolean,
  minOrderQty: string,
  maxOrderQty: string | null,
  orderIncrement: string,
): { qtyScaled: bigint; errors: PricingValidationError[] } {
  const errors: PricingValidationError[] = [];
  let qtyScaled: bigint;
  try {
    qtyScaled = parseDecimalToScaled(rawQuantity, QTY_SCALE);
  } catch {
    return {
      qtyScaled: 0n,
      errors: [{ code: 'INVALID_QUANTITY', message: 'Quantity must be a valid positive number' }],
    };
  }

  if (qtyScaled <= 0n) {
    errors.push({ code: 'INVALID_QUANTITY', message: 'Quantity must be greater than zero' });
    return { qtyScaled, errors };
  }

  if (!allowsFraction && qtyScaled % pow10(QTY_SCALE) !== 0n) {
    errors.push({
      code: 'FRACTION_NOT_ALLOWED',
      message: 'Fractional quantities are not permitted for this unit',
    });
  }

  const minScaled = parseDecimalToScaled(minOrderQty, QTY_SCALE);
  const incScaled = parseDecimalToScaled(orderIncrement, QTY_SCALE);
  const maxScaled = maxOrderQty ? parseDecimalToScaled(maxOrderQty, QTY_SCALE) : null;

  if (qtyScaled < minScaled) {
    errors.push({
      code: 'BELOW_MOQ',
      message: `Minimum order quantity is ${formatScaled(minScaled, QTY_SCALE, true)}`,
    });
  } else if (incScaled > 0n && (qtyScaled - minScaled) % incScaled !== 0n) {
    errors.push({
      code: 'INVALID_INCREMENT',
      message: `Quantity must increase in steps of ${formatScaled(incScaled, QTY_SCALE, true)} starting from ${formatScaled(minScaled, QTY_SCALE, true)}`,
    });
  }

  if (maxScaled !== null && qtyScaled > maxScaled) {
    errors.push({
      code: 'EXCEEDS_MAX_ORDER_QTY',
      message: `Maximum order quantity is ${formatScaled(maxScaled, QTY_SCALE, true)}`,
    });
  }

  return { qtyScaled, errors };
}

export function resolveVariantPrice(
  variant: VariantPricingInput,
  rawQuantity: string,
  viewer: ViewerPricingContext,
  fx?: ExchangeRateSnapshot | null,
): ResolvedVariantPrice {
  const baseUnavailable = (
    errors: PricingValidationError[],
    channelApplied: PricingChannel | null = null,
    b2bPricingVisible = false,
  ): ResolvedVariantPrice => ({
    listing_variant_id: variant.listingVariantId,
    quantity: rawQuantity,
    purchasable: false,
    price_visible: false,
    b2b_pricing_visible: b2bPricingVisible,
    channel_applied: channelApplied,
    pricing_source: 'unavailable',
    currency_code: variant.currencyCode,
    unit_price: null,
    compare_at_price: null,
    discount_percent: null,
    line_subtotal: null,
    tax_inclusive: variant.taxInclusive,
    unit_code: variant.unitCode,
    min_order_qty: null,
    max_order_qty: null,
    order_increment: null,
    applied_tier: null,
    next_tier: null,
    price_tiers: [],
    validation_errors: errors,
    converted_estimate: null,
  });

  if (
    variant.sellerVerificationStatus !== 'approved' ||
    !['approved', 'active'].includes(variant.listingStatus) ||
    !variant.variantIsActive ||
    variant.listingVisibility === 'hidden' ||
    variant.listingVisibility === 'private'
  ) {
    return baseUnavailable([
      { code: 'LISTING_UNAVAILABLE', message: 'This listing is not currently available for sale' },
    ]);
  }

  if (variant.listingVisibility === 'b2b_only' && !viewer.isVerifiedB2bBuyer) {
    return baseUnavailable([
      {
        code: 'B2B_VERIFICATION_REQUIRED',
        message: 'Verified business account is required to view B2B-only pricing',
      },
    ]);
  }

  let channel: PricingChannel;
  if (viewer.preferredChannel === 'b2b') {
    if (!viewer.isVerifiedB2bBuyer) {
      return baseUnavailable([
        {
          code: 'B2B_VERIFICATION_REQUIRED',
          message: 'Verified business account is required for B2B pricing',
        },
      ]);
    }
    if (!variant.sellsB2b) {
      return baseUnavailable([
        { code: 'CHANNEL_UNAVAILABLE', message: 'This listing does not support B2B orders' },
      ]);
    }
    channel = 'b2b';
  } else if (viewer.preferredChannel === 'b2c') {
    if (!variant.sellsB2c || variant.listingVisibility === 'b2b_only') {
      return baseUnavailable([
        { code: 'CHANNEL_UNAVAILABLE', message: 'This listing does not support B2C orders' },
      ]);
    }
    channel = 'b2c';
  } else if (viewer.isVerifiedB2bBuyer && variant.sellsB2b) {
    channel = 'b2b';
  } else if (variant.sellsB2c && variant.listingVisibility !== 'b2b_only') {
    channel = 'b2c';
  } else if (variant.sellsB2b) {
    return baseUnavailable([
      {
        code: 'B2B_VERIFICATION_REQUIRED',
        message: 'Verified business account is required to view B2B pricing',
      },
    ]);
  } else {
    return baseUnavailable([
      { code: 'LISTING_UNAVAILABLE', message: 'No active sales channel is configured' },
    ]);
  }

  const minOrderQty = channel === 'b2b' ? variant.b2bMinOrderQty : variant.b2cMinOrderQty;
  const maxOrderQty = channel === 'b2b' ? variant.b2bMaxOrderQty : variant.b2cMaxOrderQty;
  const orderIncrement = channel === 'b2b' ? variant.b2bOrderIncrement : variant.b2cOrderIncrement;

  const { qtyScaled, errors: qtyErrors } = validateQuantity(
    rawQuantity,
    variant.allowsFraction,
    minOrderQty,
    maxOrderQty,
    orderIncrement,
  );

  const b2bPricingVisible = channel === 'b2b' && viewer.isVerifiedB2bBuyer;
  const activeContractTiers =
    b2bPricingVisible && variant.priceListTiers && variant.priceListTiers.length > 0
      ? variant.priceListTiers
      : null;
  const effectiveB2bTiers = activeContractTiers ?? variant.priceTiers;
  const tierRanges = b2bPricingVisible
    ? computePriceTierRanges(effectiveB2bTiers, variant.allowsFraction, variant.currencyMinorUnit)
    : [];

  let pricingSource: PricingSource = 'unavailable';
  let resolvedPriceRaw: string | null = null;
  let appliedTier: PriceTierRangeOutput | null = null;
  let nextTier: PriceTierRangeOutput | null = null;

  if (channel === 'b2b') {
    const sortedTiers = [...effectiveB2bTiers].sort((a, b) => {
      const diff =
        parseDecimalToScaled(a.minQty, QTY_SCALE) - parseDecimalToScaled(b.minQty, QTY_SCALE);
      return diff < 0n ? -1 : diff > 0n ? 1 : 0;
    });

    if (sortedTiers.length > 0 && qtyScaled > 0n) {
      let matchedIndex = -1;
      for (let i = 0; i < sortedTiers.length; i += 1) {
        const tierMinScaled = parseDecimalToScaled(sortedTiers[i].minQty, QTY_SCALE);
        if (qtyScaled >= tierMinScaled) {
          matchedIndex = i;
        } else {
          break;
        }
      }

      if (matchedIndex >= 0) {
        pricingSource = activeContractTiers ? 'price_list' : 'tier';
        resolvedPriceRaw = sortedTiers[matchedIndex].unitPrice;
        appliedTier = tierRanges[matchedIndex] ?? null;
        nextTier = tierRanges[matchedIndex + 1] ?? null;
      } else {
        nextTier = tierRanges[0] ?? null;
      }
    }

    if (resolvedPriceRaw === null && variant.wholesalePrice !== null) {
      pricingSource = 'wholesale';
      resolvedPriceRaw = variant.wholesalePrice;
    }

    if (resolvedPriceRaw === null && variant.sellsB2c && variant.retailPrice !== null) {
      pricingSource = 'retail';
      resolvedPriceRaw = variant.retailPrice;
    }
  } else {
    if (variant.retailPrice !== null) {
      pricingSource = 'retail';
      resolvedPriceRaw = variant.retailPrice;
    }
  }

  const allErrors = [...qtyErrors];
  if (resolvedPriceRaw === null) {
    allErrors.push({
      code: 'PRICE_UNAVAILABLE',
      message: 'No unit price is configured for this sales channel',
    });
  }

  const normalizedQty =
    qtyScaled > 0n ? formatScaled(qtyScaled, QTY_SCALE, true) : rawQuantity.trim();

  if (resolvedPriceRaw === null) {
    return {
      listing_variant_id: variant.listingVariantId,
      quantity: normalizedQty,
      purchasable: false,
      price_visible: false,
      b2b_pricing_visible: b2bPricingVisible,
      channel_applied: channel,
      pricing_source: 'unavailable',
      currency_code: variant.currencyCode,
      unit_price: null,
      compare_at_price: null,
      discount_percent: null,
      line_subtotal: null,
      tax_inclusive: variant.taxInclusive,
      unit_code: variant.unitCode,
      min_order_qty: formatScaled(parseDecimalToScaled(minOrderQty, QTY_SCALE), QTY_SCALE, true),
      max_order_qty: maxOrderQty
        ? formatScaled(parseDecimalToScaled(maxOrderQty, QTY_SCALE), QTY_SCALE, true)
        : null,
      order_increment: formatScaled(
        parseDecimalToScaled(orderIncrement, QTY_SCALE),
        QTY_SCALE,
        true,
      ),
      applied_tier: appliedTier,
      next_tier: nextTier,
      price_tiers: tierRanges,
      validation_errors: allErrors,
      converted_estimate: null,
    };
  }

  const unitPriceScaled = parseDecimalToScaled(resolvedPriceRaw, PRICE_SCALE);
  const formattedUnitPrice = formatMoneyScaled(unitPriceScaled, variant.currencyMinorUnit);
  const formattedLineSubtotal =
    qtyScaled > 0n
      ? computeLineSubtotal(unitPriceScaled, qtyScaled, variant.currencyMinorUnit)
      : null;

  let formattedCompareAt: string | null = null;
  let discountPercent: number | null = null;
  if (variant.compareAtPrice !== null && channel === 'b2c') {
    const compareScaled = parseDecimalToScaled(variant.compareAtPrice, PRICE_SCALE);
    if (compareScaled > unitPriceScaled && compareScaled > 0n) {
      formattedCompareAt = formatMoneyScaled(compareScaled, variant.currencyMinorUnit);
      discountPercent = Number(((compareScaled - unitPriceScaled) * 100n) / compareScaled);
    }
  }

  const convertedEstimate =
    fx && qtyScaled > 0n ? computeConvertedEstimate(unitPriceScaled, qtyScaled, fx) : null;

  return {
    listing_variant_id: variant.listingVariantId,
    quantity: normalizedQty,
    purchasable: allErrors.length === 0,
    price_visible: true,
    b2b_pricing_visible: b2bPricingVisible,
    channel_applied: channel,
    pricing_source: pricingSource,
    currency_code: variant.currencyCode,
    unit_price: formattedUnitPrice,
    compare_at_price: formattedCompareAt,
    discount_percent: discountPercent,
    line_subtotal: formattedLineSubtotal,
    tax_inclusive: variant.taxInclusive,
    unit_code: variant.unitCode,
    min_order_qty: formatScaled(parseDecimalToScaled(minOrderQty, QTY_SCALE), QTY_SCALE, true),
    max_order_qty: maxOrderQty
      ? formatScaled(parseDecimalToScaled(maxOrderQty, QTY_SCALE), QTY_SCALE, true)
      : null,
    order_increment: formatScaled(parseDecimalToScaled(orderIncrement, QTY_SCALE), QTY_SCALE, true),
    applied_tier: appliedTier,
    next_tier: nextTier,
    price_tiers: tierRanges,
    validation_errors: allErrors,
    converted_estimate: convertedEstimate,
  };
}
