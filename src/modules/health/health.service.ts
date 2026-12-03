import { Inject, Injectable, Optional } from '@nestjs/common';
import { AppConfigService } from '../../common/config/app-config.service';
import { type HealthCheckResponseDto } from './dto/health-response.dto';

export const DATABASE_HEALTH_CHECKER = Symbol('DATABASE_HEALTH_CHECKER');

export interface DatabaseHealthChecker {
  checkConnection(): Promise<{ status: 'up' | 'down'; latency_ms: number }>;
}

@Injectable()
export class HealthService {
  constructor(
    private readonly config: AppConfigService,
    @Optional()
    @Inject(DATABASE_HEALTH_CHECKER)
    private readonly dbChecker?: DatabaseHealthChecker,
  ) {}

  getLiveness(): HealthCheckResponseDto {
    return {
      status: 'ok',
      service: this.config.appName,
      version: this.config.appVersion,
      environment: this.config.nodeEnv,
      timestamp: new Date().toISOString(),
      uptime_seconds: Number(process.uptime().toFixed(2)),
    };
  }

  async getReadiness(): Promise<{
    ready: boolean;
    payload: HealthCheckResponseDto;
  }> {
    const base = this.getLiveness();

    if (!this.dbChecker) {
      return {
        ready: true,
        payload: {
          ...base,
          checks: {
            database: { status: 'not_configured' },
          },
        },
      };
    }

    const dbStatus = await this.dbChecker.checkConnection();
    const ready = dbStatus.status === 'up';

    return {
      ready,
      payload: {
        ...base,
        status: ready ? 'ok' : 'degraded',
        checks: {
          database: dbStatus,
        },
      },
    };
  }
}
