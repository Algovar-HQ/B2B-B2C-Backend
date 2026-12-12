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
import { Permissions } from '../../common/decorators/permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ApiErrorResponseDto } from '../../common/errors/api-error-response.dto';
import { type AuthenticatedUser } from '../../common/types/auth-user.type';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { AdminRolesService } from './admin-roles.service';
import {
  AdminPermissionDto,
  AdminRoleDto,
  CreateAdminRoleDto,
  type CreateAdminRoleInput,
  createAdminRoleSchema,
  DeleteRoleResponseDto,
  type ListAdminPermissionsQuery,
  listAdminPermissionsQuerySchema,
  type ListAdminRolesQuery,
  listAdminRolesQuerySchema,
  ReplaceRolePermissionsDto,
  type ReplaceRolePermissionsInput,
  replaceRolePermissionsSchema,
  UpdateAdminRoleDto,
  type UpdateAdminRoleInput,
  updateAdminRoleSchema,
} from './dto/admin-roles.dto';
import { PlatformStaffGuard } from './guards/platform-staff.guard';

@ApiTags('Admin RBAC')
@ApiBearerAuth('JWT-auth')
@UseGuards(PlatformStaffGuard)
@Controller('admin')
export class AdminRolesController {
  constructor(private readonly adminRolesService: AdminRolesService) {}

  @Get('permissions')
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:read')
  @ApiOperation({ summary: 'List all RBAC permissions' })
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiResponse({ status: 200, type: [AdminPermissionDto] })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  listPermissions(
    @Query(new ZodValidationPipe(listAdminPermissionsQuerySchema))
    query: ListAdminPermissionsQuery,
  ): Promise<AdminPermissionDto[]> {
    return this.adminRolesService.listPermissions(query);
  }

  @Get('roles')
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:read')
  @ApiOperation({ summary: 'List RBAC roles with assigned permissions' })
  @ApiQuery({
    name: 'scope',
    required: false,
    enum: ['platform', 'company', 'seller', 'customer'],
  })
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiResponse({ status: 200, type: [AdminRoleDto] })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  listRoles(
    @Query(new ZodValidationPipe(listAdminRolesQuerySchema))
    query: ListAdminRolesQuery,
  ): Promise<AdminRoleDto[]> {
    return this.adminRolesService.listRoles(query);
  }

  @Get('roles/:id')
  @Roles('super_admin', 'platform_admin')
  @Permissions('roles:read')
  @ApiOperation({ summary: 'Get RBAC role details by ID' })
  @ApiResponse({ status: 200, type: AdminRoleDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  getRole(@Param('id') id: string): Promise<AdminRoleDto> {
    return this.adminRolesService.getRole(id);
  }

  @Post('roles')
  @Roles('super_admin')
  @Permissions('roles:write')
  @ApiOperation({ summary: 'Create a custom RBAC role (super_admin only)' })
  @ApiBody({ type: CreateAdminRoleDto })
  @ApiResponse({ status: 201, type: AdminRoleDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  createRole(
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(createAdminRoleSchema)) body: CreateAdminRoleInput,
  ): Promise<AdminRoleDto> {
    return this.adminRolesService.createRole(admin.id, body);
  }

  @Patch('roles/:id')
  @Roles('super_admin')
  @Permissions('roles:write')
  @ApiOperation({ summary: 'Update a role name or description (super_admin only)' })
  @ApiBody({ type: UpdateAdminRoleDto })
  @ApiResponse({ status: 200, type: AdminRoleDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  updateRole(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateAdminRoleSchema)) body: UpdateAdminRoleInput,
  ): Promise<AdminRoleDto> {
    return this.adminRolesService.updateRole(id, admin.id, body);
  }

  @Put('roles/:id/permissions')
  @Roles('super_admin')
  @Permissions('roles:write')
  @ApiOperation({ summary: 'Replace assigned permissions for a role (super_admin only)' })
  @ApiBody({ type: ReplaceRolePermissionsDto })
  @ApiResponse({ status: 200, type: AdminRoleDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  replaceRolePermissions(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(replaceRolePermissionsSchema))
    body: ReplaceRolePermissionsInput,
  ): Promise<AdminRoleDto> {
    return this.adminRolesService.replaceRolePermissions(id, admin.id, body.permission_codes);
  }

  @Delete('roles/:id')
  @Roles('super_admin')
  @Permissions('roles:write')
  @ApiOperation({ summary: 'Delete a non-system custom RBAC role (super_admin only)' })
  @ApiResponse({ status: 200, type: DeleteRoleResponseDto })
  @ApiResponse({ status: 400, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  @ApiResponse({ status: 409, type: ApiErrorResponseDto })
  deleteRole(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
  ): Promise<DeleteRoleResponseDto> {
    return this.adminRolesService.deleteRole(id, admin.id);
  }
}
