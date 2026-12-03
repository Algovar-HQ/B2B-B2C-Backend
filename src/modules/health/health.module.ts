import { Module } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { HealthController } from './health.controller';
import { DATABASE_HEALTH_CHECKER, HealthService } from './health.service';

@Module({
  controllers: [HealthController],
  providers: [
    HealthService,
    {
      provide: DATABASE_HEALTH_CHECKER,
      useExisting: PrismaService,
    },
  ],
  exports: [HealthService],
})
export class HealthModule {}
