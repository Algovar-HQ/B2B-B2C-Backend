import { Body, Controller, Get, Param, Patch, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { type AuthenticatedUser } from '../../common/types/auth-user.type';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { AdminCatalogService } from './admin-catalog.service';
import {
  AdminListingDto,
  AdminListingsPageDto,
  AdminQuestionDto,
  AdminQuestionsPageDto,
  AdminReviewDto,
  AdminReviewsPageDto,
  type ListAdminListingsQuery,
  listAdminListingsQuerySchema,
  type ListAdminQuestionsQuery,
  listAdminQuestionsQuerySchema,
  type ListAdminReviewsQuery,
  listAdminReviewsQuerySchema,
  ModerateQuestionDto,
  type ModerateQuestionInput,
  moderateQuestionSchema,
  ModerateReviewDto,
  type ModerateReviewInput,
  moderateReviewSchema,
  ReviewListingDto,
  type ReviewListingInput,
  reviewListingSchema,
} from './dto/admin-catalog.dto';
import { PlatformStaffGuard } from './guards/platform-staff.guard';

@ApiTags('Admin Marketplace Moderation')
@ApiBearerAuth()
@UseGuards(PlatformStaffGuard)
@Controller('admin')
export class AdminCatalogController {
  constructor(private readonly catalogService: AdminCatalogService) {}

  // ======================== MODERATION (AD-12B) ========================

  @Get('listings')
  @Permissions('moderation:read')
  @ApiOperation({ summary: 'List seller listings moderation queue (paginated)' })
  @ApiResponse({ status: 200, type: AdminListingsPageDto })
  listListings(
    @Query(new ZodValidationPipe(listAdminListingsQuerySchema)) query: ListAdminListingsQuery,
  ): Promise<AdminListingsPageDto> {
    return this.catalogService.listListings(query);
  }

  @Patch('listings/:id/review')
  @Permissions('moderation:write')
  @ApiOperation({ summary: 'Approve, reject, or suspend a seller listing' })
  @ApiBody({ type: ReviewListingDto })
  @ApiResponse({ status: 200, type: AdminListingDto })
  reviewListing(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(reviewListingSchema)) body: ReviewListingInput,
  ): Promise<AdminListingDto> {
    return this.catalogService.reviewListing(id, admin.id, body);
  }

  @Get('questions')
  @Permissions('moderation:read')
  @ApiOperation({ summary: 'List product Q&A moderation queue (paginated)' })
  @ApiResponse({ status: 200, type: AdminQuestionsPageDto })
  listQuestions(
    @Query(new ZodValidationPipe(listAdminQuestionsQuerySchema)) query: ListAdminQuestionsQuery,
  ): Promise<AdminQuestionsPageDto> {
    return this.catalogService.listQuestions(query);
  }

  @Patch('questions/:id')
  @Permissions('moderation:write')
  @ApiOperation({ summary: 'Moderate product Q&A status or answer' })
  @ApiBody({ type: ModerateQuestionDto })
  @ApiResponse({ status: 200, type: AdminQuestionDto })
  moderateQuestion(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(moderateQuestionSchema)) body: ModerateQuestionInput,
  ): Promise<AdminQuestionDto> {
    return this.catalogService.moderateQuestion(id, admin.id, body);
  }

  @Get('reviews')
  @Permissions('moderation:read')
  @ApiOperation({ summary: 'List product & seller review moderation queue (paginated)' })
  @ApiResponse({ status: 200, type: AdminReviewsPageDto })
  listReviews(
    @Query(new ZodValidationPipe(listAdminReviewsQuerySchema)) query: ListAdminReviewsQuery,
  ): Promise<AdminReviewsPageDto> {
    return this.catalogService.listReviews(query);
  }

  @Patch('reviews/:id')
  @Permissions('moderation:write')
  @ApiOperation({ summary: 'Moderate review visibility status' })
  @ApiBody({ type: ModerateReviewDto })
  @ApiResponse({ status: 200, type: AdminReviewDto })
  moderateReview(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(moderateReviewSchema)) body: ModerateReviewInput,
  ): Promise<AdminReviewDto> {
    return this.catalogService.moderateReview(id, admin.id, body);
  }
}
