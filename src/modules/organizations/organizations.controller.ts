import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ApiErrorResponseDto } from '../../common/errors/api-error-response.dto';
import { type AuthenticatedUser } from '../../common/types/auth-user.type';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { AllowPlatformAdmin, OrgRoles } from './decorators/org-access.decorator';
import {
  AcceptInvitationDto,
  type AcceptInvitationInput,
  AcceptInvitationResponseDto,
  acceptInvitationSchema,
  CreateBranchDto,
  type CreateBranchInput,
  createBranchSchema,
  CreateInvitationDto,
  type CreateInvitationInput,
  createInvitationSchema,
  CreateOrganizationDto,
  type CreateOrganizationInput,
  createOrganizationSchema,
  InvitationDto,
  OrganizationActionResponseDto,
  OrganizationBranchDto,
  OrganizationDto,
  OrganizationMemberDto,
  OrganizationSummaryDto,
  UpdateBranchDto,
  type UpdateBranchInput,
  updateBranchSchema,
  UpdateMemberDto,
  type UpdateMemberInput,
  updateMemberSchema,
  UpdateOrganizationDto,
  type UpdateOrganizationInput,
  updateOrganizationSchema,
  VerifyOrganizationDto,
  type VerifyOrganizationInput,
  verifyOrganizationSchema,
} from './dto/organization.dto';
import { OrganizationMemberGuard } from './guards/organization-member.guard';
import { OrganizationsService } from './organizations.service';

@ApiTags('Organizations')
@ApiBearerAuth('JWT-auth')
@Controller('organizations')
export class OrganizationsController {
  constructor(private readonly organizationsService: OrganizationsService) {}

  @Post()
  @Roles('b2b_buyer', 'super_admin', 'platform_admin')
  @ApiOperation({
    summary:
      'Step 2 B2B Onboarding: Create an organization (requires verified email or phone first)',
  })
  @ApiBody({ type: CreateOrganizationDto })
  @ApiResponse({ status: 201, type: OrganizationDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  createOrganization(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createOrganizationSchema)) body: CreateOrganizationInput,
  ): Promise<OrganizationDto> {
    return this.organizationsService.createOrganization(user.id, body);
  }

  @Get('mine')
  @ApiOperation({ summary: 'List all organizations the authenticated user belongs to' })
  @ApiResponse({ status: 200, type: [OrganizationSummaryDto] })
  listMyOrganizations(@CurrentUser() user: AuthenticatedUser): Promise<OrganizationSummaryDto[]> {
    return this.organizationsService.listMyOrganizations(user.id);
  }

  @Post('invitations/accept')
  @ApiOperation({ summary: 'Accept an organization invitation using its token' })
  @ApiBody({ type: AcceptInvitationDto })
  @ApiResponse({ status: 201, type: AcceptInvitationResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  acceptInvitation(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(acceptInvitationSchema)) body: AcceptInvitationInput,
  ): Promise<AcceptInvitationResponseDto> {
    return this.organizationsService.acceptInvitation(user.id, body.token);
  }

  @Get(':id')
  @UseGuards(OrganizationMemberGuard)
  @AllowPlatformAdmin()
  @ApiOperation({ summary: 'Get organization details (active org member or platform admin)' })
  @ApiResponse({ status: 200, type: OrganizationDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  getOrganization(@Param('id') id: string): Promise<OrganizationDto> {
    return this.organizationsService.getOrganization(id);
  }

  @Patch(':id')
  @UseGuards(OrganizationMemberGuard)
  @OrgRoles('org_admin')
  @ApiOperation({ summary: 'Update organization profile (org_admin only)' })
  @ApiBody({ type: UpdateOrganizationDto })
  @ApiResponse({ status: 200, type: OrganizationDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  updateOrganization(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateOrganizationSchema)) body: UpdateOrganizationInput,
  ): Promise<OrganizationDto> {
    return this.organizationsService.updateOrganization(id, user.id, body);
  }

  @Patch(':id/verify')
  @Roles('super_admin', 'platform_admin')
  @ApiOperation({ summary: 'Approve or reject organization verification (platform admin only)' })
  @ApiBody({ type: VerifyOrganizationDto })
  @ApiResponse({ status: 200, type: OrganizationDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  verifyOrganization(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(verifyOrganizationSchema)) body: VerifyOrganizationInput,
  ): Promise<OrganizationDto> {
    return this.organizationsService.verifyOrganization(id, admin.id, body);
  }

  @Get(':id/branches')
  @UseGuards(OrganizationMemberGuard)
  @AllowPlatformAdmin()
  @ApiOperation({ summary: 'List branches for an organization' })
  @ApiResponse({ status: 200, type: [OrganizationBranchDto] })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  listBranches(@Param('id') id: string): Promise<OrganizationBranchDto[]> {
    return this.organizationsService.listBranches(id);
  }

  @Post(':id/branches')
  @UseGuards(OrganizationMemberGuard)
  @OrgRoles('org_admin')
  @ApiOperation({ summary: 'Create an organization branch (org_admin only)' })
  @ApiBody({ type: CreateBranchDto })
  @ApiResponse({ status: 201, type: OrganizationBranchDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  createBranch(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createBranchSchema)) body: CreateBranchInput,
  ): Promise<OrganizationBranchDto> {
    return this.organizationsService.createBranch(id, user.id, body);
  }

  @Patch(':id/branches/:branchId')
  @UseGuards(OrganizationMemberGuard)
  @OrgRoles('org_admin')
  @ApiOperation({ summary: 'Update an organization branch (org_admin only)' })
  @ApiBody({ type: UpdateBranchDto })
  @ApiResponse({ status: 200, type: OrganizationBranchDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  updateBranch(
    @Param('id') id: string,
    @Param('branchId') branchId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateBranchSchema)) body: UpdateBranchInput,
  ): Promise<OrganizationBranchDto> {
    return this.organizationsService.updateBranch(id, branchId, user.id, body);
  }

  @Get(':id/members')
  @UseGuards(OrganizationMemberGuard)
  @AllowPlatformAdmin()
  @ApiOperation({ summary: 'List organization members' })
  @ApiResponse({ status: 200, type: [OrganizationMemberDto] })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  listMembers(@Param('id') id: string): Promise<OrganizationMemberDto[]> {
    return this.organizationsService.listMembers(id);
  }

  @Patch(':id/members/:memberId')
  @UseGuards(OrganizationMemberGuard)
  @OrgRoles('org_admin')
  @ApiOperation({ summary: 'Update member role, branch, spending limit, or status (org_admin)' })
  @ApiBody({ type: UpdateMemberDto })
  @ApiResponse({ status: 200, type: OrganizationMemberDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  updateMember(
    @Param('id') id: string,
    @Param('memberId') memberId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateMemberSchema)) body: UpdateMemberInput,
  ): Promise<OrganizationMemberDto> {
    return this.organizationsService.updateMember(id, memberId, user.id, body);
  }

  @Delete(':id/members/:memberId')
  @UseGuards(OrganizationMemberGuard)
  @OrgRoles('org_admin')
  @ApiOperation({ summary: 'Remove a member from the organization (org_admin only)' })
  @ApiResponse({ status: 200, type: OrganizationActionResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  removeMember(
    @Param('id') id: string,
    @Param('memberId') memberId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<OrganizationActionResponseDto> {
    return this.organizationsService.removeMember(id, memberId, user.id);
  }

  @Get(':id/invitations')
  @UseGuards(OrganizationMemberGuard)
  @OrgRoles('org_admin')
  @ApiOperation({ summary: 'List invitations for the organization (org_admin only)' })
  @ApiResponse({ status: 200, type: [InvitationDto] })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  listInvitations(@Param('id') id: string): Promise<InvitationDto[]> {
    return this.organizationsService.listInvitations(id);
  }

  @Post(':id/invitations')
  @UseGuards(OrganizationMemberGuard)
  @OrgRoles('org_admin')
  @ApiOperation({ summary: 'Invite a buyer/approver/admin to the organization (org_admin only)' })
  @ApiBody({ type: CreateInvitationDto })
  @ApiResponse({ status: 201, type: InvitationDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  createInvitation(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createInvitationSchema)) body: CreateInvitationInput,
  ): Promise<InvitationDto> {
    return this.organizationsService.createInvitation(id, user.id, body);
  }

  @Delete(':id/invitations/:invitationId')
  @UseGuards(OrganizationMemberGuard)
  @OrgRoles('org_admin')
  @ApiOperation({ summary: 'Revoke a pending organization invitation (org_admin only)' })
  @ApiResponse({ status: 200, type: OrganizationActionResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  revokeInvitation(
    @Param('id') id: string,
    @Param('invitationId') invitationId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<OrganizationActionResponseDto> {
    return this.organizationsService.revokeInvitation(id, invitationId, user.id);
  }
}
