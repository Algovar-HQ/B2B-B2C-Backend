import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, Res } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { type Request, type Response } from 'express';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ApiErrorResponseDto } from '../../common/errors/api-error-response.dto';
import {
  extractRequestClientContext,
  setCookieFromDescriptor,
} from '../../common/http/request-context.util';
import { type AuthenticatedUser } from '../../common/types/auth-user.type';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { AuthService } from '../auth/auth.service';
import {
  CreatePlatformInvitationDto,
  type CreatePlatformInvitationInput,
  createPlatformInvitationSchema,
  OnboardPlatformInvitationDto,
  type OnboardPlatformInvitationInput,
  OnboardPlatformInvitationResponseDto,
  onboardPlatformInvitationSchema,
  PlatformInvitationDto,
  PlatformInvitationPreviewDto,
  PlatformStaffActionResponseDto,
  PlatformStaffMemberDto,
  type PreviewPlatformInvitationQuery,
  previewPlatformInvitationQuerySchema,
  UpdatePlatformStaffDto,
  type UpdatePlatformStaffInput,
  updatePlatformStaffSchema,
} from './dto/platform-staff.dto';
import { PlatformStaffService } from './platform-staff.service';

@ApiTags('Platform Staff')
@ApiBearerAuth('JWT-auth')
@Controller('platform-staff')
export class PlatformStaffController {
  constructor(
    private readonly platformStaffService: PlatformStaffService,
    private readonly authService: AuthService,
  ) {}

  @Public()
  @Get('invitations/preview')
  @RateLimit({ limit: 20, windowSeconds: 60, keyPrefix: 'platform_staff:invitations:preview' })
  @ApiOperation({
    summary:
      'Preview a pending platform staff invitation by token (used by frontend redirect form before onboarding)',
  })
  @ApiQuery({ name: 'token', required: true, type: String })
  @ApiResponse({ status: 200, type: PlatformInvitationPreviewDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 429, type: ApiErrorResponseDto })
  previewInvitation(
    @Query(new ZodValidationPipe(previewPlatformInvitationQuerySchema))
    query: PreviewPlatformInvitationQuery,
  ): Promise<PlatformInvitationPreviewDto> {
    return this.platformStaffService.previewInvitation(query.token);
  }

  @Public()
  @Post('invitations/onboard')
  @RateLimit({ limit: 10, windowSeconds: 60, keyPrefix: 'platform_staff:invitations:onboard' })
  @ApiOperation({
    summary:
      'Single-step platform staff onboarding: register with an invitation token, verify email/phone, join platform_staff, and receive auth tokens',
  })
  @ApiBody({ type: OnboardPlatformInvitationDto })
  @ApiResponse({ status: 201, type: OnboardPlatformInvitationResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  @ApiResponse({ status: 429, type: ApiErrorResponseDto })
  async onboardInvitation(
    @Body(new ZodValidationPipe(onboardPlatformInvitationSchema))
    body: OnboardPlatformInvitationInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<OnboardPlatformInvitationResponseDto> {
    const result = await this.platformStaffService.onboardInvitation(
      body,
      extractRequestClientContext(req),
    );
    setCookieFromDescriptor(
      res,
      this.authService.getRefreshCookieDescriptor(),
      result.tokens.refresh_token,
    );
    return result;
  }

  @Get('invitations')
  @Roles('super_admin')
  @Permissions('staff:read')
  @ApiOperation({ summary: 'List platform staff invitations (super_admin only)' })
  @ApiResponse({ status: 200, type: [PlatformInvitationDto] })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  listInvitations(): Promise<PlatformInvitationDto[]> {
    return this.platformStaffService.listInvitations();
  }

  @Post('invitations')
  @Roles('super_admin')
  @Permissions('staff:write')
  @ApiOperation({
    summary: 'Invite a new platform staff member (super_admin only, new accounts only)',
  })
  @ApiBody({ type: CreatePlatformInvitationDto })
  @ApiResponse({ status: 201, type: PlatformInvitationDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  createInvitation(
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(createPlatformInvitationSchema))
    body: CreatePlatformInvitationInput,
  ): Promise<PlatformInvitationDto> {
    return this.platformStaffService.createInvitation(admin.id, body);
  }

  @Delete('invitations/:invitationId')
  @Roles('super_admin')
  @Permissions('staff:write')
  @ApiOperation({ summary: 'Revoke a pending platform staff invitation (super_admin only)' })
  @ApiResponse({ status: 200, type: PlatformStaffActionResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  revokeInvitation(
    @Param('invitationId') invitationId: string,
    @CurrentUser() admin: AuthenticatedUser,
  ): Promise<PlatformStaffActionResponseDto> {
    return this.platformStaffService.revokeInvitation(invitationId, admin.id);
  }

  @Get()
  @Roles('super_admin', 'platform_admin')
  @Permissions('staff:read')
  @ApiOperation({ summary: 'List platform staff members (platform admins)' })
  @ApiResponse({ status: 200, type: [PlatformStaffMemberDto] })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  listStaff(): Promise<PlatformStaffMemberDto[]> {
    return this.platformStaffService.listStaff();
  }

  @Patch(':userId')
  @Roles('super_admin')
  @Permissions('staff:write')
  @ApiOperation({ summary: 'Update platform staff role or status (super_admin only)' })
  @ApiBody({ type: UpdatePlatformStaffDto })
  @ApiResponse({ status: 200, type: PlatformStaffMemberDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  updateStaff(
    @Param('userId') userId: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(updatePlatformStaffSchema)) body: UpdatePlatformStaffInput,
  ): Promise<PlatformStaffMemberDto> {
    return this.platformStaffService.updateStaff(userId, admin.id, body);
  }

  @Delete(':userId')
  @Roles('super_admin')
  @Permissions('staff:write')
  @ApiOperation({ summary: 'Remove a platform staff member (super_admin only)' })
  @ApiResponse({ status: 200, type: PlatformStaffActionResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  removeStaff(
    @Param('userId') userId: string,
    @CurrentUser() admin: AuthenticatedUser,
  ): Promise<PlatformStaffActionResponseDto> {
    return this.platformStaffService.removeStaff(userId, admin.id);
  }
}
