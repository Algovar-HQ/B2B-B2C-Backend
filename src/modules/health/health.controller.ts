import { Controller, Get, HttpStatus } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator';
import { AppException } from '../../common/errors/app.exception';
import { ApiErrorResponseDto } from '../../common/errors/api-error-response.dto';
import { ErrorCode } from '../../common/errors/error-codes';
import { HealthCheckResponseDto } from './dto/health-response.dto';
import { HealthService } from './health.service';

@ApiTags('Health')
@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  @ApiOperation({ summary: 'Service liveness check' })
  @ApiResponse({ status: 200, type: HealthCheckResponseDto })
  getHealth(): HealthCheckResponseDto {
    return this.healthService.getLiveness();
  }

  @Get('live')
  @ApiOperation({ summary: 'Kubernetes/process liveness probe' })
  @ApiResponse({ status: 200, type: HealthCheckResponseDto })
  getLiveness(): HealthCheckResponseDto {
    return this.healthService.getLiveness();
  }

  @Get('ready')
  @ApiOperation({ summary: 'Service readiness check (including database when configured)' })
  @ApiResponse({ status: 200, type: HealthCheckResponseDto })
  @ApiResponse({ status: 503, type: ApiErrorResponseDto })
  async getReadiness(): Promise<HealthCheckResponseDto> {
    const { ready, payload } = await this.healthService.getReadiness();
    if (!ready) {
      throw new AppException({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        code: ErrorCode.SERVICE_UNAVAILABLE,
        message: 'Service dependencies are not ready',
      });
    }
    return payload;
  }
}
