import { HttpStatus, Injectable, Logger, Optional } from '@nestjs/common';
import { type ExchangeRate, Prisma } from '@prisma/client';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-codes';
import { type AuthenticatedUser } from '../../common/types/auth-user.type';
import { PrismaService } from '../../database/prisma.service';
import { AuditLogService } from '../audit/audit-log.service';
import {
  type CreateExchangeRateInput,
  type ExchangeRateDto,
  type ListExchangeRatesQuery,
  type ResolvePricesInput,
  type ResolvePricesResponseDto,
} from './dto/pricing.dto';
import {
  type ExchangeRateSnapshot,
  resolveVariantPrice,
  type VariantPricingInput,
  type ViewerPricingContext,
} from './pricing.calculator';

@Injectable()
export class PricingService {
  private readonly logger = new Logger(PricingService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly auditLog?: AuditLogService,
  ) {}

  async resolvePrices(
    input: ResolvePricesInput,
    actor?: AuthenticatedUser,
  ): Promise<ResolvePricesResponseDto> {
    const { viewerTier, viewerContext } = await this.resolveViewerContext(actor, input.channel);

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
        b2cMinOrderQty: row.b2cMinOrderQty.toString(),
        b2cMaxOrderQty: row.b2cMaxOrderQty ? row.b2cMaxOrderQty.toString() : null,
        b2cOrderIncrement: row.b2cOrderIncrement.toString(),
        b2bMinOrderQty: row.b2bMinOrderQty.toString(),
        b2bMaxOrderQty: row.b2bMaxOrderQty ? row.b2bMaxOrderQty.toString() : null,
        b2bOrderIncrement: row.b2bOrderIncrement.toString(),
        priceTiers: row.priceTiers.map((t) => ({
          minQty: t.minQty.toString(),
          unitPrice: t.unitPrice.toString(),
          currencyCode: t.currencyCode,
        })),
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

  async createExchangeRate(
    rawAdminId: string,
    input: CreateExchangeRateInput,
  ): Promise<ExchangeRateDto> {
    const adminId = BigInt(rawAdminId);
    const currencies = await this.prisma.currency.findMany({
      where: {
        code: { in: [input.base_currency_code, input.quote_currency_code] },
        isActive: true,
      },
      select: { code: true },
    });

    const foundCodes = new Set(currencies.map((c) => c.code));
    if (!foundCodes.has(input.base_currency_code) || !foundCodes.has(input.quote_currency_code)) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: ErrorCode.BAD_REQUEST,
        message: 'Both base_currency_code and quote_currency_code must be active currencies',
      });
    }

    const effectiveAt = input.effective_at ? new Date(input.effective_at) : new Date();

    let created: ExchangeRate;
    try {
      created = await this.prisma.exchangeRate.create({
        data: {
          baseCurrencyCode: input.base_currency_code,
          quoteCurrencyCode: input.quote_currency_code,
          rate: new Prisma.Decimal(input.rate),
          effectiveAt,
          source: input.source ?? null,
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          code: ErrorCode.CONFLICT,
          message: 'An exchange rate for this currency pair and effective_at already exists',
        });
      }
      throw error;
    }

    await this.auditLog?.record({
      actorUserId: adminId,
      action: 'EXCHANGE_RATE_CREATED',
      entityType: 'exchange_rate',
      entityId: created.id.toString(),
      newValues: {
        base_currency_code: created.baseCurrencyCode,
        quote_currency_code: created.quoteCurrencyCode,
        rate: created.rate.toString(),
        effective_at: created.effectiveAt.toISOString(),
      },
    });

    this.logger.log(
      `Created FX rate ${created.baseCurrencyCode}->${created.quoteCurrencyCode} = ${created.rate.toString()}`,
    );
    return this.toExchangeRateDto(created);
  }

  private async resolveViewerContext(
    actor: AuthenticatedUser | undefined,
    preferredChannel?: 'b2c' | 'b2b',
  ): Promise<{
    viewerTier: ResolvePricesResponseDto['viewer_tier'];
    viewerContext: ViewerPricingContext;
  }> {
    if (!actor) {
      return {
        viewerTier: 'guest',
        viewerContext: {
          isAuthenticated: false,
          isVerifiedB2bBuyer: false,
          preferredChannel,
        },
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
      };
    }

    const company = await this.prisma.company.findUnique({
      where: { createdByUserId: BigInt(actor.id) },
      select: { verificationStatus: true },
    });

    const isVerified = company?.verificationStatus === 'verified';
    return {
      viewerTier: isVerified ? 'b2b_verified' : 'b2b_unverified',
      viewerContext: {
        isAuthenticated: true,
        isVerifiedB2bBuyer: isVerified,
        preferredChannel,
      },
    };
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
