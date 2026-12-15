import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { OptionalAuth } from '../../common/decorators/optional-auth.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ApiErrorResponseDto } from '../../common/errors/api-error-response.dto';
import { type AuthenticatedUser } from '../../common/types/auth-user.type';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import {
  CreateExchangeRateDto,
  type CreateExchangeRateInput,
  createExchangeRateSchema,
  ExchangeRateDto,
  type ListExchangeRatesQuery,
  listExchangeRatesQuerySchema,
  ResolvePricesDto,
  type ResolvePricesInput,
  ResolvePricesResponseDto,
  resolvePricesSchema,
} from './dto/pricing.dto';
import { PricingService } from './pricing.service';

@ApiTags('Pricing')
@Controller('pricing')
export class PricingController {
  constructor(private readonly pricingService: PricingService) {}

  @Public()
  @OptionalAuth()
  @Post('resolve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Resolve B2C/B2B unit prices, quantity-tier ranges, MOQ/increment validation, and FX estimates',
  })
  @ApiBody({ type: ResolvePricesDto })
  @ApiResponse({ status: 200, type: ResolvePricesResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  resolvePrices(
    @Body(new ZodValidationPipe(resolvePricesSchema)) body: ResolvePricesInput,
    @CurrentUser() user?: AuthenticatedUser,
  ): Promise<ResolvePricesResponseDto> {
    return this.pricingService.resolvePrices(body, user);
  }

  @Public()
  @Get('exchange-rates')
  @ApiOperation({ summary: 'List configured currency exchange rates' })
  @ApiQuery({ name: 'base_currency_code', required: false, type: String })
  @ApiQuery({ name: 'quote_currency_code', required: false, type: String })
  @ApiResponse({ status: 200, type: [ExchangeRateDto] })
  listExchangeRates(
    @Query(new ZodValidationPipe(listExchangeRatesQuerySchema)) query: ListExchangeRatesQuery,
  ): Promise<ExchangeRateDto[]> {
    return this.pricingService.listExchangeRates(query);
  }

  @Post('exchange-rates')
  @ApiBearerAuth('JWT-auth')
  @Roles('super_admin', 'platform_admin')
  @Permissions('catalog:write')
  @ApiOperation({ summary: 'Create a currency exchange rate entry (admin only)' })
  @ApiBody({ type: CreateExchangeRateDto })
  @ApiResponse({ status: 201, type: ExchangeRateDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  createExchangeRate(
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(createExchangeRateSchema)) body: CreateExchangeRateInput,
  ): Promise<ExchangeRateDto> {
    return this.pricingService.createExchangeRate(admin.id, body);
  }
}
