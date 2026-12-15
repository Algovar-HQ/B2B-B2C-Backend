import { Body, Controller, Get, Param, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ApiErrorResponseDto } from '../../common/errors/api-error-response.dto';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { AllowPlatformAdminSeller, SellerRoles } from './decorators/seller-access.decorator';
import {
  CreateSellerShippingMethodDto,
  type CreateSellerShippingMethodInput,
  createSellerShippingMethodSchema,
  type ListSellerShippingMethodsQuery,
  listSellerShippingMethodsQuerySchema,
  PaginatedSellerShippingMethodsDto,
  ReplaceShippingMethodCountriesDto,
  type ReplaceShippingMethodCountriesInput,
  replaceShippingMethodCountriesSchema,
  ReplaceShippingMethodRatesDto,
  type ReplaceShippingMethodRatesInput,
  replaceShippingMethodRatesSchema,
  SellerShippingMethodResponseDto,
  SellerShippingOptionsDto,
  ShippingMethodCountryResponseDto,
  ShippingMethodRateResponseDto,
  UpdateSellerShippingMethodDto,
  type UpdateSellerShippingMethodInput,
  updateSellerShippingMethodSchema,
} from './dto/seller-shipping.dto';
import { SellerMemberGuard } from './guards/seller-member.guard';
import { SellerShippingService } from './seller-shipping.service';

@ApiTags('Sellers')
@ApiBearerAuth('JWT-auth')
@Controller('sellers/:id/shipping-methods')
@UseGuards(SellerMemberGuard)
export class SellerShippingController {
  constructor(private readonly sellerShippingService: SellerShippingService) {}

  @Get('options')
  @AllowPlatformAdminSeller()
  @ApiOperation({ summary: 'List active carriers, shipping zones, countries, and currencies' })
  @ApiResponse({ status: 200, type: SellerShippingOptionsDto })
  getOptions(): Promise<SellerShippingOptionsDto> {
    return this.sellerShippingService.getOptions();
  }

  @Get()
  @AllowPlatformAdminSeller()
  @ApiOperation({ summary: 'List seller shipping methods (paginated)' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiQuery({ name: 'is_active', required: false, type: Boolean })
  @ApiResponse({ status: 200, type: PaginatedSellerShippingMethodsDto })
  listMethods(
    @Param('id') sellerId: string,
    @Query(new ZodValidationPipe(listSellerShippingMethodsQuerySchema))
    query: ListSellerShippingMethodsQuery,
  ): Promise<PaginatedSellerShippingMethodsDto> {
    return this.sellerShippingService.listMethods(sellerId, query);
  }

  @Get(':methodId')
  @AllowPlatformAdminSeller()
  @ApiOperation({ summary: 'Get a seller shipping method with country coverage and rates' })
  @ApiResponse({ status: 200, type: SellerShippingMethodResponseDto })
  getMethod(
    @Param('id') sellerId: string,
    @Param('methodId') methodId: string,
  ): Promise<SellerShippingMethodResponseDto> {
    return this.sellerShippingService.getMethod(sellerId, methodId);
  }

  @Post()
  @SellerRoles('seller_owner', 'seller_manager')
  @ApiOperation({ summary: 'Create a seller shipping method' })
  @ApiBody({ type: CreateSellerShippingMethodDto })
  @ApiResponse({ status: 201, type: SellerShippingMethodResponseDto })
  createMethod(
    @Param('id') sellerId: string,
    @Body(new ZodValidationPipe(createSellerShippingMethodSchema))
    input: CreateSellerShippingMethodInput,
  ): Promise<SellerShippingMethodResponseDto> {
    return this.sellerShippingService.createMethod(sellerId, input);
  }

  @Patch(':methodId')
  @SellerRoles('seller_owner', 'seller_manager')
  @ApiOperation({ summary: 'Update a seller shipping method' })
  @ApiBody({ type: UpdateSellerShippingMethodDto })
  @ApiResponse({ status: 200, type: SellerShippingMethodResponseDto })
  updateMethod(
    @Param('id') sellerId: string,
    @Param('methodId') methodId: string,
    @Body(new ZodValidationPipe(updateSellerShippingMethodSchema))
    input: UpdateSellerShippingMethodInput,
  ): Promise<SellerShippingMethodResponseDto> {
    return this.sellerShippingService.updateMethod(sellerId, methodId, input);
  }

  @Get(':methodId/countries')
  @AllowPlatformAdminSeller()
  @ApiOperation({ summary: 'List country coverage for a seller shipping method' })
  @ApiResponse({ status: 200, type: [ShippingMethodCountryResponseDto] })
  getCountries(
    @Param('id') sellerId: string,
    @Param('methodId') methodId: string,
  ): Promise<ShippingMethodCountryResponseDto[]> {
    return this.sellerShippingService.getCountries(sellerId, methodId);
  }

  @Put(':methodId/countries')
  @SellerRoles('seller_owner', 'seller_manager')
  @ApiOperation({ summary: 'Atomically replace country coverage for a seller shipping method' })
  @ApiBody({ type: ReplaceShippingMethodCountriesDto })
  @ApiResponse({ status: 200, type: [ShippingMethodCountryResponseDto] })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  replaceCountries(
    @Param('id') sellerId: string,
    @Param('methodId') methodId: string,
    @Body(new ZodValidationPipe(replaceShippingMethodCountriesSchema))
    input: ReplaceShippingMethodCountriesInput,
  ): Promise<ShippingMethodCountryResponseDto[]> {
    return this.sellerShippingService.replaceCountries(sellerId, methodId, input);
  }

  @Get(':methodId/rates')
  @AllowPlatformAdminSeller()
  @ApiOperation({ summary: 'List zone shipping rates for a seller shipping method' })
  @ApiResponse({ status: 200, type: [ShippingMethodRateResponseDto] })
  getRates(
    @Param('id') sellerId: string,
    @Param('methodId') methodId: string,
  ): Promise<ShippingMethodRateResponseDto[]> {
    return this.sellerShippingService.getRates(sellerId, methodId);
  }

  @Put(':methodId/rates')
  @SellerRoles('seller_owner', 'seller_manager')
  @ApiOperation({
    summary: 'Atomically replace zone shipping rates for a seller shipping method',
  })
  @ApiBody({ type: ReplaceShippingMethodRatesDto })
  @ApiResponse({ status: 200, type: [ShippingMethodRateResponseDto] })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  replaceRates(
    @Param('id') sellerId: string,
    @Param('methodId') methodId: string,
    @Body(new ZodValidationPipe(replaceShippingMethodRatesSchema))
    input: ReplaceShippingMethodRatesInput,
  ): Promise<ShippingMethodRateResponseDto[]> {
    return this.sellerShippingService.replaceRates(sellerId, methodId, input);
  }
}
