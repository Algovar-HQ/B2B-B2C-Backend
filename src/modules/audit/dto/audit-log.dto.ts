import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

const numericIdString = z.string().trim().regex(/^\d+$/, 'Must be a numeric ID');

export const listAuditLogsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  actor_user_id: numericIdString.optional(),
  action: z.string().trim().min(1).max(120).optional(),
  entity_type: z.string().trim().min(1).max(80).optional(),
  entity_id: z.string().trim().min(1).max(120).optional(),
  seller_id: numericIdString.optional(),
  company_id: numericIdString.optional(),
  request_id: z.string().trim().min(1).max(128).optional(),
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
  search: z.string().trim().min(1).max(120).optional(),
});

export type ListAuditLogsQuery = z.infer<typeof listAuditLogsQuerySchema>;

export class AuditLogActorDto {
  @ApiProperty({ example: '1' })
  id!: string;

  @ApiPropertyOptional({ example: 'admin@gmail.com', nullable: true })
  email!: string | null;

  @ApiProperty({ example: 'Platform Super Admin' })
  full_name!: string;
}

export class AuditLogItemDto {
  @ApiProperty({ example: '101' })
  id!: string;

  @ApiPropertyOptional({ example: '1', nullable: true })
  actor_user_id!: string | null;

  @ApiPropertyOptional({ type: AuditLogActorDto, nullable: true })
  actor!: AuditLogActorDto | null;

  @ApiProperty({ example: 'ADMIN_ROLE_CREATED' })
  action!: string;

  @ApiProperty({ example: 'role' })
  entity_type!: string;

  @ApiProperty({ example: '7' })
  entity_id!: string;

  @ApiPropertyOptional({ example: null, nullable: true })
  seller_id!: string | null;

  @ApiPropertyOptional({ example: null, nullable: true })
  company_id!: string | null;

  @ApiPropertyOptional({ example: '127.0.0.1', nullable: true })
  ip_address!: string | null;

  @ApiPropertyOptional({ example: 'req-123', nullable: true })
  request_id!: string | null;

  @ApiProperty({ example: '2026-12-12T22:00:00.000Z' })
  created_at!: string;
}

export class AuditLogDetailDto extends AuditLogItemDto {
  @ApiPropertyOptional({ nullable: true })
  old_values!: unknown;

  @ApiPropertyOptional({ nullable: true })
  new_values!: unknown;

  @ApiPropertyOptional({ example: 'Mozilla/5.0', nullable: true })
  user_agent!: string | null;
}

export class AuditLogPaginationMetaDto {
  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 25 })
  limit!: number;

  @ApiProperty({ example: 42 })
  total!: number;

  @ApiProperty({ example: 2 })
  total_pages!: number;
}

export class PaginatedAuditLogsDto {
  @ApiProperty({ type: [AuditLogItemDto] })
  items!: AuditLogItemDto[];

  @ApiProperty({ type: AuditLogPaginationMetaDto })
  meta!: AuditLogPaginationMetaDto;
}
