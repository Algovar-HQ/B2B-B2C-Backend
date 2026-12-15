import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { type AuthenticatedUser } from '../../common/types/auth-user.type';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { AdminCommunicationsService } from './admin-communications.service';
import {
  AdminNotificationTemplateDto,
  AdminNotificationTemplatesPageDto,
  type AdminNotificationTemplatesQuery,
  adminNotificationTemplatesQuerySchema,
  AdminTranslationDto,
  AdminTranslationsPageDto,
  type AdminTranslationsQuery,
  adminTranslationsQuerySchema,
  CreateNotificationTemplateDto,
  type CreateNotificationTemplateInput,
  createNotificationTemplateSchema,
  PreviewNotificationTemplateDto,
  type PreviewNotificationTemplateInput,
  PreviewNotificationTemplateResponseDto,
  previewNotificationTemplateSchema,
  UpdateNotificationTemplateDto,
  type UpdateNotificationTemplateInput,
  updateNotificationTemplateSchema,
  UpsertTranslationDto,
  type UpsertTranslationInput,
  upsertTranslationSchema,
} from './dto/admin-communications.dto';
import { PlatformStaffGuard } from './guards/platform-staff.guard';

@ApiTags('Admin Translations & Notification Templates')
@ApiBearerAuth('JWT-auth')
@UseGuards(PlatformStaffGuard)
@Controller('admin')
export class AdminCommunicationsController {
  constructor(private readonly communicationsService: AdminCommunicationsService) {}

  // ======================== ENTITY TRANSLATIONS ========================

  @Get('translations')
  @Permissions('translations:read')
  @ApiOperation({ summary: 'List entity translations' })
  @ApiResponse({ status: 200, type: AdminTranslationsPageDto })
  listTranslations(
    @Query(new ZodValidationPipe(adminTranslationsQuerySchema)) query: AdminTranslationsQuery,
  ): Promise<AdminTranslationsPageDto> {
    return this.communicationsService.listTranslations(query);
  }

  @Put('translations')
  @Permissions('translations:write')
  @ApiOperation({ summary: 'Create or update an entity translation' })
  @ApiBody({ type: UpsertTranslationDto })
  @ApiResponse({ status: 200, type: AdminTranslationDto })
  upsertTranslation(
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(upsertTranslationSchema)) body: UpsertTranslationInput,
  ): Promise<AdminTranslationDto> {
    return this.communicationsService.upsertTranslation(admin.id, body);
  }

  @Delete('translations/:id')
  @Permissions('translations:write')
  @ApiOperation({ summary: 'Delete an entity translation' })
  deleteTranslation(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
  ): Promise<{ message: string }> {
    return this.communicationsService.deleteTranslation(id, admin.id);
  }

  // ======================== NOTIFICATION TEMPLATES ========================

  @Get('notification-templates')
  @Permissions('notifications:read')
  @ApiOperation({ summary: 'List notification templates' })
  @ApiResponse({ status: 200, type: AdminNotificationTemplatesPageDto })
  listNotificationTemplates(
    @Query(new ZodValidationPipe(adminNotificationTemplatesQuerySchema))
    query: AdminNotificationTemplatesQuery,
  ): Promise<AdminNotificationTemplatesPageDto> {
    return this.communicationsService.listNotificationTemplates(query);
  }

  @Post('notification-templates')
  @Permissions('notifications:write')
  @ApiOperation({ summary: 'Create a notification template' })
  @ApiBody({ type: CreateNotificationTemplateDto })
  @ApiResponse({ status: 201, type: AdminNotificationTemplateDto })
  createNotificationTemplate(
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(createNotificationTemplateSchema))
    body: CreateNotificationTemplateInput,
  ): Promise<AdminNotificationTemplateDto> {
    return this.communicationsService.createNotificationTemplate(admin.id, body);
  }

  @Patch('notification-templates/:id')
  @Permissions('notifications:write')
  @ApiOperation({ summary: 'Update a notification template' })
  @ApiBody({ type: UpdateNotificationTemplateDto })
  @ApiResponse({ status: 200, type: AdminNotificationTemplateDto })
  updateNotificationTemplate(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
    @Body(new ZodValidationPipe(updateNotificationTemplateSchema))
    body: UpdateNotificationTemplateInput,
  ): Promise<AdminNotificationTemplateDto> {
    return this.communicationsService.updateNotificationTemplate(id, admin.id, body);
  }

  @Delete('notification-templates/:id')
  @Permissions('notifications:write')
  @ApiOperation({ summary: 'Delete a notification template' })
  deleteNotificationTemplate(
    @Param('id') id: string,
    @CurrentUser() admin: AuthenticatedUser,
  ): Promise<{ message: string }> {
    return this.communicationsService.deleteNotificationTemplate(id, admin.id);
  }

  @Post('notification-templates/:id/preview')
  @Permissions('notifications:write')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Render a notification template preview (and optionally send test email)',
  })
  @ApiBody({ type: PreviewNotificationTemplateDto })
  @ApiResponse({ status: 200, type: PreviewNotificationTemplateResponseDto })
  previewNotificationTemplate(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(previewNotificationTemplateSchema))
    body: PreviewNotificationTemplateInput,
  ): Promise<PreviewNotificationTemplateResponseDto> {
    return this.communicationsService.previewNotificationTemplate(id, body);
  }
}
