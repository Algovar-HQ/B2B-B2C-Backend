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
  CreateSellerPromotionDto,
  type CreateSellerPromotionInput,
  createSellerPromotionSchema,
  type ListSellerPromotionsQuery,
  listSellerPromotionsQuerySchema,
  PaginatedSellerPromotionsDto,
  PromotionTargetResponseDto,
  ReplacePromotionTargetsDto,
  type ReplacePromotionTargetsInput,
  replacePromotionTargetsSchema,
  SellerPromotionOptionsDto,
  SellerPromotionResponseDto,
  UpdateSellerPromotionDto,
  type UpdateSellerPromotionInput,
  updateSellerPromotionSchema,
} from './dto/seller-promotion.dto';
import { SellerMemberGuard } from './guards/seller-member.guard';
import { SellerPromotionsService } from './seller-promotions.service';

@ApiTags('Sellers')
@ApiBearerAuth('JWT-auth')
@Controller('sellers/:id/promotions')
@UseGuards(SellerMemberGuard)
export class SellerPromotionsController {
  constructor(private readonly sellerPromotionsService: SellerPromotionsService) {}

  @Get('options')
  @AllowPlatformAdminSeller()
  @ApiOperation({
    summary: 'List promotion options (currencies, countries, seller listings/products/categories)',
  })
  @ApiResponse({ status: 200, type: SellerPromotionOptionsDto })
  getOptions(@Param('id') sellerId: string): Promise<SellerPromotionOptionsDto> {
    return this.sellerPromotionsService.getOptions(sellerId);
  }

  @Get()
  @AllowPlatformAdminSeller()
  @ApiOperation({ summary: 'List seller promotions and coupons (paginated)' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiQuery({ name: 'type', required: false, enum: ['percent', 'fixed', 'free_shipping'] })
  @ApiQuery({ name: 'channel', required: false, enum: ['all', 'b2c', 'b2b'] })
  @ApiQuery({ name: 'is_active', required: false, type: Boolean })
  @ApiResponse({ status: 200, type: PaginatedSellerPromotionsDto })
  listPromotions(
    @Param('id') sellerId: string,
    @Query(new ZodValidationPipe(listSellerPromotionsQuerySchema))
    query: ListSellerPromotionsQuery,
  ): Promise<PaginatedSellerPromotionsDto> {
    return this.sellerPromotionsService.listPromotions(sellerId, query);
  }

  @Get(':promoId')
  @AllowPlatformAdminSeller()
  @ApiOperation({ summary: 'Get a seller promotion with its target rules' })
  @ApiResponse({ status: 200, type: SellerPromotionResponseDto })
  getPromotion(
    @Param('id') sellerId: string,
    @Param('promoId') promoId: string,
  ): Promise<SellerPromotionResponseDto> {
    return this.sellerPromotionsService.getPromotion(sellerId, promoId);
  }

  @Post()
  @SellerRoles('seller_owner', 'seller_manager')
  @ApiOperation({ summary: 'Create a seller store promotion or coupon' })
  @ApiBody({ type: CreateSellerPromotionDto })
  @ApiResponse({ status: 201, type: SellerPromotionResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  createPromotion(
    @Param('id') sellerId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createSellerPromotionSchema))
    input: CreateSellerPromotionInput,
  ): Promise<SellerPromotionResponseDto> {
    return this.sellerPromotionsService.createPromotion(sellerId, user.id, input);
  }

  @Patch(':promoId')
  @SellerRoles('seller_owner', 'seller_manager')
  @ApiOperation({ summary: 'Update a seller store promotion or coupon' })
  @ApiBody({ type: UpdateSellerPromotionDto })
  @ApiResponse({ status: 200, type: SellerPromotionResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  updatePromotion(
    @Param('id') sellerId: string,
    @Param('promoId') promoId: string,
    @Body(new ZodValidationPipe(updateSellerPromotionSchema))
    input: UpdateSellerPromotionInput,
  ): Promise<SellerPromotionResponseDto> {
    return this.sellerPromotionsService.updatePromotion(sellerId, promoId, input);
  }

  @Delete(':promoId')
  @SellerRoles('seller_owner', 'seller_manager')
  @ApiOperation({ summary: 'Delete a seller store promotion or coupon' })
  @ApiResponse({ status: 200 })
  deletePromotion(
    @Param('id') sellerId: string,
    @Param('promoId') promoId: string,
  ): Promise<{ deleted: true }> {
    return this.sellerPromotionsService.deletePromotion(sellerId, promoId);
  }

  @Get(':promoId/targets')
  @AllowPlatformAdminSeller()
  @ApiOperation({ summary: 'List scoping targets for a seller promotion' })
  @ApiResponse({ status: 200, type: [PromotionTargetResponseDto] })
  getTargets(
    @Param('id') sellerId: string,
    @Param('promoId') promoId: string,
  ): Promise<PromotionTargetResponseDto[]> {
    return this.sellerPromotionsService.getTargets(sellerId, promoId);
  }

  @Put(':promoId/targets')
  @SellerRoles('seller_owner', 'seller_manager')
  @ApiOperation({ summary: 'Atomically replace scoping targets for a seller promotion' })
  @ApiBody({ type: ReplacePromotionTargetsDto })
  @ApiResponse({ status: 200, type: [PromotionTargetResponseDto] })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  replaceTargets(
    @Param('id') sellerId: string,
    @Param('promoId') promoId: string,
    @Body(new ZodValidationPipe(replacePromotionTargetsSchema))
    input: ReplacePromotionTargetsInput,
  ): Promise<PromotionTargetResponseDto[]> {
    return this.sellerPromotionsService.replaceTargets(sellerId, promoId, input);
  }
}
