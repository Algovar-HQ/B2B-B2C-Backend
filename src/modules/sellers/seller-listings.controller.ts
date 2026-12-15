import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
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
  CreateListingVariantDto,
  type CreateListingVariantInput,
  createListingVariantSchema,
  CreateSellerListingDto,
  type CreateSellerListingInput,
  createSellerListingSchema,
  type ListSellerListingsQuery,
  listSellerListingsQuerySchema,
  ListingVariantResponseDto,
  PaginatedSellerListingsDto,
  SellerListingCatalogOptionsDto,
  SellerListingResponseDto,
  UpdateListingVariantDto,
  type UpdateListingVariantInput,
  updateListingVariantSchema,
  UpdateSellerListingDto,
  type UpdateSellerListingInput,
  updateSellerListingSchema,
} from './dto/seller-listing.dto';
import { SellerMemberGuard } from './guards/seller-member.guard';
import { SellerListingsService } from './seller-listings.service';

@ApiTags('Sellers')
@ApiBearerAuth('JWT-auth')
@Controller('sellers/:id/listings')
@UseGuards(SellerMemberGuard)
export class SellerListingsController {
  constructor(private readonly sellerListingsService: SellerListingsService) {}

  @Get('catalog-options')
  @AllowPlatformAdminSeller()
  @ApiOperation({
    summary:
      'List approved master products, currencies, units, and countries for creating listings',
  })
  @ApiResponse({ status: 200, type: SellerListingCatalogOptionsDto })
  getCatalogOptions(@Param('id') sellerId: string): Promise<SellerListingCatalogOptionsDto> {
    return this.sellerListingsService.getCatalogOptions(sellerId);
  }

  @Get()
  @AllowPlatformAdminSeller()
  @ApiOperation({ summary: 'List seller storefront listings (paginated)' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiQuery({ name: 'status', required: false, enum: ['pending', 'approved', 'rejected'] })
  @ApiResponse({ status: 200, type: PaginatedSellerListingsDto })
  listListings(
    @Param('id') sellerId: string,
    @Query(new ZodValidationPipe(listSellerListingsQuerySchema)) query: ListSellerListingsQuery,
  ): Promise<PaginatedSellerListingsDto> {
    return this.sellerListingsService.listListings(sellerId, query);
  }

  @Get(':listingId')
  @AllowPlatformAdminSeller()
  @ApiOperation({ summary: 'Get a single seller listing with its variants' })
  @ApiResponse({ status: 200, type: SellerListingResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  getListing(
    @Param('id') sellerId: string,
    @Param('listingId') listingId: string,
  ): Promise<SellerListingResponseDto> {
    return this.sellerListingsService.getListing(sellerId, listingId);
  }

  @Post()
  @SellerRoles('seller_owner', 'seller_manager')
  @ApiOperation({ summary: 'Create a storefront listing for an approved master product' })
  @ApiBody({ type: CreateSellerListingDto })
  @ApiResponse({ status: 201, type: SellerListingResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  createListing(
    @Param('id') sellerId: string,
    @Body(new ZodValidationPipe(createSellerListingSchema)) input: CreateSellerListingInput,
  ): Promise<SellerListingResponseDto> {
    return this.sellerListingsService.createListing(sellerId, input);
  }

  @Patch(':listingId')
  @SellerRoles('seller_owner', 'seller_manager')
  @ApiOperation({ summary: 'Update a seller listing (resets rejected listings to pending)' })
  @ApiBody({ type: UpdateSellerListingDto })
  @ApiResponse({ status: 200, type: SellerListingResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  updateListing(
    @Param('id') sellerId: string,
    @Param('listingId') listingId: string,
    @Body(new ZodValidationPipe(updateSellerListingSchema)) input: UpdateSellerListingInput,
  ): Promise<SellerListingResponseDto> {
    return this.sellerListingsService.updateListing(sellerId, listingId, input);
  }

  @Get(':listingId/variants')
  @AllowPlatformAdminSeller()
  @ApiOperation({ summary: 'List variants for a seller listing' })
  @ApiResponse({ status: 200, type: [ListingVariantResponseDto] })
  listVariants(
    @Param('id') sellerId: string,
    @Param('listingId') listingId: string,
  ): Promise<ListingVariantResponseDto[]> {
    return this.sellerListingsService.listVariants(sellerId, listingId);
  }

  @Post(':listingId/variants')
  @SellerRoles('seller_owner', 'seller_manager')
  @ApiOperation({ summary: 'Add a priced variant (SKU, MOQ, currency) to a listing' })
  @ApiBody({ type: CreateListingVariantDto })
  @ApiResponse({ status: 201, type: ListingVariantResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  createVariant(
    @Param('id') sellerId: string,
    @Param('listingId') listingId: string,
    @Body(new ZodValidationPipe(createListingVariantSchema)) input: CreateListingVariantInput,
  ): Promise<ListingVariantResponseDto> {
    return this.sellerListingsService.createVariant(sellerId, listingId, input);
  }

  @Patch(':listingId/variants/:variantId')
  @SellerRoles('seller_owner', 'seller_manager')
  @ApiOperation({ summary: 'Update a listing variant pricing, SKU, or MOQ rules' })
  @ApiBody({ type: UpdateListingVariantDto })
  @ApiResponse({ status: 200, type: ListingVariantResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  updateVariant(
    @Param('id') sellerId: string,
    @Param('listingId') listingId: string,
    @Param('variantId') variantId: string,
    @Body(new ZodValidationPipe(updateListingVariantSchema)) input: UpdateListingVariantInput,
  ): Promise<ListingVariantResponseDto> {
    return this.sellerListingsService.updateVariant(sellerId, listingId, variantId, input);
  }

  @Delete(':listingId/variants/:variantId')
  @SellerRoles('seller_owner', 'seller_manager')
  @ApiOperation({ summary: 'Remove a variant from a seller listing' })
  @ApiResponse({ status: 200 })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  deleteVariant(
    @Param('id') sellerId: string,
    @Param('listingId') listingId: string,
    @Param('variantId') variantId: string,
  ): Promise<{ deleted: true; id: string }> {
    return this.sellerListingsService.deleteVariant(sellerId, listingId, variantId);
  }
}
