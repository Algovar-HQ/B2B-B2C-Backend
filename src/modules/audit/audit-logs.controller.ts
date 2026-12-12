import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Permissions } from '../../common/decorators/permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ApiErrorResponseDto } from '../../common/errors/api-error-response.dto';
import { ZodValidationPipe } from '../../common/validation/zod-validation.pipe';
import { PlatformStaffGuard } from '../admin/guards/platform-staff.guard';
import { AuditLogService } from './audit-log.service';
import {
  AuditLogDetailDto,
  type ListAuditLogsQuery,
  listAuditLogsQuerySchema,
  PaginatedAuditLogsDto,
} from './dto/audit-log.dto';

@ApiTags('Admin Audit Logs')
@ApiBearerAuth()
@UseGuards(PlatformStaffGuard)
@Controller('admin/audit-logs')
export class AuditLogsController {
  constructor(private readonly auditLogService: AuditLogService) {}

  @Get()
  @Roles('super_admin', 'platform_admin')
  @Permissions('users:read')
  @ApiOperation({ summary: 'List and filter platform audit logs (paginated)' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'actor_user_id', required: false, type: String })
  @ApiQuery({ name: 'action', required: false, type: String })
  @ApiQuery({ name: 'entity_type', required: false, type: String })
  @ApiQuery({ name: 'entity_id', required: false, type: String })
  @ApiQuery({ name: 'seller_id', required: false, type: String })
  @ApiQuery({ name: 'company_id', required: false, type: String })
  @ApiQuery({ name: 'request_id', required: false, type: String })
  @ApiQuery({ name: 'from', required: false, type: String })
  @ApiQuery({ name: 'to', required: false, type: String })
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiResponse({ status: 200, type: PaginatedAuditLogsDto })
  @ApiResponse({ status: 401, type: ApiErrorResponseDto })
  @ApiResponse({ status: 403, type: ApiErrorResponseDto })
  async listAuditLogs(
    @Query(new ZodValidationPipe(listAuditLogsQuerySchema)) query: ListAuditLogsQuery,
  ): Promise<PaginatedAuditLogsDto> {
    return this.auditLogService.listAuditLogs(query);
  }

  @Get(':id')
  @Roles('super_admin', 'platform_admin')
  @Permissions('users:read')
  @ApiOperation({ summary: 'Get audit log entry details including old/new JSON diffs' })
  @ApiResponse({ status: 200, type: AuditLogDetailDto })
  @ApiResponse({ status: 404, type: ApiErrorResponseDto })
  async getAuditLog(@Param('id') id: string): Promise<AuditLogDetailDto> {
    return this.auditLogService.getAuditLog(id);
  }
}
