import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ApiErrorResponseDto } from '../../common/errors/api-error-response.dto';
import { type AuthenticatedUser } from '../../common/types/auth-user.type';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { AdminLocalesService } from './admin-locales.service';
import {
  AdminLocaleDto,
  CreateAdminLocaleDto,
  type CreateAdminLocaleInput,
  createAdminLocaleSchema,
  DeleteLocaleResponseDto,
  UpdateAdminLocaleDto,
  type UpdateAdminLocaleInput,
  updateAdminLocaleSchema,
} from './dto/admin-locales.dto';
import { PlatformStaffGuard } from './guards/platform-staff.guard';

@ApiTags('Admin Multi-Language (Locales)')
@ApiBearerAuth()
@UseGuards(PlatformStaffGuard)
@Controller('admin/locales')
export class AdminLocalesController {
  constructor(private readonly adminLocalesService: AdminLocalesService) {}

  @Get()
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:read')
  @ApiOperation({ summary: 'List all supported platform languages/locales' })
  @ApiResponse({ status: 200, type: [AdminLocaleDto] })
  listLocales(): Promise<AdminLocaleDto[]> {
    return this.adminLocalesService.listLocales();
  }

  @Post()
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:write')
  @ApiOperation({ summary: 'Add a supported platform language/locale' })
  @ApiBody({ type: CreateAdminLocaleDto })
  @ApiResponse({ status: 201, type: AdminLocaleDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  createLocale(
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(createAdminLocaleSchema)) body: CreateAdminLocaleInput,
  ): Promise<AdminLocaleDto> {
    return this.adminLocalesService.createLocale(admin.id, body);
  }

  @Patch(':code')
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:write')
  @ApiOperation({ summary: 'Update language name, active status, or set as default language' })
  @ApiBody({ type: UpdateAdminLocaleDto })
  @ApiResponse({ status: 200, type: AdminLocaleDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  updateLocale(
    @Param('code') code: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateAdminLocaleSchema)) body: UpdateAdminLocaleInput,
  ): Promise<AdminLocaleDto> {
    return this.adminLocalesService.updateLocale(code, admin.id, body);
  }

  @Delete(':code')
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:write')
  @ApiOperation({ summary: 'Delete an unused non-default language' })
  @ApiResponse({ status: 200, type: DeleteLocaleResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  deleteLocale(
    @Param('code') code: string,
    @CurrentUser() admin: AuthenticatedUser,
  ): Promise<DeleteLocaleResponseDto> {
    return this.adminLocalesService.deleteLocale(code, admin.id);
  }
}
