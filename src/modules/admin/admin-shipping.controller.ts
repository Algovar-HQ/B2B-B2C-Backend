import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { type AuthenticatedUser } from '../../common/types/auth-user.type';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { AdminShippingService } from './admin-shipping.service';
import {
  AdminCarrierDto,
  AdminCarriersPageDto,
  AdminShippingMethodDto,
  AdminShippingMethodsPageDto,
  AdminShippingRateDto,
  AdminShippingRatesPageDto,
  AdminShippingZoneAreaDto,
  AdminShippingZoneDto,
  AdminShippingZonesPageDto,
  CreateCarrierDto,
  type CreateCarrierInput,
  createCarrierSchema,
  CreateShippingMethodDto,
  type CreateShippingMethodInput,
  createShippingMethodSchema,
  CreateShippingRateDto,
  type CreateShippingRateInput,
  createShippingRateSchema,
  CreateShippingZoneDto,
  type CreateShippingZoneInput,
  createShippingZoneSchema,
  type ListShippingRatesQuery,
  listShippingRatesQuerySchema,
  PutShippingMethodCountriesDto,
  type PutShippingMethodCountriesInput,
  putShippingMethodCountriesSchema,
  PutShippingZoneAreasDto,
  type PutShippingZoneAreasInput,
  putShippingZoneAreasSchema,
  type ShippingListQuery,
  shippingListQuerySchema,
  UpdateCarrierDto,
  type UpdateCarrierInput,
  updateCarrierSchema,
  UpdateShippingMethodDto,
  type UpdateShippingMethodInput,
  updateShippingMethodSchema,
  UpdateShippingRateDto,
  type UpdateShippingRateInput,
  updateShippingRateSchema,
  UpdateShippingZoneDto,
  type UpdateShippingZoneInput,
  updateShippingZoneSchema,
} from './dto/admin-shipping.dto';
import { PlatformStaffGuard } from './guards/platform-staff.guard';

@ApiTags('Admin Shipping & Carriers')
@ApiBearerAuth('JWT-auth')
@UseGuards(PlatformStaffGuard)
@Controller('admin')
export class AdminShippingController {
  constructor(private readonly shippingService: AdminShippingService) {}

  // ======================== CARRIERS ========================

  @Get('carriers')
  @Permissions('shipping:read')
  @ApiOperation({ summary: 'List global shipping carriers (paginated)' })
  @ApiResponse({ status: 200, type: AdminCarriersPageDto })
  listCarriers(
    @Query(new ZodValidationPipe(shippingListQuerySchema)) query: ShippingListQuery,
  ): Promise<AdminCarriersPageDto> {
    return this.shippingService.listCarriers(query);
  }

  @Post('carriers')
  @Permissions('shipping:write')
  @ApiOperation({ summary: 'Create a global shipping carrier' })
  @ApiBody({ type: CreateCarrierDto })
  @ApiResponse({ status: 201, type: AdminCarrierDto })
  createCarrier(
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(createCarrierSchema)) body: CreateCarrierInput,
  ): Promise<AdminCarrierDto> {
    return this.shippingService.createCarrier(admin.id, body);
  }

  @Patch('carriers/:id')
  @Permissions('shipping:write')
  @ApiOperation({ summary: 'Update a global shipping carrier' })
  @ApiBody({ type: UpdateCarrierDto })
  @ApiResponse({ status: 200, type: AdminCarrierDto })
  updateCarrier(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateCarrierSchema)) body: UpdateCarrierInput,
  ): Promise<AdminCarrierDto> {
    return this.shippingService.updateCarrier(id, admin.id, body);
  }

  @Delete('carriers/:id')
  @Permissions('shipping:write')
  @ApiOperation({ summary: 'Delete an unused shipping carrier' })
  deleteCarrier(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
  ): Promise<{ message: string }> {
    return this.shippingService.deleteCarrier(id, admin.id);
  }

  // ======================== SHIPPING ZONES & AREAS ========================

  @Get('shipping-zones')
  @Permissions('shipping:read')
  @ApiOperation({ summary: 'List shipping zones with areas (paginated)' })
  @ApiResponse({ status: 200, type: AdminShippingZonesPageDto })
  listZones(
    @Query(new ZodValidationPipe(shippingListQuerySchema)) query: ShippingListQuery,
  ): Promise<AdminShippingZonesPageDto> {
    return this.shippingService.listZones(query);
  }

  @Post('shipping-zones')
  @Permissions('shipping:write')
  @ApiOperation({ summary: 'Create a shipping zone' })
  @ApiBody({ type: CreateShippingZoneDto })
  @ApiResponse({ status: 201, type: AdminShippingZoneDto })
  createZone(
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(createShippingZoneSchema)) body: CreateShippingZoneInput,
  ): Promise<AdminShippingZoneDto> {
    return this.shippingService.createZone(admin.id, body);
  }

  @Patch('shipping-zones/:id')
  @Permissions('shipping:write')
  @ApiOperation({ summary: 'Update a shipping zone' })
  @ApiBody({ type: UpdateShippingZoneDto })
  @ApiResponse({ status: 200, type: AdminShippingZoneDto })
  updateZone(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateShippingZoneSchema)) body: UpdateShippingZoneInput,
  ): Promise<AdminShippingZoneDto> {
    return this.shippingService.updateZone(id, admin.id, body);
  }

  @Delete('shipping-zones/:id')
  @Permissions('shipping:write')
  @ApiOperation({ summary: 'Delete an unused shipping zone' })
  deleteZone(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
  ): Promise<{ message: string }> {
    return this.shippingService.deleteZone(id, admin.id);
  }

  @Put('shipping-zones/:id/areas')
  @Permissions('shipping:write')
  @ApiOperation({ summary: 'Replace/sync country & region areas for a shipping zone' })
  @ApiBody({ type: PutShippingZoneAreasDto })
  @ApiResponse({ status: 200, type: [AdminShippingZoneAreaDto] })
  putZoneAreas(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(putShippingZoneAreasSchema)) body: PutShippingZoneAreasInput,
  ): Promise<AdminShippingZoneAreaDto[]> {
    return this.shippingService.putZoneAreas(id, admin.id, body);
  }

  // ======================== PLATFORM SHIPPING METHODS ========================

  @Get('shipping-methods')
  @Permissions('shipping:read')
  @ApiOperation({ summary: 'List platform-managed shipping methods (paginated)' })
  @ApiResponse({ status: 200, type: AdminShippingMethodsPageDto })
  listMethods(
    @Query(new ZodValidationPipe(shippingListQuerySchema)) query: ShippingListQuery,
  ): Promise<AdminShippingMethodsPageDto> {
    return this.shippingService.listMethods(query);
  }

  @Post('shipping-methods')
  @Permissions('shipping:write')
  @ApiOperation({ summary: 'Create a platform-managed shipping method' })
  @ApiBody({ type: CreateShippingMethodDto })
  @ApiResponse({ status: 201, type: AdminShippingMethodDto })
  createMethod(
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(createShippingMethodSchema)) body: CreateShippingMethodInput,
  ): Promise<AdminShippingMethodDto> {
    return this.shippingService.createMethod(admin.id, body);
  }

  @Patch('shipping-methods/:id')
  @Permissions('shipping:write')
  @ApiOperation({ summary: 'Update a platform-managed shipping method' })
  @ApiBody({ type: UpdateShippingMethodDto })
  @ApiResponse({ status: 200, type: AdminShippingMethodDto })
  updateMethod(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateShippingMethodSchema)) body: UpdateShippingMethodInput,
  ): Promise<AdminShippingMethodDto> {
    return this.shippingService.updateMethod(id, admin.id, body);
  }

  @Delete('shipping-methods/:id')
  @Permissions('shipping:write')
  @ApiOperation({ summary: 'Delete an unused platform shipping method' })
  deleteMethod(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
  ): Promise<{ message: string }> {
    return this.shippingService.deleteMethod(id, admin.id);
  }

  @Put('shipping-methods/:id/countries')
  @Permissions('shipping:write')
  @ApiOperation({ summary: 'Replace/sync country coverage for a platform shipping method' })
  @ApiBody({ type: PutShippingMethodCountriesDto })
  @ApiResponse({ status: 200, type: AdminShippingMethodDto })
  putMethodCountries(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(putShippingMethodCountriesSchema))
    body: PutShippingMethodCountriesInput,
  ): Promise<AdminShippingMethodDto> {
    return this.shippingService.putMethodCountries(id, admin.id, body);
  }

  // ======================== SHIPPING RATES ========================

  @Get('shipping-rates')
  @Permissions('shipping:read')
  @ApiOperation({ summary: 'List platform shipping rates by method & zone (paginated)' })
  @ApiResponse({ status: 200, type: AdminShippingRatesPageDto })
  listRates(
    @Query(new ZodValidationPipe(listShippingRatesQuerySchema)) query: ListShippingRatesQuery,
  ): Promise<AdminShippingRatesPageDto> {
    return this.shippingService.listRates(query);
  }

  @Post('shipping-rates')
  @Permissions('shipping:write')
  @ApiOperation({ summary: 'Create a shipping rate for a platform method & zone' })
  @ApiBody({ type: CreateShippingRateDto })
  @ApiResponse({ status: 201, type: AdminShippingRateDto })
  createRate(
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(createShippingRateSchema)) body: CreateShippingRateInput,
  ): Promise<AdminShippingRateDto> {
    return this.shippingService.createRate(admin.id, body);
  }

  @Patch('shipping-rates/:id')
  @Permissions('shipping:write')
  @ApiOperation({ summary: 'Update a shipping rate' })
  @ApiBody({ type: UpdateShippingRateDto })
  @ApiResponse({ status: 200, type: AdminShippingRateDto })
  updateRate(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateShippingRateSchema)) body: UpdateShippingRateInput,
  ): Promise<AdminShippingRateDto> {
    return this.shippingService.updateRate(id, admin.id, body);
  }

  @Delete('shipping-rates/:id')
  @Permissions('shipping:write')
  @ApiOperation({ summary: 'Delete a shipping rate' })
  deleteRate(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
  ): Promise<{ message: string }> {
    return this.shippingService.deleteRate(id, admin.id);
  }
}
