import { Injectable } from '@nestjs/common';
import { type ExchangeRate } from '@prisma/client';
import { type AuthenticatedUser } from '../../common/types/auth-user.type';
import { PrismaService } from '../../database/prisma.service';
import {
  type ExchangeRateDto,
  type ListExchangeRatesQuery,
  type ResolvePricesInput,
  type ResolvePricesResponseDto,
} from './dto/pricing.dto';
import {
  type ExchangeRateSnapshot,
  type RawPriceTierInput,
  resolveVariantPrice,
  type VariantPricingInput,
  type ViewerPricingContext,
} from './pricing.calculator';

@Injectable()
export class PricingService {
  constructor(private readonly prisma: PrismaService) {}

  async resolvePrices(
    input: ResolvePricesInput,
    actor?: AuthenticatedUser,
  ): Promise<ResolvePricesResponseDto> {
    const { viewerTier, viewerContext, companyId } = await this.resolveViewerContext(
      actor,
      input.channel,
    );

    const uniqueIds = Array.from(
      new Set(input.items.map((item) => BigInt(item.listing_variant_id))),
    );
    const variantRows = await this.prisma.listingVariant.findMany({
      where: { id: { in: uniqueIds } },
      include: {
        listing: {
          select: {
            status: true,
            visibility: true,
            sellsB2c: true,
            sellsB2b: true,
            seller: {
              select: {
                verificationStatus: true,
              },
            },
          },
        },
        unit: {
          select: {
            code: true,
            allowsFraction: true,
          },
        },
        currency: {
          select: {
            code: true,
            minorUnit: true,
          },
        },
        priceTiers: {
          orderBy: { minQty: 'asc' },
          select: {
            minQty: true,
            unitPrice: true,
            currencyCode: true,
          },
        },
      },
    });

    const contractTiersByVariant =
      viewerContext.isVerifiedB2bBuyer && companyId !== null
        ? await this.loadContractPriceListTiers(
            uniqueIds,
            companyId,
            new Map(variantRows.map((row) => [row.id.toString(), row.currency.code])),
          )
        : new Map<string, RawPriceTierInput[]>();

    const variantMap = new Map<string, VariantPricingInput>();
    const baseCurrencyCodes = new Set<string>();

    for (const row of variantRows) {
      const idStr = row.id.toString();
      baseCurrencyCodes.add(row.currency.code);
      variantMap.set(idStr, {
        listingVariantId: idStr,
        listingStatus: row.listing.status,
        listingVisibility: row.listing.visibility,
        sellsB2c: row.listing.sellsB2c,
        sellsB2b: row.listing.sellsB2b,
        sellerVerificationStatus: row.listing.seller.verificationStatus,
        variantIsActive: row.isActive,
        unitCode: row.unit.code,
        allowsFraction: row.unit.allowsFraction,
        currencyCode: row.currency.code,
        currencyMinorUnit: row.currency.minorUnit,
        taxInclusive: row.taxInclusive,
        retailPrice: row.retailPrice ? row.retailPrice.toString() : null,
        compareAtPrice: row.compareAtPrice ? row.compareAtPrice.toString() : null,
        wholesalePrice: row.wholesalePrice ? row.wholesalePrice.toString() : null,
        b2cMinOrderQty: row.minOrderQty.toString(),
        b2cMaxOrderQty: row.maxOrderQty ? row.maxOrderQty.toString() : null,
        b2cOrderIncrement: row.orderIncrement.toString(),
        b2bMinOrderQty: row.minOrderQty.toString(),
        b2bMaxOrderQty: row.maxOrderQty ? row.maxOrderQty.toString() : null,
        b2bOrderIncrement: row.orderIncrement.toString(),
        priceTiers: row.priceTiers.map((t) => ({
          minQty: t.minQty.toString(),
          unitPrice: t.unitPrice.toString(),
          currencyCode: t.currencyCode,
        })),
        priceListTiers: contractTiersByVariant.get(idStr),
      });
    }

    const fxMap = input.target_currency_code
      ? await this.loadExchangeRates(Array.from(baseCurrencyCodes), input.target_currency_code)
      : new Map<string, ExchangeRateSnapshot>();

    const items = input.items.map((reqItem) => {
      const variant = variantMap.get(reqItem.listing_variant_id);
      if (!variant) {
        return {
          listing_variant_id: reqItem.listing_variant_id,
          quantity: reqItem.quantity,
          purchasable: false,
          price_visible: false,
          b2b_pricing_visible: false,
          channel_applied: null,
          pricing_source: 'unavailable' as const,
          currency_code: input.target_currency_code ?? 'USD',
          unit_price: null,
          compare_at_price: null,
          discount_percent: null,
          line_subtotal: null,
          tax_inclusive: false,
          unit_code: 'pcs',
          min_order_qty: null,
          max_order_qty: null,
          order_increment: null,
          applied_tier: null,
          next_tier: null,
          price_tiers: [],
          validation_errors: [
            {
              code: 'VARIANT_NOT_FOUND' as const,
              message: `Listing variant ${reqItem.listing_variant_id} was not found`,
            },
          ],
          converted_estimate: null,
        };
      }

      const fx =
        input.target_currency_code && input.target_currency_code !== variant.currencyCode
          ? (fxMap.get(variant.currencyCode) ?? null)
          : null;

      return resolveVariantPrice(variant, reqItem.quantity, viewerContext, fx);
    });

    return {
      viewer_tier: viewerTier,
      items,
    };
  }

  async listExchangeRates(query: ListExchangeRatesQuery): Promise<ExchangeRateDto[]> {
    const rows = await this.prisma.exchangeRate.findMany({
      where: {
        ...(query.base_currency_code ? { baseCurrencyCode: query.base_currency_code } : {}),
        ...(query.quote_currency_code ? { quoteCurrencyCode: query.quote_currency_code } : {}),
      },
      orderBy: [{ effectiveAt: 'desc' }, { createdAt: 'desc' }],
      take: 100,
    });

    return rows.map((row) => this.toExchangeRateDto(row));
  }

  private async resolveViewerContext(
    actor: AuthenticatedUser | undefined,
    preferredChannel?: 'b2c' | 'b2b',
  ): Promise<{
    viewerTier: ResolvePricesResponseDto['viewer_tier'];
    viewerContext: ViewerPricingContext;
    companyId: bigint | null;
  }> {
    if (!actor) {
      return {
        viewerTier: 'guest',
        viewerContext: {
          isAuthenticated: false,
          isVerifiedB2bBuyer: false,
          preferredChannel,
        },
        companyId: null,
      };
    }

    const hasB2bRole = actor.roles.includes('b2b_buyer');
    if (!hasB2bRole) {
      return {
        viewerTier: 'customer',
        viewerContext: {
          isAuthenticated: true,
          isVerifiedB2bBuyer: false,
          preferredChannel,
        },
        companyId: null,
      };
    }

    const company = await this.prisma.company.findUnique({
      where: { createdByUserId: BigInt(actor.id) },
      select: { id: true, verificationStatus: true },
    });

    const isVerified = company?.verificationStatus === 'verified';
    return {
      viewerTier: isVerified ? 'b2b_verified' : 'b2b_unverified',
      viewerContext: {
        isAuthenticated: true,
        isVerifiedB2bBuyer: isVerified,
        preferredChannel,
      },
      companyId: isVerified && company?.id ? company.id : null,
    };
  }

  private async loadContractPriceListTiers(
    variantIds: bigint[],
    companyId: bigint,
    variantCurrencyById: Map<string, string>,
  ): Promise<Map<string, RawPriceTierInput[]>> {
    const result = new Map<string, RawPriceTierInput[]>();
    if (variantIds.length === 0 || !this.prisma.priceListItem?.findMany) {
      return result;
    }

    const now = new Date();
    const rows = await this.prisma.priceListItem.findMany({
      where: {
        listingVariantId: { in: variantIds },
        priceListBySeller: {
          isActive: true,
          companies: { some: { companyId } },
          AND: [
            { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
            { OR: [{ endsAt: null }, { endsAt: { gte: now } }] },
          ],
        },
      },
      orderBy: [{ minQty: 'asc' }],
      include: {
        priceListBySeller: {
          select: {
            id: true,
            priority: true,
          },
        },
      },
    });

    const winningListByVariant = new Map<
      string,
      { priceListId: bigint; priority: number; tiers: RawPriceTierInput[] }
    >();

    for (const row of rows) {
      const lvId = row.listingVariantId.toString();
      const variantCurrency = variantCurrencyById.get(lvId);
      if (variantCurrency && row.currencyCode !== variantCurrency) {
        continue;
      }

      const priority = row.priceListBySeller.priority;
      const listId = row.priceListBySeller.id;
      const current = winningListByVariant.get(lvId);

      const tier: RawPriceTierInput = {
        minQty: row.minQty.toString(),
        unitPrice: row.unitPrice.toString(),
        currencyCode: row.currencyCode,
      };

      if (!current) {
        winningListByVariant.set(lvId, {
          priceListId: listId,
          priority,
          tiers: [tier],
        });
      } else if (current.priceListId === listId) {
        current.tiers.push(tier);
      } else if (
        priority > current.priority ||
        (priority === current.priority && listId > current.priceListId)
      ) {
        winningListByVariant.set(lvId, {
          priceListId: listId,
          priority,
          tiers: [tier],
        });
      }
    }

    for (const [lvId, entry] of winningListByVariant.entries()) {
      result.set(lvId, entry.tiers);
    }

    return result;
  }

  private async loadExchangeRates(
    baseCodes: string[],
    quoteCurrencyCode: string,
  ): Promise<Map<string, ExchangeRateSnapshot>> {
    const result = new Map<string, ExchangeRateSnapshot>();
    const pairsNeeded = baseCodes.filter((code) => code !== quoteCurrencyCode);
    if (pairsNeeded.length === 0) {
      return result;
    }

    const quoteCurrency = await this.prisma.currency.findUnique({
      where: { code: quoteCurrencyCode },
      select: { code: true, minorUnit: true, isActive: true },
    });

    if (!quoteCurrency || !quoteCurrency.isActive) {
      return result;
    }

    const now = new Date();
    const rates = await this.prisma.exchangeRate.findMany({
      where: {
        baseCurrencyCode: { in: pairsNeeded },
        quoteCurrencyCode,
        effectiveAt: { lte: now },
      },
      orderBy: [{ effectiveAt: 'desc' }, { createdAt: 'desc' }],
    });

    for (const rate of rates) {
      if (!result.has(rate.baseCurrencyCode)) {
        result.set(rate.baseCurrencyCode, {
          baseCurrencyCode: rate.baseCurrencyCode,
          quoteCurrencyCode,
          quoteMinorUnit: quoteCurrency.minorUnit,
          rate: rate.rate.toString(),
          effectiveAt: rate.effectiveAt.toISOString(),
        });
      }
    }

    return result;
  }

  private toExchangeRateDto(row: ExchangeRate): ExchangeRateDto {
    return {
      id: row.id.toString(),
      base_currency_code: row.baseCurrencyCode,
      quote_currency_code: row.quoteCurrencyCode,
      rate: row.rate.toString(),
      effective_at: row.effectiveAt.toISOString(),
      source: row.source,
      created_at: row.createdAt.toISOString(),
    };
  }
}
