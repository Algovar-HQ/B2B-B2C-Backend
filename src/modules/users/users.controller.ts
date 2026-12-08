import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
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
import {
  type AssignRolesInput,
  AssignRolesDto,
  assignRolesSchema,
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
  constructor(private readonly usersService: UsersService) {}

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
  updateMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateProfileSchema)) body: UpdateProfileInput,
  ): Promise<UserProfileDto> {
    return this.usersService.updateProfile(user.id, body);
  }

  @Get()
  @Roles('super_admin', 'platform_admin')
  @Permissions('users:read')
  @ApiOperation({ summary: 'List users (admin only)' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'search', required: false, type: String })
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
  ): Promise<UserProfileDto> {
    return this.usersService.assignRoles(id, body.roles, body.scope);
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
  ): Promise<UserProfileDto> {
    return this.usersService.updateUserStatus(id, body.is_active);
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
}
