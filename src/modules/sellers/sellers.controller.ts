import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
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
import { type SellerUploadFileFields } from '../documents/documents.service';
import { AllowPlatformAdminSeller, SellerRoles } from './decorators/seller-access.decorator';
import {
  CreateSellerDto,
  type CreateSellerInput,
  CreateSellerInvitationDto,
  type CreateSellerInvitationInput,
  createSellerInvitationSchema,
  CreateSellerPayoutMethodDto,
  type CreateSellerPayoutMethodInput,
  createSellerPayoutMethodSchema,
  CreateSellerPolicyDto,
  type CreateSellerPolicyInput,
  createSellerPolicySchema,
  createSellerSchema,
  CreateSellerTaxRegistrationDto,
  type CreateSellerTaxRegistrationInput,
  createSellerTaxRegistrationSchema,
  type ListSellersQuery,
  listSellersQuerySchema,
  OnboardSellerInvitationDto,
  type OnboardSellerInvitationInput,
  OnboardSellerInvitationResponseDto,
  onboardSellerInvitationSchema,
  PaginatedSellersResponseDto,
  type PreviewSellerInvitationQuery,
  previewSellerInvitationQuerySchema,
  SellerActionResponseDto,
  SellerDto,
  SellerInvitationDto,
  SellerInvitationPreviewDto,
  SellerMemberDto,
  SellerPayoutMethodDto,
  SellerPolicyDto,
  SellerTaxRegistrationDto,
  SellerVerificationDto,
  SellerWithMembershipDto,
  UpdateSellerDto,
  type UpdateSellerInput,
  UpdateSellerMemberDto,
  type UpdateSellerMemberInput,
  updateSellerMemberSchema,
  UpdateSellerPayoutMethodDto,
  type UpdateSellerPayoutMethodInput,
  updateSellerPayoutMethodSchema,
  updateSellerSchema,
  UpdateSellerTaxRegistrationDto,
  type UpdateSellerTaxRegistrationInput,
  updateSellerTaxRegistrationSchema,
  VerifySellerDto,
  type VerifySellerInput,
  verifySellerSchema,
} from './dto/seller.dto';
import { SellerMemberGuard } from './guards/seller-member.guard';
import { SellersService } from './sellers.service';

@ApiTags('Sellers')
@ApiBearerAuth('JWT-auth')
@Controller('sellers')
export class SellersController {
  constructor(
    private readonly sellersService: SellersService,
    private readonly authService: AuthService,
  ) {}

  @Post()
  @Roles('seller', 'super_admin', 'platform_admin')
  @UseInterceptors(
    FileFieldsInterceptor([
      { name: 'trade_license', maxCount: 1 },
      { name: 'tax_certificate', maxCount: 1 },
      { name: 'owner_id', maxCount: 1 },
      { name: 'bank_proof', maxCount: 1 },
    ]),
  )
  @ApiConsumes('multipart/form-data', 'application/json')
  @ApiOperation({
    summary:
      'Step 2 Seller Onboarding: Create a seller store (1 store per user, optionally attach KYC documents in multipart/form-data)',
  })
  @ApiBody({ type: CreateSellerDto })
  @ApiResponse({ status: 201, type: SellerDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  @ApiResponse({ status: 413, type: ApiErrorResponseDto })
  createSeller(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFiles() files: SellerUploadFileFields | undefined,
    @Body(new ZodValidationPipe(createSellerSchema)) body: CreateSellerInput,
  ): Promise<SellerDto> {
    return this.sellersService.createSeller(user.id, body, files);
  }

  @Get()
  @Roles('super_admin', 'platform_admin')
  @Permissions('seller:read')
  @ApiOperation({ summary: 'List seller stores (admin only)' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiQuery({
    name: 'verification_status',
    required: false,
    enum: ['pending', 'approved', 'rejected'],
  })
  @ApiQuery({ name: 'country_code', required: false, type: String })
  @ApiQuery({ name: 'payout_hold', required: false, type: Boolean })
  @ApiResponse({ status: 200, type: PaginatedSellersResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  listSellers(
    @Query(new ZodValidationPipe(listSellersQuerySchema)) query: ListSellersQuery,
  ): Promise<PaginatedSellersResponseDto> {
    return this.sellersService.listSellers(query);
  }

  @Get('mine')
  @ApiOperation({ summary: 'Get the authenticated user’s seller store and membership role' })
  @ApiResponse({ status: 200, type: SellerWithMembershipDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  getMySeller(@CurrentUser() user: AuthenticatedUser): Promise<SellerWithMembershipDto> {
    return this.sellersService.getMySeller(user.id);
  }

  @Public()
  @Get('invitations/preview')
  @RateLimit({ limit: 20, windowSeconds: 60, keyPrefix: 'sellers:invitations:preview' })
  @ApiOperation({
    summary:
      'Preview a pending seller invitation by token (used by frontend redirect form before onboarding or login)',
  })
  @ApiQuery({ name: 'token', required: true, type: String })
  @ApiResponse({ status: 200, type: SellerInvitationPreviewDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 429, type: ApiErrorResponseDto })
  previewInvitation(
    @Query(new ZodValidationPipe(previewSellerInvitationQuerySchema))
    query: PreviewSellerInvitationQuery,
  ): Promise<SellerInvitationPreviewDto> {
    return this.sellersService.previewInvitation(query.token);
  }

  @Public()
  @Post('invitations/onboard')
  @RateLimit({ limit: 10, windowSeconds: 60, keyPrefix: 'sellers:invitations:onboard' })
  @ApiOperation({
    summary:
      'Single-step staff onboarding: register with an invitation token, verify email/phone, join the store, and receive auth tokens',
  })
  @ApiBody({ type: OnboardSellerInvitationDto })
  @ApiResponse({ status: 201, type: OnboardSellerInvitationResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  @ApiResponse({ status: 429, type: ApiErrorResponseDto })
  async onboardInvitation(
    @Body(new ZodValidationPipe(onboardSellerInvitationSchema)) body: OnboardSellerInvitationInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<OnboardSellerInvitationResponseDto> {
    const result = await this.sellersService.onboardInvitation(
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

  @Get(':id')
  @UseGuards(SellerMemberGuard)
  @AllowPlatformAdminSeller()
  @ApiOperation({ summary: 'Get seller store details (active store member or platform admin)' })
  @ApiResponse({ status: 200, type: SellerDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  getSeller(@Param('id') id: string): Promise<SellerDto> {
    return this.sellersService.getSeller(id);
  }

  @Patch(':id')
  @UseGuards(SellerMemberGuard)
  @SellerRoles('seller_owner')
  @ApiOperation({ summary: 'Update seller store profile (seller_owner only)' })
  @ApiBody({ type: UpdateSellerDto })
  @ApiResponse({ status: 200, type: SellerDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  updateSeller(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateSellerSchema)) body: UpdateSellerInput,
  ): Promise<SellerDto> {
    return this.sellersService.updateSeller(id, user.id, body);
  }

  @Get(':id/verifications')
  @UseGuards(SellerMemberGuard)
  @AllowPlatformAdminSeller()
  @ApiOperation({ summary: 'List seller KYC verification submissions' })
  @ApiResponse({ status: 200, type: [SellerVerificationDto] })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  listVerifications(@Param('id') id: string): Promise<SellerVerificationDto[]> {
    return this.sellersService.listVerifications(id);
  }

  @Post(':id/verifications')
  @UseGuards(SellerMemberGuard)
  @SellerRoles('seller_owner')
  @ApiOperation({ summary: 'Submit or resubmit seller KYC verification snapshot (seller_owner)' })
  @ApiResponse({ status: 201, type: SellerVerificationDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  submitVerification(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<SellerVerificationDto> {
    return this.sellersService.submitVerification(id, user.id);
  }

  @Patch(':id/verify')
  @Roles('super_admin', 'platform_admin')
  @Permissions('seller:write')
  @ApiOperation({ summary: 'Approve or reject seller store KYC verification (platform admin)' })
  @ApiBody({ type: VerifySellerDto })
  @ApiResponse({ status: 200, type: SellerDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  verifySeller(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(verifySellerSchema)) body: VerifySellerInput,
  ): Promise<SellerDto> {
    return this.sellersService.verifySeller(id, admin.id, body);
  }

  @Get(':id/members')
  @UseGuards(SellerMemberGuard)
  @AllowPlatformAdminSeller()
  @ApiOperation({ summary: 'List seller store team members' })
  @ApiResponse({ status: 200, type: [SellerMemberDto] })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  listMembers(@Param('id') id: string): Promise<SellerMemberDto[]> {
    return this.sellersService.listMembers(id);
  }

  @Patch(':id/members/:memberId')
  @UseGuards(SellerMemberGuard)
  @SellerRoles('seller_owner')
  @ApiOperation({ summary: 'Update seller member role or status (seller_owner only)' })
  @ApiBody({ type: UpdateSellerMemberDto })
  @ApiResponse({ status: 200, type: SellerMemberDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  updateMember(
    @Param('id') id: string,
    @Param('memberId') memberId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateSellerMemberSchema)) body: UpdateSellerMemberInput,
  ): Promise<SellerMemberDto> {
    return this.sellersService.updateMember(id, memberId, user.id, body);
  }

  @Delete(':id/members/:memberId')
  @UseGuards(SellerMemberGuard)
  @SellerRoles('seller_owner')
  @ApiOperation({ summary: 'Remove a member from the seller store (seller_owner only)' })
  @ApiResponse({ status: 200, type: SellerActionResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  removeMember(
    @Param('id') id: string,
    @Param('memberId') memberId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<SellerActionResponseDto> {
    return this.sellersService.removeMember(id, memberId, user.id);
  }

  @Get(':id/invitations')
  @UseGuards(SellerMemberGuard)
  @SellerRoles('seller_owner')
  @ApiOperation({ summary: 'List seller store invitations (seller_owner only)' })
  @ApiResponse({ status: 200, type: [SellerInvitationDto] })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  listInvitations(@Param('id') id: string): Promise<SellerInvitationDto[]> {
    return this.sellersService.listInvitations(id);
  }

  @Post(':id/invitations')
  @UseGuards(SellerMemberGuard)
  @SellerRoles('seller_owner')
  @ApiOperation({ summary: 'Invite a manager or staff member to the seller store (seller_owner)' })
  @ApiBody({ type: CreateSellerInvitationDto })
  @ApiResponse({ status: 201, type: SellerInvitationDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  createInvitation(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createSellerInvitationSchema)) body: CreateSellerInvitationInput,
  ): Promise<SellerInvitationDto> {
    return this.sellersService.createInvitation(id, user.id, body);
  }

  @Delete(':id/invitations/:invitationId')
  @UseGuards(SellerMemberGuard)
  @SellerRoles('seller_owner')
  @ApiOperation({ summary: 'Revoke a pending seller invitation (seller_owner only)' })
  @ApiResponse({ status: 200, type: SellerActionResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  revokeInvitation(
    @Param('id') id: string,
    @Param('invitationId') invitationId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<SellerActionResponseDto> {
    return this.sellersService.revokeInvitation(id, invitationId, user.id);
  }

  @Get(':id/payout-methods')
  @UseGuards(SellerMemberGuard)
  @SellerRoles('seller_owner')
  @ApiOperation({ summary: 'List seller payout methods (masked last4 only, seller_owner)' })
  @ApiResponse({ status: 200, type: [SellerPayoutMethodDto] })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  listPayoutMethods(@Param('id') id: string): Promise<SellerPayoutMethodDto[]> {
    return this.sellersService.listPayoutMethods(id);
  }

  @Post(':id/payout-methods')
  @UseGuards(SellerMemberGuard)
  @SellerRoles('seller_owner')
  @ApiOperation({ summary: 'Add an encrypted bank/MFS payout method (seller_owner)' })
  @ApiBody({ type: CreateSellerPayoutMethodDto })
  @ApiResponse({ status: 201, type: SellerPayoutMethodDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  addPayoutMethod(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createSellerPayoutMethodSchema))
    body: CreateSellerPayoutMethodInput,
  ): Promise<SellerPayoutMethodDto> {
    return this.sellersService.addPayoutMethod(id, user.id, body);
  }

  @Patch(':id/payout-methods/:methodId')
  @UseGuards(SellerMemberGuard)
  @SellerRoles('seller_owner')
  @ApiOperation({ summary: 'Update a seller payout method (seller_owner)' })
  @ApiBody({ type: UpdateSellerPayoutMethodDto })
  @ApiResponse({ status: 200, type: SellerPayoutMethodDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  updatePayoutMethod(
    @Param('id') id: string,
    @Param('methodId') methodId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateSellerPayoutMethodSchema))
    body: UpdateSellerPayoutMethodInput,
  ): Promise<SellerPayoutMethodDto> {
    return this.sellersService.updatePayoutMethod(id, methodId, user.id, body);
  }

  @Post(':id/payout-methods/:methodId/default')
  @UseGuards(SellerMemberGuard)
  @SellerRoles('seller_owner')
  @ApiOperation({ summary: 'Set default seller payout method (seller_owner)' })
  @ApiResponse({ status: 201, type: SellerPayoutMethodDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  setDefaultPayoutMethod(
    @Param('id') id: string,
    @Param('methodId') methodId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<SellerPayoutMethodDto> {
    return this.sellersService.setDefaultPayoutMethod(id, methodId, user.id);
  }

  @Delete(':id/payout-methods/:methodId')
  @UseGuards(SellerMemberGuard)
  @SellerRoles('seller_owner')
  @ApiOperation({ summary: 'Delete a seller payout method (seller_owner)' })
  @ApiResponse({ status: 200, type: SellerActionResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  deletePayoutMethod(
    @Param('id') id: string,
    @Param('methodId') methodId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<SellerActionResponseDto> {
    return this.sellersService.deletePayoutMethod(id, methodId, user.id);
  }

  @Get(':id/policies')
  @UseGuards(SellerMemberGuard)
  @AllowPlatformAdminSeller()
  @ApiOperation({ summary: 'List seller store policies' })
  @ApiResponse({ status: 200, type: [SellerPolicyDto] })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  listPolicies(@Param('id') id: string): Promise<SellerPolicyDto[]> {
    return this.sellersService.listPolicies(id);
  }

  @Post(':id/policies')
  @UseGuards(SellerMemberGuard)
  @SellerRoles('seller_owner')
  @ApiOperation({ summary: 'Publish a new versioned seller policy (seller_owner)' })
  @ApiBody({ type: CreateSellerPolicyDto })
  @ApiResponse({ status: 201, type: SellerPolicyDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  createPolicy(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createSellerPolicySchema)) body: CreateSellerPolicyInput,
  ): Promise<SellerPolicyDto> {
    return this.sellersService.createPolicy(id, user.id, body);
  }

  @Get(':id/tax-registrations')
  @UseGuards(SellerMemberGuard)
  @AllowPlatformAdminSeller()
  @ApiOperation({ summary: 'List seller country tax registrations' })
  @ApiResponse({ status: 200, type: [SellerTaxRegistrationDto] })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  listTaxRegistrations(@Param('id') id: string): Promise<SellerTaxRegistrationDto[]> {
    return this.sellersService.listTaxRegistrations(id);
  }

  @Post(':id/tax-registrations')
  @UseGuards(SellerMemberGuard)
  @SellerRoles('seller_owner')
  @ApiOperation({ summary: 'Add a seller country tax registration (seller_owner)' })
  @ApiBody({ type: CreateSellerTaxRegistrationDto })
  @ApiResponse({ status: 201, type: SellerTaxRegistrationDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  createTaxRegistration(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createSellerTaxRegistrationSchema))
    body: CreateSellerTaxRegistrationInput,
  ): Promise<SellerTaxRegistrationDto> {
    return this.sellersService.createTaxRegistration(id, user.id, body);
  }

  @Patch(':id/tax-registrations/:registrationId')
  @UseGuards(SellerMemberGuard)
  @SellerRoles('seller_owner')
  @ApiOperation({ summary: 'Update a seller country tax registration (seller_owner)' })
  @ApiBody({ type: UpdateSellerTaxRegistrationDto })
  @ApiResponse({ status: 200, type: SellerTaxRegistrationDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  updateTaxRegistration(
    @Param('id') id: string,
    @Param('registrationId') registrationId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateSellerTaxRegistrationSchema))
    body: UpdateSellerTaxRegistrationInput,
  ): Promise<SellerTaxRegistrationDto> {
    return this.sellersService.updateTaxRegistration(id, registrationId, user.id, body);
  }

  @Delete(':id/tax-registrations/:registrationId')
  @UseGuards(SellerMemberGuard)
  @SellerRoles('seller_owner')
  @ApiOperation({ summary: 'Delete a seller country tax registration (seller_owner)' })
  @ApiResponse({ status: 200, type: SellerActionResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  deleteTaxRegistration(
    @Param('id') id: string,
    @Param('registrationId') registrationId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<SellerActionResponseDto> {
    return this.sellersService.deleteTaxRegistration(id, registrationId, user.id);
  }
}
