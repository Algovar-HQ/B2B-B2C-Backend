import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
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
import type { AuthenticatedUser } from '../../common/types/auth-user.type';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { AllowPlatformAdminSeller, SellerRoles } from './decorators/seller-access.decorator';
import {
  CreateGoodsReceiptDto,
  type CreateGoodsReceiptInput,
  createGoodsReceiptSchema,
  CreateStockAdjustmentDto,
  type CreateStockAdjustmentInput,
  createStockAdjustmentSchema,
  CreateSupplierPoDto,
  type CreateSupplierPoInput,
  createSupplierPoSchema,
  GoodsReceiptResponseDto,
  InventoryLevelResponseDto,
  type ListGoodsReceiptsQuery,
  listGoodsReceiptsQuerySchema,
  type ListInventoryQuery,
  listInventoryQuerySchema,
  type ListStockMovementsQuery,
  listStockMovementsQuerySchema,
  type ListSupplierPosQuery,
  listSupplierPosQuerySchema,
  PaginatedGoodsReceiptsDto,
  PaginatedInventoryLevelsDto,
  PaginatedStockMovementsDto,
  PaginatedSupplierPosDto,
  SellerInventoryOptionsDto,
  SupplierPoResponseDto,
  UpdateInventoryLevelDto,
  type UpdateInventoryLevelInput,
  updateInventoryLevelSchema,
  UpdateSupplierPoDto,
  type UpdateSupplierPoInput,
  updateSupplierPoSchema,
} from './dto/seller-inventory.dto';
import { SellerMemberGuard } from './guards/seller-member.guard';
import { SellerInventoryService } from './seller-inventory.service';

@ApiTags('Sellers')
@ApiBearerAuth('JWT-auth')
@Controller('sellers/:id')
@UseGuards(SellerMemberGuard)
export class SellerInventoryController {
  constructor(private readonly sellerInventoryService: SellerInventoryService) {}

  @Get('inventory/options')
  @AllowPlatformAdminSeller()
  @ApiOperation({
    summary: 'List active warehouses, suppliers, listing variants, and currencies for inventory',
  })
  @ApiResponse({ status: 200, type: SellerInventoryOptionsDto })
  getOptions(@Param('id') sellerId: string): Promise<SellerInventoryOptionsDto> {
    return this.sellerInventoryService.getOptions(sellerId);
  }

  @Get('inventory')
  @AllowPlatformAdminSeller()
  @ApiOperation({ summary: 'List inventory levels across warehouses (paginated)' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'warehouse_id', required: false, type: String })
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiQuery({ name: 'low_stock', required: false, type: Boolean })
  @ApiResponse({ status: 200, type: PaginatedInventoryLevelsDto })
  listInventory(
    @Param('id') sellerId: string,
    @Query(new ZodValidationPipe(listInventoryQuerySchema)) query: ListInventoryQuery,
  ): Promise<PaginatedInventoryLevelsDto> {
    return this.sellerInventoryService.listInventory(sellerId, query);
  }

  @Patch('inventory/:inventoryId')
  @SellerRoles('seller_owner', 'seller_manager')
  @ApiOperation({ summary: 'Update reorder_point for an inventory level row' })
  @ApiBody({ type: UpdateInventoryLevelDto })
  @ApiResponse({ status: 200, type: InventoryLevelResponseDto })
  updateInventoryLevel(
    @Param('id') sellerId: string,
    @Param('inventoryId') inventoryId: string,
    @Body(new ZodValidationPipe(updateInventoryLevelSchema)) input: UpdateInventoryLevelInput,
  ): Promise<InventoryLevelResponseDto> {
    return this.sellerInventoryService.updateInventoryLevel(sellerId, inventoryId, input);
  }

  @Post('inventory/adjustments')
  @SellerRoles('seller_owner', 'seller_manager')
  @ApiOperation({
    summary: 'Create a manual stock adjustment atomically (updates level + writes ledger)',
  })
  @ApiBody({ type: CreateStockAdjustmentDto })
  @ApiResponse({ status: 201 })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  createAdjustment(
    @Param('id') sellerId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createStockAdjustmentSchema)) input: CreateStockAdjustmentInput,
  ) {
    return this.sellerInventoryService.createAdjustment(sellerId, user.id, input);
  }

  @Get('supplier-purchase-orders')
  @AllowPlatformAdminSeller()
  @ApiOperation({ summary: 'List supplier purchase orders (paginated)' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiQuery({ name: 'status', required: false, type: String })
  @ApiResponse({ status: 200, type: PaginatedSupplierPosDto })
  listSupplierPos(
    @Param('id') sellerId: string,
    @Query(new ZodValidationPipe(listSupplierPosQuerySchema)) query: ListSupplierPosQuery,
  ): Promise<PaginatedSupplierPosDto> {
    return this.sellerInventoryService.listSupplierPos(sellerId, query);
  }

  @Get('supplier-purchase-orders/:poId')
  @AllowPlatformAdminSeller()
  @ApiOperation({ summary: 'Get a supplier purchase order with items and received quantities' })
  @ApiResponse({ status: 200, type: SupplierPoResponseDto })
  getSupplierPo(
    @Param('id') sellerId: string,
    @Param('poId') poId: string,
  ): Promise<SupplierPoResponseDto> {
    return this.sellerInventoryService.getSupplierPo(sellerId, poId);
  }

  @Post('supplier-purchase-orders')
  @SellerRoles('seller_owner', 'seller_manager')
  @ApiOperation({ summary: 'Create a supplier purchase order with currency & FX snapshot' })
  @ApiBody({ type: CreateSupplierPoDto })
  @ApiResponse({ status: 201, type: SupplierPoResponseDto })
  createSupplierPo(
    @Param('id') sellerId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createSupplierPoSchema)) input: CreateSupplierPoInput,
  ): Promise<SupplierPoResponseDto> {
    return this.sellerInventoryService.createSupplierPo(sellerId, user.id, input);
  }

  @Patch('supplier-purchase-orders/:poId')
  @SellerRoles('seller_owner', 'seller_manager')
  @ApiOperation({ summary: 'Update a supplier purchase order status or metadata' })
  @ApiBody({ type: UpdateSupplierPoDto })
  @ApiResponse({ status: 200, type: SupplierPoResponseDto })
  updateSupplierPo(
    @Param('id') sellerId: string,
    @Param('poId') poId: string,
    @Body(new ZodValidationPipe(updateSupplierPoSchema)) input: UpdateSupplierPoInput,
  ): Promise<SupplierPoResponseDto> {
    return this.sellerInventoryService.updateSupplierPo(sellerId, poId, input);
  }

  @Get('goods-receipts')
  @AllowPlatformAdminSeller()
  @ApiOperation({ summary: 'List goods receipt notes (paginated)' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'supplier_purchase_order_id', required: false, type: String })
  @ApiResponse({ status: 200, type: PaginatedGoodsReceiptsDto })
  listGoodsReceipts(
    @Param('id') sellerId: string,
    @Query(new ZodValidationPipe(listGoodsReceiptsQuerySchema)) query: ListGoodsReceiptsQuery,
  ): Promise<PaginatedGoodsReceiptsDto> {
    return this.sellerInventoryService.listGoodsReceipts(sellerId, query);
  }

  @Post('goods-receipts')
  @SellerRoles('seller_owner', 'seller_manager')
  @ApiOperation({
    summary:
      'Receive goods against a supplier PO (validates received = accepted + rejected, increments on_hand atomically)',
  })
  @ApiBody({ type: CreateGoodsReceiptDto })
  @ApiResponse({ status: 201, type: GoodsReceiptResponseDto })
  createGoodsReceipt(
    @Param('id') sellerId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createGoodsReceiptSchema)) input: CreateGoodsReceiptInput,
  ): Promise<GoodsReceiptResponseDto> {
    return this.sellerInventoryService.createGoodsReceipt(sellerId, user.id, input);
  }

  @Get('stock-movements')
  @AllowPlatformAdminSeller()
  @ApiOperation({ summary: 'List stock movement audit ledger (paginated)' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'warehouse_id', required: false, type: String })
  @ApiQuery({ name: 'listing_variant_id', required: false, type: String })
  @ApiResponse({ status: 200, type: PaginatedStockMovementsDto })
  listStockMovements(
    @Param('id') sellerId: string,
    @Query(new ZodValidationPipe(listStockMovementsQuerySchema)) query: ListStockMovementsQuery,
  ): Promise<PaginatedStockMovementsDto> {
    return this.sellerInventoryService.listStockMovements(sellerId, query);
  }
}
