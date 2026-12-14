import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ApiErrorResponseDto } from '../../common/errors/api-error-response.dto';
import { type AuthenticatedUser } from '../../common/types/auth-user.type';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { type UploadedDocumentFile } from '../documents/dto/document.dto';
import { PriceTierRangeDto } from '../pricing/dto/pricing.dto';
import { SellerPermissions } from '../sellers/decorators/seller-access.decorator';
import { SellerMemberGuard } from '../sellers/guards/seller-member.guard';
import {
  type CreateSellerListingInput,
  createSellerListingSchema,
  type CreateSellerListingVariantInput,
  createSellerListingVariantSchema,
  type CreateSellerProductInput,
  createSellerProductSchema,
  type CreateWarehouseInput,
  createWarehouseSchema,
  type ListSellerListingsQuery,
  listSellerListingsQuerySchema,
  PaginatedListingsResponseDto,
  ProductMediaDto,
  type ReplacePriceTiersInput,
  replacePriceTiersSchema,
  SellerListingDto,
  SellerListingVariantDto,
  SellerProductCreatedDto,
  type UpdateSellerListingInput,
  updateSellerListingSchema,
  type UpdateSellerListingVariantInput,
  updateSellerListingVariantSchema,
  type UpdateVariantStockInput,
  updateVariantStockSchema,
  UploadProductMediaDto,
  type UploadProductMediaInput,
  uploadProductMediaBodySchema,
  WarehouseDto,
} from './dto/listing.dto';
import { ListingsService } from './listings.service';

@ApiTags('Seller Listings & Inventory')
@ApiBearerAuth('JWT-auth')
@UseGuards(SellerMemberGuard)
@Controller('sellers/:id')
export class SellerListingsController {
  constructor(private readonly listingsService: ListingsService) {}

  @Get('warehouses')
  @SellerPermissions('seller:read')
  @ApiOperation({ summary: 'List seller warehouses' })
  @ApiResponse({ status: 200, type: [WarehouseDto] })
  listWarehouses(@Param('id') id: string): Promise<WarehouseDto[]> {
    return this.listingsService.listWarehouses(id);
  }

  @Post('warehouses')
  @SellerPermissions('listings:write')
  @ApiOperation({ summary: 'Create a warehouse for a seller store' })
  @ApiResponse({ status: 201, type: WarehouseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  createWarehouse(
    @Param('id') id: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(createWarehouseSchema)) body: CreateWarehouseInput,
  ): Promise<WarehouseDto> {
    return this.listingsService.createWarehouse(id, actor.id, body);
  }

  @Post('products')
  @SellerPermissions('listings:write')
  @ApiOperation({
    summary:
      'Create a new master product with variants, B2C/B2B listing, price tiers, and initial stock in one transaction',
  })
  @ApiResponse({ status: 201, type: SellerProductCreatedDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  createSellerProduct(
    @Param('id') id: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(createSellerProductSchema)) body: CreateSellerProductInput,
  ): Promise<SellerProductCreatedDto> {
    return this.listingsService.createSellerProduct(id, actor.id, body);
  }

  @Post('products/:productId/media')
  @SellerPermissions('listings:write')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload product or variant image to catalog media storage' })
  @ApiBody({ type: UploadProductMediaDto })
  @ApiResponse({ status: 201, type: ProductMediaDto })
  uploadProductMedia(
    @Param('id') id: string,
    @Param('productId') productId: string,
    @CurrentUser() actor: AuthenticatedUser,
    @UploadedFile() file: UploadedDocumentFile | undefined,
    @Body(new ZodValidationPipe(uploadProductMediaBodySchema)) body: UploadProductMediaInput,
  ): Promise<ProductMediaDto> {
    return this.listingsService.uploadProductMedia(id, productId, actor.id, file, body);
  }

  @Get('listings')
  @SellerPermissions('seller:read')
  @ApiOperation({ summary: 'List seller store product listings' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({
    name: 'status',
    required: false,
    enum: ['draft', 'pending_review', 'active', 'paused', 'rejected'],
  })
  @ApiQuery({ name: 'sells_b2c', required: false, type: Boolean })
  @ApiQuery({ name: 'sells_b2b', required: false, type: Boolean })
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiResponse({ status: 200, type: PaginatedListingsResponseDto })
  listSellerListings(
    @Param('id') id: string,
    @Query(new ZodValidationPipe(listSellerListingsQuerySchema)) query: ListSellerListingsQuery,
  ): Promise<PaginatedListingsResponseDto> {
    return this.listingsService.listSellerListings(id, query);
  }

  @Get('listings/:listingId')
  @SellerPermissions('seller:read')
  @ApiOperation({ summary: 'Get seller listing details with variants, tiers, and stock' })
  @ApiResponse({ status: 200, type: SellerListingDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  getSellerListing(
    @Param('id') id: string,
    @Param('listingId') listingId: string,
  ): Promise<SellerListingDto> {
    return this.listingsService.getSellerListing(id, listingId);
  }

  @Post('listings')
  @SellerPermissions('listings:write')
  @ApiOperation({ summary: 'Attach a new seller listing to an approved master catalog product' })
  @ApiResponse({ status: 201, type: SellerListingDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  createSellerListing(
    @Param('id') id: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(createSellerListingSchema)) body: CreateSellerListingInput,
  ): Promise<SellerListingDto> {
    return this.listingsService.createSellerListing(id, actor.id, body);
  }

  @Patch('listings/:listingId')
  @SellerPermissions('listings:write')
  @ApiOperation({ summary: 'Update seller listing channel flags, visibility, or lifecycle status' })
  @ApiResponse({ status: 200, type: SellerListingDto })
  updateSellerListing(
    @Param('id') id: string,
    @Param('listingId') listingId: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateSellerListingSchema)) body: UpdateSellerListingInput,
  ): Promise<SellerListingDto> {
    return this.listingsService.updateSellerListing(id, listingId, actor.id, body);
  }

  @Post('listings/:listingId/variants')
  @SellerPermissions('listings:write')
  @ApiOperation({ summary: 'Add a product variant offer to an existing seller listing' })
  @ApiResponse({ status: 201, type: SellerListingVariantDto })
  addSellerListingVariant(
    @Param('id') id: string,
    @Param('listingId') listingId: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(createSellerListingVariantSchema))
    body: CreateSellerListingVariantInput,
  ): Promise<SellerListingVariantDto> {
    return this.listingsService.addSellerListingVariant(id, listingId, actor.id, body);
  }

  @Patch('listings/:listingId/variants/:variantId')
  @SellerPermissions('listings:write')
  @ApiOperation({ summary: 'Update listing variant SKU, prices, unit, MOQ, or active status' })
  @ApiResponse({ status: 200, type: SellerListingVariantDto })
  updateSellerListingVariant(
    @Param('id') id: string,
    @Param('listingId') listingId: string,
    @Param('variantId') variantId: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateSellerListingVariantSchema))
    body: UpdateSellerListingVariantInput,
  ): Promise<SellerListingVariantDto> {
    return this.listingsService.updateSellerListingVariant(
      id,
      listingId,
      variantId,
      actor.id,
      body,
    );
  }

  @Put('listings/:listingId/variants/:variantId/price-tiers')
  @SellerPermissions('listings:write')
  @ApiOperation({ summary: 'Replace B2B quantity-break price tiers for a listing variant' })
  @ApiResponse({ status: 200, type: [PriceTierRangeDto] })
  replaceVariantPriceTiers(
    @Param('id') id: string,
    @Param('listingId') listingId: string,
    @Param('variantId') variantId: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(replacePriceTiersSchema)) body: ReplacePriceTiersInput,
  ): Promise<PriceTierRangeDto[]> {
    return this.listingsService.replaceVariantPriceTiers(
      id,
      listingId,
      variantId,
      actor.id,
      body.tiers,
    );
  }

  @Put('listings/:listingId/variants/:variantId/stock')
  @SellerPermissions('listings:write')
  @ApiOperation({ summary: 'Set warehouse on-hand stock for a listing variant' })
  @ApiResponse({ status: 200 })
  updateVariantStock(
    @Param('id') id: string,
    @Param('listingId') listingId: string,
    @Param('variantId') variantId: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateVariantStockSchema)) body: UpdateVariantStockInput,
  ): Promise<{ warehouse_id: string; on_hand: string; reserved: string; available: string }> {
    return this.listingsService.updateVariantStock(id, listingId, variantId, actor.id, body);
  }
}
