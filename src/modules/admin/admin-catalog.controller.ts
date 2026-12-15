import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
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
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { type AuthenticatedUser } from '../../common/types/auth-user.type';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { type UploadedDocumentFile } from '../documents/dto/document.dto';
import { AdminCatalogService } from './admin-catalog.service';
import {
  AdminListingDto,
  AdminListingsPageDto,
  AdminProductAttributeValueDto,
  AdminProductDetailDto,
  AdminProductMediaDto,
  AdminProductMediaUploadDto,
  AdminProductsPageDto,
  AdminProductVariantDto,
  AdminQuestionDto,
  AdminQuestionsPageDto,
  AdminReviewDto,
  AdminReviewsPageDto,
  CreateAdminProductDto,
  type CreateAdminProductInput,
  createAdminProductSchema,
  CreateProductMediaDto,
  type CreateProductMediaInput,
  createProductMediaSchema,
  CreateProductVariantDto,
  type CreateProductVariantInput,
  createProductVariantSchema,
  type ListAdminListingsQuery,
  listAdminListingsQuerySchema,
  type ListAdminProductsQuery,
  listAdminProductsQuerySchema,
  type ListAdminQuestionsQuery,
  listAdminQuestionsQuerySchema,
  type ListAdminReviewsQuery,
  listAdminReviewsQuerySchema,
  ModerateQuestionDto,
  type ModerateQuestionInput,
  moderateQuestionSchema,
  ModerateReviewDto,
  type ModerateReviewInput,
  moderateReviewSchema,
  PutProductAttributesDto,
  type PutProductAttributesInput,
  putProductAttributesSchema,
  ReviewListingDto,
  type ReviewListingInput,
  reviewListingSchema,
  ReviewProductDto,
  type ReviewProductInput,
  reviewProductSchema,
  UpdateAdminProductDto,
  type UpdateAdminProductInput,
  updateAdminProductSchema,
  UpdateProductVariantDto,
  type UpdateProductVariantInput,
  updateProductVariantSchema,
} from './dto/admin-catalog.dto';
import { PlatformStaffGuard } from './guards/platform-staff.guard';

@ApiTags('Admin Marketplace Moderation')
@ApiBearerAuth('JWT-auth')
@UseGuards(PlatformStaffGuard)
@Controller('admin')
export class AdminCatalogController {
  constructor(private readonly catalogService: AdminCatalogService) {}

  // ======================== MASTER PRODUCTS (AD-11) ========================

  @Get('products')
  @Permissions('catalog:read')
  @ApiOperation({ summary: 'List master & seller-submitted products (paginated)' })
  @ApiResponse({ status: 200, type: AdminProductsPageDto })
  listProducts(
    @Query(new ZodValidationPipe(listAdminProductsQuerySchema)) query: ListAdminProductsQuery,
  ): Promise<AdminProductsPageDto> {
    return this.catalogService.listProducts(query);
  }

  @Get('products/:id')
  @Permissions('catalog:read')
  @ApiOperation({ summary: 'Get master product detail with variants, attributes, and media' })
  @ApiResponse({ status: 200, type: AdminProductDetailDto })
  getProduct(@Param('id') id: string): Promise<AdminProductDetailDto> {
    return this.catalogService.getProduct(id);
  }

  @Post('products')
  @Permissions('catalog:write')
  @ApiOperation({ summary: 'Create a master catalog product' })
  @ApiBody({ type: CreateAdminProductDto })
  @ApiResponse({ status: 201, type: AdminProductDetailDto })
  createProduct(
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(createAdminProductSchema)) body: CreateAdminProductInput,
  ): Promise<AdminProductDetailDto> {
    return this.catalogService.createProduct(admin.id, body);
  }

  @Patch('products/:id')
  @Permissions('catalog:write')
  @ApiOperation({ summary: 'Update a master catalog product' })
  @ApiBody({ type: UpdateAdminProductDto })
  @ApiResponse({ status: 200, type: AdminProductDetailDto })
  updateProduct(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateAdminProductSchema)) body: UpdateAdminProductInput,
  ): Promise<AdminProductDetailDto> {
    return this.catalogService.updateProduct(id, admin.id, body);
  }

  @Delete('products/:id')
  @Permissions('catalog:write')
  @ApiOperation({ summary: 'Delete a master catalog product (blocked if referenced)' })
  deleteProduct(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
  ): Promise<{ message: string }> {
    return this.catalogService.deleteProduct(id, admin.id);
  }

  @Patch('products/:id/review')
  @Permissions('moderation:write')
  @ApiOperation({ summary: 'Approve or reject a seller-submitted product' })
  @ApiBody({ type: ReviewProductDto })
  @ApiResponse({ status: 200, type: AdminProductDetailDto })
  reviewProduct(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(reviewProductSchema)) body: ReviewProductInput,
  ): Promise<AdminProductDetailDto> {
    return this.catalogService.reviewProduct(id, admin.id, body);
  }

  @Post('products/:productId/variants')
  @Permissions('catalog:write')
  @ApiOperation({ summary: 'Add a variant to a master product' })
  @ApiBody({ type: CreateProductVariantDto })
  @ApiResponse({ status: 201, type: AdminProductVariantDto })
  createVariant(
    @Param('productId') productId: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(createProductVariantSchema)) body: CreateProductVariantInput,
  ): Promise<AdminProductVariantDto> {
    return this.catalogService.createVariant(productId, admin.id, body);
  }

  @Patch('products/:productId/variants/:variantId')
  @Permissions('catalog:write')
  @ApiOperation({ summary: 'Update a master product variant' })
  @ApiBody({ type: UpdateProductVariantDto })
  @ApiResponse({ status: 200, type: AdminProductVariantDto })
  updateVariant(
    @Param('productId') productId: string,
    @Param('variantId') variantId: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateProductVariantSchema)) body: UpdateProductVariantInput,
  ): Promise<AdminProductVariantDto> {
    return this.catalogService.updateVariant(productId, variantId, admin.id, body);
  }

  @Delete('products/:productId/variants/:variantId')
  @Permissions('catalog:write')
  @ApiOperation({ summary: 'Delete a master product variant' })
  deleteVariant(
    @Param('productId') productId: string,
    @Param('variantId') variantId: string,
    @CurrentUser() admin: AuthenticatedUser,
  ): Promise<{ message: string }> {
    return this.catalogService.deleteVariant(productId, variantId, admin.id);
  }

  @Put('products/:productId/attributes')
  @Permissions('catalog:write')
  @ApiOperation({ summary: 'Replace product attribute values' })
  @ApiBody({ type: PutProductAttributesDto })
  @ApiResponse({ status: 200, type: [AdminProductAttributeValueDto] })
  putProductAttributes(
    @Param('productId') productId: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(putProductAttributesSchema)) body: PutProductAttributesInput,
  ): Promise<AdminProductAttributeValueDto[]> {
    return this.catalogService.putProductAttributes(productId, admin.id, body);
  }

  @Post('products/:productId/media')
  @Permissions('catalog:write')
  @ApiOperation({ summary: 'Attach external media URL to a master product' })
  @ApiBody({ type: CreateProductMediaDto })
  @ApiResponse({ status: 201, type: AdminProductMediaDto })
  addProductMedia(
    @Param('productId') productId: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(createProductMediaSchema)) body: CreateProductMediaInput,
  ): Promise<AdminProductMediaDto> {
    return this.catalogService.addProductMedia(productId, admin.id, body);
  }

  @Post('products/:productId/media/upload')
  @Permissions('catalog:write')
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload product media image (JPEG/PNG/WebP -> WebP, max 2 MB)' })
  @ApiBody({ type: AdminProductMediaUploadDto })
  @ApiResponse({ status: 201, type: AdminProductMediaDto })
  uploadProductMedia(
    @Param('productId') productId: string,
    @CurrentUser() admin: AuthenticatedUser,
    @UploadedFile() file: UploadedDocumentFile | undefined,
    @Body() body?: { variant_id?: string; alt_text?: string },
  ): Promise<AdminProductMediaDto> {
    return this.catalogService.uploadProductMedia(
      productId,
      admin.id,
      file,
      body?.variant_id,
      body?.alt_text,
    );
  }

  @Delete('products/:productId/media/:mediaId')
  @Permissions('catalog:write')
  @ApiOperation({ summary: 'Delete a product media item' })
  deleteProductMedia(
    @Param('productId') productId: string,
    @Param('mediaId') mediaId: string,
    @CurrentUser() admin: AuthenticatedUser,
  ): Promise<{ message: string }> {
    return this.catalogService.deleteProductMedia(productId, mediaId, admin.id);
  }

  // ======================== MODERATION (AD-12B) ========================

  @Get('listings')
  @Permissions('moderation:read')
  @ApiOperation({ summary: 'List seller listings moderation queue (paginated)' })
  @ApiResponse({ status: 200, type: AdminListingsPageDto })
  listListings(
    @Query(new ZodValidationPipe(listAdminListingsQuerySchema)) query: ListAdminListingsQuery,
  ): Promise<AdminListingsPageDto> {
    return this.catalogService.listListings(query);
  }

  @Patch('listings/:id/review')
  @Permissions('moderation:write')
  @ApiOperation({ summary: 'Approve, reject, or suspend a seller listing' })
  @ApiBody({ type: ReviewListingDto })
  @ApiResponse({ status: 200, type: AdminListingDto })
  reviewListing(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(reviewListingSchema)) body: ReviewListingInput,
  ): Promise<AdminListingDto> {
    return this.catalogService.reviewListing(id, admin.id, body);
  }

  @Get('questions')
  @Permissions('moderation:read')
  @ApiOperation({ summary: 'List product Q&A moderation queue (paginated)' })
  @ApiResponse({ status: 200, type: AdminQuestionsPageDto })
  listQuestions(
    @Query(new ZodValidationPipe(listAdminQuestionsQuerySchema)) query: ListAdminQuestionsQuery,
  ): Promise<AdminQuestionsPageDto> {
    return this.catalogService.listQuestions(query);
  }

  @Patch('questions/:id')
  @Permissions('moderation:write')
  @ApiOperation({ summary: 'Moderate product Q&A status or answer' })
  @ApiBody({ type: ModerateQuestionDto })
  @ApiResponse({ status: 200, type: AdminQuestionDto })
  moderateQuestion(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(moderateQuestionSchema)) body: ModerateQuestionInput,
  ): Promise<AdminQuestionDto> {
    return this.catalogService.moderateQuestion(id, admin.id, body);
  }

  @Get('reviews')
  @Permissions('moderation:read')
  @ApiOperation({ summary: 'List product & seller review moderation queue (paginated)' })
  @ApiResponse({ status: 200, type: AdminReviewsPageDto })
  listReviews(
    @Query(new ZodValidationPipe(listAdminReviewsQuerySchema)) query: ListAdminReviewsQuery,
  ): Promise<AdminReviewsPageDto> {
    return this.catalogService.listReviews(query);
  }

  @Patch('reviews/:id')
  @Permissions('moderation:write')
  @ApiOperation({ summary: 'Moderate review visibility status' })
  @ApiBody({ type: ModerateReviewDto })
  @ApiResponse({ status: 200, type: AdminReviewDto })
  moderateReview(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(moderateReviewSchema)) body: ModerateReviewInput,
  ): Promise<AdminReviewDto> {
    return this.catalogService.moderateReview(id, admin.id, body);
  }
}
