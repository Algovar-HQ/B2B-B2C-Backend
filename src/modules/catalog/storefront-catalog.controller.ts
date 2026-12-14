import { Controller, Get, Param, Query, Res, StreamableFile } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { type Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { OptionalAuth } from '../../common/decorators/optional-auth.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { ApiErrorResponseDto } from '../../common/errors/api-error-response.dto';
import { type AuthenticatedUser } from '../../common/types/auth-user.type';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import {
  type GetCatalogProductQuery,
  getCatalogProductQuerySchema,
  type ListCatalogProductsQuery,
  listCatalogProductsQuerySchema,
  PaginatedStorefrontProductsDto,
  PublicSellerProfileDto,
  StorefrontProductDetailDto,
} from './dto/storefront-catalog.dto';
import { StorefrontCatalogService } from './storefront-catalog.service';

@ApiTags('Public Storefront Catalog')
@Controller('catalog')
export class StorefrontCatalogController {
  constructor(private readonly storefrontService: StorefrontCatalogService) {}

  @Public()
  @OptionalAuth()
  @Get('products')
  @ApiOperation({
    summary: 'Search and filter approved catalog products with server-resolved B2C/B2B pricing',
  })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'q', required: false, type: String })
  @ApiQuery({ name: 'category', required: false, type: String })
  @ApiQuery({ name: 'brand', required: false, type: String })
  @ApiQuery({ name: 'country', required: false, type: String })
  @ApiQuery({ name: 'channel', required: false, enum: ['b2c', 'b2b'] })
  @ApiQuery({ name: 'min_price', required: false, type: Number })
  @ApiQuery({ name: 'max_price', required: false, type: Number })
  @ApiQuery({ name: 'max_moq', required: false, type: Number })
  @ApiQuery({ name: 'in_stock', required: false, type: Boolean })
  @ApiQuery({
    name: 'sort',
    required: false,
    enum: ['best', 'price_asc', 'price_desc', 'moq', 'newest'],
  })
  @ApiQuery({ name: 'target_currency_code', required: false, type: String })
  @ApiResponse({ status: 200, type: PaginatedStorefrontProductsDto })
  listProducts(
    @Query(new ZodValidationPipe(listCatalogProductsQuerySchema)) query: ListCatalogProductsQuery,
    @CurrentUser() user?: AuthenticatedUser,
  ): Promise<PaginatedStorefrontProductsDto> {
    return this.storefrontService.listProducts(query, user);
  }

  @Public()
  @OptionalAuth()
  @Get('products/:slug')
  @ApiOperation({
    summary: 'Get approved product detail with active seller offers and resolved B2C/B2B pricing',
  })
  @ApiQuery({ name: 'channel', required: false, enum: ['b2c', 'b2b'] })
  @ApiQuery({ name: 'target_currency_code', required: false, type: String })
  @ApiResponse({ status: 200, type: StorefrontProductDetailDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  getProductBySlug(
    @Param('slug') slug: string,
    @Query(new ZodValidationPipe(getCatalogProductQuerySchema)) query: GetCatalogProductQuery,
    @CurrentUser() user?: AuthenticatedUser,
  ): Promise<StorefrontProductDetailDto> {
    return this.storefrontService.getProductBySlug(slug, query, user);
  }

  @Public()
  @OptionalAuth()
  @Get('sellers/:slug')
  @ApiOperation({ summary: 'Get approved public seller storefront profile and active listings' })
  @ApiResponse({ status: 200, type: PublicSellerProfileDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  getPublicSeller(
    @Param('slug') slug: string,
    @Query(new ZodValidationPipe(listCatalogProductsQuerySchema)) query: ListCatalogProductsQuery,
    @CurrentUser() user?: AuthenticatedUser,
  ): Promise<PublicSellerProfileDto> {
    return this.storefrontService.getPublicSellerBySlug(slug, query, user);
  }

  @Public()
  @Get('media/:productId/:fileName')
  @ApiOperation({ summary: 'Stream public catalog product image' })
  @ApiResponse({ status: 200 })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  async getProductMedia(
    @Param('productId') productId: string,
    @Param('fileName') fileName: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { stream, mimeType } = await this.storefrontService.getProductMediaFile(
      productId,
      fileName,
    );
    res.set({
      'Content-Type': mimeType,
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'cross-origin',
      'Cache-Control': 'public, max-age=86400, immutable',
    });
    return new StreamableFile(stream);
  }
}
