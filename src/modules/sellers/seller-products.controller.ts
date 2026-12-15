import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Res,
  StreamableFile,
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
import { type Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { ApiErrorResponseDto } from '../../common/errors/api-error-response.dto';
import { type AuthenticatedUser } from '../../common/types/auth-user.type';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { type UploadedDocumentFile } from '../documents/dto/document.dto';
import { AllowPlatformAdminSeller, SellerRoles } from './decorators/seller-access.decorator';
import {
  CreateSellerProductDto,
  type CreateSellerProductInput,
  createSellerProductSchema,
  type ListSellerProductsQuery,
  listSellerProductsQuerySchema,
  PaginatedSellerProductsDto,
  ReorderSellerProductMediaDto,
  type ReorderSellerProductMediaInput,
  reorderSellerProductMediaSchema,
  SellerCatalogOptionsDto,
  SellerProductDto,
  SellerProductMediaDto,
  UpdateSellerProductDto,
  type UpdateSellerProductInput,
  UpdateSellerProductMediaDto,
  type UpdateSellerProductMediaInput,
  updateSellerProductMediaSchema,
  updateSellerProductSchema,
} from './dto/seller-product.dto';
import { SellerMemberGuard } from './guards/seller-member.guard';
import { SellerProductsService } from './seller-products.service';

@ApiTags('Sellers')
@ApiBearerAuth('JWT-auth')
@Controller('sellers/:id/products')
@UseGuards(SellerMemberGuard)
export class SellerProductsController {
  constructor(private readonly sellerProductsService: SellerProductsService) {}

  @Get('catalog-options')
  @AllowPlatformAdminSeller()
  @ApiOperation({
    summary:
      'List active categories, attributes, brands, tax categories, countries, and currencies for product submission',
  })
  @ApiResponse({ status: 200, type: SellerCatalogOptionsDto })
  getCatalogOptions(): Promise<SellerCatalogOptionsDto> {
    return this.sellerProductsService.getCatalogOptions();
  }

  @Get()
  @AllowPlatformAdminSeller()
  @ApiOperation({ summary: 'List products submitted by this seller (paginated)' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiQuery({ name: 'status', required: false, enum: ['pending', 'approved', 'rejected'] })
  @ApiResponse({ status: 200, type: PaginatedSellerProductsDto })
  listProducts(
    @Param('id') id: string,
    @Query(new ZodValidationPipe(listSellerProductsQuerySchema)) query: ListSellerProductsQuery,
  ): Promise<PaginatedSellerProductsDto> {
    return this.sellerProductsService.listProducts(id, query);
  }

  @Get(':productId')
  @AllowPlatformAdminSeller()
  @ApiOperation({ summary: 'Get a seller-submitted product detail' })
  @ApiResponse({ status: 200, type: SellerProductDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  getProduct(
    @Param('id') id: string,
    @Param('productId') productId: string,
  ): Promise<SellerProductDto> {
    return this.sellerProductsService.getProduct(id, productId);
  }

  @Post()
  @SellerRoles('seller_owner', 'seller_manager')
  @ApiOperation({ summary: 'Submit a new master product proposal for review' })
  @ApiBody({ type: CreateSellerProductDto })
  @ApiResponse({ status: 201, type: SellerProductDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  createProduct(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createSellerProductSchema)) body: CreateSellerProductInput,
  ): Promise<SellerProductDto> {
    return this.sellerProductsService.createProduct(id, user.id, body);
  }

  @Patch(':productId')
  @SellerRoles('seller_owner', 'seller_manager')
  @ApiOperation({
    summary:
      'Update a pending or rejected product submission (rejected products automatically resubmit as pending)',
  })
  @ApiBody({ type: UpdateSellerProductDto })
  @ApiResponse({ status: 200, type: SellerProductDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  updateProduct(
    @Param('id') id: string,
    @Param('productId') productId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateSellerProductSchema)) body: UpdateSellerProductInput,
  ): Promise<SellerProductDto> {
    return this.sellerProductsService.updateProduct(id, productId, user.id, body);
  }

  @Delete(':productId')
  @SellerRoles('seller_owner', 'seller_manager')
  @ApiOperation({ summary: 'Delete a pending or rejected product submission' })
  @ApiResponse({ status: 200 })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  deleteProduct(
    @Param('id') id: string,
    @Param('productId') productId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<{ message: string }> {
    return this.sellerProductsService.deleteProduct(id, productId, user.id);
  }

  @Post(':productId/media/upload')
  @SellerRoles('seller_owner', 'seller_manager')
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Upload and compress a product thumbnail, gallery, or variant image (WebP, max 2 MB)',
  })
  @ApiResponse({ status: 201, type: SellerProductMediaDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  uploadMedia(
    @Param('id') id: string,
    @Param('productId') productId: string,
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: UploadedDocumentFile | undefined,
    @Body('alt_text') altText?: string,
    @Body('variant_id') variantId?: string,
    @Body('is_thumbnail') isThumbnail?: string,
  ): Promise<SellerProductMediaDto> {
    return this.sellerProductsService.uploadProductMedia(id, productId, user.id, file, {
      altText,
      variantId,
      isThumbnail: isThumbnail === 'true' || isThumbnail === '1',
    });
  }

  @Patch(':productId/media/reorder')
  @SellerRoles('seller_owner', 'seller_manager')
  @ApiOperation({ summary: 'Reorder product gallery media items' })
  @ApiBody({ type: ReorderSellerProductMediaDto })
  @ApiResponse({ status: 200, type: [SellerProductMediaDto] })
  reorderMedia(
    @Param('id') id: string,
    @Param('productId') productId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(reorderSellerProductMediaSchema))
    body: ReorderSellerProductMediaInput,
  ): Promise<SellerProductMediaDto[]> {
    return this.sellerProductsService.reorderProductMedia(id, productId, user.id, body);
  }

  @Patch(':productId/media/:mediaId')
  @SellerRoles('seller_owner', 'seller_manager')
  @ApiOperation({
    summary: 'Update product media metadata, assign to a variant, or promote as thumbnail',
  })
  @ApiBody({ type: UpdateSellerProductMediaDto })
  @ApiResponse({ status: 200, type: SellerProductMediaDto })
  updateMedia(
    @Param('id') id: string,
    @Param('productId') productId: string,
    @Param('mediaId') mediaId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateSellerProductMediaSchema))
    body: UpdateSellerProductMediaInput,
  ): Promise<SellerProductMediaDto> {
    return this.sellerProductsService.updateProductMedia(id, productId, mediaId, user.id, body);
  }

  @Delete(':productId/media/:mediaId')
  @SellerRoles('seller_owner', 'seller_manager')
  @ApiOperation({ summary: 'Delete a product media item' })
  @ApiResponse({ status: 200 })
  deleteMedia(
    @Param('id') id: string,
    @Param('productId') productId: string,
    @Param('mediaId') mediaId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<{ message: string }> {
    return this.sellerProductsService.deleteProductMedia(id, productId, mediaId, user.id);
  }
}

@ApiTags('Catalog Media')
@Controller('catalog/products/images')
export class SellerProductMediaStreamController {
  constructor(private readonly sellerProductsService: SellerProductsService) {}

  @Public()
  @Get(':productId/:fileName')
  @ApiOperation({ summary: 'Stream a public product image' })
  async getImage(
    @Param('productId') productId: string,
    @Param('fileName') fileName: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { stream, mimeType } = await this.sellerProductsService.getProductImageFile(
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
