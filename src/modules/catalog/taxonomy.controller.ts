import { Body, Controller, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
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
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ApiErrorResponseDto } from '../../common/errors/api-error-response.dto';
import { type AuthenticatedUser } from '../../common/types/auth-user.type';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import {
  AssignCategoryAttributesDto,
  type AssignCategoryAttributesInput,
  assignCategoryAttributesSchema,
  AttributeDto,
  AttributeOptionDto,
  BrandDto,
  CategoryAttributeDto,
  CategoryDto,
  CreateAttributeDto,
  type CreateAttributeInput,
  CreateAttributeOptionDto,
  type CreateAttributeOptionInput,
  createAttributeOptionSchema,
  createAttributeSchema,
  CreateBrandDto,
  type CreateBrandInput,
  createBrandSchema,
  CreateCategoryDto,
  type CreateCategoryInput,
  createCategorySchema,
  CreateTaxCategoryDto,
  type CreateTaxCategoryInput,
  createTaxCategorySchema,
  CreateUnitDto,
  type CreateUnitInput,
  createUnitSchema,
  type ListBrandsQuery,
  listBrandsQuerySchema,
  type ListCategoriesQuery,
  listCategoriesQuerySchema,
  PaginatedBrandsResponseDto,
  TaxCategoryDto,
  UnitDto,
  UpdateBrandDto,
  type UpdateBrandInput,
  updateBrandSchema,
  UpdateCategoryDto,
  type UpdateCategoryInput,
  updateCategorySchema,
} from './dto/taxonomy.dto';
import { TaxonomyService } from './taxonomy.service';

@ApiTags('Catalog Taxonomy')
@Controller()
export class TaxonomyController {
  constructor(private readonly taxonomyService: TaxonomyService) {}

  @Public()
  @Get('categories')
  @ApiOperation({ summary: 'List categories (tree or flat list)' })
  @ApiQuery({ name: 'format', required: false, enum: ['tree', 'flat'] })
  @ApiQuery({ name: 'include_inactive', required: false, type: Boolean })
  @ApiResponse({ status: 200, type: [CategoryDto] })
  listCategories(
    @Query(new ZodValidationPipe(listCategoriesQuerySchema)) query: ListCategoriesQuery,
  ): Promise<CategoryDto[]> {
    return this.taxonomyService.listCategories(query);
  }

  @Public()
  @Get('categories/:slug')
  @ApiOperation({ summary: 'Get active category by slug with child categories and attributes' })
  @ApiResponse({ status: 200, type: CategoryDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  getCategoryBySlug(@Param('slug') slug: string): Promise<CategoryDto> {
    return this.taxonomyService.getCategoryBySlug(slug);
  }

  @Post('categories')
  @ApiBearerAuth('JWT-auth')
  @Roles('super_admin', 'platform_admin')
  @Permissions('catalog:write')
  @ApiOperation({ summary: 'Create a catalog category (admin only)' })
  @ApiBody({ type: CreateCategoryDto })
  @ApiResponse({ status: 201, type: CategoryDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  createCategory(
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(createCategorySchema)) body: CreateCategoryInput,
  ): Promise<CategoryDto> {
    return this.taxonomyService.createCategory(admin.id, body);
  }

  @Patch('categories/:id')
  @ApiBearerAuth('JWT-auth')
  @Roles('super_admin', 'platform_admin')
  @Permissions('catalog:write')
  @ApiOperation({ summary: 'Update a catalog category (admin only)' })
  @ApiBody({ type: UpdateCategoryDto })
  @ApiResponse({ status: 200, type: CategoryDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  updateCategory(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateCategorySchema)) body: UpdateCategoryInput,
  ): Promise<CategoryDto> {
    return this.taxonomyService.updateCategory(id, admin.id, body);
  }

  @Put('categories/:id/attributes')
  @ApiBearerAuth('JWT-auth')
  @Roles('super_admin', 'platform_admin')
  @Permissions('catalog:write')
  @ApiOperation({ summary: 'Replace attribute assignments for a category (admin only)' })
  @ApiBody({ type: AssignCategoryAttributesDto })
  @ApiResponse({ status: 200, type: [CategoryAttributeDto] })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  assignCategoryAttributes(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(assignCategoryAttributesSchema))
    body: AssignCategoryAttributesInput,
  ): Promise<CategoryAttributeDto[]> {
    return this.taxonomyService.assignCategoryAttributes(id, admin.id, body);
  }

  @Public()
  @Get('brands')
  @ApiOperation({ summary: 'List catalog brands' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiQuery({ name: 'include_inactive', required: false, type: Boolean })
  @ApiResponse({ status: 200, type: PaginatedBrandsResponseDto })
  listBrands(
    @Query(new ZodValidationPipe(listBrandsQuerySchema)) query: ListBrandsQuery,
  ): Promise<PaginatedBrandsResponseDto> {
    return this.taxonomyService.listBrands(query);
  }

  @Post('brands')
  @ApiBearerAuth('JWT-auth')
  @Roles('super_admin', 'platform_admin')
  @Permissions('catalog:write')
  @ApiOperation({ summary: 'Create a catalog brand (admin only)' })
  @ApiBody({ type: CreateBrandDto })
  @ApiResponse({ status: 201, type: BrandDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  createBrand(
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(createBrandSchema)) body: CreateBrandInput,
  ): Promise<BrandDto> {
    return this.taxonomyService.createBrand(admin.id, body);
  }

  @Patch('brands/:id')
  @ApiBearerAuth('JWT-auth')
  @Roles('super_admin', 'platform_admin')
  @Permissions('catalog:write')
  @ApiOperation({ summary: 'Update a catalog brand (admin only)' })
  @ApiBody({ type: UpdateBrandDto })
  @ApiResponse({ status: 200, type: BrandDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  updateBrand(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateBrandSchema)) body: UpdateBrandInput,
  ): Promise<BrandDto> {
    return this.taxonomyService.updateBrand(id, admin.id, body);
  }

  @Get('attributes')
  @ApiBearerAuth('JWT-auth')
  @Roles('super_admin', 'platform_admin')
  @Permissions('catalog:read')
  @ApiOperation({ summary: 'List global product attributes and options (admin only)' })
  @ApiResponse({ status: 200, type: [AttributeDto] })
  listAttributes(): Promise<AttributeDto[]> {
    return this.taxonomyService.listAttributes();
  }

  @Post('attributes')
  @ApiBearerAuth('JWT-auth')
  @Roles('super_admin', 'platform_admin')
  @Permissions('catalog:write')
  @ApiOperation({ summary: 'Create a global product attribute (admin only)' })
  @ApiBody({ type: CreateAttributeDto })
  @ApiResponse({ status: 201, type: AttributeDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  createAttribute(
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(createAttributeSchema)) body: CreateAttributeInput,
  ): Promise<AttributeDto> {
    return this.taxonomyService.createAttribute(admin.id, body);
  }

  @Post('attributes/:id/options')
  @ApiBearerAuth('JWT-auth')
  @Roles('super_admin', 'platform_admin')
  @Permissions('catalog:write')
  @ApiOperation({ summary: 'Add an option to an attribute (admin only)' })
  @ApiBody({ type: CreateAttributeOptionDto })
  @ApiResponse({ status: 201, type: AttributeOptionDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  addAttributeOption(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(createAttributeOptionSchema)) body: CreateAttributeOptionInput,
  ): Promise<AttributeOptionDto> {
    return this.taxonomyService.addAttributeOption(id, admin.id, body);
  }

  @Public()
  @Get('units')
  @ApiOperation({ summary: 'List supported units of measure' })
  @ApiResponse({ status: 200, type: [UnitDto] })
  listUnits(): Promise<UnitDto[]> {
    return this.taxonomyService.listUnits(false);
  }

  @Post('units')
  @ApiBearerAuth('JWT-auth')
  @Roles('super_admin', 'platform_admin')
  @Permissions('catalog:write')
  @ApiOperation({ summary: 'Create a unit of measure (admin only)' })
  @ApiBody({ type: CreateUnitDto })
  @ApiResponse({ status: 201, type: UnitDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  createUnit(
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(createUnitSchema)) body: CreateUnitInput,
  ): Promise<UnitDto> {
    return this.taxonomyService.createUnit(admin.id, body);
  }

  @Public()
  @Get('tax-categories')
  @ApiOperation({ summary: 'List supported tax categories' })
  @ApiResponse({ status: 200, type: [TaxCategoryDto] })
  listTaxCategories(): Promise<TaxCategoryDto[]> {
    return this.taxonomyService.listTaxCategories(false);
  }

  @Post('tax-categories')
  @ApiBearerAuth('JWT-auth')
  @Roles('super_admin', 'platform_admin')
  @Permissions('catalog:write')
  @ApiOperation({ summary: 'Create a tax category (admin only)' })
  @ApiBody({ type: CreateTaxCategoryDto })
  @ApiResponse({ status: 201, type: TaxCategoryDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  createTaxCategory(
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(createTaxCategorySchema)) body: CreateTaxCategoryInput,
  ): Promise<TaxCategoryDto> {
    return this.taxonomyService.createTaxCategory(admin.id, body);
  }
}
