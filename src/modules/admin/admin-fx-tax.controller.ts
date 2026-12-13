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
import { Roles } from '../../common/decorators/roles.decorator';
import { type AuthenticatedUser } from '../../common/types/auth-user.type';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { AdminFxTaxService } from './admin-fx-tax.service';
import {
  AdminExchangeRateDto,
  AdminTaxCategoryDto,
  AdminTaxJurisdictionDto,
  AdminTaxRateDto,
  type CreateExchangeRateInput,
  createExchangeRateSchema,
  type CreateTaxCategoryInput,
  createTaxCategorySchema,
  type CreateTaxJurisdictionInput,
  createTaxJurisdictionSchema,
  type CreateTaxRateInput,
  createTaxRateSchema,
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
@ApiBearerAuth()
@UseGuards(PlatformStaffGuard)
@Controller('admin')
export class AdminFxTaxController {
  constructor(private readonly fxTaxService: AdminFxTaxService) {}

  // --- Exchange Rates ---
  @Get('exchange-rates')
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:read')
  @ApiOperation({ summary: 'List exchange rates and FX history' })
  @ApiResponse({ status: 200, type: [AdminExchangeRateDto] })
  listExchangeRates(
    @Query(new ZodValidationPipe(listExchangeRatesQuerySchema)) query: ListExchangeRatesQuery,
  ): Promise<AdminExchangeRateDto[]> {
    return this.fxTaxService.listExchangeRates(query);
  }

  @Post('exchange-rates')
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:write')
  @ApiOperation({ summary: 'Record a new exchange rate entry' })
  @ApiResponse({ status: 201, type: AdminExchangeRateDto })
  createExchangeRate(
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(createExchangeRateSchema)) body: CreateExchangeRateInput,
  ): Promise<AdminExchangeRateDto> {
    return this.fxTaxService.createExchangeRate(admin.id, body);
  }

  @Patch('exchange-rates/:id')
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:write')
  @ApiOperation({ summary: 'Update an exchange rate entry' })
  updateExchangeRate(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateExchangeRateSchema)) body: UpdateExchangeRateInput,
  ): Promise<AdminExchangeRateDto> {
    return this.fxTaxService.updateExchangeRate(id, admin.id, body);
  }

  @Delete('exchange-rates/:id')
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:write')
  @ApiOperation({ summary: 'Delete an exchange rate entry' })
  deleteExchangeRate(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
  ): Promise<{ message: string }> {
    return this.fxTaxService.deleteExchangeRate(id, admin.id);
  }

  // --- Tax Categories ---
  @Get('tax-categories')
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:read')
  @ApiOperation({ summary: 'List tax categories' })
  @ApiResponse({ status: 200, type: [AdminTaxCategoryDto] })
  listTaxCategories(): Promise<AdminTaxCategoryDto[]> {
    return this.fxTaxService.listTaxCategories();
  }

  @Post('tax-categories')
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:write')
  @ApiOperation({ summary: 'Create a tax category' })
  @ApiResponse({ status: 201, type: AdminTaxCategoryDto })
  createTaxCategory(
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(createTaxCategorySchema)) body: CreateTaxCategoryInput,
  ): Promise<AdminTaxCategoryDto> {
    return this.fxTaxService.createTaxCategory(admin.id, body);
  }

  @Patch('tax-categories/:id')
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:write')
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
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:write')
  @ApiOperation({ summary: 'Delete an unused tax category' })
  deleteTaxCategory(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
  ): Promise<{ message: string }> {
    return this.fxTaxService.deleteTaxCategory(id, admin.id);
  }

  // --- Tax Jurisdictions ---
  @Get('tax-jurisdictions')
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:read')
  @ApiOperation({ summary: 'List tax jurisdictions' })
  @ApiResponse({ status: 200, type: [AdminTaxJurisdictionDto] })
  listTaxJurisdictions(): Promise<AdminTaxJurisdictionDto[]> {
    return this.fxTaxService.listTaxJurisdictions();
  }

  @Post('tax-jurisdictions')
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:write')
  @ApiOperation({ summary: 'Create a tax jurisdiction' })
  @ApiResponse({ status: 201, type: AdminTaxJurisdictionDto })
  createTaxJurisdiction(
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(createTaxJurisdictionSchema)) body: CreateTaxJurisdictionInput,
  ): Promise<AdminTaxJurisdictionDto> {
    return this.fxTaxService.createTaxJurisdiction(admin.id, body);
  }

  @Patch('tax-jurisdictions/:id')
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:write')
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
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:write')
  @ApiOperation({ summary: 'Delete an unused tax jurisdiction' })
  deleteTaxJurisdiction(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
  ): Promise<{ message: string }> {
    return this.fxTaxService.deleteTaxJurisdiction(id, admin.id);
  }

  // --- Tax Rates ---
  @Get('tax-rates')
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:read')
  @ApiOperation({ summary: 'List tax rates across jurisdictions' })
  @ApiResponse({ status: 200, type: [AdminTaxRateDto] })
  listTaxRates(): Promise<AdminTaxRateDto[]> {
    return this.fxTaxService.listTaxRates();
  }

  @Post('tax-rates')
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:write')
  @ApiOperation({ summary: 'Create a tax rate' })
  @ApiResponse({ status: 201, type: AdminTaxRateDto })
  createTaxRate(
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(createTaxRateSchema)) body: CreateTaxRateInput,
  ): Promise<AdminTaxRateDto> {
    return this.fxTaxService.createTaxRate(admin.id, body);
  }

  @Patch('tax-rates/:id')
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:write')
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
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:write')
  @ApiOperation({ summary: 'Delete a tax rate' })
  deleteTaxRate(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
  ): Promise<{ message: string }> {
    return this.fxTaxService.deleteTaxRate(id, admin.id);
  }
}
