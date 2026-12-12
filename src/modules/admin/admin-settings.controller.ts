import { Body, Controller, Get, Param, Patch, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ApiErrorResponseDto } from '../../common/errors/api-error-response.dto';
import { type AuthenticatedUser } from '../../common/types/auth-user.type';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { AdminSettingsService } from './admin-settings.service';
import {
  BulkUpdatePlatformSettingsDto,
  type BulkUpdatePlatformSettingsInput,
  bulkUpdatePlatformSettingsSchema,
  PlatformSettingDto,
  UpsertPlatformSettingDto,
  type UpsertPlatformSettingInput,
  upsertPlatformSettingSchema,
} from './dto/admin-settings.dto';
import { PlatformStaffGuard } from './guards/platform-staff.guard';

@ApiTags('Admin Platform Settings')
@ApiBearerAuth()
@UseGuards(PlatformStaffGuard)
@Controller('admin/settings')
export class AdminSettingsController {
  constructor(private readonly adminSettingsService: AdminSettingsService) {}

  @Get()
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:read')
  @ApiOperation({ summary: 'List all platform settings across all configuration groups' })
  @ApiResponse({ status: 200, type: [PlatformSettingDto] })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  listSettings(): Promise<PlatformSettingDto[]> {
    return this.adminSettingsService.listSettings();
  }

  @Get(':key')
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:read')
  @ApiOperation({ summary: 'Get a single platform setting by key' })
  @ApiResponse({ status: 200, type: PlatformSettingDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  getSetting(@Param('key') key: string): Promise<PlatformSettingDto> {
    return this.adminSettingsService.getSetting(key);
  }

  @Put(':key')
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:write')
  @ApiOperation({ summary: 'Upsert a typed platform setting by key with audit logging' })
  @ApiBody({ type: UpsertPlatformSettingDto })
  @ApiResponse({ status: 200, type: PlatformSettingDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  upsertSetting(
    @Param('key') key: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(upsertPlatformSettingSchema)) body: UpsertPlatformSettingInput,
  ): Promise<PlatformSettingDto> {
    return this.adminSettingsService.upsertSetting(key, admin.id, body);
  }

  @Patch()
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:write')
  @ApiOperation({ summary: 'Bulk update multiple platform settings atomically' })
  @ApiBody({ type: BulkUpdatePlatformSettingsDto })
  @ApiResponse({ status: 200, type: [PlatformSettingDto] })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  bulkUpdateSettings(
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(bulkUpdatePlatformSettingsSchema))
    body: BulkUpdatePlatformSettingsInput,
  ): Promise<PlatformSettingDto[]> {
    return this.adminSettingsService.bulkUpdateSettings(admin.id, body);
  }
}
