import { Body, Controller, Get, Param, Patch, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ApiErrorResponseDto } from '../../common/errors/api-error-response.dto';
import { type AuthenticatedUser } from '../../common/types/auth-user.type';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import {
  type ListAdminListingsQuery,
  listAdminListingsQuerySchema,
  type ListAdminProductsQuery,
  listAdminProductsQuerySchema,
  PaginatedListingsResponseDto,
  PaginatedProductsResponseDto,
  ProductSummaryDto,
  ReviewListingDto,
  type ReviewListingInput,
  reviewListingSchema,
  ReviewProductDto,
  type ReviewProductInput,
  reviewProductSchema,
  SellerListingDto,
} from './dto/listing.dto';
import { ListingsService } from './listings.service';

@ApiTags('Admin Catalog Moderation')
@ApiBearerAuth('JWT-auth')
@Controller()
export class AdminListingsController {
  constructor(private readonly listingsService: ListingsService) {}

  @Get('products')
  @Roles('super_admin', 'platform_admin')
  @Permissions('catalog:read')
  @ApiOperation({ summary: 'List master products for moderation (admin only)' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({
    name: 'status',
    required: false,
    enum: ['draft', 'pending_review', 'approved', 'rejected', 'archived'],
  })
  @ApiQuery({ name: 'category_id', required: false, type: String })
  @ApiQuery({ name: 'brand_id', required: false, type: String })
  @ApiQuery({ name: 'submitted_by_seller_id', required: false, type: String })
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiResponse({ status: 200, type: PaginatedProductsResponseDto })
  listAdminProducts(
    @Query(new ZodValidationPipe(listAdminProductsQuerySchema)) query: ListAdminProductsQuery,
  ): Promise<PaginatedProductsResponseDto> {
    return this.listingsService.listAdminProducts(query);
  }

  @Patch('products/:id/review')
  @Roles('super_admin', 'platform_admin')
  @Permissions('catalog:write')
  @ApiOperation({ summary: 'Approve or reject a submitted master product (admin only)' })
  @ApiBody({ type: ReviewProductDto })
  @ApiResponse({ status: 200, type: ProductSummaryDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  reviewProduct(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(reviewProductSchema)) body: ReviewProductInput,
  ): Promise<ProductSummaryDto> {
    return this.listingsService.reviewProduct(id, admin.id, body);
  }

  @Get('listings')
  @Roles('super_admin', 'platform_admin')
  @Permissions('catalog:read')
  @ApiOperation({ summary: 'List seller listings for moderation (admin only)' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({
    name: 'status',
    required: false,
    enum: ['draft', 'pending_review', 'active', 'paused', 'rejected'],
  })
  @ApiQuery({ name: 'seller_id', required: false, type: String })
  @ApiQuery({ name: 'product_id', required: false, type: String })
  @ApiQuery({ name: 'sells_b2c', required: false, type: Boolean })
  @ApiQuery({ name: 'sells_b2b', required: false, type: Boolean })
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiResponse({ status: 200, type: PaginatedListingsResponseDto })
  listAdminListings(
    @Query(new ZodValidationPipe(listAdminListingsQuerySchema)) query: ListAdminListingsQuery,
  ): Promise<PaginatedListingsResponseDto> {
    return this.listingsService.listAdminListings(query);
  }

  @Patch('listings/:id/review')
  @Roles('super_admin', 'platform_admin')
  @Permissions('catalog:write')
  @ApiOperation({ summary: 'Approve (activate) or reject a seller listing (admin only)' })
  @ApiBody({ type: ReviewListingDto })
  @ApiResponse({ status: 200, type: SellerListingDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  reviewListing(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(reviewListingSchema)) body: ReviewListingInput,
  ): Promise<SellerListingDto> {
    return this.listingsService.reviewListing(id, admin.id, body);
  }
}
