import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { Pool } from 'pg';
import { AppConfigService } from '../common/config/app-config.service';
import { type DatabaseHealthChecker } from '../modules/health/health.service';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy, DatabaseHealthChecker
{
  private readonly logger = new Logger(PrismaService.name);
  private readonly pool: Pool;

  constructor(config: AppConfigService) {
    const pool = new Pool({
      connectionString: config.databaseUrl,
    });
    const adapter = new PrismaPg(pool);
    super({ adapter });
    this.pool = pool;
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
    await this.$queryRaw`SELECT 1`;
    this.logger.log('PostgreSQL connection established via PrismaPg adapter');
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
    await this.pool.end();
    this.logger.log('PostgreSQL connection pool closed');
  }

  async checkConnection(): Promise<{ status: 'up' | 'down'; latency_ms: number }> {
    const startedAt = Date.now();
    try {
      await this.$queryRaw`SELECT 1`;
      return {
        status: 'up',
        latency_ms: Date.now() - startedAt,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown database error';
      this.logger.warn(`Database readiness check failed: ${message}`);
      return {
        status: 'down',
        latency_ms: Date.now() - startedAt,
      };
    }
  }
}
