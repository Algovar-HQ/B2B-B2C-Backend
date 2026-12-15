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
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ApiErrorResponseDto } from '../../common/errors/api-error-response.dto';
import { type AuthenticatedUser } from '../../common/types/auth-user.type';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { AllowPlatformAdminSeller, SellerRoles } from './decorators/seller-access.decorator';
import { SellerActionResponseDto } from './dto/seller.dto';
import {
  CreateSupplierDto,
  type CreateSupplierInput,
  createSupplierSchema,
  CreateWarehouseDto,
  type CreateWarehouseInput,
  createWarehouseSchema,
  type ListSellerMasterDataQuery,
  listSellerMasterDataQuerySchema,
  PaginatedSuppliersDto,
  PaginatedWarehousesDto,
  SupplierDto,
  UpdateSupplierDto,
  type UpdateSupplierInput,
  updateSupplierSchema,
  UpdateWarehouseDto,
  type UpdateWarehouseInput,
  updateWarehouseSchema,
  WarehouseDto,
} from './dto/warehouse-supplier.dto';
import { SellerMemberGuard } from './guards/seller-member.guard';
import { SellerMasterDataService } from './seller-master-data.service';

@ApiTags('Sellers')
@ApiBearerAuth('JWT-auth')
@Controller('sellers/:id')
@UseGuards(SellerMemberGuard)
export class SellerMasterDataController {
  constructor(private readonly masterDataService: SellerMasterDataService) {}

  @Get('warehouses')
  @AllowPlatformAdminSeller()
  @ApiOperation({ summary: 'List seller warehouses (paginated)' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiQuery({ name: 'is_active', required: false, type: Boolean })
  @ApiResponse({ status: 200, type: PaginatedWarehousesDto })
  listWarehouses(
    @Param('id') id: string,
    @Query(new ZodValidationPipe(listSellerMasterDataQuerySchema))
    query: ListSellerMasterDataQuery,
  ): Promise<PaginatedWarehousesDto> {
    return this.masterDataService.listWarehouses(id, query);
  }

  @Post('warehouses')
  @SellerRoles('seller_owner', 'seller_manager')
  @ApiOperation({ summary: 'Create a seller warehouse' })
  @ApiBody({ type: CreateWarehouseDto })
  @ApiResponse({ status: 201, type: WarehouseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  createWarehouse(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createWarehouseSchema)) body: CreateWarehouseInput,
  ): Promise<WarehouseDto> {
    return this.masterDataService.createWarehouse(id, user.id, body);
  }

  @Patch('warehouses/:warehouseId')
  @SellerRoles('seller_owner', 'seller_manager')
  @ApiOperation({ summary: 'Update a seller warehouse' })
  @ApiBody({ type: UpdateWarehouseDto })
  @ApiResponse({ status: 200, type: WarehouseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  updateWarehouse(
    @Param('id') id: string,
    @Param('warehouseId') warehouseId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateWarehouseSchema)) body: UpdateWarehouseInput,
  ): Promise<WarehouseDto> {
    return this.masterDataService.updateWarehouse(id, warehouseId, user.id, body);
  }

  @Post('warehouses/:warehouseId/default')
  @SellerRoles('seller_owner', 'seller_manager')
  @ApiOperation({ summary: 'Set default seller warehouse' })
  @ApiResponse({ status: 201, type: WarehouseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  setDefaultWarehouse(
    @Param('id') id: string,
    @Param('warehouseId') warehouseId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<WarehouseDto> {
    return this.masterDataService.setDefaultWarehouse(id, warehouseId, user.id);
  }

  @Delete('warehouses/:warehouseId')
  @SellerRoles('seller_owner', 'seller_manager')
  @ApiOperation({ summary: 'Delete a seller warehouse' })
  @ApiResponse({ status: 200, type: SellerActionResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  deleteWarehouse(
    @Param('id') id: string,
    @Param('warehouseId') warehouseId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<SellerActionResponseDto> {
    return this.masterDataService.deleteWarehouse(id, warehouseId, user.id);
  }

  @Get('suppliers')
  @AllowPlatformAdminSeller()
  @ApiOperation({ summary: 'List seller suppliers (paginated)' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiQuery({ name: 'is_active', required: false, type: Boolean })
  @ApiResponse({ status: 200, type: PaginatedSuppliersDto })
  listSuppliers(
    @Param('id') id: string,
    @Query(new ZodValidationPipe(listSellerMasterDataQuerySchema))
    query: ListSellerMasterDataQuery,
  ): Promise<PaginatedSuppliersDto> {
    return this.masterDataService.listSuppliers(id, query);
  }

  @Post('suppliers')
  @SellerRoles('seller_owner', 'seller_manager')
  @ApiOperation({ summary: 'Create a seller supplier' })
  @ApiBody({ type: CreateSupplierDto })
  @ApiResponse({ status: 201, type: SupplierDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  createSupplier(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createSupplierSchema)) body: CreateSupplierInput,
  ): Promise<SupplierDto> {
    return this.masterDataService.createSupplier(id, user.id, body);
  }

  @Patch('suppliers/:supplierId')
  @SellerRoles('seller_owner', 'seller_manager')
  @ApiOperation({ summary: 'Update a seller supplier' })
  @ApiBody({ type: UpdateSupplierDto })
  @ApiResponse({ status: 200, type: SupplierDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  updateSupplier(
    @Param('id') id: string,
    @Param('supplierId') supplierId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateSupplierSchema)) body: UpdateSupplierInput,
  ): Promise<SupplierDto> {
    return this.masterDataService.updateSupplier(id, supplierId, user.id, body);
  }

  @Delete('suppliers/:supplierId')
  @SellerRoles('seller_owner', 'seller_manager')
  @ApiOperation({ summary: 'Delete a seller supplier' })
  @ApiResponse({ status: 200, type: SellerActionResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  deleteSupplier(
    @Param('id') id: string,
    @Param('supplierId') supplierId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<SellerActionResponseDto> {
    return this.masterDataService.deleteSupplier(id, supplierId, user.id);
  }
}
