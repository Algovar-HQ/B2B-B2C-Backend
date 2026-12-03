import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class HealthCheckResponseDto {
  @ApiProperty({ example: 'ok', enum: ['ok', 'degraded'] })
  status!: 'ok' | 'degraded';

  @ApiProperty({ example: 'B2B-B2C Backend API' })
  service!: string;

  @ApiProperty({ example: '0.1.0' })
  version!: string;

  @ApiProperty({ example: 'development' })
  environment!: string;

  @ApiProperty({ example: '2026-12-03T18:00:00.000Z' })
  timestamp!: string;

  @ApiProperty({ example: 12.34 })
  uptime_seconds!: number;

  @ApiPropertyOptional({
    example: { database: { status: 'up', latency_ms: 2 } },
  })
  checks?: {
    database?: {
      status: 'up' | 'down' | 'not_configured';
      latency_ms?: number;
    };
  };
}
