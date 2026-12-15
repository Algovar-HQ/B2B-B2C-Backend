import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator';
import { ApiErrorResponseDto } from '../../common/errors/api-error-response.dto';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import {
  CategoryDto,
  type ListBrandsQuery,
  listBrandsQuerySchema,
  type ListCategoriesQuery,
  listCategoriesQuerySchema,
  PaginatedBrandsResponseDto,
  TaxCategoryDto,
  UnitDto,
} from './dto/taxonomy.dto';
import { TaxonomyService } from './taxonomy.service';

@ApiTags('Catalog Taxonomy')
@Controller()
export class TaxonomyController {
  constructor(private readonly taxonomyService: TaxonomyService) {}

  @Public()
  @Get('categories')
  @ApiOperation({ summary: 'List public catalog categories (tree or flat list)' })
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

  @Public()
  @Get('brands')
  @ApiOperation({ summary: 'List public catalog brands' })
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

  @Public()
  @Get('units')
  @ApiOperation({ summary: 'List supported units of measure' })
  @ApiResponse({ status: 200, type: [UnitDto] })
  listUnits(): Promise<UnitDto[]> {
    return this.taxonomyService.listUnits();
  }

  @Public()
  @Get('tax-categories')
  @ApiOperation({ summary: 'List supported tax categories' })
  @ApiResponse({ status: 200, type: [TaxCategoryDto] })
  listTaxCategories(): Promise<TaxCategoryDto[]> {
    return this.taxonomyService.listTaxCategories();
  }
}
