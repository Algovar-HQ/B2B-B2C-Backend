import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Optional,
  Param,
  Patch,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { type Response } from 'express';
import { AppConfigService } from '../../common/config/app-config.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ApiErrorResponseDto } from '../../common/errors/api-error-response.dto';
import { type AuthenticatedUser } from '../../common/types/auth-user.type';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { type UploadedDocumentFile } from '../documents/dto/document.dto';
import {
  type AssignRolesInput,
  AssignRolesDto,
  assignRolesSchema,
  AvatarUploadDto,
  DeactivateAccountResponseDto,
  type ListUsersQuery,
  listUsersQuerySchema,
  PaginatedUsersResponseDto,
  type UpdateProfileInput,
  UpdateProfileDto,
  updateProfileSchema,
  type UpdateUserStatusInput,
  UpdateUserStatusDto,
  updateUserStatusSchema,
  UserProfileDto,
} from './dto/user.dto';
import { UsersService } from './users.service';

@ApiTags('Users')
@ApiBearerAuth('JWT-auth')
@Controller('users')
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    @Optional() private readonly config?: AppConfigService,
  ) {}

  @Get('me')
  @ApiOperation({ summary: 'Get authenticated user profile' })
  @ApiResponse({ status: 200, type: UserProfileDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  getMe(@CurrentUser() user: AuthenticatedUser): Promise<UserProfileDto> {
    return this.usersService.getProfile(user.id);
  }

  @Patch('me')
  @ApiOperation({ summary: 'Update authenticated user profile' })
  @ApiBody({ type: UpdateProfileDto })
  @ApiResponse({ status: 200, type: UserProfileDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  updateMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateProfileSchema)) body: UpdateProfileInput,
  ): Promise<UserProfileDto> {
    return this.usersService.updateProfile(user.id, body);
  }

  @Delete('me')
  @ApiOperation({ summary: 'Deactivate the authenticated user account and revoke active sessions' })
  @ApiResponse({ status: 200, type: DeactivateAccountResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  async deactivateMe(
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) res: Response,
  ): Promise<DeactivateAccountResponseDto> {
    const result = await this.usersService.deactivateSelf(user.id);
    this.clearRefreshCookie(res);
    return result;
  }

  @Post('me/avatar')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(FileInterceptor('file'))
  @RateLimit({ limit: 15, windowSeconds: 60, keyPrefix: 'users:avatar:upload' })
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Upload or replace the authenticated user avatar image (JPEG/PNG/WebP)',
  })
  @ApiBody({ type: AvatarUploadDto })
  @ApiResponse({ status: 200, type: UserProfileDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  @ApiResponse({ status: 413, type: ApiErrorResponseDto })
  @ApiResponse({ status: 429, type: ApiErrorResponseDto })
  uploadMyAvatar(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: UploadedDocumentFile | undefined,
  ): Promise<UserProfileDto> {
    return this.usersService.uploadAvatar(user.id, file);
  }

  @Delete('me/avatar')
  @ApiOperation({ summary: 'Remove the authenticated user avatar image' })
  @ApiResponse({ status: 200, type: UserProfileDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  deleteMyAvatar(@CurrentUser() user: AuthenticatedUser): Promise<UserProfileDto> {
    return this.usersService.deleteAvatar(user.id);
  }

  @Public()
  @Get('avatars/:userId/:fileName')
  @ApiOperation({ summary: 'Stream a user uploaded avatar image' })
  @ApiResponse({ status: 200 })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  async getAvatar(
    @Param('userId') userId: string,
    @Param('fileName') fileName: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { stream, mimeType } = await this.usersService.getAvatarFile(userId, fileName);
    res.set({
      'Content-Type': mimeType,
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'cross-origin',
      'Cache-Control': 'public, max-age=86400, immutable',
    });
    return new StreamableFile(stream);
  }

  @Get()
  @Roles('super_admin', 'platform_admin')
  @Permissions('users:read')
  @ApiOperation({ summary: 'List users (admin only)' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiQuery({ name: 'is_active', required: false, type: Boolean })
  @ApiQuery({ name: 'role', required: false, type: String })
  @ApiResponse({ status: 200, type: PaginatedUsersResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  listUsers(
    @Query(new ZodValidationPipe(listUsersQuerySchema)) query: ListUsersQuery,
  ): Promise<PaginatedUsersResponseDto> {
    return this.usersService.listUsers(query);
  }

  @Get(':id')
  @Roles('super_admin', 'platform_admin')
  @Permissions('users:read')
  @ApiOperation({ summary: 'Get user by ID (admin only)' })
  @ApiResponse({ status: 200, type: UserProfileDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  getUserById(@Param('id') id: string): Promise<UserProfileDto> {
    return this.usersService.getProfile(id);
  }

  @Patch(':id/roles')
  @Roles('super_admin', 'platform_admin')
  @Permissions('users:write')
  @ApiOperation({ summary: 'Replace assigned roles for a user (admin only)' })
  @ApiBody({ type: AssignRolesDto })
  @ApiResponse({ status: 200, type: UserProfileDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  assignRoles(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(assignRolesSchema)) body: AssignRolesInput,
    @CurrentUser() admin: AuthenticatedUser,
  ): Promise<UserProfileDto> {
    return this.usersService.assignRoles(id, body.roles, body.scope, admin.id, admin.roles);
  }

  @Patch(':id/status')
  @Roles('super_admin', 'platform_admin')
  @Permissions('users:write')
  @ApiOperation({ summary: 'Activate or deactivate a user account (admin only)' })
  @ApiBody({ type: UpdateUserStatusDto })
  @ApiResponse({ status: 200, type: UserProfileDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  updateStatus(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(updateUserStatusSchema)) body: UpdateUserStatusInput,
    @CurrentUser() admin: AuthenticatedUser,
  ): Promise<UserProfileDto> {
    return this.usersService.updateUserStatus(id, body.is_active, admin.id, admin.roles);
  }

  @Post(':id/unlock')
  @Roles('super_admin', 'platform_admin')
  @Permissions('users:write')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Clear login lockout counters for a user account (admin only)' })
  @ApiResponse({ status: 200, type: UserProfileDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  unlockUser(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
  ): Promise<UserProfileDto> {
    return this.usersService.unlockUser(id, admin.id);
  }

  @Post(':id/mfa/reset')
  @Roles('super_admin', 'platform_admin')
  @Permissions('users:write')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Reset MFA, remove backup codes, and revoke sessions for account recovery (admin only)',
  })
  @ApiResponse({ status: 200, type: UserProfileDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  resetUserMfa(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
  ): Promise<UserProfileDto> {
    return this.usersService.resetUserMfa(id, admin.id);
  }

  @Post(':id/send-verification-email')
  @Roles('super_admin', 'platform_admin')
  @Permissions('users:write')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Send email verification code to an unverified user (admin only)' })
  @ApiResponse({ status: 200, type: DeactivateAccountResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  sendVerificationEmail(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
  ): Promise<{ message: string }> {
    return this.usersService.sendVerificationEmail(id, admin.id);
  }

  @Post(':id/send-password-reset')
  @Roles('super_admin', 'platform_admin')
  @Permissions('users:write')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Send password reset email to a user account (admin only)' })
  @ApiResponse({ status: 200, type: DeactivateAccountResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  sendPasswordReset(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
  ): Promise<{ message: string }> {
    return this.usersService.sendPasswordResetEmail(id, admin.id);
  }

  private clearRefreshCookie(res: Response): void {
    if (!this.config) return;
    res.clearCookie(this.config.cookieRefreshName, {
      httpOnly: true,
      secure: this.config.cookieSecure,
      sameSite: this.config.cookieSameSite,
      path: this.config.cookiePath,
      ...(this.config.cookieDomain ? { domain: this.config.cookieDomain } : {}),
    });
  }
}
