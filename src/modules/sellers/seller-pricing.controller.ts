import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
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
  AssignPriceListCompanyDto,
  type AssignPriceListCompanyInput,
  assignPriceListCompanySchema,
  CreatePriceListDto,
  type CreatePriceListInput,
  createPriceListSchema,
  type ListPriceListsQuery,
  listPriceListsQuerySchema,
  PaginatedPriceListsDto,
  PriceListCompanyResponseDto,
  PriceListItemResponseDto,
  PriceListResponseDto,
  PriceTierResponseDto,
  ReplacePriceListItemsDto,
  type ReplacePriceListItemsInput,
  replacePriceListItemsSchema,
  ReplacePriceTiersDto,
  type ReplacePriceTiersInput,
  replacePriceTiersSchema,
  SellerPricingOptionsDto,
  UpdatePriceListDto,
  type UpdatePriceListInput,
  updatePriceListSchema,
} from './dto/seller-pricing.dto';
import { SellerMemberGuard } from './guards/seller-member.guard';
import { SellerPricingService } from './seller-pricing.service';

@ApiTags('Sellers')
@ApiBearerAuth('JWT-auth')
@Controller('sellers/:id')
@UseGuards(SellerMemberGuard)
export class SellerPricingController {
  constructor(private readonly sellerPricingService: SellerPricingService) {}

  // ---------------------------------------------------------------------------
  // SL-09: Quantity-Break Price Tiers
  // ---------------------------------------------------------------------------

  @Get('listing-variants/:variantId/price-tiers')
  @AllowPlatformAdminSeller()
  @ApiOperation({ summary: 'List quantity-break price tiers for a listing variant' })
  @ApiResponse({ status: 200, type: [PriceTierResponseDto] })
  getPriceTiers(
    @Param('id') sellerId: string,
    @Param('variantId') variantId: string,
  ): Promise<PriceTierResponseDto[]> {
    return this.sellerPricingService.getPriceTiers(sellerId, variantId);
  }

  @Put('listing-variants/:variantId/price-tiers')
  @SellerRoles('seller_owner', 'seller_manager')
  @ApiOperation({
    summary:
      'Atomically replace quantity-break price tiers (enforces currency match and strictly ascending min_qty)',
  })
  @ApiBody({ type: ReplacePriceTiersDto })
  @ApiResponse({ status: 200, type: [PriceTierResponseDto] })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  replacePriceTiers(
    @Param('id') sellerId: string,
    @Param('variantId') variantId: string,
    @Body(new ZodValidationPipe(replacePriceTiersSchema)) input: ReplacePriceTiersInput,
  ): Promise<PriceTierResponseDto[]> {
    return this.sellerPricingService.replacePriceTiers(sellerId, variantId, input);
  }

  // ---------------------------------------------------------------------------
  // SL-10: B2B Contract Price Lists
  // ---------------------------------------------------------------------------

  @Get('price-lists/options')
  @AllowPlatformAdminSeller()
  @ApiOperation({
    summary:
      'Get active currencies, countries, B2B companies, and seller listing variants for price lists',
  })
  @ApiResponse({ status: 200, type: SellerPricingOptionsDto })
  getPricingOptions(@Param('id') sellerId: string): Promise<SellerPricingOptionsDto> {
    return this.sellerPricingService.getPricingOptions(sellerId);
  }

  @Get('price-lists')
  @AllowPlatformAdminSeller()
  @ApiOperation({ summary: 'List seller B2B contract price lists (paginated)' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiQuery({ name: 'is_active', required: false, type: Boolean })
  @ApiResponse({ status: 200, type: PaginatedPriceListsDto })
  listPriceLists(
    @Param('id') sellerId: string,
    @Query(new ZodValidationPipe(listPriceListsQuerySchema)) query: ListPriceListsQuery,
  ): Promise<PaginatedPriceListsDto> {
    return this.sellerPricingService.listPriceLists(sellerId, query);
  }

  @Get('price-lists/:listId')
  @AllowPlatformAdminSeller()
  @ApiOperation({ summary: 'Get a B2B contract price list with assigned companies and items' })
  @ApiResponse({ status: 200, type: PriceListResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  getPriceList(
    @Param('id') sellerId: string,
    @Param('listId') listId: string,
  ): Promise<PriceListResponseDto> {
    return this.sellerPricingService.getPriceList(sellerId, listId);
  }

  @Post('price-lists')
  @SellerRoles('seller_owner', 'seller_manager')
  @ApiOperation({ summary: 'Create a B2B contract price list' })
  @ApiBody({ type: CreatePriceListDto })
  @ApiResponse({ status: 201, type: PriceListResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  createPriceList(
    @Param('id') sellerId: string,
    @Body(new ZodValidationPipe(createPriceListSchema)) input: CreatePriceListInput,
  ): Promise<PriceListResponseDto> {
    return this.sellerPricingService.createPriceList(sellerId, input);
  }

  @Patch('price-lists/:listId')
  @SellerRoles('seller_owner', 'seller_manager')
  @ApiOperation({ summary: 'Update a B2B contract price list' })
  @ApiBody({ type: UpdatePriceListDto })
  @ApiResponse({ status: 200, type: PriceListResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  updatePriceList(
    @Param('id') sellerId: string,
    @Param('listId') listId: string,
    @Body(new ZodValidationPipe(updatePriceListSchema)) input: UpdatePriceListInput,
  ): Promise<PriceListResponseDto> {
    return this.sellerPricingService.updatePriceList(sellerId, listId, input);
  }

  @Delete('price-lists/:listId')
  @SellerRoles('seller_owner', 'seller_manager')
  @ApiOperation({ summary: 'Delete a B2B contract price list' })
  @ApiResponse({ status: 200 })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  deletePriceList(
    @Param('id') sellerId: string,
    @Param('listId') listId: string,
  ): Promise<{ deleted: true; id: string }> {
    return this.sellerPricingService.deletePriceList(sellerId, listId);
  }

  @Post('price-lists/:listId/companies')
  @SellerRoles('seller_owner', 'seller_manager')
  @ApiOperation({ summary: 'Assign a B2B company to a contract price list' })
  @ApiBody({ type: AssignPriceListCompanyDto })
  @ApiResponse({ status: 201, type: PriceListCompanyResponseDto })
  assignCompany(
    @Param('id') sellerId: string,
    @Param('listId') listId: string,
    @Body(new ZodValidationPipe(assignPriceListCompanySchema)) input: AssignPriceListCompanyInput,
  ): Promise<PriceListCompanyResponseDto> {
    return this.sellerPricingService.assignCompany(sellerId, listId, input);
  }

  @Delete('price-lists/:listId/companies/:companyId')
  @SellerRoles('seller_owner', 'seller_manager')
  @ApiOperation({ summary: 'Unassign a B2B company from a contract price list' })
  @ApiResponse({ status: 200 })
  unassignCompany(
    @Param('id') sellerId: string,
    @Param('listId') listId: string,
    @Param('companyId') companyId: string,
  ): Promise<{ deleted: true; company_id: string }> {
    return this.sellerPricingService.unassignCompany(sellerId, listId, companyId);
  }

  @Get('price-lists/:listId/items')
  @AllowPlatformAdminSeller()
  @ApiOperation({ summary: 'List items in a B2B contract price list' })
  @ApiResponse({ status: 200, type: [PriceListItemResponseDto] })
  getPriceListItems(
    @Param('id') sellerId: string,
    @Param('listId') listId: string,
  ): Promise<PriceListItemResponseDto[]> {
    return this.sellerPricingService.getPriceListItems(sellerId, listId);
  }

  @Put('price-lists/:listId/items')
  @SellerRoles('seller_owner', 'seller_manager')
  @ApiOperation({
    summary: 'Atomically replace items in a B2B contract price list (tenant & currency safe)',
  })
  @ApiBody({ type: ReplacePriceListItemsDto })
  @ApiResponse({ status: 200, type: [PriceListItemResponseDto] })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  replacePriceListItems(
    @Param('id') sellerId: string,
    @Param('listId') listId: string,
    @Body(new ZodValidationPipe(replacePriceListItemsSchema)) input: ReplacePriceListItemsInput,
  ): Promise<PriceListItemResponseDto[]> {
    return this.sellerPricingService.replacePriceListItems(sellerId, listId, input);
  }
}
