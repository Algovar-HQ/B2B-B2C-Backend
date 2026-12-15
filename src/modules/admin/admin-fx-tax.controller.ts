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
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { type AuthenticatedUser } from '../../common/types/auth-user.type';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { AdminFxTaxService } from './admin-fx-tax.service';
import {
  AdminExchangeRateDto,
  AdminExchangeRatesPageDto,
  AdminTaxCategoriesPageDto,
  AdminTaxCategoryDto,
  AdminTaxJurisdictionDto,
  AdminTaxJurisdictionsPageDto,
  AdminTaxRateDto,
  AdminTaxRatesPageDto,
  type CreateExchangeRateInput,
  createExchangeRateSchema,
  type CreateTaxCategoryInput,
  createTaxCategorySchema,
  type CreateTaxJurisdictionInput,
  createTaxJurisdictionSchema,
  type CreateTaxRateInput,
  createTaxRateSchema,
  type FxTaxListQuery,
  fxTaxListQuerySchema,
  type ListExchangeRatesQuery,
  listExchangeRatesQuerySchema,
  type UpdateExchangeRateInput,
  updateExchangeRateSchema,
  type UpdateTaxCategoryInput,
  updateTaxCategorySchema,
  type UpdateTaxJurisdictionInput,
  updateTaxJurisdictionSchema,
  type UpdateTaxRateInput,
  updateTaxRateSchema,
} from './dto/admin-fx-tax.dto';
import { PlatformStaffGuard } from './guards/platform-staff.guard';

@ApiTags('Admin FX & Tax Engine')
@ApiBearerAuth('JWT-auth')
@UseGuards(PlatformStaffGuard)
@Controller('admin')
export class AdminFxTaxController {
  constructor(private readonly fxTaxService: AdminFxTaxService) {}

  // --- Exchange Rates ---
  @Get('exchange-rates')
  @Permissions('fx_tax:read')
  @ApiOperation({ summary: 'List exchange rates and FX history (paginated)' })
  @ApiResponse({ status: 200, type: AdminExchangeRatesPageDto })
  listExchangeRates(
    @Query(new ZodValidationPipe(listExchangeRatesQuerySchema)) query: ListExchangeRatesQuery,
  ): Promise<AdminExchangeRatesPageDto> {
    return this.fxTaxService.listExchangeRates(query);
  }

  @Post('exchange-rates')
  @Permissions('fx_tax:write')
  @ApiOperation({ summary: 'Record a new exchange rate entry' })
  @ApiResponse({ status: 201, type: AdminExchangeRateDto })
  createExchangeRate(
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(createExchangeRateSchema)) body: CreateExchangeRateInput,
  ): Promise<AdminExchangeRateDto> {
    return this.fxTaxService.createExchangeRate(admin.id, body);
  }

  @Patch('exchange-rates/:id')
  @Permissions('fx_tax:write')
  @ApiOperation({ summary: 'Update an exchange rate entry' })
  updateExchangeRate(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateExchangeRateSchema)) body: UpdateExchangeRateInput,
  ): Promise<AdminExchangeRateDto> {
    return this.fxTaxService.updateExchangeRate(id, admin.id, body);
  }

  @Delete('exchange-rates/:id')
  @Permissions('fx_tax:write')
  @ApiOperation({ summary: 'Delete an exchange rate entry' })
  deleteExchangeRate(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
  ): Promise<{ message: string }> {
    return this.fxTaxService.deleteExchangeRate(id, admin.id);
  }

  // --- Tax Categories ---
  @Get('tax-categories')
  @Permissions('fx_tax:read')
  @ApiOperation({ summary: 'List tax categories (paginated)' })
  @ApiResponse({ status: 200, type: AdminTaxCategoriesPageDto })
  listTaxCategories(
    @Query(new ZodValidationPipe(fxTaxListQuerySchema)) query: FxTaxListQuery,
  ): Promise<AdminTaxCategoriesPageDto> {
    return this.fxTaxService.listTaxCategories(query);
  }

  @Post('tax-categories')
  @Permissions('fx_tax:write')
  @ApiOperation({ summary: 'Create a tax category' })
  @ApiResponse({ status: 201, type: AdminTaxCategoryDto })
  createTaxCategory(
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(createTaxCategorySchema)) body: CreateTaxCategoryInput,
  ): Promise<AdminTaxCategoryDto> {
    return this.fxTaxService.createTaxCategory(admin.id, body);
  }

  @Patch('tax-categories/:id')
  @Permissions('fx_tax:write')
  @ApiOperation({ summary: 'Update a tax category' })
  @ApiResponse({ status: 200, type: AdminTaxCategoryDto })
  updateTaxCategory(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateTaxCategorySchema)) body: UpdateTaxCategoryInput,
  ): Promise<AdminTaxCategoryDto> {
    return this.fxTaxService.updateTaxCategory(id, admin.id, body);
  }

  @Delete('tax-categories/:id')
  @Permissions('fx_tax:write')
  @ApiOperation({ summary: 'Delete an unused tax category' })
  deleteTaxCategory(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
  ): Promise<{ message: string }> {
    return this.fxTaxService.deleteTaxCategory(id, admin.id);
  }

  // --- Tax Jurisdictions ---
  @Get('tax-jurisdictions')
  @Permissions('fx_tax:read')
  @ApiOperation({ summary: 'List tax jurisdictions (paginated)' })
  @ApiResponse({ status: 200, type: AdminTaxJurisdictionsPageDto })
  listTaxJurisdictions(
    @Query(new ZodValidationPipe(fxTaxListQuerySchema)) query: FxTaxListQuery,
  ): Promise<AdminTaxJurisdictionsPageDto> {
    return this.fxTaxService.listTaxJurisdictions(query);
  }

  @Post('tax-jurisdictions')
  @Permissions('fx_tax:write')
  @ApiOperation({ summary: 'Create a tax jurisdiction' })
  @ApiResponse({ status: 201, type: AdminTaxJurisdictionDto })
  createTaxJurisdiction(
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(createTaxJurisdictionSchema)) body: CreateTaxJurisdictionInput,
  ): Promise<AdminTaxJurisdictionDto> {
    return this.fxTaxService.createTaxJurisdiction(admin.id, body);
  }

  @Patch('tax-jurisdictions/:id')
  @Permissions('fx_tax:write')
  @ApiOperation({ summary: 'Update a tax jurisdiction' })
  @ApiResponse({ status: 200, type: AdminTaxJurisdictionDto })
  updateTaxJurisdiction(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateTaxJurisdictionSchema)) body: UpdateTaxJurisdictionInput,
  ): Promise<AdminTaxJurisdictionDto> {
    return this.fxTaxService.updateTaxJurisdiction(id, admin.id, body);
  }

  @Delete('tax-jurisdictions/:id')
  @Permissions('fx_tax:write')
  @ApiOperation({ summary: 'Delete an unused tax jurisdiction' })
  deleteTaxJurisdiction(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
  ): Promise<{ message: string }> {
    return this.fxTaxService.deleteTaxJurisdiction(id, admin.id);
  }

  // --- Tax Rates ---
  @Get('tax-rates')
  @Permissions('fx_tax:read')
  @ApiOperation({ summary: 'List tax rates across jurisdictions (paginated)' })
  @ApiResponse({ status: 200, type: AdminTaxRatesPageDto })
  listTaxRates(
    @Query(new ZodValidationPipe(fxTaxListQuerySchema)) query: FxTaxListQuery,
  ): Promise<AdminTaxRatesPageDto> {
    return this.fxTaxService.listTaxRates(query);
  }

  @Post('tax-rates')
  @Permissions('fx_tax:write')
  @ApiOperation({ summary: 'Create a tax rate' })
  @ApiResponse({ status: 201, type: AdminTaxRateDto })
  createTaxRate(
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(createTaxRateSchema)) body: CreateTaxRateInput,
  ): Promise<AdminTaxRateDto> {
    return this.fxTaxService.createTaxRate(admin.id, body);
  }

  @Patch('tax-rates/:id')
  @Permissions('fx_tax:write')
  @ApiOperation({ summary: 'Update a tax rate' })
  @ApiResponse({ status: 200, type: AdminTaxRateDto })
  updateTaxRate(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateTaxRateSchema)) body: UpdateTaxRateInput,
  ): Promise<AdminTaxRateDto> {
    return this.fxTaxService.updateTaxRate(id, admin.id, body);
  }

  @Delete('tax-rates/:id')
  @Permissions('fx_tax:write')
  @ApiOperation({ summary: 'Delete a tax rate' })
  deleteTaxRate(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
  ): Promise<{ message: string }> {
    return this.fxTaxService.deleteTaxRate(id, admin.id);
  }
}
