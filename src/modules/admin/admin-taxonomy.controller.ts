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
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { type Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { type AuthenticatedUser } from '../../common/types/auth-user.type';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { type UploadedDocumentFile } from '../documents/dto/document.dto';
import { AdminTaxonomyService } from './admin-taxonomy.service';
import {
  AdminAttributeDto,
  AdminAttributeOptionDto,
  AdminAttributeOptionsPageDto,
  AdminAttributesPageDto,
  AdminBrandDto,
  AdminBrandsPageDto,
  AdminCategoryAttributeDto,
  AdminCategoryDto,
  CreateAttributeDto,
  type CreateAttributeInput,
  CreateAttributeOptionDto,
  type CreateAttributeOptionInput,
  createAttributeOptionSchema,
  type TaxonomyListQuery,
  taxonomyListQuerySchema,
  createAttributeSchema,
  CreateBrandDto,
  type CreateBrandInput,
  createBrandSchema,
  CreateCategoryDto,
  type CreateCategoryInput,
  createCategorySchema,
  PutCategoryAttributesDto,
  type PutCategoryAttributesInput,
  putCategoryAttributesSchema,
  ReorderCategoriesDto,
  type ReorderCategoriesInput,
  reorderCategoriesSchema,
  TaxonomyImageUploadDto,
  UpdateAttributeDto,
  type UpdateAttributeInput,
  UpdateAttributeOptionDto,
  type UpdateAttributeOptionInput,
  updateAttributeOptionSchema,
  updateAttributeSchema,
  UpdateBrandDto,
  type UpdateBrandInput,
  updateBrandSchema,
  UpdateCategoryDto,
  type UpdateCategoryInput,
  updateCategorySchema,
} from './dto/admin-taxonomy.dto';
import { PlatformStaffGuard } from './guards/platform-staff.guard';

@ApiTags('Admin Catalog Taxonomy')
@ApiBearerAuth('JWT-auth')
@UseGuards(PlatformStaffGuard)
@Controller('admin')
export class AdminTaxonomyController {
  constructor(private readonly taxonomyService: AdminTaxonomyService) {}

  // ======================== CATEGORIES ========================

  @Get('categories')
  @Permissions('taxonomy:read')
  @ApiOperation({ summary: 'List all catalog categories' })
  @ApiResponse({ status: 200, type: [AdminCategoryDto] })
  listCategories(): Promise<AdminCategoryDto[]> {
    return this.taxonomyService.listCategories();
  }

  @Post('categories')
  @Permissions('taxonomy:write')
  @ApiOperation({ summary: 'Create a catalog category' })
  @ApiBody({ type: CreateCategoryDto })
  @ApiResponse({ status: 201, type: AdminCategoryDto })
  createCategory(
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(createCategorySchema)) body: CreateCategoryInput,
  ): Promise<AdminCategoryDto> {
    return this.taxonomyService.createCategory(admin.id, body);
  }

  @Patch('categories/reorder')
  @Permissions('taxonomy:write')
  @ApiOperation({ summary: 'Reorder sibling categories under a parent' })
  @ApiBody({ type: ReorderCategoriesDto })
  @ApiResponse({ status: 200, type: [AdminCategoryDto] })
  reorderCategories(
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(reorderCategoriesSchema)) body: ReorderCategoriesInput,
  ): Promise<AdminCategoryDto[]> {
    return this.taxonomyService.reorderCategories(admin.id, body);
  }

  @Patch('categories/:id')
  @Permissions('taxonomy:write')
  @ApiOperation({ summary: 'Update a catalog category (with cycle detection on parent_id)' })
  @ApiBody({ type: UpdateCategoryDto })
  @ApiResponse({ status: 200, type: AdminCategoryDto })
  updateCategory(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateCategorySchema)) body: UpdateCategoryInput,
  ): Promise<AdminCategoryDto> {
    return this.taxonomyService.updateCategory(id, admin.id, body);
  }

  @Delete('categories/:id')
  @Permissions('taxonomy:write')
  @ApiOperation({ summary: 'Delete a catalog category (blocked if child categories exist)' })
  deleteCategory(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
  ): Promise<{ message: string }> {
    return this.taxonomyService.deleteCategory(id, admin.id);
  }

  @Post('categories/:id/image')
  @Permissions('taxonomy:write')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload or replace category image (JPEG/PNG/WebP -> WebP, max 2 MB)' })
  @ApiBody({ type: TaxonomyImageUploadDto })
  @ApiResponse({ status: 200, type: AdminCategoryDto })
  uploadCategoryImage(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @UploadedFile() file: UploadedDocumentFile | undefined,
  ): Promise<AdminCategoryDto> {
    return this.taxonomyService.uploadCategoryImage(id, admin.id, file);
  }

  @Delete('categories/:id/image')
  @Permissions('taxonomy:write')
  @ApiOperation({ summary: 'Remove category image' })
  @ApiResponse({ status: 200, type: AdminCategoryDto })
  deleteCategoryImage(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
  ): Promise<AdminCategoryDto> {
    return this.taxonomyService.deleteCategoryImage(id, admin.id);
  }

  @Get('categories/:id/attributes')
  @Permissions('taxonomy:read')
  @ApiOperation({ summary: 'Get attribute schema mapped to a category' })
  @ApiResponse({ status: 200, type: [AdminCategoryAttributeDto] })
  getCategoryAttributes(@Param('id') id: string): Promise<AdminCategoryAttributeDto[]> {
    return this.taxonomyService.getCategoryAttributes(id);
  }

  @Put('categories/:id/attributes')
  @Permissions('taxonomy:write')
  @ApiOperation({ summary: 'Replace/sync attribute schema mapped to a category' })
  @ApiBody({ type: PutCategoryAttributesDto })
  @ApiResponse({ status: 200, type: [AdminCategoryAttributeDto] })
  putCategoryAttributes(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(putCategoryAttributesSchema)) body: PutCategoryAttributesInput,
  ): Promise<AdminCategoryAttributeDto[]> {
    return this.taxonomyService.putCategoryAttributes(id, admin.id, body);
  }

  // ======================== BRANDS ========================

  @Get('brands')
  @Permissions('taxonomy:read')
  @ApiOperation({ summary: 'List brands (paginated)' })
  @ApiResponse({ status: 200, type: AdminBrandsPageDto })
  listBrands(
    @Query(new ZodValidationPipe(taxonomyListQuerySchema)) query: TaxonomyListQuery,
  ): Promise<AdminBrandsPageDto> {
    return this.taxonomyService.listBrands(query);
  }

  @Post('brands')
  @Permissions('taxonomy:write')
  @ApiOperation({ summary: 'Create a brand' })
  @ApiBody({ type: CreateBrandDto })
  @ApiResponse({ status: 201, type: AdminBrandDto })
  createBrand(
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(createBrandSchema)) body: CreateBrandInput,
  ): Promise<AdminBrandDto> {
    return this.taxonomyService.createBrand(admin.id, body);
  }

  @Patch('brands/:id')
  @Permissions('taxonomy:write')
  @ApiOperation({ summary: 'Update a brand' })
  @ApiBody({ type: UpdateBrandDto })
  @ApiResponse({ status: 200, type: AdminBrandDto })
  updateBrand(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateBrandSchema)) body: UpdateBrandInput,
  ): Promise<AdminBrandDto> {
    return this.taxonomyService.updateBrand(id, admin.id, body);
  }

  @Delete('brands/:id')
  @Permissions('taxonomy:write')
  @ApiOperation({ summary: 'Delete a brand' })
  deleteBrand(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
  ): Promise<{ message: string }> {
    return this.taxonomyService.deleteBrand(id, admin.id);
  }

  @Post('brands/:id/logo')
  @Permissions('taxonomy:write')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(FileInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload or replace brand logo image (JPEG/PNG/WebP -> WebP, max 2 MB)' })
  @ApiBody({ type: TaxonomyImageUploadDto })
  @ApiResponse({ status: 200, type: AdminBrandDto })
  uploadBrandLogo(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @UploadedFile() file: UploadedDocumentFile | undefined,
  ): Promise<AdminBrandDto> {
    return this.taxonomyService.uploadBrandLogo(id, admin.id, file);
  }

  @Delete('brands/:id/logo')
  @Permissions('taxonomy:write')
  @ApiOperation({ summary: 'Remove brand logo image' })
  @ApiResponse({ status: 200, type: AdminBrandDto })
  deleteBrandLogo(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
  ): Promise<AdminBrandDto> {
    return this.taxonomyService.deleteBrandLogo(id, admin.id);
  }

  // ======================== ATTRIBUTES & OPTIONS ========================

  @Get('attributes')
  @Permissions('taxonomy:read')
  @ApiOperation({ summary: 'List catalog attributes with options (paginated)' })
  @ApiResponse({ status: 200, type: AdminAttributesPageDto })
  listAttributes(
    @Query(new ZodValidationPipe(taxonomyListQuerySchema)) query: TaxonomyListQuery,
  ): Promise<AdminAttributesPageDto> {
    return this.taxonomyService.listAttributes(query);
  }

  @Get('attributes/:id/options')
  @Permissions('taxonomy:read')
  @ApiOperation({ summary: 'List options for a catalog attribute (paginated)' })
  @ApiResponse({ status: 200, type: AdminAttributeOptionsPageDto })
  listAttributeOptions(
    @Param('id') id: string,
    @Query(new ZodValidationPipe(taxonomyListQuerySchema)) query: TaxonomyListQuery,
  ): Promise<AdminAttributeOptionsPageDto> {
    return this.taxonomyService.listAttributeOptions(id, query);
  }

  @Post('attributes')
  @Permissions('taxonomy:write')
  @ApiOperation({ summary: 'Create a catalog attribute' })
  @ApiBody({ type: CreateAttributeDto })
  @ApiResponse({ status: 201, type: AdminAttributeDto })
  createAttribute(
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(createAttributeSchema)) body: CreateAttributeInput,
  ): Promise<AdminAttributeDto> {
    return this.taxonomyService.createAttribute(admin.id, body);
  }

  @Patch('attributes/:id')
  @Permissions('taxonomy:write')
  @ApiOperation({ summary: 'Update a catalog attribute' })
  @ApiBody({ type: UpdateAttributeDto })
  @ApiResponse({ status: 200, type: AdminAttributeDto })
  updateAttribute(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateAttributeSchema)) body: UpdateAttributeInput,
  ): Promise<AdminAttributeDto> {
    return this.taxonomyService.updateAttribute(id, admin.id, body);
  }

  @Delete('attributes/:id')
  @Permissions('taxonomy:write')
  @ApiOperation({ summary: 'Delete a catalog attribute (blocked if mapped to categories)' })
  deleteAttribute(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
  ): Promise<{ message: string }> {
    return this.taxonomyService.deleteAttribute(id, admin.id);
  }

  @Post('attributes/:id/options')
  @Permissions('taxonomy:write')
  @ApiOperation({ summary: 'Add an option to an attribute' })
  @ApiBody({ type: CreateAttributeOptionDto })
  @ApiResponse({ status: 201, type: AdminAttributeOptionDto })
  createAttributeOption(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(createAttributeOptionSchema)) body: CreateAttributeOptionInput,
  ): Promise<AdminAttributeOptionDto> {
    return this.taxonomyService.createAttributeOption(id, admin.id, body);
  }

  @Patch('attributes/:id/options/:optionId')
  @Permissions('taxonomy:write')
  @ApiOperation({ summary: 'Update an attribute option' })
  @ApiBody({ type: UpdateAttributeOptionDto })
  @ApiResponse({ status: 200, type: AdminAttributeOptionDto })
  updateAttributeOption(
    @Param('id') id: string,
    @Param('optionId') optionId: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateAttributeOptionSchema)) body: UpdateAttributeOptionInput,
  ): Promise<AdminAttributeOptionDto> {
    return this.taxonomyService.updateAttributeOption(id, optionId, admin.id, body);
  }

  @Delete('attributes/:id/options/:optionId')
  @Permissions('taxonomy:write')
  @ApiOperation({ summary: 'Delete an attribute option' })
  deleteAttributeOption(
    @Param('id') id: string,
    @Param('optionId') optionId: string,
    @CurrentUser() admin: AuthenticatedUser,
  ): Promise<{ message: string }> {
    return this.taxonomyService.deleteAttributeOption(id, optionId, admin.id);
  }
}

@ApiTags('Catalog Media')
@Controller('catalog/images')
export class CatalogMediaController {
  constructor(private readonly taxonomyService: AdminTaxonomyService) {}

  @Public()
  @Get(':kind/:id/:fileName')
  @ApiOperation({ summary: 'Stream a public category or brand image' })
  async getImage(
    @Param('kind') kind: string,
    @Param('id') id: string,
    @Param('fileName') fileName: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { stream, mimeType } = await this.taxonomyService.getTaxonomyImageFile(
      kind,
      id,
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
