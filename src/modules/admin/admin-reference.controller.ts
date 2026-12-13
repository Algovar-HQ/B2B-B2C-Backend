import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { type AuthenticatedUser } from '../../common/types/auth-user.type';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { AdminReferenceService } from './admin-reference.service';
import {
  AdminCountryDto,
  AdminCountryRegionDto,
  AdminCurrencyDto,
  AdminDocumentTypeDto,
  AdminUnitDto,
  type CreateCountryInput,
  createCountryRegionSchema,
  type CreateCountryRegionInput,
  createCountrySchema,
  type CreateCurrencyInput,
  createCurrencySchema,
  type CreateDocumentTypeInput,
  createDocumentTypeSchema,
  type CreateUnitInput,
  createUnitSchema,
  type UpdateCountryInput,
  type UpdateCountryRegionInput,
  updateCountryRegionSchema,
  updateCountrySchema,
  type UpdateCurrencyInput,
  updateCurrencySchema,
  type UpdateDocumentTypeInput,
  updateDocumentTypeSchema,
  type UpdateUnitInput,
  updateUnitSchema,
} from './dto/admin-reference.dto';
import { PlatformStaffGuard } from './guards/platform-staff.guard';

@ApiTags('Admin Reference Data')
@ApiBearerAuth()
@UseGuards(PlatformStaffGuard)
@Controller('admin')
export class AdminReferenceController {
  constructor(private readonly referenceService: AdminReferenceService) {}

  // --- Currencies ---
  @Get('currencies')
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:read')
  @ApiOperation({ summary: 'List all currencies' })
  @ApiResponse({ status: 200, type: [AdminCurrencyDto] })
  listCurrencies(): Promise<AdminCurrencyDto[]> {
    return this.referenceService.listCurrencies();
  }

  @Post('currencies')
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:write')
  @ApiOperation({ summary: 'Create a currency' })
  @ApiResponse({ status: 201, type: AdminCurrencyDto })
  createCurrency(
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(createCurrencySchema)) body: CreateCurrencyInput,
  ): Promise<AdminCurrencyDto> {
    return this.referenceService.createCurrency(admin.id, body);
  }

  @Patch('currencies/:code')
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:write')
  @ApiOperation({ summary: 'Update a currency or switch base currency' })
  @ApiResponse({ status: 200, type: AdminCurrencyDto })
  updateCurrency(
    @Param('code') code: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateCurrencySchema)) body: UpdateCurrencyInput,
  ): Promise<AdminCurrencyDto> {
    return this.referenceService.updateCurrency(code, admin.id, body);
  }

  @Delete('currencies/:code')
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:write')
  @ApiOperation({ summary: 'Delete an unused non-base currency' })
  deleteCurrency(
    @Param('code') code: string,
    @CurrentUser() admin: AuthenticatedUser,
  ): Promise<{ message: string }> {
    return this.referenceService.deleteCurrency(code, admin.id);
  }

  // --- Countries ---
  @Get('countries')
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:read')
  @ApiOperation({ summary: 'List all countries' })
  @ApiResponse({ status: 200, type: [AdminCountryDto] })
  listCountries(): Promise<AdminCountryDto[]> {
    return this.referenceService.listCountries();
  }

  @Post('countries')
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:write')
  @ApiOperation({ summary: 'Create a country' })
  @ApiResponse({ status: 201, type: AdminCountryDto })
  createCountry(
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(createCountrySchema)) body: CreateCountryInput,
  ): Promise<AdminCountryDto> {
    return this.referenceService.createCountry(admin.id, body);
  }

  @Patch('countries/:code')
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:write')
  @ApiOperation({ summary: 'Update a country' })
  @ApiResponse({ status: 200, type: AdminCountryDto })
  updateCountry(
    @Param('code') code: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateCountrySchema)) body: UpdateCountryInput,
  ): Promise<AdminCountryDto> {
    return this.referenceService.updateCountry(code, admin.id, body);
  }

  @Delete('countries/:code')
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:write')
  @ApiOperation({ summary: 'Delete an unused country' })
  deleteCountry(
    @Param('code') code: string,
    @CurrentUser() admin: AuthenticatedUser,
  ): Promise<{ message: string }> {
    return this.referenceService.deleteCountry(code, admin.id);
  }

  // --- Country Regions ---
  @Get('countries/:code/regions')
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:read')
  @ApiOperation({ summary: 'List regions/states/provinces for a country' })
  @ApiResponse({ status: 200, type: [AdminCountryRegionDto] })
  listCountryRegions(@Param('code') code: string): Promise<AdminCountryRegionDto[]> {
    return this.referenceService.listCountryRegions(code);
  }

  @Post('countries/:code/regions')
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:write')
  @ApiOperation({ summary: 'Add a region/state/province to a country' })
  @ApiResponse({ status: 201, type: AdminCountryRegionDto })
  createCountryRegion(
    @Param('code') code: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(createCountryRegionSchema)) body: CreateCountryRegionInput,
  ): Promise<AdminCountryRegionDto> {
    return this.referenceService.createCountryRegion(code, admin.id, body);
  }

  @Patch('countries/:code/regions/:regionId')
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:write')
  @ApiOperation({ summary: 'Update a country region' })
  @ApiResponse({ status: 200, type: AdminCountryRegionDto })
  updateCountryRegion(
    @Param('code') code: string,
    @Param('regionId') regionId: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateCountryRegionSchema)) body: UpdateCountryRegionInput,
  ): Promise<AdminCountryRegionDto> {
    return this.referenceService.updateCountryRegion(code, regionId, admin.id, body);
  }

  @Delete('countries/:code/regions/:regionId')
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:write')
  @ApiOperation({ summary: 'Delete an unused country region' })
  deleteCountryRegion(
    @Param('code') code: string,
    @Param('regionId') regionId: string,
    @CurrentUser() admin: AuthenticatedUser,
  ): Promise<{ message: string }> {
    return this.referenceService.deleteCountryRegion(code, regionId, admin.id);
  }

  // --- Units ---
  @Get('units')
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:read')
  @ApiOperation({ summary: 'List all measurement units' })
  @ApiResponse({ status: 200, type: [AdminUnitDto] })
  listUnits(): Promise<AdminUnitDto[]> {
    return this.referenceService.listUnits();
  }

  @Post('units')
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:write')
  @ApiOperation({ summary: 'Create a measurement unit' })
  @ApiResponse({ status: 201, type: AdminUnitDto })
  createUnit(
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(createUnitSchema)) body: CreateUnitInput,
  ): Promise<AdminUnitDto> {
    return this.referenceService.createUnit(admin.id, body);
  }

  @Patch('units/:code')
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:write')
  @ApiOperation({ summary: 'Update a measurement unit' })
  @ApiResponse({ status: 200, type: AdminUnitDto })
  updateUnit(
    @Param('code') code: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateUnitSchema)) body: UpdateUnitInput,
  ): Promise<AdminUnitDto> {
    return this.referenceService.updateUnit(code, admin.id, body);
  }

  @Delete('units/:code')
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:write')
  @ApiOperation({ summary: 'Delete a measurement unit' })
  deleteUnit(
    @Param('code') code: string,
    @CurrentUser() admin: AuthenticatedUser,
  ): Promise<{ message: string }> {
    return this.referenceService.deleteUnit(code, admin.id);
  }

  // --- Document Types ---
  @Get('document-types')
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:read')
  @ApiOperation({ summary: 'List all KYC/KYB document types' })
  @ApiResponse({ status: 200, type: [AdminDocumentTypeDto] })
  listDocumentTypes(): Promise<AdminDocumentTypeDto[]> {
    return this.referenceService.listDocumentTypes();
  }

  @Post('document-types')
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:write')
  @ApiOperation({ summary: 'Create a KYC/KYB document type' })
  @ApiResponse({ status: 201, type: AdminDocumentTypeDto })
  createDocumentType(
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(createDocumentTypeSchema)) body: CreateDocumentTypeInput,
  ): Promise<AdminDocumentTypeDto> {
    return this.referenceService.createDocumentType(admin.id, body);
  }

  @Patch('document-types/:code')
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:write')
  @ApiOperation({ summary: 'Update a KYC/KYB document type' })
  @ApiResponse({ status: 200, type: AdminDocumentTypeDto })
  updateDocumentType(
    @Param('code') code: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateDocumentTypeSchema)) body: UpdateDocumentTypeInput,
  ): Promise<AdminDocumentTypeDto> {
    return this.referenceService.updateDocumentType(code, admin.id, body);
  }

  @Delete('document-types/:code')
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:write')
  @ApiOperation({ summary: 'Delete an unused document type' })
  deleteDocumentType(
    @Param('code') code: string,
    @CurrentUser() admin: AuthenticatedUser,
  ): Promise<{ message: string }> {
    return this.referenceService.deleteDocumentType(code, admin.id);
  }
}
