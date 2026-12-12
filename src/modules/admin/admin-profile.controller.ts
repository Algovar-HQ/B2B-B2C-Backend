import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { ApiErrorResponseDto } from '../../common/errors/api-error-response.dto';
import { type AuthenticatedUser } from '../../common/types/auth-user.type';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { type UploadedDocumentFile } from '../documents/dto/document.dto';
import { AvatarUploadDto } from '../users/dto/user.dto';
import { AdminProfileService } from './admin-profile.service';
import { RequireStaffMfa } from './decorators/require-staff-mfa.decorator';
import {
  AdminProfileDto,
  AdminSecurityStatusDto,
  UpdateAdminProfileDto,
  type UpdateAdminProfileInput,
  updateAdminProfileSchema,
} from './dto/admin-profile.dto';
import { PlatformStaffGuard } from './guards/platform-staff.guard';

@ApiTags('Admin Profile')
@ApiBearerAuth('JWT-auth')
@UseGuards(PlatformStaffGuard)
@Controller('admin/profile')
export class AdminProfileController {
  constructor(private readonly adminProfileService: AdminProfileService) {}

  @Get()
  @ApiOperation({ summary: 'Get authenticated platform staff admin profile' })
  @ApiResponse({ status: 200, type: AdminProfileDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  getProfile(@CurrentUser() user: AuthenticatedUser): Promise<AdminProfileDto> {
    return this.adminProfileService.getProfile(user.id);
  }

  @Patch()
  @ApiOperation({ summary: 'Update authenticated platform staff admin profile' })
  @ApiBody({ type: UpdateAdminProfileDto })
  @ApiResponse({ status: 200, type: AdminProfileDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  updateProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateAdminProfileSchema)) body: UpdateAdminProfileInput,
  ): Promise<AdminProfileDto> {
    return this.adminProfileService.updateProfile(user.id, body);
  }

  @Post('avatar')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(FileInterceptor('file'))
  @RateLimit({ limit: 15, windowSeconds: 60, keyPrefix: 'admin:profile:avatar:upload' })
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload or replace the authenticated admin avatar (JPEG/PNG/WebP)' })
  @ApiBody({ type: AvatarUploadDto })
  @ApiResponse({ status: 200, type: AdminProfileDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 413, type: ApiErrorResponseDto })
  @ApiResponse({ status: 429, type: ApiErrorResponseDto })
  uploadAvatar(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file: UploadedDocumentFile | undefined,
  ): Promise<AdminProfileDto> {
    return this.adminProfileService.uploadAvatar(user.id, file);
  }

  @Delete('avatar')
  @ApiOperation({ summary: 'Remove the authenticated admin avatar image' })
  @ApiResponse({ status: 200, type: AdminProfileDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  deleteAvatar(@CurrentUser() user: AuthenticatedUser): Promise<AdminProfileDto> {
    return this.adminProfileService.deleteAvatar(user.id);
  }

  @Get('security-status')
  @RequireStaffMfa()
  @ApiOperation({
    summary: 'Get admin security posture (requires active platform staff with TOTP MFA enabled)',
  })
  @ApiResponse({ status: 200, type: AdminSecurityStatusDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  getSecurityStatus(@CurrentUser() user: AuthenticatedUser): Promise<AdminSecurityStatusDto> {
    return this.adminProfileService.getSecurityStatus(user.id);
  }
}
